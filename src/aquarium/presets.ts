import { DEFAULT_VEGETATION, type VegetationKind } from "./types";

function planting(vallisneria: number, carpet: number, rosettes: number, stems: number, ferns: number, anubias: number): Record<VegetationKind, number> {
  return { vallisneria, carpet, rosettes, stems, ferns, anubias };
}

export const presets = {
  bloom: { alien: true, marine: false, name: "Luminous gardens", planting: planting(.92,.24,.55,.66,.35,.1), relief: .58, rock: .52, wood: .12,
    fog: 0x073e4b, sun: 0xc5ffef, tint: [.48,1.24,1.38] },
  vents: { alien: true, marine: true, name: "Ember vents", planting: planting(0,0,0,0,0,0), relief: 1.48, rock: 1.58, wood: 0,
    fog: 0x26182f, sun: 0xffad80, tint: [1.12,.52,.81] },
  twilight: { alien: true, marine: true, name: "Twilight caverns", planting: planting(0,0,0,0,0,0), relief: 1.12, rock: 1.25, wood: 0,
    fog: 0x081338, sun: 0x959fff, tint: [.32,.47,1.39] },
  stillwater: { marine: false, name: "Stillwater", planting: DEFAULT_VEGETATION, relief: 1, rock: 1, wood: 1,
    fog: 0x104956, sun: 0xe4fff2, tint: [1, 1, 1] },
  blackwater: { marine: false, name: "Amazonian blackwater", planting: planting(.15, .05, .3, .2, .25, .4), relief: .76, rock: .68, wood: 1.32,
    fog: 0x633d1d, sun: 0xffc478, tint: [.86, .53, .21] },
  planted: { marine: false, name: "Lush planted aquarium", planting: planting(.85, .95, .8, .95, .75, .8), relief: 1.23, rock: .86, wood: .83,
    fog: 0x215747, sun: 0xfffbc8, tint: [1.4, 1.12, .64] },
  reef: { marine: true, name: "Tropical reef", planting: planting(0, 0, 0, 0, 0, 0), relief: .84, rock: 1.18, wood: .04,
    fog: 0x086681, sun: 0xd2faff, tint: [.5, 1.2, 1.65] },
  lagoon: { marine: true, name: "Sunlit lagoon", planting: planting(0, 0, 0, 0, 0, 0), relief: .36, rock: .6, wood: 0,
    fog: 0x209c9b, sun: 0xfff1ce, tint: [.72, 1.55, 1.32] },
  canyon: { marine: true, name: "Coral canyon", planting: planting(0, 0, 0, 0, 0, 0), relief: 1.35, rock: 1.44, wood: 0,
    fog: 0x092d62, sun: 0x9ebfff, tint: [.42, .75, 1.68] },
  river: { marine: false, name: "Minimalist riverbed", planting: planting(.1, .05, .05, 0, .1, .1), relief: .34, rock: 1.08, wood: .24,
    fog: 0x345b69, sun: 0xd4eeff, tint: [1.15, 1.08, 1.2] },
};
export type Preset = keyof typeof presets;
