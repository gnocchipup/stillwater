import type { Preset } from "./presets";
import { mulberry32 } from "./noise";

export interface HabitatLayout {
  preset: Preset;
  seed: number;
  composition: number;
  dominantSide: number;
  showCave: boolean;
  showPot: boolean;
  mapPoint: (x: number, z: number) => [number, number];
}

/** Keeps a clear central swim corridor while varying the planted banks and focal objects. */
export function createHabitatLayout(seed: number, preset: Preset): HabitatLayout {
  const random = mulberry32(seed);
  const composition = Math.floor(random() * 4);
  const mirror = random() < 0.5 ? -1 : 1;
  const dominantSide = (random() < 0.5 ? -1 : 1) * mirror;
  const leftShift = (random() - 0.5) * 1.5;
  const rightShift = (random() - 0.5) * 1.4;
  const centerShift = (random() - 0.5) * 1.6;
  const depthShift = (random() - 0.5) * 0.55;
  const leftScale = 0.82 + random() * 0.32;
  const rightScale = 0.82 + random() * 0.32;
  const depthScale = 0.86 + random() * 0.18;

  return {
    seed, preset,
    composition,
    dominantSide,
    showCave: preset === "stillwater" && random() > 0.62,
    showPot: preset === "stillwater" && random() > 0.48,
    mapPoint(x, z) {
      const centerX = x * (composition === 1 ? 0.8 : 1.05) + centerShift;
      const bankX = x < 0
        ? -5.4 + (x + 5.4) * leftScale + leftShift
        : 5.4 + (x - 5.4) * rightScale + rightShift;
      const blend = Math.max(0, Math.min(1, (Math.abs(x) - 2) / 2));
      const smoothBlend = blend * blend * (3 - 2 * blend);
      const mappedX = centerX + (bankX - centerX) * smoothBlend;
      const mappedZ = z * depthScale + depthShift + Math.sin(x * 0.55 + seed * 0.00001) * 0.2;
      return [Math.max(-8.45, Math.min(8.45, mappedX * mirror)), Math.max(-3.7, Math.min(3.7, mappedZ))];
    },
  };
}