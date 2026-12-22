import { separateFish } from "./separation";
import { encodeVideo, VIDEO } from "./video";
import { Feeding } from "./Feeding";
import { presets } from "./presets";
import { newSeed } from "./storage";
import { mulberry32 } from "./noise";
import * as THREE from "three";
import { AquariumEnvironment } from "./Environment";
import { BubbleAudio } from "./BubbleAudio";
import { DepthOfField } from "./DepthOfField";
import { Fish } from "./Fish";
import type { FishUpdateContext } from "./Fish";
import { disposeFishGeometries } from "./fishGeometry";
import { FishShadows } from "./FishShadows";
import { MAX_TOTAL_FISH, SPECIES } from "./species";
import { disposeFishTextures, VARIANT_COUNT } from "./textures";
import { DEFAULT_SETTINGS, TANK, VEGETATION_KINDS } from "./types";
import type { AquariumSettings, EngineStats, QualityMode, SpeciesId } from "./types";

type ActualQuality = EngineStats["quality"];

function cloneSettings(settings: AquariumSettings): AquariumSettings {
  return { ...settings, stock: { ...settings.stock }, vegetation: { ...settings.vegetation } };
}

export class AquariumEngine {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly depthOfField: DepthOfField;
  private readonly scene = new THREE.Scene();
  private readonly feeding = new Feeding();
  private readonly camera = new THREE.PerspectiveCamera(49, 1, 0.1, 90);
  private readonly environment: AquariumEnvironment;
  private readonly shadows = new FishShadows(MAX_TOTAL_FISH + 8);
  private readonly fishGroup = new THREE.Group();
  private readonly fish: Fish[] = [];
  private readonly audio = new BubbleAudio();
  private readonly resizeObserver: ResizeObserver;
  private readonly motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  private get reducedMotion() { return this.motion.matches; }
  private glide = 0;
  private observer: Fish | null = null;
  private glanceStart = -10;
  private readonly cameraTarget = new THREE.Vector3(0, -0.2, 0);
  private readonly hemisphere: THREE.HemisphereLight;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.PointLight;
  private readonly rimLight: THREE.PointLight;
  private readonly envTarget: THREE.WebGLRenderTarget;
  private readonly onStats?: (stats: EngineStats) => void;
  private readonly depthBands: Fish[][] = Array.from({ length: Math.ceil(TANK.depth / 5) + 1 }, () => []);
  private readonly fishContext: FishUpdateContext;
  private readonly lineup: { yaw: number; distance: number; cx: number; cy: number } | null;
  /** Debug only (?still=N): stop rendering after N frames so a screenshot can be taken on slow software GL. */
  private readonly maxFrames: number;
  private frameCount = 0;
  private settings = cloneSettings(DEFAULT_SETTINGS);
  private animationFrame: number | null = null;
  private lastFrameTime = 0;
  private elapsed = 0;
  private visible = true;
  private exporting = false;
  private disposed = false;
  private actualQuality: ActualQuality = "high";
  private qualityMode: QualityMode = "auto";
  private statsTime = 0;
  private statsFrames = 0;
  private warmup = 0;
  private goodSamples = 0;
  private baseDistance = 16;

  constructor(
    container: HTMLElement,
    initialSettings: AquariumSettings,
    reducedMotion: boolean,
    onStats?: (stats: EngineStats) => void,
  ) {
    this.container = container;
    this.onStats = onStats;

    this.settings = cloneSettings(initialSettings);
    this.qualityMode = initialSettings.quality;
    this.actualQuality = reducedMotion || navigator.hardwareConcurrency <= 4 ? "balanced" : "high";

    const params = new URLSearchParams(window.location.search);
    this.lineup =
      params.get("debug") === "lineup"
        ? { yaw: Number(params.get("yaw") ?? 0), distance: Number(params.get("dist") ?? 10), cx: Number(params.get("cx") ?? 0), cy: Number(params.get("cy") ?? 0) }
        : null;

    this.maxFrames = Number(params.get("still") ?? 0);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.setClearColor(0x03191d, 1);
    this.renderer.domElement.setAttribute("aria-label", "A living procedural aquarium");
    this.renderer.domElement.setAttribute("role", "img");
    this.renderer.domElement.className = "aquarium-canvas";
    this.container.appendChild(this.renderer.domElement);
    this.depthOfField = new DepthOfField(this.renderer);

    this.scene.background = new THREE.Color("#04222a");
    this.scene.fog = new THREE.Fog("#104956", 8, 25);

    this.envTarget = this.createEnvironmentMap();
    this.scene.environment = this.envTarget.texture;
    this.scene.environmentIntensity = 0.55;

    this.hemisphere = new THREE.HemisphereLight("#a8e8e0", "#2a3b2d", 0.85);
    this.scene.add(this.hemisphere);
    this.keyLight = new THREE.DirectionalLight("#e4fff2", 2.3);
    this.keyLight.position.set(-4, 9, 7);
    this.scene.add(this.keyLight);
    this.fillLight = new THREE.PointLight("#5fc3cc", 22, 28, 1.7);
    this.fillLight.position.set(6, 2.8, 5.5);
    this.scene.add(this.fillLight);
    this.rimLight = new THREE.PointLight("#4f86bc", 13, 26, 1.8);
    this.rimLight.position.set(-7, 1.5, -0.5);
    this.scene.add(this.rimLight);

    this.environment = new AquariumEnvironment(reducedMotion, this.settings);
    this.environment.setVegetation(this.settings.vegetation);
    this.scene.add(this.environment.group, this.feeding.group);
    this.scene.add(this.shadows.mesh);
    this.fishContext = {
      dt: 0,
      night: 0,
      realDt: 0,
      elapsed: 0,
      fish: this.fish,
      anemones: this.environment.anemones,
      plantZones: this.environment.plantZones,
      obstacles: this.environment.obstacles,
      reducedMotion,
    };
    this.fishGroup.name = "Independently controlled fish";
    this.scene.add(this.fishGroup);

    this.applyQuality(this.qualityMode === "auto" ? this.actualQuality : this.qualityMode);
    if (this.lineup) {
      const sample = SPECIES.find((s) => s.id === params.get("species"));
      for (const species of SPECIES) this.addFish(sample?.id ?? species.id);
    } else {
      this.syncAllFish();
    }
    this.updateLight(1);
    this.audio.setVolume(this.settings.volume);
    this.audio.setEnabled(this.settings.audioEnabled);

    this.resizeObserver = new ResizeObserver(() => { if (!this.exporting) this.resize(); });
    this.resizeObserver.observe(this.container);
    document.addEventListener("visibilitychange", this.handleVisibility);
    this.resize();
    this.start();
  }

  /** A soft underwater image-based light: bright surface above, dim teal horizon, dark bed below. */
  private createEnvironmentMap(): THREE.WebGLRenderTarget {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(10, 32, 20),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        vertexShader: "varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: `varying vec3 vP;
          void main() {
            float h = normalize(vP).y;
            vec3 top = vec3(0.6, 1.0, 0.98);
            vec3 mid = vec3(0.09, 0.4, 0.46);
            vec3 bot = vec3(0.03, 0.12, 0.1);
            vec3 c = h > 0.0 ? mix(mid, top, pow(h, 0.65)) : mix(mid, bot, pow(-h, 0.55));
            gl_FragColor = vec4(c, 1.0);
          }`,
      }),
    );
    envScene.add(sky);
    const panelMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 9, 8), side: THREE.DoubleSide });
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(7, 3.5), panelMaterial);
    panel.position.set(-3, 8, 3);
    panel.lookAt(0, 0, 0);
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 6), panelMaterial);
    strip.position.set(6, 3, 5);
    strip.lookAt(0, 0, 0);
    envScene.add(panel, strip);
    const target = pmrem.fromScene(envScene, 0.035);
    envScene.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        (object.material as THREE.Material).dispose();
      }
    });
    pmrem.dispose();
    return target;
  }

  private readonly handleVisibility = (): void => {
    this.visible = !document.hidden;
    this.audio.setVisible(this.visible);
    if (this.visible) {
      this.lastFrameTime = performance.now();
      this.start();
    } else {
      this.stop();
    }
  };

  private resize(): void {
    if (this.disposed) return;
    const width = this.exporting ? VIDEO.width : Math.max(1, this.container.clientWidth);
    const height = this.exporting ? VIDEO.height : Math.max(1, this.container.clientHeight);
    const aspect = width / height;
    this.camera.aspect = aspect;
    const tangent = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    // Frame the middle of the tank so the glass front is just out of view and the aquarium feels immersive.
    const verticalDistance = 5.3 / tangent;
    const horizontalDistance = 9.1 / (tangent * aspect);
    this.baseDistance = Math.max(verticalDistance, horizontalDistance) + 0.7;
    this.camera.position.set(0, 0.05, this.baseDistance);
    // Keep attenuation tied to the water column when portrait framing pulls the camera back.
    const distance = this.lineup?.distance ?? this.baseDistance;
    const fog = this.scene.fog as THREE.Fog;
    this.camera.far = distance - TANK.backZ + 10;
    fog.near = Math.max(0, distance - 4.5);
    fog.far = distance + 14;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.depthOfField.resize(this.settings, this.actualQuality);
  }

  private applyQuality(quality: ActualQuality): void {
    this.actualQuality = quality;
    const deviceRatio = window.devicePixelRatio || 1;
    const ratio = quality === "high" ? Math.min(deviceRatio, 1.75) : quality === "balanced" ? Math.min(deviceRatio, 1.25) : 1;
    this.renderer.setPixelRatio(ratio);
    this.environment.setQuality(quality);
    this.resize();
  }

  private addFish(species: SpeciesId): void {
    // Exhaust the available base patterns before repeating one, even after removals.
    const counts = Array<number>(VARIANT_COUNT[species]).fill(0);
    for (const fish of this.fish) {
      if (fish.species === species && !fish.removing) counts[fish.variant]++;
    }
    const least = Math.min(...counts);
    const choices = counts.map((_, i) => i).filter((i) => counts[i] === least);
    const slot = counts.reduce((a, b) => a + b, 0);
    const seed = this.settings.fishSeed ^ Math.imul(1 + SPECIES.findIndex(s => s.id === species), 0x9e3779b1) ^ slot;
    const residentCount = this.fish.filter(f => !f.removing).length;
    const deep = residentCount >= 25 && slot >= 2 && slot % 10 !== 0;
    const fish = new Fish(species, choices[Math.floor(mulberry32(seed)() * choices.length)], seed, slot, deep);
    this.fish.push(fish);
    this.fishGroup.add(fish.root);
  }

  private syncSpecies(species: SpeciesId, desiredCount: number): void {
    const active = this.fish.filter((fish) => fish.species === species && !fish.removing);
    const desired = Math.max(0, Math.min(desiredCount, SPECIES.find((item) => item.id === species)?.maxCount ?? desiredCount));
    if (active.length < desired) {
      for (let i = active.length; i < desired; i += 1) this.addFish(species);
    } else if (active.length > desired) {
      for (let i = desired; i < active.length; i += 1) active[i].beginRemoval();
    }
  }

  private syncAllFish(): void {
    for (const species of SPECIES) this.syncSpecies(species.id, this.settings.stock[species.id]);
  }

  private projectPointer(x: number, y: number, z: number) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(2 * (x - rect.left) / rect.width - 1, 1 - 2 * (y - rect.top) / rect.height), this.camera);
    return ray.ray.at((z - ray.ray.origin.z) / ray.ray.direction.z, new THREE.Vector3());
  }

  observePointer(x: number, y: number) {
    if (!this.settings.curiosity || this.lineup || this.reducedMotion || this.elapsed - this.glanceStart < 8) return;
    const point = this.projectPointer(x, y, 2.6);
    let nearest = 3.2;
    for (const fish of this.fish) {
      const distance = fish.position.distanceTo(point);
      if (!fish.food && !fish.removing && distance < nearest) {
        nearest = distance;
        this.observer = fish;
      }
    }
    if (this.observer) {
      this.observer.glance = point;
      this.glanceStart = this.elapsed;
    }
  }

  feed(x: number, y: number) {
    if (this.lineup) return;
    const p = this.projectPointer(x, y, -.45 + Math.random() * .95 - this.glide * .9);
    if (Math.abs(p.x) > 9.2 || Math.abs(p.y) > 5.1) return;
    p.x = THREE.MathUtils.clamp(p.x, -7.5, 7.5);
    if (this.feeding.drop(p.x, p.z)) this.environment.ripple(p.x, p.z, this.reducedMotion ? .24 : .7);
  }

  regenerateHabitat(): AquariumSettings {
    const next = { ...this.settings, habitatSeed: newSeed(),
      clearances: this.fish.filter(f => !f.removing).map(f => f.position.toArray()) };
    this.environment.regenerateHabitat(next);
    this.settings = next;
    return cloneSettings(next);
  }

  private readonly moon = new THREE.Color(0x83aeff);
  private readonly amber = new THREE.Color(0xff9956);
  private readonly deep = new THREE.Color(0x081634);
  private warmth = 0;

  private updateLight(blend: number, time = Date.now()): number {
    let daylight = 1;
    if (this.settings.automaticLight) {
      const now = new Date(time);
      const hour = now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
      daylight = THREE.MathUtils.smoothstep(hour, 5, 8) * (1 - THREE.MathUtils.smoothstep(hour, 17, 20));
    }
    const context = this.fishContext;
    context.night += (1 - daylight - context.night) * blend;
    const night = context.night;
    this.warmth += (3.4 * daylight * (1 - daylight) - this.warmth) * blend;
    const light = this.settings.lighting * (1 - .72 * night);
    const profile = presets[this.settings.preset];
    this.keyLight.color.set(profile.sun).lerp(this.amber, this.warmth).lerp(this.moon, night);
    this.scene.fog!.color.set(profile.fog).lerp(this.deep, night);
    this.environment.haze.copy(this.scene.fog!.color);
    this.hemisphere.intensity = .85 * light;
    this.keyLight.intensity = light * (2.25 + Math.sin(this.elapsed * .17) * .08);
    this.fillLight.intensity = 22 * light;
    this.rimLight.intensity = 13 * light;
    this.scene.environmentIntensity = .55 * (.5 + .5 * this.settings.lighting) * (1 - .78 * night);
    this.renderer.toneMappingExposure = (.8 + this.settings.lighting * .15) * (1 - .32 * night);
    return light;
  }

  setSettings(settings: AquariumSettings): void {
    if (this.disposed) return;
    const previous = this.settings;
    this.settings = cloneSettings(settings);
    if (!this.lineup) {
      for (const species of SPECIES) {
        if (previous.stock[species.id] !== settings.stock[species.id]) {
          this.syncSpecies(species.id, settings.stock[species.id]);
        }
      }
    }
    if (previous.preset !== settings.preset) this.environment.regenerateHabitat(settings);
    if (previous.quality !== settings.quality) {
      this.qualityMode = settings.quality;
      this.goodSamples = 0;
      this.applyQuality(settings.quality === "auto" ? this.actualQuality : settings.quality);
    }
    if (VEGETATION_KINDS.some((kind) => previous.vegetation[kind] !== settings.vegetation[kind])) {
      this.environment.setVegetation(settings.vegetation);
    }
    if (previous.dofQuality !== settings.dofQuality || previous.dofEnabled !== settings.dofEnabled || (previous.dofIntensity === 0) !== (settings.dofIntensity === 0)) {
      this.depthOfField.resize(settings, this.actualQuality);
    }
    if (previous.audioEnabled !== settings.audioEnabled) this.audio.setEnabled(settings.audioEnabled);
    if (previous.volume !== settings.volume) this.audio.setVolume(settings.volume);

  }

  private monitorPerformance(rawDt: number): void {
    this.warmup += rawDt;
    this.statsTime += rawDt;
    this.statsFrames += 1;
    if (this.statsTime < 2.5) return;
    const fps = Math.round(this.statsFrames / this.statsTime);
    this.statsTime = 0;
    this.statsFrames = 0;

    if (this.qualityMode === "auto" && this.warmup > 6) {
      if (fps < 44 && this.actualQuality === "high") {
        this.goodSamples = 0;
        this.applyQuality("balanced");
      } else if (fps < 37 && this.actualQuality === "balanced") {
        this.goodSamples = 0;
        this.applyQuality("eco");
      } else if (fps > 57 && this.actualQuality !== "high") {
        this.goodSamples += 1;
        if (this.goodSamples >= 4) {
          this.applyQuality(this.actualQuality === "eco" ? "balanced" : "high");
          this.goodSamples = 0;
        }
      } else {
        this.goodSamples = 0;
      }
    }
    this.onStats?.({ fps, quality: this.actualQuality, fishCount: this.fish.filter((fish) => !fish.removing).length });
  }

  private poseLineup(): void {
    if (!this.lineup) return;
    const perRow = 4;
    this.fish.forEach((fish, index) => {
      const row = Math.floor(index / perRow);
      const col = index % perRow;
      const count = row === 0 ? perRow : this.fish.length - perRow;
      const x = (col - (count - 1) / 2) * 2.7;
      fish.debugPose(x, row === 0 ? 1.15 : -1.15, 3, this.lineup!.yaw, this.elapsed * 6);
    });
    this.camera.position.set(this.lineup.cx, this.lineup.cy, 3 + this.lineup.distance);
    this.camera.lookAt(this.lineup.cx, this.lineup.cy, 3);
  }

  async exportVideo(file: FileSystemFileHandle, seconds: number, signal: AbortSignal, progress: (value: number) => void, includeAudio = true) {
    if (this.disposed || this.exporting) throw new Error("The aquarium is unavailable.");
    this.stop();
    this.exporting = true;
    const canvas = this.renderer.domElement;
    const start = Date.now();
    try {
      canvas.style.objectFit = "contain";
      this.renderer.setPixelRatio(1);
      this.resize();
      await encodeVideo(file, canvas, seconds, time => {
        if (this.disposed || this.renderer.getContext().isContextLost()) throw new Error("Rendering interrupted.");
        this.draw(1 / VIDEO.frameRate, start + time * 1000);
      }, signal, progress, includeAudio ? this.settings.volume : null);
    } finally {
      this.exporting = false;
      canvas.style.objectFit = "";
      if (!this.disposed) {
        this.applyQuality(this.actualQuality);
        this.lastFrameTime = performance.now();
        this.start();
      }
    }
  }

  private draw(rawDt: number, time?: number) {
    const dt = rawDt * this.settings.animationSpeed;
    this.elapsed += dt;

    const context = this.fishContext;
    const light = this.updateLight(1 - Math.exp(-rawDt * .75), time);
    context.reducedMotion = this.reducedMotion;
    if (this.observer && (this.elapsed - this.glanceStart > 2.6 || !this.settings.curiosity || this.reducedMotion)) {
      this.observer.glance = null;
      this.observer = null;
    }
    context.dt = dt;
    context.realDt = rawDt;
    context.elapsed = this.elapsed;
    if (!this.lineup) this.feeding.update(Math.min(dt, .05), this.fish);
    // Adjacent five-unit bands cover the longest steering range (4.5).
    const bands = this.depthBands;
    for (const list of bands) list.length = 0;
    const band = (f: Fish) => Math.floor((TANK.frontZ - f.position.z) / 5);
    if (!this.lineup) for (const f of this.fish) {
      const k = band(f);
      for (let j = Math.max(0,k-1); j <= k+1; j++) bands[j].push(f);
    }
    for (let i = this.fish.length - 1; i >= 0; i -= 1) {
      const fish = this.fish[i];
      if (!this.lineup) {
        context.fish = bands[band(fish)];
        fish.update(context);
      }
      if (fish.readyToDispose) {
        fish.dispose();
        this.fish.splice(i, 1);
      }
    }

    context.fish = this.fish;
    if (!this.lineup) separateFish(this.fish);
    this.environment.update(this.elapsed, dt, this.settings, this.reducedMotion, light);
    if (!this.exporting) this.audio.update(rawDt);
    this.fillLight.position.x = 6 + Math.sin(this.elapsed * 0.05) * 1.5;
    if (this.lineup) {
      this.poseLineup();
    } else {
      this.shadows.update(this.fish);
      this.glide += (Number(this.settings.cinematic) - this.glide) * (1 - Math.exp(-rawDt * .28));
      const pan = Math.sin(this.elapsed * .038);
      const motion = this.reducedMotion ? 0 : 1;
      this.camera.position.set(
        motion * pan * (.42 + 1.1 * this.glide),
        .05 + motion * Math.sin(this.elapsed * .031) * (.08 + .17 * this.glide),
        this.baseDistance - motion * this.glide * (.65 + .35 * Math.sin(this.elapsed * .045)),
      );
      this.cameraTarget.x = motion * pan * this.glide * .55;
      this.camera.lookAt(this.cameraTarget);
    }
    this.depthOfField.render(this.scene, this.camera, this.settings, this.fish, rawDt);
  }

  private frame = (now: number): void => {
    this.animationFrame = null;
    if (this.disposed || !this.visible || this.exporting) return;
    const rawDt = Math.min((now - this.lastFrameTime) / 1000, 0.08);
    this.lastFrameTime = now;
    this.draw(rawDt);
    this.monitorPerformance(rawDt);
    this.frameCount += 1;
    if (this.maxFrames > 0 && this.frameCount >= this.maxFrames) {
      const info = this.renderer.info;
      console.info(
        "[aquarium] render info",
        JSON.stringify({ calls: info.render.calls, triangles: info.render.triangles, geometries: info.memory.geometries, textures: info.memory.textures, programs: info.programs?.length }),
      );
      return;
    }
    this.start();
  };

  private start(): void {
    if (this.animationFrame !== null || this.exporting || this.disposed || !this.visible) return;
    if (this.lastFrameTime === 0) this.lastFrameTime = performance.now();
    this.animationFrame = requestAnimationFrame(this.frame);
  }

  private stop(): void {
    if (this.animationFrame !== null) cancelAnimationFrame(this.animationFrame);
    this.animationFrame = null;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stop();
    this.resizeObserver.disconnect();
    document.removeEventListener("visibilitychange", this.handleVisibility);
    this.fish.forEach((fish) => fish.dispose());
    this.fish.length = 0;
    disposeFishGeometries();
    disposeFishTextures();
    this.feeding.dispose();
    this.shadows.dispose();
    this.environment.dispose();
    this.depthOfField.dispose();
    this.envTarget.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
