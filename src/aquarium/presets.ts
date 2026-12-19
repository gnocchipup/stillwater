import { DEFAULT_VEGETATION, type VegetationKind } from "./types";

function planting(vallisneria: number, carpet: number, rosettes: number, stems: number, ferns: number, anubias: number): Record<VegetationKind, number> {
  return { vallisneria, carpet, rosettes, stems, ferns, anubias };
}

export const presets = {
  stillwater: { name: "Stillwater", planting: DEFAULT_VEGETATION, relief: 1, rock: 1, wood: 1,
    fog: 0x104956, sun: 0xe4fff2, tint: [1, 1, 1] },
  blackwater: { name: "Amazonian blackwater", planting: planting(.15, .05, .3, .2, .25, .4), relief: .76, rock: .68, wood: 1.32,
    fog: 0x633d1d, sun: 0xffc478, tint: [3.8, .62, .18] },
  planted: { name: "Lush planted aquarium", planting: planting(.85, .95, .8, .95, .75, .8), relief: 1.23, rock: .86, wood: .83,
    fog: 0x215747, sun: 0xfffbc8, tint: [1.4, 1.12, .64] },
  river: { name: "Minimalist riverbed", planting: planting(.1, .05, .05, 0, .1, .1), relief: .34, rock: 1.08, wood: .24,
    fog: 0x345b69, sun: 0xd4eeff, tint: [1.65, 1.15, 1.35] },
};
export type Preset = keyof typeof presets;
