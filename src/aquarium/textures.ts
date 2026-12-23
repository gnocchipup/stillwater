import * as THREE from "three";
import { patchStandard } from "./shaderChunks";
import { clamp01, fbm2, noise2, smoothstep } from "./noise";
import type { SpeciesId } from "./types";

type RGB = readonly [number, number, number];
const hex = (h: string): RGB => [
  parseInt(h.slice(1, 3), 16) / 255,
  parseInt(h.slice(3, 5), 16) / 255,
  parseInt(h.slice(5, 7), 16) / 255,
];

/* ------------------------------------------------------------------ */
/* Types                                                                */
/* ------------------------------------------------------------------ */

interface Px { r: number; g: number; b: number; er: number; eg: number; eb: number; h: number }
interface FinPx { r: number; g: number; b: number; a: number }
type BodyPainter = (px: Px, u: number, lat: number, th: number) => void;
type FinPainter = (kind: number, u: number, lv: number, o: FinPx) => void;

interface EyeStyle { iris: RGB; ring: RGB; sclera: RGB; pupil: number; irisRadius: number }

export interface FishLook {
  roughness: number;
  metalness: number;
  emissiveIntensity: number;
  rim: RGB;
  bumpScale: number;
}

interface SpeciesPaint {
  variants: number;
  look: FishLook;
  scale: { nx: number; ny: number; strength: number };
  emissive: boolean;
  eye: EyeStyle;
  body: (variant: number) => BodyPainter;
  fin: (variant: number) => FinPainter;
}

export interface FishTextureSet {
  body: THREE.DataTexture;
  bump: THREE.DataTexture;
  emissive: THREE.DataTexture | null;
  fin: THREE.DataTexture;
  eyeMaterial: THREE.MeshStandardMaterial;
  look: FishLook;
}

/* ------------------------------------------------------------------ */
/* Pixel helpers (allocation free)                                      */
/* ------------------------------------------------------------------ */

const setC = (p: Px, c: RGB): void => { p.r = c[0]; p.g = c[1]; p.b = c[2]; };
const blend = (p: Px, c: RGB, t: number): void => {
  p.r += (c[0] - p.r) * t; p.g += (c[1] - p.g) * t; p.b += (c[2] - p.b) * t;
};
const glow = (p: Px, c: RGB, k: number): void => { p.er += c[0] * k; p.eg += c[1] * k; p.eb += c[2] * k; };
const mixO = (o: FinPx, a: RGB, b: RGB, t: number): void => {
  o.r = a[0] + (b[0] - a[0]) * t; o.g = a[1] + (b[1] - a[1]) * t; o.b = a[2] + (b[2] - a[2]) * t;
};
const tintO = (o: FinPx, c: RGB, t: number): void => {
  o.r += (c[0] - o.r) * t; o.g += (c[1] - o.g) * t; o.b += (c[2] - o.b) * t;
};
const fract = (x: number): number => x - Math.floor(x);

function makeTexture(
  data: Uint8Array,
  w: number,
  h: number,
  format: THREE.PixelFormat,
  srgb: boolean,
  wrapT: THREE.Wrapping,
): THREE.DataTexture {
  const texture = new THREE.DataTexture(data, w, h, format, THREE.UnsignedByteType);
  texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = wrapT;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/* ------------------------------------------------------------------ */
/* Shared body detailing: scales, gill cover, mouth                     */
/* ------------------------------------------------------------------ */

function scalePattern(px: Px, u: number, th: number, nx: number, ny: number, strength: number): void {
  // Staggered lattice of scale centres; shade by distance to the nearest centre so cell borders form
  // overlapping scale outlines (not continuous rings), with the free edge facing the tail.
  const a = u * nx;
  const b = (th / Math.PI) * ny;
  const j0 = Math.round(b);
  let best = 9;
  let bestDa = 0;
  let row = j0;
  for (let dj = -1; dj <= 1; dj += 1) {
    const j = j0 + dj;
    const off = j & 1 ? 0.5 : 0;
    const ca = Math.round(a - off) + off;
    const da = a - ca;
    const db = b - j;
    const d = Math.hypot(da * (da < 0 ? 0.78 : 1.12), db);
    if (d < best) { best = d; bestDa = da; row = j; }
  }
  const rim = smoothstep(0.26, 0.58, best);
  const rear = 0.62 - 0.38 * Math.max(-1, Math.min(1, bestDa * 2.2));
  // Fade the scales at the gill cover. Vary the pigment and sheen per scale.
  strength *= 1 - smoothstep(0.74, 0.82, u);
  const grain = fract(Math.sin((a - bestDa) * 12.9898 + row * 78.233) * 43758.545);
  const k = 1 - strength * (rim * rear * 1.32 + (grain - 0.5) * 0.68);
  const glint = (1 - smoothstep(0.04, 0.36, best)) * strength * (0.06 + grain * 0.32);
  px.r = px.r * k + glint;
  px.g = px.g * k + glint;
  px.b = px.b * k + glint;
  px.h = 0.5 - 0.5 * strength + strength * (1 - rim) * 0.95;
}

function headDetails(px: Px, u: number, lat: number): void {
  if (u > 0.72) {
    const line = 1 - smoothstep(0, 0.0065, Math.abs(u - (0.805 + 0.03 * lat * lat)));
    const k = 1 - 0.32 * line;
    px.r *= k; px.g *= k; px.b *= k;
    px.h -= 0.25 * line;
  }
  if (u > 0.955) {
    const m = (1 - smoothstep(0, 0.09, Math.abs(lat + 0.3))) * smoothstep(0.955, 0.985, u);
    const k = 1 - 0.55 * m;
    px.r *= k; px.g *= k; px.b *= k;
  }
}

/* ------------------------------------------------------------------ */
/* Body painters per species                                            */
/* ------------------------------------------------------------------ */

const NEON = {
  olive: hex("#2f3d37"), silver: hex("#a9b8b6"), white: hex("#dfe6df"),
  blue: hex("#12c4ff"), red: hex("#e0162e"),
};
function neonBody(): BodyPainter {
  return (px, u, lat) => {
    setC(px, NEON.silver);
    blend(px, NEON.olive, smoothstep(0.25, 0.62, lat));
    blend(px, NEON.white, smoothstep(-0.35, -0.85, lat) * 0.7);
    const stripe = (1 - smoothstep(0.07, 0.21, Math.abs(lat - 0.1))) * smoothstep(0.2, 0.34, u) * (1 - smoothstep(0.9, 0.97, u));
    blend(px, NEON.blue, stripe);
    glow(px, NEON.blue, stripe * 0.8);
    const thr = 0.4 - 0.42 * smoothstep(0.22, 0.34, u);
    const red = (1 - smoothstep(0.5, 0.62, u)) * smoothstep(thr + 0.1, thr - 0.12, lat);
    blend(px, NEON.red, red * 0.95);
    glow(px, NEON.red, red * 0.2);
    blend(px, NEON.silver, 0.4 * smoothstep(0.86, 0.9, u) * (1 - stripe));
    glow(px, hex("#7fd8ff"), 0.08 * smoothstep(0.4, 1, u));
  };
}

const GUPPY_REAR = [hex("#12a3a8"), hex("#f4661a"), hex("#ffc21f"), hex("#566d84")];
const GUPPY = { tan: hex("#b8ac8a"), olive: hex("#4a5a44"), belly: hex("#ece4cc"), dark: hex("#10202c") };
function guppyBody(variant: number): BodyPainter {
  const rear = GUPPY_REAR[variant];
  return (px, u, lat, th) => {
    setC(px, GUPPY.tan);
    blend(px, GUPPY.olive, smoothstep(0.3, 0.75, lat));
    blend(px, GUPPY.belly, smoothstep(-0.3, -0.8, lat) * 0.6);
    const rm = 1 - smoothstep(0.34, 0.6, u);
    blend(px, rear, rm * (0.95 - 0.25 * smoothstep(0.3, 1, lat)));
    glow(px, rear, rm * 0.28);
    if (variant < 3) {
      const spot = smoothstep(0.72, 0.78, noise2(u * 30, th * 9, 3));
      blend(px, GUPPY.dark, spot * rm * 0.75);
    } else {
      const bars = fract(u * 16 + noise2(u * 5, lat * 3, 7) * 1.6);
      blend(px, GUPPY.dark, (1 - smoothstep(0.32, 0.45, bars)) * rm * 0.5);
    }
    glow(px, hex("#5fe0d0"), 0.07 * (1 - Math.abs(lat)));
  };
}

const BETTA_SETS = [
  { a: hex("#14307a"), b: hex("#1fa4b8"), c: hex("#b01e3a") },
  { a: hex("#7a0e1e"), b: hex("#e0402e"), c: hex("#2a0810") },
  { a: hex("#0a6a68"), b: hex("#3ad8a2"), c: hex("#0f2e56") },
];
function bettaBody(variant: number): BodyPainter {
  const s = BETTA_SETS[variant];
  return (px, u, lat, th) => {
    setC(px, s.a);
    blend(px, s.b, smoothstep(0.35, 0.75, noise2(u * 5, th * 3, 11)) * 0.9);
    blend(px, s.c, smoothstep(0.45, 0.95, lat) * 0.55);
    blend(px, s.c, smoothstep(-0.35, -0.95, lat) * (variant === 0 ? 0.65 : 0.4));
    glow(px, s.b, 0.22);
  };
}

const ANGEL = {
  slate: hex("#223041"), pearl: hex("#9cc8d0"), copper: hex("#d77524"),
  silver: hex("#cfd4c8"), dusk: hex("#697a6c"), bar: hex("#14181a"), cream: hex("#efe9d6"),
  gold: hex("#f1c566"), goldBack: hex("#dc9c44"), goldBelly: hex("#fbe8b4"), orange: hex("#f08a2a"),
};
const ANGEL_BARS: ReadonlyArray<readonly [number, number, number]> = [
  [0.853, 0.029, 0.83], [0.645, 0.052, 0.9], [0.395, 0.062, 0.92], [0.12, 0.036, 0.8],
];
function angelBody(variant: number): BodyPainter {
  return (px, u, lat, th) => {
    if (variant === 3 || variant === 4) {
      const marble = fbm2(u * 4.7, th * 1.6, 4, variant * 17);
      if (variant === 3) {
        setC(px, ANGEL.slate);
        blend(px, ANGEL.pearl, smoothstep(0.43, 0.71, marble) * 0.78);
        blend(px, ANGEL.bar, smoothstep(0.14, 0.94, lat) * 0.68);
      } else {
        setC(px, ANGEL.cream);
        blend(px, ANGEL.copper, smoothstep(0.44, 0.56, marble + 0.19 * lat + 0.24 * (u - 0.5)));
        blend(px, ANGEL.bar, smoothstep(0.58, 0.65, noise2(u * 8, th * 3, 54)) * smoothstep(0.4, 0.55, marble));
      }
      return;
    }
    if (variant === 1) {
      setC(px, ANGEL.gold);
      blend(px, ANGEL.goldBack, smoothstep(0.3, 0.95, lat) * 0.85);
      blend(px, ANGEL.goldBelly, smoothstep(-0.3, -0.9, lat) * 0.7);
      glow(px, ANGEL.gold, 0.1);
      return;
    }
    setC(px, ANGEL.silver);
    blend(px, ANGEL.dusk, smoothstep(0.35, 0.95, lat) * 0.8);
    blend(px, ANGEL.cream, smoothstep(-0.4, -0.9, lat) * 0.5);
    glow(px, ANGEL.silver, 0.12);
    const barStrength = variant === 2 ? 0.35 : 1;
    for (let i = 0; i < ANGEL_BARS.length; i += 1) {
      const b = ANGEL_BARS[i];
      const centre = b[0] + lat * (i === 0 ? -0.06 : 0.032) + 0.009 * Math.sin(th * 5 + i);
      const width = b[1] * (1 + 0.23 * lat + 0.13 * Math.sin(th * 8 + i));
      blend(px, ANGEL.bar, (1 - smoothstep(width * 0.42, width, Math.abs(u - centre))) * b[2] * barStrength);
    }
    if (variant === 2) {
      const n = fbm2(u * 4.5, th * 2.2, 3, 5);
      blend(px, ANGEL.orange, smoothstep(0.5, 0.56, n) * (1 - smoothstep(0.58, 0.64, n)) * 0.9);
      blend(px, ANGEL.bar, smoothstep(0.6, 0.68, n) * 0.85);
    }
  };
}

const GOLD = {
  orange: hex("#f26a10"), red: hex("#d6330a"), belly: hex("#ffc05a"), white: hex("#f0eadc"),
  patch: hex("#f2701a"), dark: hex("#16161a"), glint: hex("#ff9a30"),
};
function goldBody(variant: number): BodyPainter {
  return (px, u, lat, th) => {
    if (variant === 0) {
      setC(px, GOLD.orange);
      blend(px, GOLD.red, smoothstep(0.2, 0.8, lat) * 0.6);
      blend(px, GOLD.belly, smoothstep(-0.2, -0.85, lat) * 0.8);
    } else {
      setC(px, GOLD.white);
      if (variant === 1) {
        const n = fbm2(u * 3.2, th * 1.8, 3, 9);
        blend(px, GOLD.patch, smoothstep(0.48, 0.56, n));
        blend(px, GOLD.red, smoothstep(0.6, 0.66, n) * 0.6);
        blend(px, GOLD.dark, smoothstep(0.82, 0.86, noise2(u * 14, th * 6, 3)) * smoothstep(0.42, 0.5, n) * 0.8);
      } else {
        blend(px, GOLD.patch, smoothstep(0.76, 0.82, u) * smoothstep(-0.3, 0.2, lat));
        blend(px, GOLD.patch, smoothstep(0.6, 0.66, fbm2(u * 4, th * 2, 3, 14)) * 0.9 * smoothstep(0.1, 0.6, lat));
      }
      blend(px, hex("#fff6e8"), smoothstep(-0.3, -0.9, lat) * 0.5);
    }
    glow(px, GOLD.glint, 0.1);
  };
}

const DANIO = {
  silver: hex("#c9ccb6"), gold: hex("#d9bf68"), dark: hex("#0f1850"), blue: hex("#2a46d0"),
  olive: hex("#6b7058"), white: hex("#eef0e6"),
};
function danioBody(): BodyPainter {
  return (px, u, lat) => {
    setC(px, DANIO.silver);
    const band = (lat + 0.9) / 0.36;
    const f = band - Math.floor(band);
    const inRange = smoothstep(-0.9, -0.78, lat) * (1 - smoothstep(0.82, 0.92, lat));
    const stripe = (1 - smoothstep(0.46, 0.6, f)) * smoothstep(0.0, 0.1, f) * smoothstep(0.04, 0.16, u) * (1 - smoothstep(0.9, 0.96, u)) * inRange;
    blend(px, DANIO.gold, (1 - stripe) * 0.5 * inRange * smoothstep(0.1, 0.25, u));
    blend(px, DANIO.dark, stripe);
    glow(px, DANIO.blue, stripe * 0.3);
    blend(px, DANIO.olive, smoothstep(0.8, 1, lat) * 0.5);
    blend(px, DANIO.white, smoothstep(-0.82, -1, lat) * 0.7);
  };
}

const CORY = {
  khaki: hex("#8c8460"), dark: hex("#32342a"), cream: hex("#dbd1b0"), bronze: hex("#9c6c30"),
  bronzeDark: hex("#5c482a"), stripe: hex("#2a3c28"), green: hex("#4b8a5a"),
  white: hex("#eae6d8"), black: hex("#131417"),
};
function coryBody(variant: number): BodyPainter {
  return (px, u, lat, th) => {
    if (variant === 0) {
      setC(px, CORY.khaki);
      const n = fbm2(u * 9, th * 4, 3, 21);
      blend(px, CORY.dark, smoothstep(0.5, 0.68, n) * 0.85);
      blend(px, hex("#a39a74"), smoothstep(0.3, 0.2, n) * 0.5);
    } else if (variant === 1) {
      setC(px, CORY.bronze);
      blend(px, CORY.bronzeDark, smoothstep(0.2, 0.9, lat) * 0.8);
      blend(px, CORY.stripe, (1 - smoothstep(0.03, 0.11, Math.abs(lat - 0.05))) * 0.6 * smoothstep(0.05, 0.2, u));
      glow(px, CORY.green, 0.1);
    } else {
      setC(px, CORY.white);
      const eye = (1 - smoothstep(0.08, 0.16, Math.hypot((u - 0.9) * 2.6, (lat - 0.25) * 0.9)));
      blend(px, CORY.black, eye);
      blend(px, CORY.black, smoothstep(0.38, 0.42, u) * (1 - smoothstep(0.58, 0.64, u)) * smoothstep(0.0, 0.3, lat) * 0.95);
      blend(px, CORY.black, (1 - smoothstep(0.1, 0.16, u)) * 0.95);
      blend(px, hex("#c9c2ac"), fbm2(u * 8, th * 3, 2, 4) * 0.3);
    }
    blend(px, CORY.cream, smoothstep(-0.25, -0.75, lat) * 0.9);
    if (u > 0.08 && u < 0.84 && lat > -0.2) {
      const plate = fract(u * 17);
      const edge = (1 - smoothstep(0, 0.1, Math.min(plate, 1 - plate)));
      const row = (1 - smoothstep(0, 0.06, Math.abs(lat - 0.18)));
      const k = 1 - 0.035 * Math.max(edge, row);
      px.r *= k; px.g *= k; px.b *= k;
      px.h = 0.5 + 0.025 * (1 - Math.max(edge, row));
    }
  };
}

/* ------------------------------------------------------------------ */
/* Fin painters (kind: 0 tail, 1 dorsal, 2 anal, 3 paired / other)      */
/* ------------------------------------------------------------------ */

const CLEAR = hex("#d6e3e1");
function neonFin(): FinPainter {
  const red = hex("#e0283c");
  const pinkTail = hex("#d4898a");
  const grey = hex("#b9c6c4");
  return (k, u, _lv, o) => {
    if (k === 2) { mixO(o, red, hex("#d8808a"), u); o.a = 0.62 * (1 - 0.55 * u); }
    else if (k === 0) { mixO(o, pinkTail, grey, u); o.a = 0.3; }
    else if (k === 1) { mixO(o, grey, hex("#aeb9b8"), u); o.a = 0.28; }
    else { mixO(o, CLEAR, hex("#e8f0ee"), u); o.a = 0.22; }
  };
}

const GUPPY_FIN = [
  { c0: hex("#14a0b2"), c1: hex("#2a4fb8") },
  { c0: hex("#f66a14"), c1: hex("#d02a14") },
  { c0: hex("#ffd02a"), c1: hex("#ffe97a") },
  { c0: hex("#7d93a5"), c1: hex("#5d7388") },
];
function guppyFin(variant: number): FinPainter {
  const s = GUPPY_FIN[variant];
  const dark = hex("#101a30");
  return (k, u, lv, o) => {
    if (k === 3) { mixO(o, CLEAR, hex("#e8f0ee"), u); o.a = 0.22; return; }
    mixO(o, s.c0, s.c1, Math.pow(u, 1.2));
    if (variant === 3) tintO(o, hex("#243241"), (1 - smoothstep(0.3, 0.42, fract(u * 6))) * 0.7);
    else tintO(o, dark, smoothstep(0.7, 0.78, noise2(u * 12, lv * 10, 5)) * 0.85);
    if (variant === 1) tintO(o, dark, smoothstep(0.88, 0.97, u) * 0.8);
    o.a = k === 0 ? 0.78 : 0.62;
  };
}

const BETTA_FIN = [
  { c0: hex("#14327e"), c1: hex("#c61e3d") },
  { c0: hex("#8a0f1f"), c1: hex("#e0452d") },
  { c0: hex("#0a6d7a"), c1: hex("#3be0b0") },
];
function bettaFin(variant: number): FinPainter {
  const s = BETTA_FIN[variant];
  return (k, u, _lv, o) => {
    if (k === 3) {
      mixO(o, hex("#eaa2b4"), hex("#f4c9d2"), u);
      if (variant === 2) tintO(o, hex("#a8f0e0"), 0.6);
      o.a = 0.5;
      return;
    }
    mixO(o, s.c0, s.c1, Math.pow(u, 0.9));
    if (variant === 2) tintO(o, hex("#ffffff"), smoothstep(0.92, 1, u) * 0.5);
    o.a = 0.86;
  };
}

function angelFin(variant: number): FinPainter {
  const smoky = hex("#76847f");
  const smoky2 = hex("#667571");
  const band = hex("#38403e");
  const gold = hex("#f0c060");
  return (k, u, lv, o) => {
    if (k === 3) { mixO(o, hex("#e9ebe3"), hex("#f4f6ee"), u); o.a = k === 3 ? 0.55 : 0.4; return; }
    if (variant === 1) {
      mixO(o, gold, hex("#f8dc98"), u);
      o.a = 0.5;
      return;
    }
    mixO(o, k === 0 ? smoky : smoky2, hex("#aab6b2"), u);
    const stripes = k === 0
      ? 1 - smoothstep(0.12, 0.28, fract(u * 3.2 + 0.23 * Math.sin(lv * Math.PI)))
      : (1 - smoothstep(0.035, 0.11, Math.abs(lv - 0.49 + 0.13 * u))) * (1 - u);
    tintO(o, band, stripes * 0.6);
    if (variant === 3) tintO(o, ANGEL.slate, 0.8 - 0.36 * u);
    if (variant === 4) tintO(o, ANGEL.copper, smoothstep(0.35, 0.68, noise2(u * 4, lv * 5, 18)));
    if (variant === 2) tintO(o, hex("#f08a2a"), smoothstep(0.55, 0.62, noise2(u * 5, lv * 5, 8)) * 0.7);
    o.a = (k === 0 ? 0.42 : 0.64 - 0.24 * u) + stripes * 0.22;
  };
}

function goldFin(variant: number): FinPainter {
  const o0 = hex("#f3641a");
  const o1 = hex("#ffb35a");
  const white = hex("#f1ece0");
  return (k, u, lv, o) => {
    if (variant === 0) {
      mixO(o, o0, o1, Math.pow(u, 1.1));
    } else {
      mixO(o, white, hex("#fff8ec"), u);
      tintO(o, o0, smoothstep(0.52, 0.58, noise2(u * 5, lv * 5, 6)) * 0.85);
      if (variant === 2) tintO(o, o0, (1 - smoothstep(0.0, 0.45, u)) * 0.7);
    }
    o.a = k === 0 ? 0.6 : 0.52;
  };
}

function danioFin(): FinPainter {
  const goldC = hex("#e0c870");
  const sil = hex("#cfd4b0");
  const blue = hex("#1c2a78");
  return (k, u, lv, o) => {
    if (k === 3) { mixO(o, hex("#d9e2d4"), hex("#e8efe6"), u); o.a = 0.22; return; }
    if (k === 1) { mixO(o, sil, hex("#bcc3a8"), u); o.a = 0.34; return; }
    const f = fract(lv * 5);
    const dark = 1 - smoothstep(0.28, 0.4, f);
    mixO(o, goldC, sil, u);
    tintO(o, blue, dark * 0.85);
    o.a = 0.5 + dark * 0.18;
  };
}

function coryFin(variant: number): FinPainter {
  const cream = hex("#cdbf9a");
  const dark = hex("#3a3b2c");
  const amber = hex("#c99252");
  const white = hex("#ece8dc");
  const black = hex("#15161a");
  return (k, u, lv, o) => {
    if (variant === 0) {
      mixO(o, k === 1 ? hex("#8a8260") : cream, hex("#d6ccaa"), u);
      tintO(o, dark, smoothstep(0.72, 0.78, noise2(u * 14, lv * 12, 9)) * 0.8);
      o.a = k === 1 ? 0.62 : 0.4;
    } else if (variant === 1) {
      mixO(o, amber, hex("#e6c48c"), u);
      o.a = 0.46;
    } else {
      mixO(o, white, hex("#f6f2e8"), u);
      if (k === 1) tintO(o, black, (1 - smoothstep(0.35, 0.6, u)) * 0.95);
      if (k === 0) tintO(o, black, (1 - smoothstep(0.06, 0.2, u)) * 0.9);
      o.a = k === 1 ? 0.7 : 0.42;
    }
  };
}

/* ------------------------------------------------------------------ */
/* Registry                                                             */
/* ------------------------------------------------------------------ */

function reefPaint(id: SpeciesId, colour: string): SpeciesPaint {
  const base = hex(colour), ink = hex("#091431"), ivory = hex("#fff9e9"), lemon = hex("#ffdc18");
  return {
    variants: 1, emissive: true,
    look: { roughness: .39, metalness: .13, emissiveIntensity: .55, rim: base, bumpScale: .2 },
    scale: { nx: 36, ny: 15, strength: .07 },
    eye: { iris: hex("#eeae49"), ring: ink, sclera: ink, pupil: .39, irisRadius: .79 },
    body: () => (p,u,y) => {
      setC(p,base);
      const x = u + .037*y;
      if (id === "blueTang") {
        const band = Math.abs(y - (.1 + .56*Math.sin(u*3.65)));
        if ((band < .25 && u < .86) || (u < .59 && Math.abs(y+.14-.25*u) < .15)) setC(p,ink);
        if (u < .135*(1-Math.abs(y))) setC(p,lemon);
      } else if (id === "clownfish") {
        const d = Math.min(Math.abs(x-.12)+.024, Math.abs(u-.453-.067*Math.exp(-9*y*y)), Math.abs(x-.717));
        if (d < .083) setC(p,d < .06 ? ivory : ink);
      } else if (id === "gramma") {
        blend(p,lemon,smoothstep(.56,.39,u+.055*Math.sin(36*y)));
        if (u>.64 && Math.abs(y-.29+2*(u-.82))<.075) setC(p,ink);
      } else if (id === "butterfly") {
        if (Math.abs(Math.sin((x-.82)*13))>.61) setC(p,ivory);
        const d = Math.hypot((u-.25)*3,y-.55);
        if (d<.24) setC(p,d<.19 ? ink : ivory);
      } else if (id === "moorish") {
        if (x<.25 || x>.65) setC(p,lemon);
        if (Math.abs(x-.32)<.107 || Math.abs(x-.795)<.085) setC(p,ink);
      } else if (u<.18 && Math.abs(y)<.09) setC(p,ivory);
      blend(p,ivory,.16*smoothstep(-.24,-.96,y));
      glow(p,[p.r,p.g,p.b],.27);
    },
    fin: () => (k,u,_v,o) => {
      const c = id==="blueTang" && (k===0 || k===3) || id==="gramma" && k===0 ? lemon : base;
      mixO(o,c,ink,id==="clownfish" || id==="blueTang" ? smoothstep(.69,.87,u) : .13*u);
      if (id==="clownfish" && u>.94) tintO(o,ivory,.95);
      o.a = k===3 ? .51 : .92;
    },
  };
}

function alienPaint(id: SpeciesId, colour: string, trim: string): SpeciesPaint {
  const base = hex(colour), edge = hex(trim), lime = hex("#67ff96");
  const paint = reefPaint(id, colour);
  paint.look.emissiveIntensity = .92;
  paint.body = () => (p,u,y) => {
    setC(p,base);
    blend(p,[.05,.07,.23],.55*Math.abs(y));
    const wave = .24*Math.sin(8*u);
    let mark = Math.hypot(Math.sin(32*u), (y-wave)*4) < .46;
    let pigment = edge;
    if (id === "veilglass") {
      if (y < 0) pigment = lime;
      mark = Math.abs(y-.29*Math.sin(6*u)) < .082 || Math.hypot((u-.56)*6,Math.abs(y)-.24)<.22;
    } else if (id === "chitinback") {
      mark = Math.cos(39*u+2*y*y-1.6*y) > .9;
    } else if (id === "petalwing" || id === "helixplume") {
      mark = Math.abs(y-wave) < .09;
    }
    if (mark) setC(p,pigment);
    glow(p,mark ? pigment : base,mark ? 1 : .22);
  };
  paint.fin = () => (k,u,v,o) => {
    const light = (id === "orbitlure" && k===3) || (id === "discveil" && Math.hypot(Math.sin(v*16),6*(u-.72))<.34);
    mixO(o,base,edge,light ? 1 : .2+.78*u**4);
    o.a = light ? 1 : .44+.44*u;
  };
  return paint;
}

const DEFS: Record<SpeciesId, SpeciesPaint> = {
  veilglass: alienPaint("veilglass", "#89dfff", "#ff53cb"),
  petalwing: alienPaint("petalwing", "#b29bff", "#ff909c"),
  helixplume: alienPaint("helixplume", "#168ab4", "#eaff72"),
  frillspine: alienPaint("frillspine", "#304992", "#ff873c"),
  chitinback: alienPaint("chitinback", "#9e658e", "#ffcca7"),
  crownspike: alienPaint("crownspike", "#2545a1", "#ffbe60"),
  orbitlure: alienPaint("orbitlure", "#523799", "#ffd046"),
  discveil: alienPaint("discveil", "#548ad2", "#ffcb75"),
  blueTang: reefPaint("blueTang", "#2453fa"),
  clownfish: reefPaint("clownfish", "#ff6915"),
  yellowTang: reefPaint("yellowTang", "#ffdc22"),
  moorish: reefPaint("moorish", "#fff6cf"),
  butterfly: reefPaint("butterfly", "#e49332"),
  gramma: reefPaint("gramma", "#9f43db"),
  neon: {
    variants: 1,
    look: { roughness: 0.28, metalness: 0.3, emissiveIntensity: 1.0, rim: hex("#2a9db0"), bumpScale: 0.5 },
    scale: { nx: 30, ny: 9, strength: 0.09 }, emissive: true,
    eye: { iris: hex("#c9d6d8"), ring: hex("#2b3a40"), sclera: hex("#1b2428"), pupil: 0.3, irisRadius: 0.82 },
    body: neonBody, fin: neonFin,
  },
  guppy: {
    variants: 4,
    look: { roughness: 0.32, metalness: 0.22, emissiveIntensity: 0.9, rim: hex("#2fa8a6"), bumpScale: 0.5 },
    scale: { nx: 26, ny: 9, strength: 0.14 }, emissive: true,
    eye: { iris: hex("#d6bc72"), ring: hex("#3a2c14"), sclera: hex("#1a1a18"), pupil: 0.32, irisRadius: 0.8 },
    body: guppyBody, fin: guppyFin,
  },
  betta: {
    variants: 3,
    look: { roughness: 0.3, metalness: 0.2, emissiveIntensity: 0.75, rim: hex("#4a78c0"), bumpScale: 0.7 },
    scale: { nx: 26, ny: 8, strength: 0.3 }, emissive: true,
    eye: { iris: hex("#6d4a2c"), ring: hex("#1a100a"), sclera: hex("#14100e"), pupil: 0.34, irisRadius: 0.78 },
    body: bettaBody, fin: bettaFin,
  },
  angelfish: {
    variants: 5,
    look: { roughness: 0.46, metalness: 0.14, emissiveIntensity: 0.42, rim: hex("#4a9ab0"), bumpScale: 0.65 },
    scale: { nx: 32, ny: 28, strength: 0.16 }, emissive: true,
    eye: { iris: hex("#d2281c"), ring: hex("#5a0c08"), sclera: hex("#2a0d0b"), pupil: 0.26, irisRadius: 0.8 },
    body: angelBody, fin: angelFin,
  },
  goldfish: {
    variants: 3,
    look: { roughness: 0.38, metalness: 0.2, emissiveIntensity: 0.55, rim: hex("#c68a3a"), bumpScale: 0.035 },
    scale: { nx: 29, ny: 13, strength: 0.055 }, emissive: true,
    eye: { iris: hex("#e8a830"), ring: hex("#5a3a0c"), sclera: hex("#1d1408"), pupil: 0.3, irisRadius: 0.8 },
    body: goldBody, fin: goldFin,
  },
  danio: {
    variants: 1,
    look: { roughness: 0.3, metalness: 0.28, emissiveIntensity: 0.9, rim: hex("#3a78c0"), bumpScale: 0.5 },
    scale: { nx: 30, ny: 9, strength: 0.09 }, emissive: true,
    eye: { iris: hex("#d8b860"), ring: hex("#2a2410"), sclera: hex("#14120c"), pupil: 0.32, irisRadius: 0.8 },
    body: () => danioBody(), fin: () => danioFin(),
  },
  corydoras: {
    variants: 3,
    look: { roughness: 0.62, metalness: 0.06, emissiveIntensity: 0.6, rim: hex("#8a8a6a"), bumpScale: 0.025 },
    scale: { nx: 0, ny: 0, strength: 0 }, emissive: true,
    eye: { iris: hex("#8b6a3a"), ring: hex("#241a0c"), sclera: hex("#0f0c08"), pupil: 0.36, irisRadius: 0.74 },
    body: coryBody, fin: coryFin,
  },
};

export const VARIANT_COUNT: Record<SpeciesId, number> = {
  veilglass: 1,
  petalwing: 1,
  helixplume: 1,
  frillspine: 1,
  chitinback: 1,
  crownspike: 1,
  orbitlure: 1,
  discveil: 1,
  blueTang: 1, clownfish: 1, yellowTang: 1, moorish: 1, butterfly: 1, gramma: 1,
  neon: DEFS.neon.variants, guppy: DEFS.guppy.variants, betta: DEFS.betta.variants,
  angelfish: DEFS.angelfish.variants, goldfish: DEFS.goldfish.variants,
  danio: DEFS.danio.variants, corydoras: DEFS.corydoras.variants,
};

/* ------------------------------------------------------------------ */
/* Texture builders                                                     */
/* ------------------------------------------------------------------ */

const BODY_W = 512;
const BODY_H = 256;

function buildBodyTextures(def: SpeciesPaint, variant: number) {
  const painter = def.body(variant);
  const color = new Uint8Array(BODY_W * BODY_H * 4);
  const bump = new Uint8Array(BODY_W * BODY_H);
  const emissive = def.emissive ? new Uint8Array(BODY_W * BODY_H * 4) : null;
  const px: Px = { r: 0, g: 0, b: 0, er: 0, eg: 0, eb: 0, h: 0.5 };
  for (let y = 0; y < BODY_H; y += 1) {
    const v = (y + 0.5) / BODY_H;
    const th = (v <= 0.5 ? v : 1 - v) * 2 * Math.PI;
    const lat = Math.cos(th);
    for (let x = 0; x < BODY_W; x += 1) {
      const u = (x + 0.5) / BODY_W;
      px.r = px.g = px.b = 0.5;
      px.er = px.eg = px.eb = 0;
      px.h = 0.5;
      painter(px, u, lat, th);
      if (def.scale.strength > 0) scalePattern(px, u, th, def.scale.nx, def.scale.ny, def.scale.strength);
      headDetails(px, u, lat);
      const i = y * BODY_W + x;
      color[i * 4] = Math.round(clamp01(px.r) * 255);
      color[i * 4 + 1] = Math.round(clamp01(px.g) * 255);
      color[i * 4 + 2] = Math.round(clamp01(px.b) * 255);
      color[i * 4 + 3] = 255;
      bump[i] = Math.round(clamp01(px.h) * 255);
      if (emissive) {
        emissive[i * 4] = Math.round(clamp01(px.er) * 255);
        emissive[i * 4 + 1] = Math.round(clamp01(px.eg) * 255);
        emissive[i * 4 + 2] = Math.round(clamp01(px.eb) * 255);
        emissive[i * 4 + 3] = 255;
      }
    }
  }
  return {
    body: makeTexture(color, BODY_W, BODY_H, THREE.RGBAFormat, true, THREE.RepeatWrapping),
    bump: makeTexture(bump, BODY_W, BODY_H, THREE.RedFormat, false, THREE.RepeatWrapping),
    emissive: emissive ? makeTexture(emissive, BODY_W, BODY_H, THREE.RGBAFormat, true, THREE.RepeatWrapping) : null,
  };
}

const FIN_SIZE = 256;
/** Vertical atlas strips for each fin kind: [start, end). */
export const FIN_STRIPS: ReadonlyArray<readonly [number, number]> = [
  [0, 0.5], [0.5, 0.7], [0.7, 0.85], [0.85, 1],
];
const FIN_RAYS = [22, 12, 10, 9];

function buildFinTexture(def: SpeciesPaint, variant: number): THREE.DataTexture {
  const painter = def.fin(variant);
  const data = new Uint8Array(FIN_SIZE * FIN_SIZE * 4);
  const o: FinPx = { r: 1, g: 1, b: 1, a: 0.5 };
  for (let y = 0; y < FIN_SIZE; y += 1) {
    const v = (y + 0.5) / FIN_SIZE;
    let kind = 3;
    for (let k = 0; k < FIN_STRIPS.length; k += 1) {
      if (v >= FIN_STRIPS[k][0] && v < FIN_STRIPS[k][1]) { kind = k; break; }
    }
    const lv = (v - FIN_STRIPS[kind][0]) / (FIN_STRIPS[kind][1] - FIN_STRIPS[kind][0]);
    for (let x = 0; x < FIN_SIZE; x += 1) {
      const u = (x + 0.5) / FIN_SIZE;
      painter(kind, u, lv, o);
      const rm = 0.5 + 0.5 * Math.cos(lv * Math.PI * 2 * FIN_RAYS[kind]);
      const fork = smoothstep(0.38, 0.95, u);
      const branches = 0.5 + 0.5 * Math.cos(lv * Math.PI * 4 * FIN_RAYS[kind]);
      const ray = rm * rm * (1 - 0.48 * fork) + branches ** 4 * 0.48 * fork;
      let a = o.a * (0.6 + 0.62 * ray);
      a *= 1 - 0.3 * smoothstep(0.92, 1, u);
      a *= 0.75 + 0.25 * smoothstep(0, 0.1, u);
      const shade = 0.93 + 0.12 * ray;
      const i = (y * FIN_SIZE + x) * 4;
      data[i] = Math.round(clamp01(o.r * shade) * 255);
      data[i + 1] = Math.round(clamp01(o.g * shade) * 255);
      data[i + 2] = Math.round(clamp01(o.b * shade) * 255);
      data[i + 3] = Math.round(clamp01(a) * 255);
    }
  }
  return makeTexture(data, FIN_SIZE, FIN_SIZE, THREE.RGBAFormat, true, THREE.ClampToEdgeWrapping);
}

const EYE_SIZE = 128;
function createEyeMaterial(map: THREE.Texture): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ map, roughness: 0.12, envMapIntensity: 1.3 });
  patchStandard(material, {
    key: "eye-cornea",
    fragmentBeforeOutput: /* glsl */ `
      vec3 reflectionDir = reflect(-normalize(vViewPosition), normal);
      float catchlight = pow(max(dot(reflectionDir, normalize(vec3(-0.42, 0.63, 0.65))), 0.0), 24.0);
      float sky = smoothstep(0.5, 0.95, reflectionDir.y);
      outgoingLight += vec3(0.8, 0.96, 1.0) * (1.5 * catchlight + 0.16 * sky);
    `,
  });
  return material;
}

function buildEyeTexture(style: EyeStyle): THREE.DataTexture {
  const data = new Uint8Array(EYE_SIZE * EYE_SIZE * 4);
  for (let y = 0; y < EYE_SIZE; y += 1) {
    const dy = ((y + 0.5) / EYE_SIZE) * 2 - 1;
    for (let x = 0; x < EYE_SIZE; x += 1) {
      const dx = ((x + 0.5) / EYE_SIZE) * 2 - 1;
      const r = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      let cr: number = style.sclera[0];
      let cg: number = style.sclera[1];
      let cb: number = style.sclera[2];
      if (r < style.irisRadius) {
        const t = smoothstep(style.irisRadius * 0.8, style.irisRadius, r);
        const inner = smoothstep(style.pupil, style.irisRadius * 0.62, r);
        const streak = (0.82 + 0.3 * noise2(ang * 4.2 + 20, r * 6, 2)) * (0.78 + 0.4 * (1 - inner));
        cr = (style.iris[0] + (style.ring[0] - style.iris[0]) * t) * streak;
        cg = (style.iris[1] + (style.ring[1] - style.iris[1]) * t) * streak;
        cb = (style.iris[2] + (style.ring[2] - style.iris[2]) * t) * streak;
      }
      const pupil = 1 - smoothstep(style.pupil * 0.85 - 0.03, style.pupil * 0.85 + 0.02, r);
      cr *= 1 - pupil * 0.97; cg *= 1 - pupil * 0.97; cb *= 1 - pupil * 0.97;
      const h1 = 1 - smoothstep(0.06, 0.15, Math.hypot(dx + 0.3, dy - 0.34));
      const h2 = (1 - smoothstep(0.02, 0.06, Math.hypot(dx - 0.26, dy + 0.3))) * 0.5;
      const hl = 0.27 * (h1 + h2);
      cr += (1 - cr) * hl; cg += (1 - cg) * hl; cb += (1 - cb) * hl;
      const i = (y * EYE_SIZE + x) * 4;
      data[i] = Math.round(clamp01(cr) * 255);
      data[i + 1] = Math.round(clamp01(cg) * 255);
      data[i + 2] = Math.round(clamp01(cb) * 255);
      data[i + 3] = 255;
    }
  }
  return makeTexture(data, EYE_SIZE, EYE_SIZE, THREE.RGBAFormat, true, THREE.ClampToEdgeWrapping);
}

/* ------------------------------------------------------------------ */
/* Cache                                                                */
/* ------------------------------------------------------------------ */

const textureCache = new Map<string, FishTextureSet>();

/** Textures are generated lazily on first use and shared by every fish of that species/variant. */
export function getFishTextures(species: SpeciesId, variant: number): FishTextureSet {
  const def = DEFS[species];
  const index = Math.min(Math.max(0, variant), def.variants - 1);
  const key = `${species}:${index}`;
  const cached = textureCache.get(key);
  if (cached) return cached;
  const body = buildBodyTextures(def, index);
  const eyeTexture = buildEyeTexture(def.eye);
  const set: FishTextureSet = {
    ...body,
    fin: buildFinTexture(def, index),
    look: def.look,
    eyeMaterial: createEyeMaterial(eyeTexture),
  };
  textureCache.set(key, set);
  return set;
}

export function disposeFishTextures(): void {
  textureCache.forEach((set) => {
    set.body.dispose();
    set.bump.dispose();
    set.emissive?.dispose();
    set.fin.dispose();
    set.eyeMaterial.map?.dispose();
    set.eyeMaterial.dispose();
  });
  textureCache.clear();
}
