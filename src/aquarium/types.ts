export type SpeciesId =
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

/** 1 = the habitat exactly as grown; 0 removes that group entirely. */
export const DEFAULT_VEGETATION: Record<VegetationKind, number> = {
  vallisneria: 1,
  carpet: 1,
  rosettes: 1,
  stems: 1,
  ferns: 1,
  anubias: 1,
};

export interface SpeciesDefinition {
  id: SpeciesId;
  name: string;
  scientificName: string;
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
  stock: Record<SpeciesId, number>;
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

export const TANK = {
  minX: -8.35,
  maxX: 8.35,
  minY: -4.25,
  maxY: 3.95,
  minZ: -3.25,
  maxZ: 3.25,
  floorY: -4.35,
  surfaceY: 4.65,
  width: 18,
  height: 10,
  depth: 8,
} as const;

export const DEFAULT_SETTINGS: AquariumSettings = {
  stock: {
    neon: 5,
    guppy: 3,
    betta: 1,
    angelfish: 2,
    goldfish: 1,
    danio: 4,
    corydoras: 2,
  },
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
