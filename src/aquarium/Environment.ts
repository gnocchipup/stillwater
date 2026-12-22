import { buildColonies } from './colonies';
import { presets } from "./presets";
import { setRelief } from "./terrain";
import * as THREE from "three";
import type { SwimObstacle } from "./Fish";
import { buildHardscape } from "./hardscape";
import { createHabitatLayout } from "./habitatLayout";
import { mulberry32 } from "./noise";
import { buildPlants } from "./plants";
import { createSharedFx, disposeMaterial, NOISE_GLSL, patchStandard } from "./shaderChunks";
import type { SharedFx } from "./shaderChunks";
import { substrateHeight } from "./terrain";
import { DEFAULT_VEGETATION, TANK } from "./types";
import type { AquariumSettings, VegetationKind } from "./types";

interface BubbleState {
  source: number;
  baseX: number;
  baseZ: number;
  y: number;
  speed: number;
  radius: number;
  phase: number;
  active: boolean;
  contact: number;
}

const BUBBLE_XZ: Array<[number, number]> = [[-6.7, -1.7], [5.7, -1.35], [-2.7, 1.1]];

function random(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

const FULL_TONE = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

/** Soft, out-of-focus planted backdrop painted once to a small canvas and magnified (free blur). */
function paintBackdrop(seed = (Math.random() * 0xffffffff) >>> 0): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  const rnd = mulberry32(seed);
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#0d6068");
  sky.addColorStop(0.45, "#0a4c5c");
  sky.addColorStop(1, "#052b36");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  const glow = ctx.createRadialGradient(w * 0.5, h * 0.42, 10, w * 0.5, h * 0.42, w * 0.55);
  glow.addColorStop(0, "rgba(70,185,190,0.6)");
  glow.addColorStop(0.55, "rgba(40,140,150,0.22)");
  glow.addColorStop(1, "rgba(20,90,100,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  const blob = (x: number, y: number, r: number, color: string, alpha: number): void => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color.replace("A", String(alpha)));
    g.addColorStop(1, color.replace("A", "0"));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  const greens = ["rgba(30,120,60,A)", "rgba(60,150,70,A)", "rgba(20,90,50,A)", "rgba(100,170,70,A)", "rgba(40,130,110,A)"];
  for (let i = 0; i < 300; i += 1) {
    const left = rnd() < 0.5;
    const edge = Math.pow(rnd(), 1.7) * 0.3;
    const x = (left ? edge : 1 - edge) * w;
    const y = h * (0.12 + 0.88 * Math.sqrt(rnd()));
    blob(x, y, 16 + rnd() * 62, greens[Math.floor(rnd() * greens.length)], 0.1 + rnd() * 0.2);
  }
  for (let i = 0; i < 90; i += 1) {
    const x = rnd() * w;
    const y = h * (0.68 + 0.32 * rnd());
    const c = rnd() < 0.25 ? "rgba(150,70,40,A)" : greens[Math.floor(rnd() * greens.length)];
    blob(x, y, 14 + rnd() * 40, c, 0.12 + rnd() * 0.18);
  }
  ctx.lineCap = "round";
  const bladeCount = 105 + Math.floor(rnd() * 55);
  for (let i = 0; i < bladeCount; i += 1) {
    const left = rnd() < 0.5;
    const edge = Math.pow(rnd(), 1.5) * 0.34;
    const x0 = (left ? edge : 1 - edge) * w;
    const y0 = h * (0.62 + 0.38 * rnd());
    const top = y0 - h * (0.2 + 0.55 * rnd());
    ctx.strokeStyle = `rgba(${50 + rnd() * 50},${125 + rnd() * 45},${55 + rnd() * 40},${0.07 + rnd() * 0.14})`;
    ctx.lineWidth = 2 + rnd() * 6;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(x0 + (rnd() - 0.5) * 70, (y0 + top) / 2, x0 + (rnd() - 0.5) * 90, top);
    ctx.stroke();
  }
  for (let i = 0; i < 26; i += 1) blob(rnd() * w, rnd() * h * 0.8, 10 + rnd() * 36, "rgba(150,230,225,A)", 0.05 + rnd() * 0.05);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

export class AquariumEnvironment {
  readonly group = new THREE.Group();
  readonly haze = new THREE.Color();
  readonly anemones: THREE.Vector3[] = [];
  readonly plantZones: THREE.Vector3[] = [];
  readonly obstacles: SwimObstacle[] = [];

  private readonly fx: SharedFx = createSharedFx();
  private readonly timeUniform = this.fx.uTime;
  private readonly backdropTexture: THREE.CanvasTexture;
  private readonly particleGeometry: THREE.BufferGeometry;
  private readonly particleMaterial: THREE.ShaderMaterial;
  private readonly bubbleMesh: THREE.InstancedMesh;
  private readonly bubbles: BubbleState[] = [];
  private readonly bubbleOrigins: THREE.Vector3[] = [];
  private readonly emitters = BUBBLE_XZ.map(() => ({ wait: random(0, 1.4), remaining: 0 }));
  private readonly bubbleDummy = new THREE.Object3D();
  // World x/z, age in seconds and strength of the most recent surface impacts.
  private readonly ripples = Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, 2, 0));
  private nextRipple = 0;
  private readonly shafts: THREE.Mesh[] = [];
  private habitat: THREE.Group | null = null;
  /** Re-applies plant-group densities to whichever habitat is currently grown. */
  private vegetationApplier: ((densities: Record<VegetationKind, number>) => void) | null = null;
  private vegetation: Record<VegetationKind, number> = { ...DEFAULT_VEGETATION };
  private readonly maxParticles = 380;
  private readonly maxBubbles = 60;
  private particleDensity = 0.65;
  private qualityFactor = 1;
  private bubbleLimit = 46;

  readonly tint = new THREE.Vector3();

  constructor(reducedMotion: boolean, settings: AquariumSettings) {
    this.fx.uSway.value = reducedMotion ? 0.022 : 0.07;
    this.group.name = "Procedural aquarium habitat";
    this.backdropTexture = paintBackdrop(settings.habitatSeed ^ 0x82a75);
    this.createBackdrop();

    this.regenerateHabitat(settings, false);

    this.createGlass();
    this.createWaterSurface();
    this.createLightShafts();

    const particles = this.createParticles();
    this.particleGeometry = particles.geometry;
    this.particleMaterial = particles.material;
    for (const [x, z] of BUBBLE_XZ) this.bubbleOrigins.push(new THREE.Vector3(x, substrateHeight(x, z) + 0.05, z));
    this.bubbleMesh = this.createBubbles();
    this.setParticleDensity(this.particleDensity);
  }

  /* ---------------------------------------------------------------- */
  /* Backdrop                                                          */
  /* ---------------------------------------------------------------- */

  private createBackdrop(): void {
    const make = (uMin: number, uMax: number): THREE.ShaderMaterial =>
      new THREE.ShaderMaterial({
        uniforms: {
          uHaze: { value: this.haze }, uMap: { value: this.backdropTexture }, uTint: { value: this.tint },
          uTime: this.fx.uTime,
          uLighting: this.fx.uLighting,
          uRange: { value: new THREE.Vector2(uMin, uMax) },
        },
        vertexShader: `varying vec2 vUv; varying vec3 vW;
          void main() { vUv = uv; vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
        fragmentShader: `uniform vec3 uHaze; uniform vec3 uTint; uniform sampler2D uMap; uniform float uTime; uniform float uLighting; uniform vec2 uRange;
          varying vec2 vUv; varying vec3 vW;
          void main() {
            vec2 uv = vec2(mix(uRange.x, uRange.y, vUv.x), vUv.y);
            vec3 tex = texture2D(uMap, uv).rgb;
            float y = vW.y;
            float shimmer = 0.5 + 0.5 * sin(vW.x * 0.9 + uTime * 0.12 + sin(vW.y * 0.7 + uTime * 0.08) * 1.5);
            tex = mix(tex, vec3(dot(tex, vec3(.25,.6,.15))), smoothstep(.4, .8, 1. - uTint.b)) * uTint * (0.9 + 0.16 * shimmer);
            float water = smoothstep(4.78, 4.55, y);
            tex = mix(vec3(0.004, 0.012, 0.016), tex, water);
            float line = exp(-pow((y - 4.63) * 12.0, 2.0));
            tex += vec3(0.2, 0.42, 0.42) * line * 0.45;
            tex *= mix(0.5, 1.0, smoothstep(-4.9, -1.8, y));
            tex *= 0.5 + 0.5 * uLighting;
            tex = mix(tex, uHaze, smoothstep(1.,14.,-vW.z));
            gl_FragColor = vec4(tex, 1.0);
            ${FULL_TONE}
          }`,
        depthWrite: true,
      });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(18.2, 10.3), make(0, 1));
    back.position.set(0, 0.12, TANK.backZ - .08);
    const left = new THREE.Mesh(new THREE.PlaneGeometry(TANK.depth + .2, 10.3), make(0.24, 0));
    left.rotation.y = Math.PI / 2;
    left.position.set(-9.06, 0.12, TANK.centerZ);
    const right = new THREE.Mesh(new THREE.PlaneGeometry(TANK.depth + .2, 10.3), make(1, 0.76));
    right.rotation.y = -Math.PI / 2;
    right.position.set(9.06, 0.12, TANK.centerZ);
    this.group.add(back, left, right);
  }

  /* ---------------------------------------------------------------- */
  /* Substrate                                                         */
  /* ---------------------------------------------------------------- */

  private createSubstrate(occluders: THREE.Vector4[], target: THREE.Group): (plants: THREE.InstancedMesh[]) => void {
    const geometry = new THREE.PlaneGeometry(18.1, TANK.depth + .1, 160, TANK.depth * 6);
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, 0, TANK.centerZ);
    const position = geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < position.count; i += 1) {
      position.setY(i, substrateHeight(position.getX(i), position.getZ(i)));
    }
    geometry.computeVertexNormals();

    // Bake sand contact lighting on layout/density changes. A single lookup
    // replaces the fixed 16-object loop and includes even the smaller stones.
    const canvas = document.createElement("canvas");
    canvas.width = 768;
    canvas.height = Math.round(TANK.depth * 128 / 3);
    const ctx = canvas.getContext("2d")!;
    const contact = new THREE.CanvasTexture(canvas);
    const { width, height } = geometry.parameters;
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, canvas.width / 2, canvas.height * (height / 2 - TANK.centerZ) / height);
    const shade = (x: number, z: number, radius: number, opacity: number) => {
      const extent = radius * 1.55;
      const gradient = ctx.createRadialGradient(x, z, 0, x, z, extent);
      gradient.addColorStop(0, "black");
      gradient.addColorStop(0.43, "rgba(0,0,0,0.78)");
      gradient.addColorStop(1, "rgba(0,0,0,0)");
      ctx.globalAlpha = opacity;
      ctx.fillStyle = gradient;
      ctx.fillRect(x - extent, z - extent, extent * 2, extent * 2);
    };
    const material = new THREE.MeshStandardMaterial({ map: contact, color: 0xffffff, roughness: 0.97, metalness: 0, envMapIntensity: 0.2 });
    patchStandard(material, {
      key: "sand-v3-contact",
      caustics: true,
      uniforms: {
        uTime: this.fx.uTime, uCaustic: this.fx.uCaustic, uLighting: this.fx.uLighting,
      },
      fragmentColor: /* glsl */ `
        {
          vec2 p = vWPos.xz;
          float dist = length(vViewPosition);
          float fade = smoothstep(14.0, 30.0, dist);
          float g1 = hash21(floor(p * 60.0));
          float g2 = vnoise(p * 150.0);
          float broad = vnoise(p * 0.7 + 3.0) * 0.6 + vnoise(p * 2.3) * 0.4;
          vec3 sandA = vec3(0.76, 0.70, 0.52);
          vec3 sandB = vec3(0.52, 0.47, 0.34);
          vec3 sandC = vec3(0.9, 0.86, 0.72);
          vec3 c = mix(sandB, sandA, smoothstep(0.25, 0.75, broad));
          c = mix(c, sandC, smoothstep(0.78, 0.98, g1) * 0.55 * (1.0 - fade));
          c = mix(c, vec3(0.2, 0.18, 0.13), step(0.97, g1) * 0.55 * (1.0 - fade));
          c *= 0.86 + 0.26 * mix(g2, 0.5, fade);
          float rip = 0.5 + 0.5 * sin(p.x * 2.6 + vnoise(p * 0.9) * 7.0 + p.y * 0.8);
          c *= 0.93 + 0.1 * rip;
          float bank = smoothstep(1.0, 5.0, abs(p.x - 0.76 * sin(p.y * 0.85)));
          float rear = 1.0 - smoothstep(-4.0, 1.5, p.y);
          c *= mix(vec3(1.0), vec3(0.74, 0.83, 0.76), bank * (0.45 + 0.55 * rear));
          c *= 0.42 + 0.58 * diffuseColor.r;
          diffuseColor.rgb = pow(c, vec3(2.2));
        }
      `,
    });
    const sand = new THREE.Mesh(geometry, material);
    target.add(sand);

    const skirt = new THREE.Mesh(
      new THREE.PlaneGeometry(18.1, 1.1),
      new THREE.MeshStandardMaterial({ color: "#7a7152", roughness: 1 }),
    );
    skirt.position.set(0, TANK.floorY - 0.48, 4.04);
    target.add(skirt);

    const matrix = new THREE.Matrix4();
    return (plants) => {
      ctx.globalAlpha = 1;
      ctx.fillStyle = "white";
      ctx.fillRect(-width / 2, -height / 2 + TANK.centerZ, width, height);
      for (const o of occluders) shade(o.x, o.y, o.z, o.w);
      for (const mesh of plants) {
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, matrix);
          const e = matrix.elements;
          // Skip epiphytes attached above the bed.
          if (e[13] > substrateHeight(e[12], e[14]) + 0.15) continue;
          shade(e[12], e[14], Math.min(0.9, 0.12 + 0.28 * e[5]), 0.24);
        }
      }
      contact.needsUpdate = true;
    };
  }

  /** Replaces only the planted hardscape; fish, clocks, bubbles, and water stay alive. */
  regenerateHabitat(settings: AquariumSettings, refreshBackdrop = true): void {
    const fishPositions = settings.clearances.map(p => new THREE.Vector3().fromArray(p));
    const layout = createHabitatLayout(settings.habitatSeed, settings.preset);
    const profile = presets[settings.preset];
    setRelief(profile.relief);
    this.tint.fromArray(profile.tint);
    for (const origin of this.bubbleOrigins) origin.y = substrateHeight(origin.x, origin.z) + 0.05;
    const next = new THREE.Group();
    next.name = `Aquascape ${layout.seed}`;
    try {
      const hardscape = buildHardscape(next, this.fx, layout, fishPositions);
      const updateContact = this.createSubstrate(hardscape.occluders, next);
      const plants = buildPlants(next, this.fx, hardscape.anchors, layout);
      const hosts = buildColonies(next, this.fx, layout.seed, settings.preset, hardscape.obstacles);
      this.anemones.splice(0, this.anemones.length, ...hosts);
      const backdrop = refreshBackdrop ? paintBackdrop(layout.seed ^ 0x82a75) : null;
      const previous = this.habitat;
      this.habitat = next;
      this.group.add(next);
      if (backdrop) {
        this.backdropTexture.image = backdrop.image;
        this.backdropTexture.needsUpdate = true;
        backdrop.dispose();
      }
      this.plantZones.splice(0, this.plantZones.length, ...plants.zones);
      this.obstacles.splice(0, this.obstacles.length, ...hardscape.obstacles, ...plants.obstacles);
      this.vegetationApplier = (densities) => {
        plants.applyDensity(densities);
        updateContact(plants.meshes);
      };
      this.vegetationApplier(this.vegetation);
      if (previous) {
        previous.removeFromParent();
        this.disposeGroup(previous);
      }
    } catch (error) {
      this.disposeGroup(next);
      throw error;
    }
  }

  /* ---------------------------------------------------------------- */
  /* Glass, trim and reflections                                       */
  /* ---------------------------------------------------------------- */

  private createGlass(): void {
    const box = new THREE.BoxGeometry(18.15, 10.15, TANK.depth + .15);
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(box),
      new THREE.LineBasicMaterial({ color: "#a8dcd8", transparent: true, opacity: 0.5 }),
    );
    edges.position.set(0,.12,TANK.centerZ);
    this.group.add(edges);
    box.dispose();

    const glassMaterial = new THREE.MeshStandardMaterial({
      color: "#cdeeea",
      transparent: true,
      opacity: 0.045,
      roughness: 0.04,
      metalness: 0,
      envMapIntensity: 2.4,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const front = new THREE.Mesh(new THREE.PlaneGeometry(18.05, 10.05), glassMaterial);
    front.position.set(0, 0.12, 4.04);
    front.renderOrder = 12;
    this.group.add(front);

    const sheen = new THREE.ShaderMaterial({
      uniforms: { uTime: this.fx.uTime },
      vertexShader: "varying vec2 vUv; varying float vDepth; void main() { vDepth = -(modelMatrix*vec4(position,1.)).z; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `varying vec2 vUv; varying float vDepth; uniform float uTime;
        void main() {
          float diagonal = vUv.x * 1.1 + vUv.y * 0.5;
          float streak = pow(max(0.0, sin(diagonal * 7.0 + 0.6)), 22.0);
          float broad = pow(max(0.0, sin(diagonal * 2.3 + 1.7 + sin(uTime * 0.05) * 0.2)), 6.0);
          float edge = pow(abs(vUv.x - 0.5) * 2.0, 6.0) * 0.05;
          float alpha = streak * 0.03 + broad * 0.012 + edge;
          gl_FragColor = vec4(vec3(0.68, 0.92, 0.95), alpha*(1.-smoothstep(1.,14.,vDepth)));
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    for (const side of [-1, 1]) {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(TANK.depth + .05, 10.05), glassMaterial);
      panel.rotation.y = Math.PI / 2;
      panel.position.set(side * 9.04, 0.12, TANK.centerZ);
      panel.renderOrder = 11;
      const reflection = new THREE.Mesh(new THREE.PlaneGeometry(TANK.depth, 10.0), sheen);
      reflection.rotation.y = Math.PI / 2;
      reflection.position.set(side * 9.03, 0.12, TANK.centerZ);
      reflection.renderOrder = 13;
      this.group.add(panel, reflection);
    }
    const frontSheen = new THREE.Mesh(new THREE.PlaneGeometry(18.0, 10.0), sheen);
    frontSheen.position.set(0, 0.12, 4.05);
    frontSheen.renderOrder = 13;
    this.group.add(frontSheen);

    // Black silicone seams and polished rails.
    const seam = new THREE.MeshStandardMaterial({ color: "#0c1517", roughness: 0.45, metalness: 0.1 });
    const vertical = new THREE.BoxGeometry(0.16, 10.2, 0.16);
    for (const x of [-9.07, 9.07]) {
      for (const z of [TANK.backZ - .07, 4.07]) {
        const bar = new THREE.Mesh(vertical, seam);
        bar.position.set(x, 0.12, z);
        this.group.add(bar);
      }
    }
    const rimMaterial = new THREE.MeshStandardMaterial({ color: "#1a2c2f", roughness: 0.3, metalness: 0.75, envMapIntensity: 1.4 });
    const long = new THREE.BoxGeometry(18.45, 0.14, 0.2);
    const deep = new THREE.BoxGeometry(0.2, 0.14, TANK.depth + .3);
    for (const y of [-5.0, 5.2]) {
      for (const z of [TANK.backZ - .1, 4.1]) {
        const rail = new THREE.Mesh(long, rimMaterial);
        rail.position.set(0, y, z);
        this.group.add(rail);
      }
      for (const x of [-9.1, 9.1]) {
        const rail = new THREE.Mesh(deep, rimMaterial);
        rail.position.set(x, y, TANK.centerZ);
        this.group.add(rail);
      }
    }
  }

  /* ---------------------------------------------------------------- */
  /* Water surface (seen from below: a rippling total-internal mirror)  */
  /* ---------------------------------------------------------------- */

  private createWaterSurface(): void {
    const material = new THREE.ShaderMaterial({
      uniforms: { uHaze: { value: this.haze }, uTime: this.fx.uTime, uLighting: this.fx.uLighting, uTint: { value: this.tint }, uRipples: { value: this.ripples } },
      vertexShader: `uniform float uTime; varying vec3 vW; varying float vR;
        void main() {
          vec3 p = position;
          vR = sin(p.x * 1.7 + uTime * 0.45) * cos(p.y * 2.1 + uTime * 0.32);
          p.z += vR * 0.03;
          vW = (modelMatrix * vec4(p, 1.0)).xyz;
          gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
        }`,
      fragmentShader: `uniform float uTime; uniform float uLighting; varying vec3 vW; varying float vR;
        uniform vec3 uTint;
        uniform vec3 uHaze;
        uniform vec4 uRipples[${this.ripples.length}];
        void main() {
          vec3 V = normalize(cameraPosition - vW);
          float grazing = 1.0 - abs(V.y);
          float n = sin(vW.x * 1.7 + uTime * 0.45) * cos(vW.z * 2.1 - uTime * 0.32) + 0.5 * sin(vW.x * 4.3 - uTime * 0.7 + vW.z * 3.1);
          float rings = 0.0;
          for (int i = 0; i < ${this.ripples.length}; i++) {
            vec4 hit = uRipples[i];
            if (hit.z >= 1.25) continue;
            float d = length(vW.xz - hit.xy) - 0.72 * hit.z;
            float wave = cos(32.0 * d) * (1.0 - smoothstep(0.0, 0.22, abs(d)));
            rings += wave * hit.w * (1.0 - smoothstep(0.0, 1.25, hit.z));
          }
          n += 0.55 * rings;
          float streaks = pow(max(0.0, sin(vW.x * 2.6 + n * 2.2 + uTime * 0.35)), 8.0) * (0.5 + 0.5 * sin(vW.z * 1.3 + uTime * 0.2));
          float front = smoothstep(-4.0, 4.0, vW.z);
          vec3 col = mix(vec3(0.03, 0.2, 0.26), vec3(0.12, 0.5, 0.56), 0.3 + 0.4 * front + 0.15 * n);
          col += vec3(0.3, 0.7, 0.72) * streaks * 0.28;
          col += vec3(0.10, 0.19, 0.21) * max(rings, 0.0);
          float alpha = (0.35 + 0.5 * smoothstep(0.5, 0.9, grazing)) * (0.7 + 0.3 * uLighting);
          col = mix(col, vec3(dot(col, vec3(.25,.6,.15))) * uTint, smoothstep(.4, .8, 1. - uTint.b));
          gl_FragColor = mix(vec4(col * (0.6 + 0.4 * uLighting), alpha), vec4(uHaze, 1.), smoothstep(1.,14.,-vW.z));
          ${FULL_TONE}
        }`,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const surface = new THREE.Mesh(new THREE.PlaneGeometry(18, TANK.depth, 36, 96), material);
    surface.rotation.x = -Math.PI / 2;
    surface.position.set(0,TANK.surfaceY,TANK.centerZ);
    surface.renderOrder = 4;
    this.group.add(surface);
  }

  /* ---------------------------------------------------------------- */
  /* Volumetric-style light shafts                                     */
  /* ---------------------------------------------------------------- */

  private createLightShafts(): void {
    const geometry = new THREE.PlaneGeometry(19, 10.4);
    const layers: Array<[number, number, number]> = [[-3.7, 0.0, 1.0], [-2.1, 4.7, 0.9], [-0.5, 9.3, 0.75], [1.2, 14.1, 0.6]];
    for (const [z, seed, strength] of layers) {
      const material = new THREE.ShaderMaterial({
        uniforms: { uTime: this.fx.uTime, uLighting: this.fx.uLighting, uSeed: { value: seed }, uStrength: { value: strength } },
        vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: `uniform float uTime; uniform float uLighting; uniform float uSeed; uniform float uStrength; varying vec2 vUv;
          ${NOISE_GLSL}
          float n1(float x) { float i = floor(x); float f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(hash11(i + uSeed), hash11(i + 1.0 + uSeed), f); }
          void main() {
            float x = vUv.x + (1.0 - vUv.y) * 0.34;
            float beams = n1(x * 9.0 + uTime * 0.03) * n1(x * 23.0 - uTime * 0.05);
            beams = smoothstep(0.16, 0.72, beams);
            float breathe = 0.75 + 0.25 * sin(uTime * 0.11 + x * 6.0 + uSeed);
            float vfade = pow(smoothstep(0.0, 0.9, vUv.y), 1.5);
            float edge = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
            float a = beams * breathe * vfade * edge * 0.12 * uStrength * uLighting;
            gl_FragColor = vec4(vec3(0.5, 0.92, 0.86), a);
            #include <colorspace_fragment>
          }`,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const shaft = new THREE.Mesh(geometry, material);
      shaft.position.set(0, 0.25, z);
      shaft.renderOrder = 3;
      this.group.add(shaft);
      this.shafts.push(shaft);
    }
  }

  /* ---------------------------------------------------------------- */
  /* Particles and bubbles                                             */
  /* ---------------------------------------------------------------- */

  private createParticles(): { geometry: THREE.BufferGeometry; material: THREE.ShaderMaterial } {
    const positions = new Float32Array(this.maxParticles * 3);
    const phases = new Float32Array(this.maxParticles);
    const sizes = new Float32Array(this.maxParticles);
    for (let i = 0; i < this.maxParticles; i += 1) {
      positions[i * 3] = random(TANK.minX, TANK.maxX);
      positions[i * 3 + 1] = random(-3.8, TANK.maxY + 0.5);
      positions[i * 3 + 2] = random(-5, TANK.maxZ);
      phases[i] = random(0, Math.PI * 2);
      sizes[i] = random(0.7, 2.1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
    geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    const material = new THREE.ShaderMaterial({
      uniforms: { uTime: this.fx.uTime, uMotion: { value: 1 } },
      vertexShader: `uniform float uTime; uniform float uMotion; attribute float aPhase; attribute float aSize;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          float drift = uTime * (0.12 + 0.045 * aSize);
          p.x += (sin(drift + aPhase) * 0.16 + sin(uTime * 0.54 - p.x * 0.55 + p.z * 0.32) * 0.07) * uMotion;
          p.y += sin(drift * 0.7 + aPhase * 1.7) * 0.13 * uMotion;
          p.z += cos(uTime * 0.13 + aPhase * 0.8) * 0.08 * uMotion;
          vec4 view = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * view;
          gl_PointSize = clamp(aSize * (22.0 / -view.z), 0.8, 3.6);
          vAlpha = (0.16 + aSize * 0.07) * mix(0.45, 1.0, smoothstep(-3.25, 3.25, p.z));
        }`,
      fragmentShader: `varying float vAlpha;
        void main() {
          float d = distance(gl_PointCoord, vec2(0.5));
          float alpha = (1.0 - smoothstep(0.1, 0.5, d)) * vAlpha;
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(vec3(0.72, 0.9, 0.82), alpha);
        }`,
      transparent: true,
      depthWrite: false,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 5;
    this.group.add(points);
    return { geometry, material };
  }

  private createBubbles(): THREE.InstancedMesh {
    const geometry = new THREE.SphereGeometry(1, 12, 9);
    const material = new THREE.MeshStandardMaterial({
      color: "#cdf0f2",
      roughness: 0.04,
      metalness: 0,
      transparent: true,
      opacity: 1,
      envMapIntensity: 1.5,
      depthWrite: false,
    });
    patchStandard(material, {
      key: "bubble-film-v2",
      uniforms: { uTint: { value: this.tint }, uLighting: this.fx.uLighting },
      fragmentDecl: "uniform vec3 uTint; uniform float uLighting;",
      fragmentBeforeOutput: `
        float rim = 1.0 - abs(dot(normal, normalize(vViewPosition)));
        float edge = smoothstep(0.20, 0.88, rim);
        float glint = pow(max(0.0, dot(normal, normalize(vec3(-0.42, 0.73, 0.54)))), 24.0);
        float light = clamp(uLighting, 0.0, 1.0);
        diffuseColor.a = (0.035 + 0.68 * edge + 0.56 * glint) * (0.65 + 0.35 * light);
        outgoingLight = (outgoingLight * 0.62 + vec3(0.42, 0.66, 0.72) * edge
          + vec3(1.3, 1.55, 1.5) * glint) * mix(vec3(1.0), uTint, 0.72) * (0.42 + 0.58 * light);
      `,
    });
    const mesh = new THREE.InstancedMesh(geometry, material, this.maxBubbles);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    for (let i = 0; i < this.maxBubbles; i += 1) {
      const source = i % this.bubbleOrigins.length;
      const origin = this.bubbleOrigins[source];
      this.bubbles.push({
        source,
        baseX: origin.x, baseZ: origin.z, y: origin.y,
        speed: 0, radius: 0, phase: 0, active: false, contact: 0,
      });
    }
    this.group.add(mesh);
    return mesh;
  }

  private releaseBubble(bubble: BubbleState): void {
    const origin = this.bubbleOrigins[bubble.source];
    bubble.baseX = origin.x + random(-0.2, 0.2);
    bubble.baseZ = origin.z + random(-0.2, 0.2);
    bubble.y = origin.y;
    bubble.radius = random(0.025, 0.085);
    bubble.speed = 0.18 + bubble.radius * 6.4 + random(-0.045, 0.045);
    bubble.phase = random(0, Math.PI * 2);
    bubble.active = true;
    bubble.contact = 0;
  }

  /* ---------------------------------------------------------------- */
  /* Public API                                                        */
  /* ---------------------------------------------------------------- */

  setParticleDensity(density: number): void {
    this.particleDensity = density;
    const count = Math.floor(this.maxParticles * density * this.qualityFactor);
    this.particleGeometry.setDrawRange(0, count);
  }

  /** Thin or clear individual plant groups without regrowing the aquascape. */
  setVegetation(densities: Record<VegetationKind, number>): void {
    this.vegetation = { ...densities };
    this.vegetationApplier?.(this.vegetation);
  }

  setQuality(quality: "high" | "balanced" | "eco"): void {
    this.qualityFactor = quality === "high" ? 1 : quality === "balanced" ? 0.72 : 0.42;
    this.bubbleLimit = quality === "high" ? 48 : quality === "balanced" ? 32 : 18;
    this.shafts.forEach((shaft, index) => {
      shaft.visible = quality === "high" || (quality === "balanced" ? index < 3 : index < 2);
    });
    this.setParticleDensity(this.particleDensity);
  }

  ripple(x: number, z: number, strength: number) {
    this.ripples[this.nextRipple].set(x, z, 0, strength);
    this.nextRipple = (this.nextRipple + 1) % this.ripples.length;
  }

  update(elapsed: number, dt: number, settings: AquariumSettings, reducedMotion: boolean, light: number): void {
    this.timeUniform.value = elapsed * (reducedMotion ? 0.45 : 1);
    this.fx.uLighting.value = light;
    this.fx.uCaustic.value = settings.caustics ? 1 : 0;
    this.fx.uSway.value = settings.plantMotion ? (reducedMotion ? 0.022 : 0.07) : 0;
    this.particleMaterial.uniforms.uMotion.value = reducedMotion ? 0.25 : 1;
    if (this.particleDensity !== settings.particleDensity) this.setParticleDensity(settings.particleDensity);
    const activeLimit = settings.bubbles ? this.bubbleLimit : 0;
    for (const hit of this.ripples) hit.z = Math.min(2, hit.z + dt);

    const motion = reducedMotion ? 0.35 : 1;
    for (const emitter of this.emitters) emitter.wait -= dt;
    let count = 0;
    for (let i = 0; i < this.bubbles.length; i++) {
      const bubble = this.bubbles[i];
      if (i >= activeLimit) {
        bubble.active = false;
        continue;
      }
      if (!bubble.active) {
        // Each source breathes independently. Only idle pool slots can join a burst.
        const emitter = this.emitters[bubble.source];
        if (emitter.wait > 0) continue;
        if (!emitter.remaining) emitter.remaining = Math.floor(random(1, 5));
        this.releaseBubble(bubble);
        emitter.wait = --emitter.remaining ? random(.16, .38) : random(1.35, 3.15);
      }

      const start = this.bubbleOrigins[bubble.source].y;
      bubble.y += bubble.speed * dt;
      const rise = THREE.MathUtils.clamp((bubble.y - start) / (TANK.surfaceY - start), 0, 1);
      const scale = bubble.radius * (1 + rise * .08);
      // A shared, slowly shifting current carries the plume. Larger bubbles wobble more.
      const current = elapsed * .43 + bubble.source * 2.1 + bubble.y * .63;
      const phase = elapsed * (1.3 + bubble.speed) + bubble.phase + .45 * Math.sin(current);
      const drift = Math.sin(current) * .19 + Math.cos(current * 1.73) * .07;
      const x = bubble.baseX + motion * (rise * drift + Math.sin(phase) * scale * 1.25);
      const z = bubble.baseZ + motion * (rise * Math.cos(current * .74) * .14 + Math.cos(phase * .87) * scale);
      const squash = 1 + scale * (.8 + .55 * motion * Math.sin(phase * 4));
      let height = scale / (squash * squash);
      let width = scale * squash;
      if (bubble.y + height >= TANK.surfaceY || bubble.contact > 0) {
        bubble.contact += dt;
        const t = bubble.contact / (.12 + scale * 1.2);
        if (t >= 1) {
          this.ripple(x, z, scale * 7 * motion);
          bubble.active = false;
          continue;
        }
        const flatten = THREE.MathUtils.smoothstep(t, 0, 1) * motion;
        height *= 1 - .58 * flatten;
        width *= 1 + .23 * flatten;
        bubble.y = TANK.surfaceY - height;
      }
      this.bubbleDummy.position.set(x, bubble.y, z);
      this.bubbleDummy.scale.set(width, height, width);
      this.bubbleDummy.updateMatrix();
      this.bubbleMesh.setMatrixAt(count++, this.bubbleDummy.matrix);
    }
    this.bubbleMesh.count = count;
    if (count) this.bubbleMesh.instanceMatrix.needsUpdate = true;
  }

  private disposeGroup(group: THREE.Group): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    group.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.LineSegments) {
        geometries.add(object.geometry);
        const list = Array.isArray(object.material) ? object.material : [object.material];
        list.forEach((material) => materials.add(material));
        if (object instanceof THREE.InstancedMesh) object.dispose();
      }
    });
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => disposeMaterial(material));
  }

  dispose(): void {
    this.disposeGroup(this.group);
    this.backdropTexture.dispose();
    this.group.removeFromParent();
    this.shafts.length = 0;
    this.obstacles.length = 0;
    this.plantZones.length = 0;
    this.vegetationApplier = null;
  }
}
