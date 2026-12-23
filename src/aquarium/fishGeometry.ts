import * as THREE from "three";
import { FIN_STRIPS } from "./textures";
import type { SpeciesDefinition, SpeciesId } from "./types";

type P2 = readonly [number, number];
type FinKind = "tail" | "dorsal" | "anal" | "pelvic" | "pectoral" | "adipose" | "barbel";

interface FinSpec {
  kind: FinKind;
  /** Snap the base to the body's upper or lower surface (base y is then ignored). */
  snap?: "top" | "bottom";
  /** Polyline along the fin root, in length fractions (x: -0.5 tail … +0.5 snout). */
  base: P2[];
  /** Polyline along the free edge; sampled with the same parameter as `base`. */
  tip: P2[];
  /** Use straight segments for the free edge (sharp, swept-back fin tips). */
  linear?: boolean;
  paired?: boolean;
  /** Outward spread of paired fins, as a fraction of body length. */
  spread?: number;
  ruffle?: number;
  rays?: number;
  flap?: number;
  /** Bows the fin's mid-span backwards (negative) or forwards, in length fractions. */
  bow?: number;
}

interface Anatomy {
  /** [t (0 tail … 1 snout), top, bottom, half width] as fractions of body length. */
  profile: ReadonlyArray<readonly [number, number, number, number]>;
  nose: number;
  /** [t, y, radius] as fractions of body length. */
  eye: readonly [number, number, number];
  fins: FinSpec[];
  /** Roundness exponent of the cross-section (2 = ellipse, higher = squarer). */
  section: number;
}

export interface FishGeometrySet {
  body: THREE.BufferGeometry;
  fins: THREE.BufferGeometry;
  eyes: THREE.BufferGeometry;
}

/* ------------------------------------------------------------------ */
/* Anatomy tables                                                       */
/* ------------------------------------------------------------------ */

function reefAnatomy(h: number, round = false, streamer = false, pointed = false): Anatomy {
  return {
    profile: [[0,.045,.045,.022],[.1,h*.39,h*.38,.04],[.28,h*.8,h*.81,.07],
      [.51,h,h,.091],[.69,h*.96,h*.91,.087],[.81,h*.8,h*.72,.072],
      [.9,h*.5,h*.43,.05],[.946,pointed?.018:h*.32,pointed?.022:h*.29,.033]],
    nose: pointed ? .095 : .035, eye: [.823,h*.29,.043], section: 2,
    fins: [
      { kind: "tail", base: [[-.46,.047],[-.46,-.047]], tip: round ?
        [[-.62,.117],[-.69,0],[-.62,-.117]] : [[-.72,.17],[-.64,0],[-.72,-.17]] },
      { kind: "dorsal", snap: "top", base: [[.26,0],[-.34,0]],
        tip: streamer ? [[.14,h*1.38],[-.64,h*2],[-.12,h*1.24],[-.38,h*.68]] :
          [[.19,h*1.21],[0,h*1.32],[-.26,h*1.14],[-.38,h*.62]] },
      { kind: "anal", snap: "bottom", base: [[.05,0],[-.33,0]],
        tip: [[0,-h*1.1],[-.23,-h*1.15],[-.38,-h*.61]] },
      { kind: "pectoral", paired: true, spread: .105, rays: 9, base: [[.21,.01],[.19,-.058]],
        tip: [[.04,.022],[-.015,-.065],[.05,-.127]] },
    ],
  };
}

function alienAnatomy(id: SpeciesId, h: number): Anatomy {
  const a = reefAnatomy(h);
  const [tail, dorsal, anal] = a.fins;
  if (id === "petalwing" || id === "discveil") {
    const petals = id === "petalwing";
    dorsal.tip = petals ? [[.2,.16],[-.08,.36],[-.39,.32],[-.53,.17],[-.4,.08]]
      : [[.21,.12],[.04,.28],[-.26,.33],[-.44,.25],[-.42,.06]];
    anal.tip = dorsal.tip.map(([x,y]) => [x,-y]);
    dorsal.ruffle = anal.ruffle = petals ? .065 : .012;
    if (petals) {
      tail.tip = [[-.81,.27],[-.73,.11],[-.83,0],[-.73,-.11],[-.81,-.27]];
      tail.ruffle = .07;
    }
  } else if (id === "helixplume") {
    for (const sign of [-1,1]) {
      const ribbon: FinSpec = { kind:"pectoral", paired:true, spread:.026, rays:40, base:[], tip:[] };
      for (let i=0;i<=32;i++) {
        const x = .34-i/32, y = sign*.205*Math.sin(i*Math.PI/16);
        ribbon.base.push([x,y-.026]);
        ribbon.tip.push([x,y+.026]);
      }
      a.fins.push(ribbon);
    }
  } else if (id === "orbitlure") {
    // A curved filament and a rounded terminal bulb.
    for (let i=0;i<10;i++) {
      const point = (j:number, offset:number): P2 => [.31+.38*j/10, .1+.23*Math.sin(j*Math.PI/10)+offset];
      a.fins.push({kind:"barbel", base:[point(i,0),point(i,.014)], tip:[point(i+1,0),point(i+1,.014)]});
    }
    a.fins.push({kind:"barbel",base:[[.69,.15],[.69,.05]],tip:[[.69,.15],[.745,.1],[.69,.05]]},
      {kind:"barbel",base:[[.69,.15],[.69,.05]],tip:[[.69,.15],[.635,.1],[.69,.05]]});
  } else if (id !== "veilglass") {
    const crown = id === "crownspike", plated = id === "chitinback";
    for (let i=0;i<6;i++) {
      const x = (crown ? .39 : .29)-i*.115, y = (plated ? .23 : .38)-i*.023;
      a.fins.push({kind:"dorsal",snap:"top",linear:true,base:[[x,0],[x-.11,0]],
        tip:[[x-.04,y*.63],[x-(crown?.27:.14),y],[x-.12,y*.54]]});
    }
    a.fins.push({kind:"barbel",paired:true,spread:.07,base:[[.45,-.025],[.42,-.04]],
      tip:[[.54,-.16],[.53,-.16]],bow:.025});
  }
  return a;
}

const ANATOMY: Record<SpeciesId, Anatomy> = {
  veilglass: alienAnatomy("veilglass", 0.13),
  petalwing: alienAnatomy("petalwing", 0.12),
  helixplume: alienAnatomy("helixplume", 0.11),
  frillspine: alienAnatomy("frillspine", 0.15),
  chitinback: alienAnatomy("chitinback", 0.17),
  crownspike: alienAnatomy("crownspike", 0.12),
  orbitlure: alienAnatomy("orbitlure", 0.14),
  discveil: alienAnatomy("discveil", 0.1),
  blueTang: reefAnatomy(.217),
  clownfish: reefAnatomy(.2, true),
  yellowTang: reefAnatomy(.29, false, false, true),
  moorish: reefAnatomy(.29, false, true, true),
  butterfly: reefAnatomy(.28, false, false, true),
  gramma: reefAnatomy(.165, true),
  neon: {
    profile: [
      [0, 0.025, 0.025, 0.016], [0.07, 0.032, 0.034, 0.02], [0.18, 0.052, 0.058, 0.032],
      [0.34, 0.085, 0.092, 0.05], [0.52, 0.106, 0.108, 0.06], [0.68, 0.108, 0.102, 0.061],
      [0.8, 0.098, 0.086, 0.057], [0.9, 0.075, 0.062, 0.046], [0.945, 0.055, 0.045, 0.036],
    ],
    nose: 0.07, eye: [0.85, 0.022, 0.042], section: 2.2,
    fins: [
      { kind: "tail", base: [[-0.47, 0.03], [-0.47, -0.03]], rays: 16,
        tip: [[-0.7, 0.15], [-0.665, 0.085], [-0.6, 0], [-0.665, -0.085], [-0.7, -0.15]] },
      { kind: "dorsal", snap: "top", base: [[0.08, 0], [-0.06, 0]], tip: [[0.07, 0.17], [0, 0.19], [-0.075, 0.125]] },
      { kind: "adipose", snap: "top", base: [[-0.2, 0], [-0.3, 0]], tip: [[-0.22, 0.075], [-0.3, 0.05]], rays: 4 },
      { kind: "anal", snap: "bottom", base: [[0.0, 0], [-0.24, 0]], tip: [[-0.01, -0.17], [-0.12, -0.155], [-0.26, -0.1]] },
      { kind: "pelvic", paired: true, spread: 0.03, rays: 4, flap: 0.4, base: [[0.1, -0.095], [0.05, -0.1]], tip: [[0.075, -0.16], [0, -0.14]] },
      { kind: "pectoral", paired: true, spread: 0.05, rays: 6, base: [[0.27, -0.02], [0.25, -0.05]], tip: [[0.18, 0.0], [0.16, -0.065]] },
    ],
  },
  guppy: {
    profile: [
      [0, 0.02, 0.02, 0.013], [0.08, 0.03, 0.032, 0.02], [0.2, 0.052, 0.062, 0.034],
      [0.38, 0.085, 0.1, 0.05], [0.55, 0.1, 0.115, 0.058], [0.7, 0.103, 0.11, 0.058],
      [0.82, 0.092, 0.092, 0.054], [0.9, 0.074, 0.066, 0.046], [0.945, 0.052, 0.045, 0.036],
    ],
    nose: 0.06, eye: [0.86, 0.02, 0.04], section: 2.2,
    fins: [
      { kind: "tail", base: [[-0.46, 0.025], [-0.46, -0.025]], rays: 20, ruffle: 0.012,
        tip: [[-0.72, 0.3], [-0.8, 0.17], [-0.82, 0], [-0.8, -0.17], [-0.72, -0.3]] },
      { kind: "dorsal", snap: "top", base: [[0.1, 0], [-0.12, 0]], tip: [[0.1, 0.2], [0, 0.3], [-0.2, 0.27]], ruffle: 0.01 },
      { kind: "anal", snap: "bottom", base: [[0.0, 0], [-0.1, 0]], tip: [[0.0, -0.17], [-0.14, -0.16]], rays: 6 },
      { kind: "pelvic", paired: true, spread: 0.03, rays: 4, flap: 0.4, base: [[0.1, -0.1], [0.06, -0.105]], tip: [[0.07, -0.17], [0.0, -0.15]] },
      { kind: "pectoral", paired: true, spread: 0.05, rays: 6, base: [[0.27, -0.02], [0.25, -0.05]], tip: [[0.18, 0.0], [0.16, -0.07]] },
    ],
  },
  betta: {
    profile: [
      [0, 0.025, 0.025, 0.016], [0.1, 0.04, 0.04, 0.025], [0.25, 0.062, 0.072, 0.04],
      [0.45, 0.103, 0.108, 0.052], [0.62, 0.12, 0.119, 0.058], [0.78, 0.104, 0.106, 0.056],
      [0.88, 0.071, 0.083, 0.05], [0.945, 0.046, 0.052, 0.04],
    ],
    nose: 0.06, eye: [0.86, 0.02, 0.034], section: 2.2,
    fins: [
      { kind: "tail", base: [[-0.46, 0.035], [-0.46, -0.035]], rays: 28, ruffle: 0.03,
        tip: [[-0.6, 0.36], [-0.78, 0.5], [-0.93, 0.34], [-0.97, 0.08], [-0.95, -0.18], [-0.88, -0.4], [-0.74, -0.5], [-0.6, -0.34]] },
      { kind: "dorsal", snap: "top", base: [[-0.035, 0], [-0.32, 0]], rays: 22,
        tip: [[-0.035, 0.11], [-0.18, 0.25], [-0.39, 0.3], [-0.58, 0.21], [-0.48, 0.09]], ruffle: 0.025 },
      { kind: "anal", snap: "bottom", base: [[0.12, 0], [-0.34, 0]], rays: 20, ruffle: 0.02,
        tip: [[0.12, -0.12], [0.025, -0.245], [-0.19, -0.32], [-0.46, -0.39], [-0.56, -0.285], [-0.45, -0.115]] },
      { kind: "pelvic", paired: true, spread: 0.05, rays: 3, flap: 0.5, base: [[0.12, -0.1], [0.08, -0.1]], tip: [[0.1, -0.4], [0, -0.36]] },
      { kind: "pectoral", paired: true, spread: 0.05, rays: 6, base: [[0.27, -0.02], [0.25, -0.06]], tip: [[0.17, 0.0], [0.14, -0.09]] },
    ],
  },
  angelfish: {
    profile: [
      [0, 0.055, 0.052, 0.013], [0.08, 0.058, 0.054, 0.021], [0.19, 0.12, 0.11, 0.032],
      [0.36, 0.26, 0.24, 0.049], [0.52, 0.35, 0.31, 0.064], [0.64, 0.364, 0.32, 0.069],
      [0.74, 0.308, 0.284, 0.067], [0.815, 0.211, 0.217, 0.061], [0.87, 0.148, 0.151, 0.052],
      [0.93, 0.085, 0.082, 0.036], [0.971, 0.036, 0.04, 0.022], [0.99, 0.029, 0.026, 0.019],
    ],
    nose: 0.015, eye: [0.853, 0.047, 0.042], section: 2.05,
    fins: [
      { kind: "tail", base: [[-0.46, 0.06], [-0.46, -0.06]], rays: 18, ruffle: 0.01,
        tip: [[-0.86, 0.27], [-0.827, 0.18], [-0.81, 0], [-0.827, -0.18], [-0.86, -0.26]] },
      { kind: "dorsal", snap: "top", base: [[0.19, 0], [-0.38, 0]], rays: 36, ruffle: 0.006,
        tip: [[0.19, 0.35], [0.11, 0.49], [-0.02, 0.66], [-0.27, 0.89], [-0.22, 0.67],
          [-0.225, 0.49], [-0.31, 0.29], [-0.46, 0.14], [-0.38, 0.072]] },
      { kind: "anal", snap: "bottom", base: [[0.105, 0], [-0.38, 0]], rays: 36, ruffle: 0.006,
        tip: [[0.105, -0.317], [0.035, -0.46], [-0.11, -0.63], [-0.34, -0.805], [-0.273, -0.6],
          [-0.26, -0.44], [-0.32, -0.275], [-0.46, -0.125], [-0.38, -0.07]] },
      // Ventral filaments: broad where they leave the belly, then swept back and tapered to a
      // fine translucent point rather than a long rectangle.
      { kind: "pelvic", paired: true, spread: 0.035, rays: 5, flap: 0.26, bow: 0.044, ruffle: 0.005,
        base: [[0.21, -0.26], [0.164, -0.29]], tip: [[-0.203, -0.959], [-0.211, -0.957]] },
      // Pectoral fin as a rounded, ray-splayed fan behind the gill: rays leave a short root,
      // reach furthest at mid-span and curl back at the trailing edge.
      { kind: "pectoral", paired: true, spread: 0.055, rays: 11, flap: 0.68, bow: 0.009, ruffle: 0.008,
        base: [[0.305, -0.02], [0.295, -0.05], [0.275, -0.088]],
        tip: [[0.185, 0.01], [0.125, -0.01], [0.095, -0.06], [0.11, -0.11], [0.16, -0.145]] },
    ],
  },
  goldfish: {
    profile: [
      [0, 0.056, 0.05, 0.025], [0.11, 0.06, 0.05, 0.042], [0.24, 0.122, 0.139, 0.072],
      [0.39, 0.212, 0.217, 0.114], [0.55, 0.252, 0.235, 0.133], [0.68, 0.254, 0.213, 0.135],
      [0.78, 0.218, 0.173, 0.121], [0.88, 0.144, 0.128, 0.099], [0.945, 0.079, 0.081, 0.064],
      [0.98, 0.048, 0.045, 0.04],
    ],
    nose: 0.028, eye: [0.856, 0.038, 0.044], section: 2.1,
    fins: [
      { kind: "tail", base: [[-0.45, 0.05], [-0.45, -0.05]], rays: 24, ruffle: 0.032,
        tip: [[-0.6, 0.3], [-0.78, 0.42], [-0.92, 0.28], [-0.82, 0.03], [-0.92, -0.25], [-0.78, -0.4], [-0.6, -0.3]] },
      { kind: "dorsal", snap: "top", base: [[0.2, 0], [-0.2, 0]], rays: 14, ruffle: 0.012,
        tip: [[0.2, 0.4], [0.05, 0.45], [-0.1, 0.4], [-0.26, 0.25]] },
      { kind: "anal", snap: "bottom", base: [[-0.12, 0], [-0.25, 0]], rays: 8, tip: [[-0.14, -0.3], [-0.3, -0.36]] },
      { kind: "pelvic", paired: true, spread: 0.06, rays: 5, flap: 0.5, base: [[0.1, -0.18], [0.05, -0.19]], tip: [[0.04, -0.32], [-0.06, -0.3]] },
      { kind: "pectoral", paired: true, spread: 0.08, rays: 7, base: [[0.25, -0.06], [0.23, -0.1]], tip: [[0.12, -0.02], [0.1, -0.17]] },
    ],
  },
  danio: {
    profile: [
      [0, 0.03, 0.03, 0.018], [0.08, 0.04, 0.04, 0.024], [0.2, 0.06, 0.065, 0.036],
      [0.4, 0.085, 0.09, 0.05], [0.6, 0.095, 0.092, 0.056], [0.78, 0.088, 0.075, 0.052],
      [0.88, 0.07, 0.06, 0.046], [0.945, 0.05, 0.04, 0.036],
    ],
    nose: 0.07, eye: [0.86, 0.018, 0.04], section: 2.2,
    fins: [
      { kind: "tail", base: [[-0.47, 0.035], [-0.47, -0.035]], rays: 16,
        tip: [[-0.7, 0.14], [-0.66, 0.08], [-0.6, 0], [-0.66, -0.08], [-0.7, -0.14]] },
      { kind: "dorsal", snap: "top", base: [[0.0, 0], [-0.14, 0]], tip: [[0.0, 0.15], [-0.1, 0.17], [-0.17, 0.1]] },
      { kind: "anal", snap: "bottom", base: [[0.08, 0], [-0.25, 0]], rays: 12, tip: [[0.06, -0.15], [-0.1, -0.16], [-0.27, -0.1]] },
      { kind: "pelvic", paired: true, spread: 0.03, rays: 4, flap: 0.4, base: [[0.1, -0.09], [0.06, -0.095]], tip: [[0.07, -0.15], [0, -0.13]] },
      { kind: "pectoral", paired: true, spread: 0.05, rays: 6, base: [[0.27, -0.02], [0.25, -0.05]], tip: [[0.18, 0.0], [0.16, -0.065]] },
    ],
  },
  corydoras: {
    profile: [
      [0, 0.03, 0.025, 0.025], [0.08, 0.05, 0.04, 0.04], [0.2, 0.11, 0.07, 0.07],
      [0.36, 0.19, 0.1, 0.1], [0.5, 0.215, 0.1, 0.11], [0.62, 0.21, 0.095, 0.11],
      [0.76, 0.17, 0.08, 0.1], [0.88, 0.12, 0.06, 0.08], [0.945, 0.08, 0.04, 0.06],
    ],
    nose: 0.08, eye: [0.86, 0.07, 0.032], section: 2.8,
    fins: [
      { kind: "tail", base: [[-0.46, 0.04], [-0.46, -0.04]], rays: 14,
        tip: [[-0.62, 0.18], [-0.67, 0.09], [-0.66, 0], [-0.67, -0.09], [-0.62, -0.18]] },
      { kind: "dorsal", snap: "top", base: [[0.14, 0], [-0.04, 0]], rays: 8, tip: [[0.12, 0.42], [0.05, 0.47], [-0.06, 0.28]] },
      { kind: "adipose", snap: "top", base: [[-0.18, 0], [-0.24, 0]], rays: 3, tip: [[-0.2, 0.18], [-0.25, 0.15]] },
      { kind: "anal", snap: "bottom", base: [[-0.08, 0], [-0.2, 0]], rays: 6, tip: [[-0.1, -0.17], [-0.22, -0.12]] },
      { kind: "pelvic", paired: true, spread: 0.04, rays: 5, flap: 0.4, base: [[0.12, -0.075], [0.07, -0.08]], tip: [[0.06, -0.16], [-0.02, -0.14]] },
      { kind: "pectoral", paired: true, spread: 0.08, rays: 6, base: [[0.27, -0.04], [0.25, -0.075]], tip: [[0.16, 0.0], [0.13, -0.12]] },
      { kind: "barbel", paired: true, spread: 0.025, rays: 2, flap: 0.2, base: [[0.47, -0.035], [0.47, -0.045]], tip: [[0.54, -0.11], [0.53, -0.13]] },
    ],
  },
};

/** Fin-flutter amplitude per species (long veil fins ripple more). */
export const FIN_FLUTTER: Record<SpeciesId, number> = {
  veilglass: .012,
  petalwing: .04,
  helixplume: .012,
  frillspine: .012,
  chitinback: .012,
  crownspike: .012,
  orbitlure: .012,
  discveil: .012,
  blueTang: .018, clownfish: .018, yellowTang: .018, moorish: .027, butterfly: .018, gramma: .018,
  neon: 0.012, guppy: 0.03, betta: 0.06, angelfish: 0.03, goldfish: 0.05, danio: 0.012, corydoras: 0.01,
};

/* ------------------------------------------------------------------ */
/* Sampling helpers                                                     */
/* ------------------------------------------------------------------ */

const catmull = (a: number, b: number, c: number, d: number, f: number): number =>
  0.5 * (2 * b + (-a + c) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (-a + 3 * b - 3 * c + d) * f * f * f);

function sampleProfile(a: Anatomy, t: number, out: number[]): void {
  const p = a.profile;
  const n = p.length;
  if (t <= p[0][0]) { out[0] = p[0][1]; out[1] = p[0][2]; out[2] = p[0][3]; return; }
  if (t >= p[n - 1][0]) { out[0] = p[n - 1][1]; out[1] = p[n - 1][2]; out[2] = p[n - 1][3]; return; }
  let i = 0;
  while (i < n - 2 && t >= p[i + 1][0]) i += 1;
  const p0 = p[Math.max(0, i - 1)];
  const p1 = p[i];
  const p2 = p[i + 1];
  const p3 = p[Math.min(n - 1, i + 2)];
  const f = (t - p1[0]) / (p2[0] - p1[0]);
  for (let c = 1; c <= 3; c += 1) out[c - 1] = Math.max(0.002, catmull(p0[c], p1[c], p2[c], p3[c], f));
}

function samplePoly(points: readonly P2[], s: number, out: number[], linear = false): void {
  const n = points.length;
  if (n === 2 || linear) {
    if (n === 2) {
      out[0] = points[0][0] + (points[1][0] - points[0][0]) * s;
      out[1] = points[0][1] + (points[1][1] - points[0][1]) * s;
      return;
    }
    const f2 = s * (n - 1);
    const i2 = Math.min(n - 2, Math.floor(f2));
    const k2 = f2 - i2;
    out[0] = points[i2][0] + (points[i2 + 1][0] - points[i2][0]) * k2;
    out[1] = points[i2][1] + (points[i2 + 1][1] - points[i2][1]) * k2;
    return;
  }
  if (n === 2) {
    out[0] = points[0][0] + (points[1][0] - points[0][0]) * s;
    out[1] = points[0][1] + (points[1][1] - points[0][1]) * s;
    return;
  }
  const f = s * (n - 1);
  const i = Math.min(n - 2, Math.floor(f));
  const k = f - i;
  const p0 = points[Math.max(0, i - 1)];
  const p1 = points[i];
  const p2 = points[i + 1];
  const p3 = points[Math.min(n - 1, i + 2)];
  out[0] = catmull(p0[0], p1[0], p2[0], p3[0], k);
  out[1] = catmull(p0[1], p1[1], p2[1], p3[1], k);
}

/* ------------------------------------------------------------------ */
/* Builders                                                             */
/* ------------------------------------------------------------------ */

function buildBody(a: Anatomy, length: number, distant: boolean): THREE.BufferGeometry {
  const rings = distant ? 14 : 46;
  const sides = distant ? 10 : 30;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const prof = [0, 0, 0];
  const exp = 2 / a.section;
  const tailCap = 0.04;

  for (let i = 0; i <= rings; i += 1) {
    const s = i / rings;
    const t = 0.5 - 0.5 * Math.cos(Math.PI * s);
    sampleProfile(a, t, prof);
    let cap = 1;
    const headStart = 1 - a.nose;
    if (t > headStart) cap = Math.sqrt(Math.max(0, 1 - ((t - headStart) / a.nose) ** 2));
    if (t < tailCap) cap = Math.min(cap, Math.sqrt(Math.max(0, 1 - ((tailCap - t) / tailCap) ** 2)));
    const x = (t - 0.5) * length;
    // Recess the trailing edge of the gill plate and separate the upper and lower lips.
    const gill = Math.exp(-(((t - 0.8) / 0.022) ** 2));
    const snout = Math.max(0, (t - 0.93) / 0.07);
    for (let j = 0; j <= sides; j += 1) {
      const angle = (j / sides) * Math.PI * 2;
      const c = Math.cos(angle);
      const sn = Math.sin(angle);
      const cy = Math.sign(c) * Math.abs(c) ** exp;
      const cz = Math.sign(sn) * Math.abs(sn) ** exp;
      const y = (cy > 0 ? cy * prof[0] : cy * prof[1]) * cap * length;
      const z = cz * prof[2] * cap * length * (1 - 0.075 * gill * sn * sn);
      const lip = Math.exp(-(((cy + 0.3) / 0.17) ** 2)) * snout * cap;
      positions.push(x - lip * length * 0.016, y, z);
      uvs.push(t, j / sides);
    }
  }
  for (let i = 0; i < rings; i += 1) {
    for (let j = 0; j < sides; j += 1) {
      const a0 = i * (sides + 1) + j;
      const b0 = a0 + sides + 1;
      indices.push(a0, a0 + 1, b0, b0, a0 + 1, b0 + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  // Average normals across the texture seam so lighting is continuous along the dorsal line.
  const normal = geometry.getAttribute("normal") as THREE.BufferAttribute;
  for (let i = 0; i <= rings; i += 1) {
    const first = i * (sides + 1);
    const last = first + sides;
    const nx = normal.getX(first) + normal.getX(last);
    const ny = normal.getY(first) + normal.getY(last);
    const nz = normal.getZ(first) + normal.getZ(last);
    const len = Math.hypot(nx, ny, nz) || 1;
    normal.setXYZ(first, nx / len, ny / len, nz / len);
    normal.setXYZ(last, nx / len, ny / len, nz / len);
  }
  geometry.computeBoundingSphere();
  return geometry;
}

const STRIP_INDEX: Record<FinKind, number> = { tail: 0, dorsal: 1, adipose: 1, anal: 2, pelvic: 3, pectoral: 3, barbel: 3 };

function buildFins(a: Anatomy, length: number, distant: boolean): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const flaps: number[] = [];
  const indices: number[] = [];
  const prof = [0, 0, 0];
  const bp = [0, 0];
  const tp = [0, 0];
  const rows = distant ? 2 : 6;

  const addFin = (spec: FinSpec, side: number): void => {
    const rays = distant ? 5 : spec.rays ?? (spec.kind === "tail" ? 18 : 10);
    const strip = FIN_STRIPS[STRIP_INDEX[spec.kind]];
    const start = positions.length / 3;
    for (let c = 0; c <= rays; c += 1) {
      const s = c / rays;
      samplePoly(spec.base, s, bp);
      samplePoly(spec.tip, s, tp, spec.linear);
      let by = bp[1];
      sampleProfile(a, bp[0] + 0.5, prof);
      if (spec.snap === "top") by = prof[0] * 0.88;
      else if (spec.snap === "bottom") by = -prof[1] * 0.88;
      const halfWidth = prof[2];
      for (let r = 0; r <= rows; r += 1) {
        const u = r / rows;
        const bow = spec.bow ? spec.bow * Math.sin(Math.PI * u) : 0;
        const x = bp[0] + (tp[0] - bp[0]) * u + bow;
        const y = by + (tp[1] - by) * u;
        let z = 0;
        if (spec.paired) z = side * (halfWidth * 0.8 + u * (spec.spread ?? 0.04));
        else z = 0.014 * Math.sin(Math.PI * s) * u;
        if (spec.ruffle) z += spec.ruffle * Math.sin(s * Math.PI * 7 + u * 2.4) * u * u * (spec.paired ? side : 1);
        positions.push(x * length, y * length, z * length);
        uvs.push(u, strip[0] + (strip[1] - strip[0]) * (0.02 + 0.96 * s));
        flaps.push(spec.paired ? side * u * (spec.flap ?? 1) : 0);
      }
    }
    for (let c = 0; c < rays; c += 1) {
      for (let r = 0; r < rows; r += 1) {
        const i0 = start + c * (rows + 1) + r;
        const i1 = i0 + rows + 1;
        indices.push(i0, i1, i0 + 1, i1, i1 + 1, i0 + 1);
      }
    }
  };

  for (const spec of a.fins) {
    if (spec.paired) { addFin(spec, 1); addFin(spec, -1); } else addFin(spec, 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("aFlap", new THREE.Float32BufferAttribute(flaps, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function buildEyes(a: Anatomy, length: number): THREE.BufferGeometry {
  const prof = [0, 0, 0];
  const [t, ey, er] = a.eye;
  sampleProfile(a, t, prof);
  const cx = (t - 0.5) * length;
  const cy = ey * length;
  const cz = prof[2] * length * 0.8;
  const r = er * length;
  const sphere = new THREE.SphereGeometry(1, 18, 14);
  const p = sphere.getAttribute("position");
  const n = sphere.getAttribute("normal");
  const index = sphere.getIndex();
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (const side of [1, -1]) {
    const base = positions.length / 3;
    for (let i = 0; i < p.count; i += 1) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      positions.push(cx + x * r, cy + y * r, side * cz + z * r * 0.92);
      normals.push(n.getX(i), n.getY(i), n.getZ(i));
      uvs.push(0.5 + 0.5 * x * side, 0.5 + 0.5 * y);
    }
    if (index) for (let i = 0; i < index.count; i += 1) indices.push(base + index.getX(i));
  }
  sphere.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

const geometryCache = new Map<string, FishGeometrySet>();

export function getFishGeometry(def: SpeciesDefinition, distant = false): FishGeometrySet {
  const key = distant ? def.id + "-far" : def.id;
  const cached = geometryCache.get(key);
  if (cached) return cached;
  const anatomy = ANATOMY[def.id];
  const set: FishGeometrySet = {
    body: buildBody(anatomy, def.length, distant),
    fins: buildFins(anatomy, def.length, distant),
    eyes: buildEyes(anatomy, def.length),
  };
  geometryCache.set(key, set);
  return set;
}

export function disposeFishGeometries(): void {
  geometryCache.forEach((set) => {
    set.body.dispose();
    set.fins.dispose();
    set.eyes.dispose();
  });
  geometryCache.clear();
}
