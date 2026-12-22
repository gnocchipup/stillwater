import { presets } from "./presets";
import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { SwimObstacle } from "./Fish";
import { clamp01, fbm3, mulberry32, smoothstep } from "./noise";
import { patchStandard } from "./shaderChunks";
import type { SharedFx } from "./shaderChunks";
import { substrateHeight } from "./terrain";
import type { HabitatLayout } from "./habitatLayout";

/* ------------------------------------------------------------------ */
/* Rocks                                                                */
/* ------------------------------------------------------------------ */

interface RockShape { sx: number; sy: number; sz: number; sharp: number; strata: number; detail: number }

function rockGeometry(seed: number, shape: RockShape): THREE.BufferGeometry {
  const ico = new THREE.IcosahedronGeometry(1, shape.detail);
  ico.deleteAttribute("normal");
  ico.deleteAttribute("uv");
  const geometry = mergeVertices(ico, 1e-3);
  ico.dispose();
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  const flatY = -0.3 * shape.sy;
  for (let i = 0; i < position.count; i += 1) {
    let x = position.getX(i);
    let y = position.getY(i);
    let z = position.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    x /= len; y /= len; z /= len;
    const n1 = fbm3(x * 1.35 + seed, y * 1.35, z * 1.35, 4, seed | 0);
    const ridge = 1 - Math.abs(2 * fbm3(x * 2.6 + 9, y * 2.6 + seed, z * 2.6, 3, (seed | 0) + 5) - 1);
    const fine = fbm3(x * 7 + seed, y * 7, z * 7, 2, (seed | 0) + 9);
    const r =
      0.72 + 0.55 * n1 + 0.14 * ridge * shape.sharp + 0.035 * (fine - 0.5) +
      0.03 * Math.sin((y * 5 + n1 * 3) * Math.PI) * shape.strata;
    x *= r * shape.sx;
    y *= r * shape.sy;
    z *= r * shape.sz;
    if (y < flatY) y = flatY + (y - flatY) * 0.12;
    position.setXYZ(i, x, y, z);
  }
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function rockMaterial(fx: SharedFx, colA: string, colB: string, vein: string, moss: number, seed: number): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0, envMapIntensity: 0.4 });
  patchStandard(material, {
    key: "rock-v2",
    caustics: true,
    uniforms: {
      uTime: fx.uTime, uCaustic: fx.uCaustic, uLighting: fx.uLighting,
      uColA: { value: new THREE.Color(colA) },
      uColB: { value: new THREE.Color(colB) },
      uVeinCol: { value: new THREE.Color(vein) },
      uSeedR: { value: seed },
      uMoss: { value: moss },
    },
    vertexDecl: "varying vec3 vObj;",
    vertexAfterBegin: "vObj = position;",
    fragmentDecl: "varying vec3 vObj; uniform vec3 uColA; uniform vec3 uColB; uniform vec3 uVeinCol; uniform float uSeedR; uniform float uMoss;",
    fragmentColor: /* glsl */ `
      {
        vec3 q = vObj * 2.1 + uSeedR;
        float n1 = fbm3(q);
        float n2 = fbm3(q * 3.7 + 11.0);
        float n3 = vnoise3(q * 11.0);
        vec3 c = mix(uColA, uColB, smoothstep(0.3, 0.7, n1));
        c *= 0.74 + 0.5 * n2;
        c *= 0.9 + 0.2 * n3;
        float vn = abs(fbm3(q * 1.3 + 3.0) - 0.5);
        float vein = 1.0 - smoothstep(0.0, 0.018, vn);
        c = mix(c, uVeinCol, vein * 0.4);
        vec3 wn = inverseTransformDirection(normalize(vNormal), viewMatrix);
        float up = clamp(wn.y, 0.0, 1.0);
        float moss = smoothstep(0.5, 0.9, up) * smoothstep(0.35, 0.65, fbm3(q * 2.0 + 40.0)) * uMoss;
        c = mix(c, vec3(0.035, 0.1, 0.03), moss * 0.7);
        float grime = smoothstep(0.35, 0.0, vWPos.y + 3.6) * 0.25;
        c = mix(c, vec3(0.08, 0.07, 0.04), grime);
        diffuseColor.rgb = c;
      }
    `,
  });
  return material;
}

/* ------------------------------------------------------------------ */
/* Driftwood                                                            */
/* ------------------------------------------------------------------ */

function woodTextures(): { map: THREE.DataTexture; bump: THREE.DataTexture } {
  const size = 256;
  const color = new Uint8Array(size * size * 4);
  const bump = new Uint8Array(size * size);
  const dark: [number, number, number] = [0.14, 0.095, 0.06];
  const mid: [number, number, number] = [0.3, 0.21, 0.13];
  const light: [number, number, number] = [0.52, 0.42, 0.31];
  for (let y = 0; y < size; y += 1) {
    const a = ((y + 0.5) / size) * Math.PI * 2;
    const cx = Math.cos(a);
    const cy = Math.sin(a);
    for (let x = 0; x < size; x += 1) {
      const u = (x + 0.5) / size;
      const n1 = fbm3(cx * 3, cy * 3, u * 1.6, 4, 3);
      const streak = fbm3(cx * 16, cy * 16, u * 2.2, 2, 5);
      const crack = 1 - smoothstep(0, 0.03, Math.abs(fbm3(cx * 5, cy * 5, u * 1.3, 3, 11) - 0.5));
      const weathered = smoothstep(0.58, 0.72, fbm3(cx * 4, cy * 4, u * 2.5, 3, 17));
      const t = smoothstep(0.25, 0.75, n1);
      let r = t < 0.5 ? dark[0] + (mid[0] - dark[0]) * t * 2 : mid[0] + (light[0] - mid[0]) * (t - 0.5) * 2;
      let g = t < 0.5 ? dark[1] + (mid[1] - dark[1]) * t * 2 : mid[1] + (light[1] - mid[1]) * (t - 0.5) * 2;
      let b = t < 0.5 ? dark[2] + (mid[2] - dark[2]) * t * 2 : mid[2] + (light[2] - mid[2]) * (t - 0.5) * 2;
      const s = 0.78 + 0.45 * streak;
      r *= s; g *= s; b *= s;
      r += (0.46 - r) * weathered * 0.4; g += (0.43 - g) * weathered * 0.4; b += (0.38 - b) * weathered * 0.4;
      r *= 1 - crack * 0.65; g *= 1 - crack * 0.65; b *= 1 - crack * 0.65;
      const i = y * size + x;
      color[i * 4] = Math.round(clamp01(r) * 255);
      color[i * 4 + 1] = Math.round(clamp01(g) * 255);
      color[i * 4 + 2] = Math.round(clamp01(b) * 255);
      color[i * 4 + 3] = 255;
      bump[i] = Math.round(clamp01(0.55 * streak + 0.45 * (1 - crack) - 0.1) * 255);
    }
  }
  const map = new THREE.DataTexture(color, size, size, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  const bumpTex = new THREE.DataTexture(bump, size, size, THREE.RedFormat);
  for (const t of [map, bumpTex]) {
    t.wrapS = THREE.MirroredRepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.needsUpdate = true;
  }
  return { map, bump: bumpTex };
}

function branchGeometry(points: THREE.Vector3[], radii: number[], seed: number, flare: number): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points, false, "catmullrom", 0.5);
  const segs = 40;
  const sides = 14;
  const frames = curve.computeFrenetFrames(segs, false);
  const length = curve.getLength();
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const radiusAt = (t: number): number => {
    const f = t * (radii.length - 1);
    const i = Math.min(radii.length - 2, Math.floor(f));
    return radii[i] + (radii[i + 1] - radii[i]) * (f - i);
  };
  for (let i = 0; i <= segs; i += 1) {
    const t = i / segs;
    const p = curve.getPointAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    let r = radiusAt(t) * (1 + 0.34 * (fbm3(t * 5 + seed, 0.3, 0.7, 3, seed | 0) - 0.5));
    if (flare > 0 && t < 0.2) r *= 1 + flare * (1 - t / 0.2) ** 2;
    if (t > 0.94) r *= 0.55 + 0.45 * ((1 - t) / 0.06);
    for (let j = 0; j <= sides; j += 1) {
      const a = (j / sides) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const rr =
        r *
        (1 +
          0.42 * (fbm3(ca * 1.2 + seed, sa * 1.2, t * 6, 3, (seed | 0) + 3) - 0.5) +
          0.07 * Math.sin(a * 3 + t * 7 + seed));
      const x = ca * rr;
      const y = sa * rr * 0.88;
      positions.push(p.x + N.x * x + B.x * y, p.y + N.y * x + B.y * y, p.z + N.z * x + B.z * y);
      uvs.push((t * length) / 1.4, j / sides);
    }
  }
  for (let i = 0; i < segs; i += 1) {
    for (let j = 0; j < sides; j += 1) {
      const a = i * (sides + 1) + j;
      const b = a + sides + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/* ------------------------------------------------------------------ */
/* Layout                                                               */
/* ------------------------------------------------------------------ */

export interface HardscapeResult {
  obstacles: SwimObstacle[];
  /** Points on the driftwood where epiphytic plants (anubias) can be attached. */
  anchors: THREE.Vector3[];
  /** Soft contact-shadow occluders for the sand: (x, z, radius, strength). */
  occluders: THREE.Vector4[];
}

export function buildHardscape(group: THREE.Group, fx: SharedFx, layout: HabitatLayout, fishPositions: readonly THREE.Vector3[] = []): HardscapeResult {
  const obstacles: SwimObstacle[] = [];
  const anchors: THREE.Vector3[] = [];
  const occluders: THREE.Vector4[] = [];
  const rnd = mulberry32(layout.seed ^ 0x584721);
  const clearOfFish = (x: number, z: number, radius: number, height: number): boolean => {
    const floor = substrateHeight(x, z);
    return fishPositions.every((fish) =>
      fish.y > floor + height + 0.55 || fish.y < floor - 0.5 || Math.hypot(fish.x - x, fish.z - z) > radius + 0.55,
    );
  };

  // Rocks ----------------------------------------------------------------
  const geos = [
    rockGeometry(1.7, { sx: 1.0, sy: 0.9, sz: 1.0, sharp: 1.0, strata: 1.0, detail: 10 }),
    rockGeometry(4.3, { sx: 1.15, sy: 0.7, sz: 0.95, sharp: 0.7, strata: 0.6, detail: 8 }),
    rockGeometry(8.1, { sx: 0.95, sy: 1.1, sz: 0.9, sharp: 1.3, strata: 1.4, detail: 10 }),
    rockGeometry(12.9, { sx: 1.25, sy: 0.55, sz: 1.0, sharp: 0.5, strata: 0.3, detail: 8 }),
    rockGeometry(17.4, { sx: 0.9, sy: 0.85, sz: 1.1, sharp: 1.1, strata: 0.9, detail: 8 }),
  ];
  const mats = [
    rockMaterial(fx, "#3b3f3d", "#575a52", "#8d9089", 0.5, 2.0),
    rockMaterial(fx, "#4a5558", "#707c7b", "#dcdfd8", 0.3, 7.0),
    rockMaterial(fx, "#4d4a3a", "#6d6650", "#b3a88c", 0.6, 13.0),
  ];
  const rocks: Array<[number, number, number, number, number, number, number]> = [
    [0, 0, -7.0, -2.2, 1.5, 1.0, 1.2], [1, 1, -5.9, -2.9, 0.9, 0.65, 0.85],
    [2, 2, 6.6, -2.0, 1.7, 1.15, 1.3], [3, 0, 7.7, -0.7, 0.85, 0.6, 0.8],
    [4, 1, 4.4, -2.9, 0.95, 0.6, 0.8], [1, 2, -7.9, 1.4, 0.8, 0.55, 0.7],
    [3, 0, 2.3, -3.1, 0.7, 0.5, 0.65], [2, 1, -0.9, -3.4, 0.62, 0.42, 0.55],
    [0, 2, 7.3, 2.3, 0.7, 0.46, 0.62], [4, 2, -2.8, 1.9, 0.5, 0.3, 0.45],
    [3, 1, 3.4, 1.6, 0.42, 0.26, 0.4],
    // Low stones carry the rear outcrop diagonally toward the front glass.
    [2, 1, 5.55, -0.85, 1.04, 0.85, 0.85], [1, 0, 4.85, 0.05, 0.75, 0.53, 0.64],
    [4, 1, 4.25, 0.85, 0.54, 0.33, 0.48], [3, 0, -4.85, 1.6, 0.68, 0.33, 0.5],
  ];
  for (const [index, rock] of rocks.entries()) {
    const [x, z] = layout.mapPoint(rock[2], rock[3]);
    const scale = (0.82 + rnd() * 0.36) * presets[layout.preset].rock;
    rock[4] *= scale;
    rock[5] *= scale;
    rock[6] *= scale;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const spread = 0.5 + attempt * 0.2;
      rock[2] = Math.max(-8.55, Math.min(8.55, x + (rnd() - 0.5) * spread));
      rock[3] = Math.max(-3.7, Math.min(3.7, z + (rnd() - 0.5) * spread));
      if (clearOfFish(rock[2], rock[3], Math.max(rock[4], rock[6]) * 0.7, rock[5])) break;
    }
    rock[0] = index < geos.length ? index : Math.floor(rnd() * geos.length);
    rock[1] = index < mats.length ? index : Math.floor(rnd() * mats.length);
  }
  const placeRock = (gi: number, mi: number, x: number, z: number, sx: number, sy: number, sz: number, dy = -0.055, roty = rnd() * 6.28): THREE.Mesh => {
    const mesh = new THREE.Mesh(geos[gi], mats[mi]);
    mesh.position.set(x, substrateHeight(x, z) + sy * 0.15 + dy, z);
    mesh.scale.set(sx, sy, sz);
    mesh.rotation.set((rnd() - 0.5) * 0.18, roty, (rnd() - 0.5) * 0.18);
    group.add(mesh);
    return mesh;
  };
  for (const [gi, mi, x, z, sx, sy, sz] of rocks) {
    const mesh = placeRock(gi, mi, x, z, sx, sy, sz);
    const radius = Math.max(sx, sz);
    if (sy > 0.4) obstacles.push({ position: mesh.position.clone(), radius: radius * 0.75 });
    occluders.push(new THREE.Vector4(x, z, radius * 1.15, 0.6));
  }

  // Some compositions include a sheltered cave; others leave the back open.
  const [caveX, caveZ] = layout.mapPoint(-2.5, -3.0);
  if (layout.showCave && clearOfFish(caveX, caveZ, 1.35, 1.7)) {
    // Keep the span fixed even when the layout stretches or mirrors the bank.
    // Seat the slab just inside both stone tops on sloping ground.
    const span = 1.8;
    const left = placeRock(2, 1, caveX - span / 2, caveZ, 0.62, 0.95, 0.6);
    const right = placeRock(4, 1, caveX + span / 2, caveZ, 0.6, 1.18, 0.58);
    const leftTop = new THREE.Box3().setFromObject(left, true).max.y;
    const rightTop = new THREE.Box3().setFromObject(right, true).max.y;
    const lintel = placeRock(3, 1, caveX, caveZ, 1.35, 0.58, 0.78, 0, 0.1);
    lintel.position.y = (leftTop + rightTop) / 2 - 0.04;
    lintel.rotation.set(0, 0, Math.atan2(rightTop - leftTop, span));
    obstacles.push({ position: new THREE.Vector3(caveX, substrateHeight(caveX, caveZ) + 0.9, caveZ), radius: 1.2 });
    occluders.push(new THREE.Vector4(caveX, caveZ, 1.9, 0.5));
  }

  // Weathered clay pot lying on its side, half buried.
  const [potX, potZ] = layout.mapPoint(4.7, -2.4);
  if (layout.showPot && clearOfFish(potX, potZ, 0.8, 1.0)) {
  const potProfile = [
    new THREE.Vector2(0.4, 0), new THREE.Vector2(0.58, 0.1), new THREE.Vector2(0.74, 0.55), new THREE.Vector2(0.78, 1.0),
    new THREE.Vector2(0.84, 1.1), new THREE.Vector2(0.84, 1.18), new THREE.Vector2(0.72, 1.2), new THREE.Vector2(0.68, 1.1),
    new THREE.Vector2(0.64, 0.9), new THREE.Vector2(0.5, 0.2),
  ];
  const potGeometry = new THREE.LatheGeometry(potProfile, 28);
  const potPos = potGeometry.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < potPos.count; i += 1) {
    const x = potPos.getX(i);
    const y = potPos.getY(i);
    const z = potPos.getZ(i);
    const w = 1 + 0.05 * (fbm3(x * 2 + 3, y * 2, z * 2, 3, 4) - 0.5);
    potPos.setXYZ(i, x * w, y, z * w);
  }
  potGeometry.computeVertexNormals();
  const potMaterial = rockMaterial(fx, "#5e3626", "#7a4c36", "#b8957a", 0.9, 21.0);
  potMaterial.side = THREE.DoubleSide;
  const pot = new THREE.Mesh(potGeometry, potMaterial);
  pot.position.set(potX, substrateHeight(potX, potZ) + 0.32, potZ);
  pot.rotation.set(0.15, 0.5, -1.2);
  pot.scale.setScalar(0.78);
  group.add(pot);
  obstacles.push({ position: pot.position.clone(), radius: 0.75 });
  occluders.push(new THREE.Vector4(potX, potZ, 1.1, 0.5));
  }

  // Driftwood ------------------------------------------------------------
  if (!presets[layout.preset].marine) {
  const wood = woodTextures();
  const woodMaterial = new THREE.MeshStandardMaterial({
    map: wood.map, bumpMap: wood.bump, bumpScale: 2.2, roughness: 0.93, metalness: 0,
    side: THREE.DoubleSide, envMapIntensity: 0.3,
  });
  patchStandard(woodMaterial, {
    key: "wood-v2", caustics: true,
    uniforms: { uTime: fx.uTime, uCaustic: fx.uCaustic, uLighting: fx.uLighting },
  });
  const pt = (x: number, z: number, dy: number): THREE.Vector3 => {
    const [mappedX, mappedZ] = layout.mapPoint(x, z);
    return new THREE.Vector3(mappedX, substrateHeight(mappedX, mappedZ) + dy * presets[layout.preset].wood, mappedZ);
  };
  const branches: Array<{ pts: THREE.Vector3[]; radii: number[]; flare: number; anchors: number[] }> = [
    { pts: [pt(-5.6, -0.9, -0.15), pt(-5.2, -1.0, 0.75), pt(-4.7, -1.25, 1.65), pt(-4.4, -1.4, 2.5), pt(-4.0, -1.55, 3.3)], radii: [0.36, 0.27, 0.2, 0.15, 0.09], flare: 0.7, anchors: [0.22, 0.45] },
    { pts: [pt(-4.7, -1.25, 1.65), pt(-3.9, -1.3, 2.1), pt(-3.2, -1.45, 2.8), pt(-2.7, -1.6, 3.2)], radii: [0.15, 0.11, 0.075, 0.04], flare: 0, anchors: [0.55] },
    { pts: [pt(-5.2, -1.0, 0.75), pt(-5.9, -0.9, 1.3), pt(-6.4, -0.8, 2.2), pt(-6.7, -0.85, 2.9)], radii: [0.14, 0.1, 0.07, 0.04], flare: 0, anchors: [] },
    { pts: [pt(-5.5, -0.8, 0.05), pt(-4.6, -0.2, 0.1), pt(-3.7, 0.3, 0.12), pt(-3.0, 0.45, 0.1)], radii: [0.2, 0.17, 0.14, 0.09], flare: 0.4, anchors: [0.5, 0.8] },
    { pts: [pt(-4.4, -1.4, 2.5), pt(-4.9, -1.4, 3.2), pt(-5.3, -1.3, 3.8)], radii: [0.07, 0.045, 0.02], flare: 0, anchors: [] },
  ];
  // Exposed roots split from the trunk and sink back into the sand.
  branches.push(
    { pts: [pt(-5.2, -1, 0.75), pt(-5.65, -0.22, 0.43), pt(-5.3, 0.55, 0.29), pt(-4.65, 1.35, 0.13), pt(-4.05, 2.05, -0.06)], radii: [0.23, 0.19, 0.13, 0.08, 0.025], flare: 0.15, anchors: [0.36] },
    { pts: [pt(-5.3, 0.55, 0.29), pt(-5.75, 1.1, 0.18), pt(-6.3, 1.7, -0.07)], radii: [0.1, 0.06, 0.02], flare: 0, anchors: [] },
  );
  obstacles.push({ position: pt(-5.35, 0.5, 0.25), radius: 0.48 });
  branches.forEach((branch, index) => {
    const geometry = branchGeometry(branch.pts, branch.radii, 3 + index * 5.7, branch.flare);
    const mesh = new THREE.Mesh(geometry, woodMaterial);
    group.add(mesh);
    const curve = new THREE.CatmullRomCurve3(branch.pts, false, "catmullrom", 0.5);
    for (let step = 0; step <= 10; step++) {
      const p = curve.getPointAt(step / 10);
      if (p.y < substrateHeight(p.x, p.z) + 0.5) {
        occluders.push(new THREE.Vector4(p.x, p.z, 0.32, 0.26));
      }
    }
    for (const t of branch.anchors) {
      const p = curve.getPointAt(t);
      anchors.push(new THREE.Vector3(p.x + 0.04, p.y + 0.08, p.z + 0.12));
    }
  });
  obstacles.push({ position: pt(-4.7, -1.25, 1.5), radius: 0.8 });
  obstacles.push({ position: pt(-3.6, -1.5, 2.6), radius: 0.7 });
  obstacles.push({ position: pt(-4.2, 0.1, 0.3), radius: 0.7 });
  const root = pt(-5.3, -0.9, 0);
  const fallen = pt(-4.2, 0.1, 0);
  occluders.push(new THREE.Vector4(root.x, root.z, 1.1, 0.55));
  occluders.push(new THREE.Vector4(fallen.x, fallen.z, 1.6, 0.4));

  }

  // Pebbles --------------------------------------------------------------
  const pebbleCount = 520;
  const pebbleMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0, envMapIntensity: 0.4 });
  patchStandard(pebbleMaterial, {
    key: "pebble-v2", caustics: true,
    uniforms: { uTime: fx.uTime, uCaustic: fx.uCaustic, uLighting: fx.uLighting },
  });
  const pebbles = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), pebbleMaterial, pebbleCount);
  const dummy = new THREE.Object3D();
  const palette = ["#8c8570", "#b8ae8c", "#6b6a58", "#c7bfa2", "#7d7a66", "#d9d3bd", "#4d4c40", "#a39877"];
  const color = new THREE.Color();
  for (let i = 0; i < pebbleCount; i += 1) {
    let x: number;
    let z: number;
    if (rnd() < 0.5) {
      const rock = rocks[Math.floor(rnd() * rocks.length)];
      const a = rnd() * Math.PI * 2;
      const r = Math.max(rock[4], rock[6]) * (0.9 + rnd() * 1.1);
      x = rock[2] + Math.cos(a) * r;
      z = rock[3] + Math.sin(a) * r;
    } else {
      x = (rnd() - 0.5) * 17.6;
      z = (rnd() - 0.5) * 7.6;
    }
    x = Math.max(-8.8, Math.min(8.8, x));
    z = Math.max(-3.9, Math.min(3.9, z));
    const size = (0.03 + Math.pow(rnd(), 2.2) * 0.1) * (rnd() < 0.03 ? 1.6 : 1);
    if (size > 0.065) occluders.push(new THREE.Vector4(x, z, size * 1.3, 0.48));
    dummy.position.set(x, substrateHeight(x, z) + size * 0.2, z);
    dummy.rotation.set(rnd() * 6.28, rnd() * 6.28, rnd() * 6.28);
    dummy.scale.set(size * (0.9 + rnd() * 0.7), size * (0.5 + rnd() * 0.35), size * (0.8 + rnd() * 0.3));
    dummy.updateMatrix();
    pebbles.setMatrixAt(i, dummy.matrix);
    color.set(palette[Math.floor(rnd() * palette.length)]).offsetHSL(0, 0, (rnd() - 0.5) * 0.1);
    pebbles.setColorAt(i, color);
  }
  pebbles.instanceMatrix.needsUpdate = true;
  if (pebbles.instanceColor) pebbles.instanceColor.needsUpdate = true;
  pebbles.frustumCulled = false;
  group.add(pebbles);

  return { obstacles, anchors, occluders };
}
