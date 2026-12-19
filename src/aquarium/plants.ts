import * as THREE from "three";
import type { SwimObstacle } from "./Fish";
import { mulberry32 } from "./noise";
import { patchStandard } from "./shaderChunks";
import type { SharedFx } from "./shaderChunks";
import { substrateHeight } from "./terrain";
import type { HabitatLayout } from "./habitatLayout";
import type { VegetationKind } from "./types";

type RGB = readonly [number, number, number];
const hex = (h: string): RGB => [
  parseInt(h.slice(1, 3), 16) / 255,
  parseInt(h.slice(3, 5), 16) / 255,
  parseInt(h.slice(5, 7), 16) / 255,
];
const mix3 = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** sRGB→linear approximation for vertex colours (three expects linear vertex colours). */
const lin = (c: RGB): RGB => [c[0] ** 2.2, c[1] ** 2.2, c[2] ** 2.2];

/**
 * Plant groups exposed in the habitat panel, in the order the sliders read.
 * Every clump built below is tagged with one of these kinds so a slider can thin or
 * clear a whole group without regrowing the aquascape. Each slider is 0-100% of what the
 * planted passes can grow, and the tank opens at half that.
 */
export const VEGETATION_GROUPS: ReadonlyArray<{ kind: VegetationKind; label: string; detail: string }> = [
  { kind: "vallisneria", label: "Vallisneria ribbons", detail: "Tall, twisting background blades" },
  { kind: "carpet", label: "Carpet grass", detail: "Low runners and foreground hairgrass" },
  { kind: "rosettes", label: "Sword & crypt rosettes", detail: "Broad, wavy leaves on short stems" },
  { kind: "stems", label: "Stem plants", detail: "Fine whorled stems and feathery tops" },
  { kind: "ferns", label: "Ferns", detail: "Delicate pinnate fronds on the banks" },
  { kind: "anubias", label: "Anubias", detail: "Glossy heart-shaped leaves on the wood" },
];

/**
 * The planting composition runs this many times per habitat. Every group's storage is sized for
 * all passes, and the density sliders open at 1 / VEGETATION_PASSES so a single pass — the
 * classic Stillwater planting — is what you see at start, with room to double up.
 */
const VEGETATION_PASSES = 2;

class GeoBuilder {
  private readonly pos: number[] = [];
  private readonly col: number[] = [];
  private readonly uv: number[] = [];
  private readonly phases: number[] = [];
  private readonly idx: number[] = [];
  private phase = 0;

  setPhase(phase: number): void { this.phase = phase; }

  v(x: number, y: number, z: number, u: number, v: number, c: RGB, k = 1): number {
    const l = lin(c);
    this.pos.push(x, y, z);
    this.uv.push(u, v);
    this.col.push(l[0] * k, l[1] * k, l[2] * k);
    this.phases.push(this.phase);
    return this.pos.length / 3 - 1;
  }
  tri(a: number, b: number, c: number): void { this.idx.push(a, b, c); }
  quad(a: number, b: number, c: number, d: number): void { this.idx.push(a, b, c, a, c, d); }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("aLeafPhase", new THREE.Float32BufferAttribute(this.phases, 1));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

/* ------------------------------------------------------------------ */
/* Geometry                                                             */
/* ------------------------------------------------------------------ */

interface GrassOptions { width: number; bend: number; base: RGB; tip: RGB; radius: number; minH?: number }

/** A clump of tapered, twisting ribbon blades (vallisneria / meadow / carpet grass). Unit height. */
function grassClump(seed: number, blades: number, o: GrassOptions): THREE.BufferGeometry {
  const rnd = mulberry32(seed);
  const b = new GeoBuilder();
  const segs = 9;
  const minH = o.minH ?? 0.55;
  for (let k = 0; k < blades; k += 1) {
    b.setPhase(rnd() * Math.PI * 2);
    const ang = rnd() * Math.PI * 2;
    const rad = Math.sqrt(rnd()) * o.radius;
    const ox = Math.cos(ang) * rad;
    const oz = Math.sin(ang) * rad;
    const h = minH + rnd() * (1 - minH);
    const w = o.width * (0.7 + rnd() * 0.6);
    const dir = rnd() * Math.PI * 2;
    const lean = (0.05 + rnd() * 0.3) * o.bend;
    const face = rnd() * Math.PI;
    const twist = (rnd() - 0.5) * 2.2;
    const tint = 0.82 + rnd() * 0.36;
    const meander = 0.01 + rnd() * 0.03;
    const phase = rnd() * 6;
    let prevL = -1;
    let prevR = -1;
    for (let i = 0; i <= segs; i += 1) {
      const t = i / segs;
      const off = lean * t * t;
      const cx = ox + Math.cos(dir) * off + Math.sin(t * 5 + phase) * meander * t;
      const cz = oz + Math.sin(dir) * off + Math.cos(t * 4 + phase) * meander * t;
      const wid = w * (1 - Math.pow(t, 2.6) * 0.93);
      const f = face + twist * t;
      const dx = Math.cos(f) * wid;
      const dz = Math.sin(f) * wid;
      const col = mix3(o.base, o.tip, Math.pow(t, 0.8));
      const l = b.v(cx - dx, h * t, cz - dz, 0, t, col, tint);
      const r = b.v(cx + dx, h * t, cz + dz, 1, t, col, tint);
      if (prevL >= 0) b.quad(prevL, prevR, r, l);
      prevL = l;
      prevR = r;
    }
  }
  return b.build();
}

/** Amazon-sword style rosette: arching lanceolate leaves with a folded midrib and wavy margins. */
function swordRosette(seed: number, leaves: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed);
  const b = new GeoBuilder();
  const rows = 14;
  const cols = 4;
  const petiole = hex("#1e4a1a");
  const bladeBase = hex("#1f5a22");
  const bladeTip = hex("#58a438");
  for (let k = 0; k < leaves; k += 1) {
    b.setPhase(rnd() * Math.PI * 2);
    const ang = (k / leaves) * Math.PI * 2 + rnd() * 0.7;
    const len = 0.7 + rnd() * 0.3;
    const reach = 0.28 + rnd() * 0.42;
    const maxW = 0.07 + rnd() * 0.035;
    const droop = 0.1 + rnd() * 0.25;
    const dx = Math.cos(ang);
    const dz = Math.sin(ang);
    const sx = -dz;
    const sz = dx;
    const grid: number[][] = [];
    for (let i = 0; i <= rows; i += 1) {
      const t = i / rows;
      const r = reach * Math.pow(t, 1.55) + 0.02;
      const y = len * t * (2 - t) * 0.92 - droop * Math.pow(t, 3);
      const bladeT = Math.min(1, Math.max(0, (t - 0.2) / 0.8));
      const width = t < 0.2 ? 0.012 : maxW * Math.pow(Math.sin(Math.PI * Math.pow(bladeT, 0.8)), 0.75) + 0.008;
      const base = t < 0.2 ? petiole : mix3(bladeBase, bladeTip, bladeT);
      const row: number[] = [];
      for (let c = 0; c <= cols; c += 1) {
        const u = (c / cols) * 2 - 1;
        const fold = Math.abs(u) * width * 0.4;
        const wave = Math.sin(t * 24 + k * 2.3) * 0.012 * Math.abs(u) * width * 10;
        const shade = 1 + 0.18 * (1 - Math.abs(u));
        row.push(
          b.v(
            r * dx + sx * u * width,
            y + fold + wave,
            r * dz + sz * u * width,
            c / cols,
            t,
            base,
            shade,
          ),
        );
      }
      grid.push(row);
    }
    for (let i = 0; i < rows; i += 1) {
      for (let c = 0; c < cols; c += 1) b.quad(grid[i][c], grid[i][c + 1], grid[i + 1][c + 1], grid[i + 1][c]);
    }
  }
  return b.build();
}

interface BunchOptions {
  stems: number;
  whorls: number;
  leafLen: number;
  leafWid: number;
  style: "blade" | "feather";
  seed: number;
  base: RGB;
  tip: RGB;
}

/** Stem plant: thin stems with decussate whorls of small leaves (rotala / hygrophila / cabomba). Unit height. */
function stemBunch(o: BunchOptions): THREE.BufferGeometry {
  const rnd = mulberry32(o.seed);
  const b = new GeoBuilder();
  const stemColor = hex("#5a6a3a");
  for (let s = 0; s < o.stems; s += 1) {
    const stemPhase = rnd() * Math.PI * 2;
    const sa = rnd() * Math.PI * 2;
    const sr = Math.sqrt(rnd()) * 0.1;
    const bx = Math.cos(sa) * sr;
    const bz = Math.sin(sa) * sr;
    const lean = 0.04 + rnd() * 0.22;
    const dir = sa + (rnd() - 0.5) * 0.8;
    const hs = 0.78 + rnd() * 0.22;
    const nodePhase = rnd() * Math.PI;
    let prevL = -1;
    let prevR = -1;
    for (let w = 0; w <= o.whorls; w += 1) {
      b.setPhase(stemPhase);
      const t = w / o.whorls;
      const px = bx + Math.cos(dir) * lean * t * t + Math.sin(t * 4 + s) * 0.012;
      const pz = bz + Math.sin(dir) * lean * t * t + Math.cos(t * 3 + s) * 0.012;
      const py = hs * t;
      const sl = b.v(px - 0.006, py, pz, 0, t, stemColor, 0.8);
      const sr2 = b.v(px + 0.006, py, pz, 1, t, stemColor, 0.8);
      if (prevL >= 0) b.quad(prevL, prevR, sr2, sl);
      prevL = sl;
      prevR = sr2;
      if (w === 0) continue;

      const scale = 1.05 - 0.5 * t;
      const colour = mix3(o.base, o.tip, 0.25 + 0.75 * t);
      const base = (0.62 + 0.38 * t) * (0.9 + rnd() * 0.2);
      for (let pair = 0; pair < 2; pair += 1) {
        b.setPhase(stemPhase + pair * 1.7 + w * 0.17);
        const a = nodePhase + w * (Math.PI / 2) + pair * Math.PI + (rnd() - 0.5) * 0.3;
        const dx = Math.cos(a);
        const dz = Math.sin(a);
        const el = 0.5 + rnd() * 0.35;
        const len = o.leafLen * scale * (0.85 + rnd() * 0.3);
        const vx = dx * Math.cos(el) * len;
        const vz = dz * Math.cos(el) * len;
        const vy = Math.sin(el) * len * 0.8 - len * 0.18;
        if (o.style === "blade") {
          const wid = o.leafWid * scale;
          const rows: number[][] = [];
          for (let seg = 0; seg <= 4; seg += 1) {
            const t = seg / 4;
            const width = Math.pow(Math.sin(Math.PI * t), 0.8) * wid + 0.001;
            const row: number[] = [];
            for (let side = -1; side <= 1; side += 1) {
              row.push(b.v(px + vx * t - dz * width * side, py + vy * t + (1 - Math.abs(side)) * width * 0.14,
                pz + vz * t + dx * width * side, (side + 1) / 2, t, colour, base * (0.85 + 0.2 * t)));
            }
            rows.push(row);
          }
          for (let seg = 0; seg < 4; seg += 1) {
            for (let side = 0; side < 2; side += 1) b.quad(rows[seg][side], rows[seg][side + 1], rows[seg + 1][side + 1], rows[seg + 1][side]);
          }
        } else {
          for (let n = -2; n <= 2; n += 1) {
            const rot = n * 0.3;
            const cr = Math.cos(rot);
            const sr3 = Math.sin(rot);
            const tx = px + (vx * cr - vz * sr3) * (1 - Math.abs(n) * 0.08);
            const tz = pz + (vx * sr3 + vz * cr) * (1 - Math.abs(n) * 0.08);
            const ty = py + vy + Math.abs(n) * 0.006;
            const w0 = 0.004;
            const a0 = b.v(px - w0, py, pz, 0, 0, colour, base * 0.8);
            const a1 = b.v(px + w0, py, pz, 1, 0, colour, base * 0.8);
            const a2 = b.v(tx, ty, tz, 0.5, 1, colour, base * 1.1);
            b.tri(a0, a1, a2);
          }
        }
      }
    }
  }
  return b.build();
}

/** Anubias: dark, glossy, heart-shaped leaves on petioles. Unit scale. */
function anubiasPlant(seed: number, leaves: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed);
  const b = new GeoBuilder();
  const rows = 9;
  const cols = 6;
  const stalk = hex("#2c4a22");
  const c0 = hex("#28582d");
  const c1 = hex("#488a42");
  for (let k = 0; k < leaves; k += 1) {
    b.setPhase(rnd() * Math.PI * 2);
    const ang = (k / leaves) * Math.PI * 2 + rnd() * 0.8;
    const dx = Math.cos(ang);
    const dz = Math.sin(ang);
    const sx = -dz;
    const sz = dx;
    const reach = 0.2 + rnd() * 0.35;
    const rise = 0.28 + rnd() * 0.3;
    const bl = 0.42 + rnd() * 0.16;
    const hw = 0.22 + rnd() * 0.08;
    const el = 0.15 + rnd() * 0.35;
    // petiole
    const tipX = dx * reach;
    const tipZ = dz * reach;
    const tipY = rise;
    const steps = 5;
    let pl = -1;
    let pr = -1;
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const x = tipX * t * t;
      const z = tipZ * t * t;
      const y = tipY * t;
      const l = b.v(x - sx * 0.01, y, z - sz * 0.01, 0, 0, stalk, 0.9);
      const r = b.v(x + sx * 0.01, y, z + sz * 0.01, 1, 0, stalk, 0.9);
      if (pl >= 0) b.quad(pl, pr, r, l);
      pl = l;
      pr = r;
    }
    // blade
    const ax = dx * Math.cos(el);
    const az = dz * Math.cos(el);
    const ay = Math.sin(el);
    const grid: number[][] = [];
    for (let i = 0; i <= rows; i += 1) {
      const t = i / rows;
      const a = bl * t;
      const shape = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.7)), 0.7);
      const notch = t < 0.18 ? 0.55 + 0.45 * (t / 0.18) : 1;
      const wh = hw * shape * notch + 0.004;
      const row: number[] = [];
      for (let c = 0; c <= cols; c += 1) {
        const u = (c / cols) * 2 - 1;
        const fold = Math.abs(u) * wh * 0.28;
        const wave = Math.sin(t * 14 + k) * 0.01 * Math.abs(u);
        row.push(
          b.v(
            tipX + ax * a + sx * u * wh,
            tipY + ay * a + fold + wave - t * t * 0.07,
            tipZ + az * a + sz * u * wh,
            c / cols,
            t,
            mix3(c0, c1, t * 0.8),
            1 + 0.2 * (1 - Math.abs(u)),
          ),
        );
      }
      grid.push(row);
    }
    for (let i = 0; i < rows; i += 1) {
      for (let c = 0; c < cols; c += 1) b.quad(grid[i][c], grid[i][c + 1], grid[i + 1][c + 1], grid[i + 1][c]);
    }
  }
  return b.build();
}

/** Wavy, tapered cryptocoryne leaves add a softer broad-leaf silhouette. */
function cryptRosette(seed: number, leaves: number, copper: boolean): THREE.BufferGeometry {
  const rnd = mulberry32(seed);
  const b = new GeoBuilder();
  const base = hex(copper ? "#493d29" : "#254626");
  const tip = hex(copper ? "#986b4a" : "#71954a");
  for (let k = 0; k < leaves; k += 1) {
    b.setPhase(rnd() * Math.PI * 2);
    const angle = k * 2.399 + rnd() * 0.5;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const height = 0.7 + rnd() * 0.3;
    const reach = 0.22 + rnd() * 0.4;
    const width = 0.1 + rnd() * 0.075;
    const rows: number[][] = [];
    for (let i = 0; i <= 12; i += 1) {
      const t = i / 12;
      const blade = Math.max(0, (t - 0.14) / 0.86);
      const w = 0.005 + width * Math.pow(Math.sin(Math.PI * blade), 0.85);
      const row: number[] = [];
      for (let c = 0; c <= 4; c += 1) {
        const u = c / 2 - 1;
        const edge = Math.abs(u);
        const ripple = Math.sin(t * 22 + k * 1.7) * w * 0.28 * edge;
        row.push(b.v(dx * reach * t * t - dz * u * w,
          height * t - 0.13 * t * t + ripple + w * edge * 0.25,
          dz * reach * t * t + dx * u * w, c / 4, t, mix3(base, tip, t * 0.8), 0.85 + rnd() * 0.12));
      }
      rows.push(row);
    }
    for (let i = 0; i < 12; i += 1) for (let c = 0; c < 4; c += 1) b.quad(rows[i][c], rows[i][c + 1], rows[i + 1][c + 1], rows[i + 1][c]);
  }
  return b.build();
}

/** A delicate pinnate fern with individual curved leaflets on each frond. */
function fernPlant(seed: number, fronds: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed);
  const b = new GeoBuilder();
  const dark = hex("#315632");
  const light = hex("#75a658");
  for (let k = 0; k < fronds; k += 1) {
    b.setPhase(rnd() * Math.PI * 2);
    const angle = k * 2.399 + rnd() * 0.5;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const height = 0.7 + rnd() * 0.3;
    const reach = 0.2 + rnd() * 0.28;
    let previous: [number, number] | null = null;
    for (let i = 0; i <= 10; i += 1) {
      const t = i / 10;
      const x = dx * reach * t * t;
      const z = dz * reach * t * t;
      const y = height * t - t * t * 0.1;
      const l = b.v(x - dz * 0.006, y, z + dx * 0.006, 0, t, dark);
      const r = b.v(x + dz * 0.006, y, z - dx * 0.006, 1, t, dark);
      if (previous) b.quad(previous[0], previous[1], r, l);
      previous = [l, r];
      if (i < 2 || i > 9) continue;
      const length = (0.17 + 0.09 * Math.sin(Math.PI * t)) * (1 - t * 0.5);
      for (const side of [-1, 1]) {
        const rows: number[][] = [];
        for (let j = 0; j <= 4; j += 1) {
          const s = j / 4;
          const w = 0.002 + 0.046 * Math.sin(Math.PI * s) * (1 - t * 0.5);
          const row: number[] = [];
          for (let a = -1; a <= 1; a += 1) {
            row.push(b.v(x - dz * side * length * s + dx * w * a,
              y + s * 0.045 + (1 - Math.abs(a)) * 0.005,
              z + dx * side * length * s + dz * w * a,
              (a + 1) / 2, s, mix3(dark, light, 0.4 + t * 0.35), 0.9));
          }
          rows.push(row);
        }
        for (let j = 0; j < 4; j += 1) for (let a = 0; a < 2; a += 1) b.quad(rows[j][a], rows[j][a + 1], rows[j + 1][a + 1], rows[j + 1][a]);
      }
    }
  }
  return b.build();
}

/* ------------------------------------------------------------------ */
/* Materials                                                            */
/* ------------------------------------------------------------------ */

function plantMaterial(fx: SharedFx, vein: number, glow: number, roughness: number): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness,
    metalness: 0,
    side: THREE.DoubleSide,
    envMapIntensity: 0.6,
  });
  patchStandard(material, {
    key: "plant-v4-current",
    uniforms: { uTime: fx.uTime, uSway: fx.uSway, uVein: { value: vein }, uGlow: { value: glow } },
    vertexDecl: "uniform float uTime; uniform float uSway; attribute float aLeafPhase; varying vec2 vLeafUv;",
    replaceBeginVertex: /* glsl */ `
      vec3 transformed = vec3(position);
      vLeafUv = uv;
      float ph = 0.0;
      float hgt = clamp(position.y, 0.0, 1.2);
      float tipW = pow(hgt, 1.5);
      #ifdef USE_INSTANCING
        // Project a travelling current onto the rotated axes of each clump.
        float flow = sin(uTime * 0.54 - instanceMatrix[3].x * 0.55 + instanceMatrix[3].z * 0.32);
        vec3 axis = vec3(instanceMatrix[0].x, 0.0, instanceMatrix[2].x);
        transformed += normalize(axis) * flow * uSway * tipW * 0.72;
        ph = instanceMatrix[3].x * 1.37 + instanceMatrix[3].z * 2.11;
      #endif
      float individuality = fract(sin(ph * 1.9 + aLeafPhase * 3.7) * 437.58);
      ph += aLeafPhase;
      float rate = 0.62 + individuality * 0.24;
      transformed.x += 0.65 * (sin(uTime * rate + ph + hgt * 1.6) + 0.22 * sin(uTime * 1.2 + ph * 1.9 + hgt * 3.0)) * uSway * tipW;
      transformed.z += cos(uTime * (rate * 0.75) + ph * 0.8 + hgt * 1.2) * uSway * tipW * 0.55;
    `,
    fragmentDecl: "varying vec2 vLeafUv; uniform float uVein; uniform float uGlow;",
    fragmentColor: /* glsl */ `
      {
        float cu = abs(vLeafUv.x - 0.5) * 2.0;
        float centre = 1.0 - smoothstep(0.0, 0.14, cu);
        float lateral = smoothstep(0.78, 1.0, sin(vLeafUv.y * 46.0 - cu * 7.0)) * (1.0 - cu) * 0.6;
        diffuseColor.rgb *= mix(vec3(0.57, 0.66, 0.58), vec3(1.04), smoothstep(0.0, 0.86, vLeafUv.y));
        diffuseColor.rgb *= 1.0 + uVein * (0.3 * centre + 0.14 * lateral) - uVein * 0.08 * cu;
      }
    `,
    fragmentEmissive: "totalEmissiveRadiance += diffuseColor.rgb * uGlow;",
  });
  return material;
}

/* ------------------------------------------------------------------ */
/* Instancing helper                                                    */
/* ------------------------------------------------------------------ */

class InstanceSet {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  private full = 0;
  private readonly dummy = new THREE.Object3D();
  private readonly shuffleRnd: () => number;

  constructor(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    private readonly capacity: number,
    group: THREE.Group,
    readonly kind: VegetationKind,
    seed: number,
  ) {
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.shuffleRnd = mulberry32(seed ^ 0x6d2b79f5);
    group.add(this.mesh);
  }

  add(x: number, y: number, z: number, scale: number, rotY: number, tilt: number, color: THREE.Color): void {
    if (this.n >= this.capacity) return;
    this.dummy.position.set(x, y, z);
    this.dummy.rotation.set((this.shuffleRnd() - 0.5) * tilt, rotY, (this.shuffleRnd() - 0.5) * tilt);
    this.dummy.scale.set(scale * (0.83 + this.shuffleRnd() * 0.36), scale, scale * (0.83 + this.shuffleRnd() * 0.36));
    this.dummy.updateMatrix();
    this.mesh.setMatrixAt(this.n, this.dummy.matrix);
    this.mesh.setColorAt(this.n, color);
    this.n += 1;
  }

  finish(): void {
    this.full = this.n;
    this.shuffleSlots();
    this.mesh.count = this.full;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  /**
   * Randomise slot order once per build. Instances are added bank by bank, so cutting the count
   * in a shuffled set thins the whole habitat evenly instead of stripping one side first.
   */
  private shuffleSlots(): void {
    if (this.full < 2) return;
    const a = new THREE.Matrix4();
    const b = new THREE.Matrix4();
    const ca = new THREE.Color();
    const cb = new THREE.Color();
    const tinted = this.mesh.instanceColor !== null;
    for (let i = this.full - 1; i > 0; i -= 1) {
      const j = Math.floor(this.shuffleRnd() * (i + 1));
      if (i === j) continue;
      this.mesh.getMatrixAt(i, a);
      this.mesh.getMatrixAt(j, b);
      this.mesh.setMatrixAt(i, b);
      this.mesh.setMatrixAt(j, a);
      if (tinted) {
        this.mesh.getColorAt(i, ca);
        this.mesh.getColorAt(j, cb);
        this.mesh.setColorAt(i, cb);
        this.mesh.setColorAt(j, ca);
      }
    }
  }

  /** 0 clears the group, 1 shows everything this layout grew. */
  applyDensity(density: number): void {
    const clamped = Math.max(0, Math.min(1, density));
    this.mesh.count = Math.round(this.full * clamped);
  }
}

/* ------------------------------------------------------------------ */
/* Layout                                                               */
/* ------------------------------------------------------------------ */

export interface PlantResult {
  zones: THREE.Vector3[];
  obstacles: SwimObstacle[];
  /** Thin or clear a plant group without regrowing the habitat. */
  meshes: THREE.InstancedMesh[];
  applyDensity: (densities: Record<VegetationKind, number>) => void;
}

export function buildPlants(group: THREE.Group, fx: SharedFx, anchors: THREE.Vector3[], layout: HabitatLayout): PlantResult {
  const rnd = mulberry32(layout.seed ^ 0x329a7);
  const range = (a: number, b: number): number => a + rnd() * (b - a);
  const zones: THREE.Vector3[] = [];
  const obstacles: SwimObstacle[] = [];
  const color = new THREE.Color();

  const grassMat = plantMaterial(fx, 0.12, 0.025, 0.62);
  const swordMat = plantMaterial(fx, 1.0, 0.07, 0.5);
  const stemMat = plantMaterial(fx, 0.35, 0.1, 0.6);
  const anubiasMat = plantMaterial(fx, 1.2, 0.055, 0.42);

  const vall = [
    grassClump(11, 7, { width: 0.016, bend: 0.9, radius: 0.16, base: hex("#17401c"), tip: hex("#6aa63f"), minH: 0.6 }),
    grassClump(23, 6, { width: 0.02, bend: 1.0, radius: 0.18, base: hex("#1a4720"), tip: hex("#5c9a3c"), minH: 0.55 }),
    grassClump(37, 8, { width: 0.013, bend: 0.8, radius: 0.15, base: hex("#20451a"), tip: hex("#7fb04a"), minH: 0.65 }),
  ].map((g, i) => new InstanceSet(g, grassMat, 34, group, "vallisneria", 310 + i));
  const meadow = [
    grassClump(51, 9, { width: 0.022, bend: 0.55, radius: 0.2, base: hex("#24441a"), tip: hex("#74a640"), minH: 0.5 }),
    grassClump(67, 8, { width: 0.026, bend: 0.5, radius: 0.22, base: hex("#1e4a26"), tip: hex("#6aa845"), minH: 0.5 }),
  ].map((g, i) => new InstanceSet(g, grassMat, 36, group, "carpet", 330 + i));
  const carpet = new InstanceSet(
    grassClump(79, 12, { width: 0.026, bend: 0.4, radius: 0.26, base: hex("#26521a"), tip: hex("#8cbc4c"), minH: 0.45 }),
    grassMat, 220, group, "carpet", 344,
  );
  const swords = [swordRosette(91, 9), swordRosette(103, 11)].map((g, i) => new InstanceSet(g, swordMat, 24, group, "rosettes", 360 + i));
  const redStems = [
    stemBunch({ stems: 5, whorls: 15, leafLen: 0.1, leafWid: 0.034, style: "blade", seed: 121, base: hex("#e9e9e9"), tip: hex("#ffffff") }),
    stemBunch({ stems: 6, whorls: 14, leafLen: 0.09, leafWid: 0.03, style: "blade", seed: 133, base: hex("#e9e9e9"), tip: hex("#ffffff") }),
  ].map((g, i) => new InstanceSet(g, stemMat, 26, group, "stems", 380 + i));
  const greenStems = new InstanceSet(
    stemBunch({ stems: 5, whorls: 12, leafLen: 0.14, leafWid: 0.045, style: "blade", seed: 147, base: hex("#e0e0e0"), tip: hex("#ffffff") }),
    stemMat, 28, group, "stems", 396,
  );
  const feathers = [
    stemBunch({ stems: 5, whorls: 18, leafLen: 0.11, leafWid: 0, style: "feather", seed: 161, base: hex("#d8e8c8"), tip: hex("#ffffff") }),
    stemBunch({ stems: 4, whorls: 20, leafLen: 0.12, leafWid: 0, style: "feather", seed: 173, base: hex("#d8e8c8"), tip: hex("#ffffff") }),
  ].map((g, i) => new InstanceSet(g, stemMat, 18, group, "stems", 410 + i));
  const anubias = [anubiasPlant(181, 7), anubiasPlant(193, 6)].map((g, i) => new InstanceSet(g, anubiasMat, 34, group, "anubias", 430 + i));
  const crypts = [
    cryptRosette(207, 7, false),
    cryptRosette(219, 9, true),
    cryptRosette(231, 6, false),
  ].map((g, i) => new InstanceSet(g, swordMat, 28, group, "rosettes", 450 + i));
  const ferns = [fernPlant(247, 6), fernPlant(263, 7)].map((g, i) => new InstanceSet(g, swordMat, 30, group, "ferns", 470 + i));

  const pick = <T,>(items: T[]): T => items[Math.floor(rnd() * items.length)];
  const ground = (x: number, z: number): number => substrateHeight(x, z) - 0.05;

  const scatter = (
    sets: InstanceSet[], cx: number, cz: number, radius: number, count: number,
    h0: number, h1: number, tint: (c: THREE.Color) => THREE.Color, tilt = 0.12,
  ): [number, number] => {
    const [mx, mz] = layout.mapPoint(cx, cz);
    for (let i = 0; i < count; i += 1) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * radius;
      const x = Math.max(-8.6, Math.min(8.6, mx + Math.cos(a) * r));
      const z = Math.max(-3.65, Math.min(3.65, mz + Math.sin(a) * r));
      pick(sets).add(x, ground(x, z), z, range(h0, h1), rnd() * Math.PI * 2, tilt, tint(color));
    }
    return [mx, mz];
  };

  const green = (c: THREE.Color): THREE.Color => c.setRGB(range(0.85, 1.05), range(0.9, 1.08), range(0.78, 1.0));
  const redTint = (c: THREE.Color): THREE.Color =>
    c.set("#c24a2a").offsetHSL(range(-0.02, 0.025), range(-0.05, 0.1), range(-0.04, 0.06));
  const orangeTint = (c: THREE.Color): THREE.Color => c.set("#d98a38").offsetHSL(range(-0.02, 0.03), 0, range(-0.05, 0.05));
  const limeTint = (c: THREE.Color): THREE.Color => c.set("#78a83a").offsetHSL(range(-0.03, 0.03), 0, range(-0.05, 0.08));
  const oliveTint = (c: THREE.Color): THREE.Color => c.set("#5a7a2c").offsetHSL(range(-0.03, 0.03), 0, range(-0.04, 0.06));
  const featherTint = (c: THREE.Color): THREE.Color => c.set("#88b84a").offsetHSL(range(-0.03, 0.03), 0, range(-0.05, 0.06));
  const anubiasTint = (c: THREE.Color): THREE.Color => c.setRGB(range(0.85, 1.05), range(0.9, 1.1), range(0.85, 1.05));

  const zone = ([x, z]: [number, number], radius = 0, blocking = false): void => {
    const y = ground(x, z);
    zones.push(new THREE.Vector3(x, y + 0.9, z));
    if (blocking) obstacles.push({ position: new THREE.Vector3(x, y + 0.8, z), radius });
  };

  // The composition runs once per pass. Pass 0 is the original Stillwater planting; the extra
  // passes fill the same banks with a fresh arrangement, which is the density the sliders can
  // grow into (they open at 1 / VEGETATION_PASSES).
  for (let pass = 0; pass < VEGETATION_PASSES; pass += 1) {
    // Asymmetric banks with a deliberately open middle: every composition picks a different mixture.
    for (const side of [-1, 1]) {
      const bank = side * range(6.7, 7.5);
      const [mappedX] = layout.mapPoint(bank, -3.2);
      const dominant = Math.sign(mappedX) === layout.dominantSide;
      const tall = (layout.composition + (side > 0 ? 1 : 0)) % 3;
      const background = tall === 0 ? vall : tall === 1 ? feathers : [greenStems];
      const tint = tall === 0 ? green : tall === 1 ? featherTint : limeTint;
      zone(scatter(background, bank, -3.15, 0.75, dominant ? 5 : 3, 3.1, dominant ? 5.3 : 4.3, tint));
      scatter(vall, bank - side * 1.1, -3.5, 0.5, dominant ? 4 : 3, 3.6, dominant ? 5.9 : 4.7, green);
      // A staggered inner bank steps down toward the open water.
      scatter(vall, side * range(3.6, 4.6), -3.25, 0.74, 3, 2.5, 4.25, green);
      scatter(swords, side * range(4.0, 5.2), -1.95, 0.58, 2, 1.5, 2.45, green);
      scatter(meadow, side * 3.55, 1.2, 0.75, 4, 0.45, 0.95, green);
      scatter([carpet], side * 4.35, 2.45, 0.95, 12, 0.34, 0.72, green, 0.18);

      const mid = pick([swords, crypts, ferns]);
      zone(scatter(mid, side * range(5.7, 7.1), -1.2, 0.6, dominant ? 3 : 2, 1.15, 2.0, green), 0.55, true);
      scatter(pick([meadow, crypts, ferns]), side * range(4.3, 6.0), range(-0.5, 0.6), 0.7, dominant ? 3 : 2, 1.0, 1.8, green);
      scatter(side < 0 ? crypts : ferns, side * range(3.9, 5.7), range(0.5, 1.5), 0.65, dominant ? 3 : 2, 0.85, 1.55, green);
      scatter(anubias, side * range(6.4, 7.6), range(1.0, 2.1), 0.45, 2, 0.55, 0.9, anubiasTint, 0.1);
      zone(scatter([carpet], side * range(6.3, 7.2), range(2.0, 2.8), 1.25, dominant ? 23 : 16, 0.32, 0.68, green, 0.2));
      scatter(pick([crypts, ferns, swords]), side * range(7.4, 8.0), 2.7, 0.3, 1, 0.8, 1.35, green);
    }

    const backgroundMix = [feathers, redStems, [greenStems], vall];
    const backgroundTints = [featherTint, redTint, oliveTint, green];
    const offsets = [-4.5, -2.0, 0.8, 3.3, 5.0];
    for (let i = 0; i < offsets.length; i += 1) {
      if (i === 2 && rnd() < 0.65) continue;
      const kind = (layout.composition + i + Math.floor(rnd() * 3)) % backgroundMix.length;
      const x = offsets[i] + range(-0.55, 0.55);
      zone(scatter(backgroundMix[kind], x, range(-3.65, -3.15), 0.45, 2 + Math.floor(rnd() * 2), 1.65, i === 2 ? 2.1 : 3.45, backgroundTints[kind]));
    }
    scatter(redStems, layout.composition % 2 ? -3.8 : 3.7, -2.4, 0.45, 2, 1.3, 2.1, orangeTint);
    for (let i = 0; i < 3; i += 1) {
      scatter([carpet], (rnd() < 0.5 ? -1 : 1) * range(2.85, 4.3), range(2.2, 3.2), 0.4, 3 + Math.floor(rnd() * 3), 0.24, 0.45, green, 0.2);
    }
  }

  // Wood-mounted anubias are placed once per anchor rather than once per pass.
  for (const anchor of anchors) {
    pick(anubias).add(anchor.x, anchor.y, anchor.z, range(0.5, 0.75), rnd() * Math.PI * 2, 0.3, anubiasTint(color));
  }

  const clumps = [...vall, ...meadow, carpet, ...swords, ...redStems, greenStems, ...feathers, ...anubias, ...crypts, ...ferns];
  clumps.forEach((set) => set.finish());
  return {
    zones,
    obstacles,
    meshes: clumps.map((set) => set.mesh),
    applyDensity: (densities) => {
      for (const set of clumps) set.applyDensity(densities[set.kind] ?? 1);
    },
  };
}
