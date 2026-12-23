export type SpeciesId =
  | "veilglass" | "petalwing" | "helixplume" | "frillspine" | "chitinback" | "crownspike" | "orbitlure" | "discveil"
  | "blueTang" | "clownfish" | "yellowTang" | "moorish" | "butterfly" | "gramma"
  | "neon"
  | "guppy"
  | "betta"
  | "angelfish"
  | "goldfish"
  | "danio"
  | "corydoras";

export type FishBehaviour =
  | "explore"
  | "hover"
  | "plant"
  | "depth"
  | "approach"
  | "inspect"
  | "depart"
  | "turn"
  | "dart"
  | "pause"
  | "graze"
  | "rest";

export type QualityMode = "auto" | "high" | "balanced" | "eco";
export type DofQuality = "standard" | "low";

/** Independently adjustable plant groups in the aquascape. */
export type VegetationKind = "vallisneria" | "carpet" | "rosettes" | "stems" | "ferns" | "anubias";

export const VEGETATION_KINDS: readonly VegetationKind[] = [
  "vallisneria", "carpet", "rosettes", "stems", "ferns", "anubias",
];

/**
 * Every slider opens at half of what the planting can grow, so the tank starts with the classic
 * single-pass planting and can be pushed to 100% for a much denser aquascape.
 * (Kept in sync with VEGETATION_PASSES in plants.ts: 1 / passes.)
 */
export const DEFAULT_VEGETATION: Record<VegetationKind, number> = {
  vallisneria: 0.5,
  carpet: 0.5,
  rosettes: 0.5,
  stems: 0.5,
  ferns: 0.5,
  anubias: 0.5,
};

export interface SpeciesDefinition {
  id: SpeciesId;
  name: string;
  scientificName?: string;
  adultSize?: string;
  description: string;
  length: number;
  height: number;
  depth: number;
  defaultCount: number;
  maxCount: number;
  cruiseSpeed: number;
  minSpeed: number;
  maxSpeed: number;
  turnRate: number;
  preferredDepth: [number, number];
  sizeVariation: number;
  tailStyle: "fork" | "fan" | "veil" | "round" | "delta";
  behaviourWeights: Partial<Record<FishBehaviour, number>>;
}

export interface AquariumSettings {
  preset: import("./presets").Preset;
  habitatSeed: number;
  fishSeed: number;
  clearances: number[][];
  alternateStock?: Partial<Record<SpeciesId, number>>;
  stock: Record<SpeciesId, number>;
  cinematic: boolean;
  curiosity: boolean;
  automaticLight: boolean;
  lighting: number;
  particleDensity: number;
  animationSpeed: number;
  caustics: boolean;
  bubbles: boolean;
  plantMotion: boolean;
  vegetation: Record<VegetationKind, number>;
  audioEnabled: boolean;
  volume: number;
  clockEnabled: boolean;
  quality: QualityMode;
  dofEnabled: boolean;
  dofIntensity: number;
  dofFocus: number;
  dofAperture: number;
  dofMaxBlur: number;
  dofQuality: DofQuality;
  dofFollowFish: boolean;
}

export interface EngineStats {
  fps: number;
  quality: "high" | "balanced" | "eco";
  fishCount: number;
}

const depth = 72;
const frontZ = 4;
export const TANK = {
  depth, frontZ,
  centerZ: frontZ - depth / 2,
  backZ: frontZ - depth,
  minX: -8.35,
  maxX: 8.35,
  minY: -4.25,
  maxY: 3.95,
  minZ: frontZ - depth + .75,
  maxZ: frontZ - .75,
  floorY: -4.35,
  surfaceY: 4.65,
  width: 18,
  height: 10,
} as const;

export const DEFAULT_SETTINGS: AquariumSettings = {
  preset: "stillwater",
  habitatSeed: 0,
  fishSeed: 0,
  clearances: [],
  stock: {
    veilglass: 0, petalwing: 0, helixplume: 0, frillspine: 0, chitinback: 0, crownspike: 0, orbitlure: 0, discveil: 0,
    blueTang: 0, clownfish: 0, yellowTang: 0, moorish: 0, butterfly: 0, gramma: 0,
    neon: 5,
    guppy: 3,
    betta: 1,
    angelfish: 2,
    goldfish: 1,
    danio: 4,
    corydoras: 2,
  },
  cinematic: false,
  curiosity: false,
  automaticLight: false,
  lighting: 1,
  particleDensity: 0.65,
  animationSpeed: 1,
  caustics: true,
  bubbles: true,
  plantMotion: true,
  vegetation: { ...DEFAULT_VEGETATION },
  audioEnabled: false,
  volume: 0.35,
  clockEnabled: true,
  quality: "auto",
  dofEnabled: true,
  dofIntensity: 0.55,
  dofFocus: 0,
  dofAperture: 0.7,
  dofMaxBlur: 4,
  dofQuality: "standard",
  dofFollowFish: false,
};
