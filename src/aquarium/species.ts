import { presets, type Preset } from "./presets";
import type { AquariumSettings, SpeciesDefinition, SpeciesId } from "./types";

export const SPECIES: SpeciesDefinition[] = [
  {
    id: "veilglass", name: "Veilglass Runner", adultSize: "28–35 cm", description: "Pink and green light traces the organs beneath its glassy scales.",
    length: 1.14, height: 0.30, depth: 0.21, defaultCount: 8, maxCount: 40,
    cruiseSpeed: 0.88, minSpeed: .06, maxSpeed: 1.85, turnRate: 2.6,
    preferredDepth: [-1, 2.8], sizeVariation: .13, tailStyle: "fork",
    behaviourWeights: { explore: 28, depth: 16, hover: 7, turn: 12, dart: 18, plant: 12 },
  },
  {
    id: "petalwing", name: "Petalwing Drifter", adultSize: "24–38 cm", description: "Broad petal fins catch the currents beneath floating gardens.",
    length: 1.21, height: 0.29, depth: 0.22, defaultCount: 5, maxCount: 40,
    cruiseSpeed: 0.32, minSpeed: .06, maxSpeed: 0.67, turnRate: 1.65,
    preferredDepth: [0.4, 3.4], sizeVariation: .13, tailStyle: "veil",
    behaviourWeights: { explore: 28, depth: 16, hover: 23, turn: 12, dart: 4, plant: 12 },
  },
  {
    id: "helixplume", name: "Helixplume Swimmer", adultSize: "30–48 cm", description: "Ribbon fins spiral along its sides as it cruises between kelp blades.",
    length: 1.48, height: 0.33, depth: 0.27, defaultCount: 5, maxCount: 40,
    cruiseSpeed: 0.55, minSpeed: .06, maxSpeed: 1.16, turnRate: 1.65,
    preferredDepth: [-2, 2], sizeVariation: .13, tailStyle: "fork",
    behaviourWeights: { explore: 28, depth: 16, hover: 7, turn: 12, dart: 4, plant: 12 },
  },
  {
    id: "frillspine", name: "Frillspine Gnasher", adultSize: "32–45 cm", description: "Fanged vent hunter with electric field sensors along its frills.",
    length: 1.45, height: 0.43, depth: 0.26, defaultCount: 4, maxCount: 40,
    cruiseSpeed: 0.72, minSpeed: .06, maxSpeed: 1.51, turnRate: 2.6,
    preferredDepth: [-2.6, 1.5], sizeVariation: .13, tailStyle: "fork",
    behaviourWeights: { explore: 28, depth: 16, hover: 7, turn: 12, dart: 18, plant: 12 },
  },
  {
    id: "chitinback", name: "Chitinback Forager", adultSize: "25–40 cm", description: "Overlapping plates protect this filter feeder as it sifts the silt.",
    length: 1.23, height: 0.42, depth: 0.22, defaultCount: 7, maxCount: 40,
    cruiseSpeed: 0.4, minSpeed: .06, maxSpeed: 0.84, turnRate: 1.65,
    preferredDepth: [-3.6, -1.9], sizeVariation: .13, tailStyle: "fork",
    behaviourWeights: { explore: 28, depth: 16, hover: 23, turn: 12, dart: 4, graze: 32 },
  },
  {
    id: "crownspike", name: "Crownspike Navigator", adultSize: "40–62 cm", description: "A crown of sensory spines maps the ridges above the vents.",
    length: 1.89, height: 0.45, depth: 0.34, defaultCount: 3, maxCount: 40,
    cruiseSpeed: 0.59, minSpeed: .06, maxSpeed: 1.24, turnRate: 1.65,
    preferredDepth: [-2, 2.6], sizeVariation: .13, tailStyle: "fork",
    behaviourWeights: { explore: 28, depth: 16, hover: 7, turn: 12, dart: 4, plant: 12 },
  },
  {
    id: "orbitlure", name: "Orbitlure Lanternfish", adultSize: "18–26 cm", description: "A pulsing golden lure draws prey through the twilight zone.",
    length: 0.86, height: 0.24, depth: 0.15, defaultCount: 10, maxCount: 40,
    cruiseSpeed: 0.46, minSpeed: .06, maxSpeed: 0.97, turnRate: 1.65,
    preferredDepth: [-1.8, 1.8], sizeVariation: .13, tailStyle: "fork",
    behaviourWeights: { explore: 28, depth: 16, hover: 23, turn: 12, dart: 4, plant: 12 },
  },
  {
    id: "discveil", name: "Discveil Courier", adultSize: "22–34 cm", description: "Flexible disc fins carry it silently through flooded caverns.",
    length: 1.1, height: 0.22, depth: 0.20, defaultCount: 7, maxCount: 40,
    cruiseSpeed: 0.91, minSpeed: .06, maxSpeed: 1.91, turnRate: 2.6,
    preferredDepth: [-2.7, 2.6], sizeVariation: .13, tailStyle: "fork",
    behaviourWeights: { explore: 28, depth: 16, hover: 7, turn: 12, dart: 18, plant: 12 },
  },
  {
    id: "neon",
    name: "Neon Tetra",
    scientificName: "Paracheirodon innesi",
    description: "Small, quick mid-water swimmers with an electric-blue lateral line and a red tail flash.",
    length: 0.82,
    height: 0.24,
    depth: 0.14,
    defaultCount: 5,
    maxCount: 80,
    cruiseSpeed: 0.72,
    minSpeed: 0.12,
    maxSpeed: 1.75,
    turnRate: 2.7,
    preferredDepth: [-1.7, 2.8],
    sizeVariation: 0.13,
    tailStyle: "fork",
    behaviourWeights: { explore: 26, plant: 16, depth: 14, hover: 7, turn: 13, dart: 17, pause: 7 },
  },
  {
    id: "guppy",
    name: "Guppy",
    scientificName: "Poecilia reticulata",
    description: "Curious surface-oriented fish; males carry a broad, spotted fan tail and iridescent flanks.",
    length: 0.9,
    height: 0.27,
    depth: 0.16,
    defaultCount: 3,
    maxCount: 56,
    cruiseSpeed: 0.58,
    minSpeed: 0.08,
    maxSpeed: 1.35,
    turnRate: 2.35,
    preferredDepth: [0.1, 3.5],
    sizeVariation: 0.18,
    tailStyle: "fan",
    behaviourWeights: { explore: 24, plant: 22, depth: 10, hover: 15, turn: 12, dart: 7, pause: 10 },
  },
  {
    id: "betta",
    name: "Betta",
    scientificName: "Betta splendens",
    description: "A deliberate, solitary swimmer with flowing veil fins, long hovers, and unhurried turns.",
    length: 1.12,
    height: 0.36,
    depth: 0.19,
    defaultCount: 1,
    maxCount: 6,
    cruiseSpeed: 0.4,
    minSpeed: 0.04,
    maxSpeed: 1.08,
    turnRate: 1.45,
    preferredDepth: [-0.4, 3.45],
    sizeVariation: 0.1,
    tailStyle: "veil",
    behaviourWeights: { explore: 15, plant: 21, depth: 10, hover: 25, turn: 13, dart: 3, pause: 13 },
  },
  {
    id: "angelfish",
    name: "Angelfish",
    scientificName: "Pterophyllum scalare",
    description: "Tall, laterally compressed silver discs with dark vertical bars and elegant trailing fins.",
    length: 1.12,
    height: 0.76,
    depth: 0.16,
    defaultCount: 2,
    maxCount: 24,
    cruiseSpeed: 0.43,
    minSpeed: 0.06,
    maxSpeed: 1.12,
    turnRate: 1.35,
    preferredDepth: [-1.65, 1.8],
    sizeVariation: 0.15,
    tailStyle: "delta",
    behaviourWeights: { explore: 22, plant: 18, depth: 19, hover: 19, turn: 12, dart: 2, pause: 8 },
  },
  {
    id: "goldfish",
    name: "Goldfish",
    scientificName: "Carassius auratus",
    description: "A rounded, burnished-orange body with a broad double tail and an interest in the substrate.",
    length: 1.28,
    height: 0.46,
    depth: 0.31,
    defaultCount: 1,
    maxCount: 16,
    cruiseSpeed: 0.47,
    minSpeed: 0.07,
    maxSpeed: 1.2,
    turnRate: 1.55,
    preferredDepth: [-2.75, 2.3],
    sizeVariation: 0.16,
    tailStyle: "veil",
    behaviourWeights: { explore: 22, plant: 10, depth: 12, hover: 10, turn: 10, dart: 5, pause: 8, graze: 23 },
  },
  {
    id: "danio",
    name: "Zebra Danio",
    scientificName: "Danio rerio",
    description: "Energetic, slim fish with longitudinal indigo stripes and short bursts across open water.",
    length: 0.9,
    height: 0.25,
    depth: 0.14,
    defaultCount: 4,
    maxCount: 80,
    cruiseSpeed: 0.88,
    minSpeed: 0.15,
    maxSpeed: 2.05,
    turnRate: 3.1,
    preferredDepth: [0.2, 3.55],
    sizeVariation: 0.12,
    tailStyle: "fork",
    behaviourWeights: { explore: 26, plant: 7, depth: 12, hover: 4, turn: 14, dart: 31, pause: 6 },
  },
  {
    id: "corydoras",
    name: "Corydoras Catfish",
    scientificName: "Corydoras paleatus",
    description: "Armored bottom dwellers with sensitive barbels, speckled flanks, and peaceful grazing pauses.",
    length: 1.02,
    height: 0.32,
    depth: 0.23,
    defaultCount: 2,
    maxCount: 48,
    cruiseSpeed: 0.38,
    minSpeed: 0.03,
    maxSpeed: 1.12,
    turnRate: 1.8,
    preferredDepth: [-4.2, -3.5],
    sizeVariation: 0.12,
    tailStyle: "round",
    behaviourWeights: { explore: 13, plant: 9, depth: 3, hover: 5, turn: 9, dart: 4, pause: 11, graze: 31, rest: 15 },
  },
  {
    id: "blueTang", name: "Royal Blue Tang", scientificName: "Paracanthurus hepatus",
    description: "Blue flanks, a black palette marking and a yellow tail. Cruises open water.",
    length: 1.26, height: 0.55, depth: 0.19, defaultCount: 5, maxCount: 26,
    cruiseSpeed: 0.84, minSpeed: .06, maxSpeed: 1.68, turnRate: 2,
    preferredDepth: [-2.4, 2.5], sizeVariation: .12, tailStyle: "delta",
    behaviourWeights: { explore: 31, plant: 14, depth: 14, hover: 14, turn: 12, dart: 6, pause: 9 },
  },
  {
    id: "clownfish", name: "Ocellaris Clownfish", scientificName: "Amphiprion ocellaris",
    description: "Orange with three white bars. Returns to a favourite anemone.",
    length: 0.78, height: 0.32, depth: 0.19, defaultCount: 6, maxCount: 22,
    cruiseSpeed: 0.44, minSpeed: .06, maxSpeed: 0.88, turnRate: 2,
    preferredDepth: [-3.4, -.6], sizeVariation: .12, tailStyle: "round",
    behaviourWeights: { explore: 31, plant: 14, depth: 14, hover: 14, turn: 12, dart: 6, pause: 9 },
  },
  {
    id: "yellowTang", name: "Yellow Tang", scientificName: "Zebrasoma flavescens",
    description: "A bright lemon disc that grazes along the reef.",
    length: 1, height: 0.59, depth: 0.19, defaultCount: 3, maxCount: 20,
    cruiseSpeed: 0.56, minSpeed: .06, maxSpeed: 1.12, turnRate: 2,
    preferredDepth: [-2.4, 2.5], sizeVariation: .12, tailStyle: "delta",
    behaviourWeights: { explore: 31, plant: 14, depth: 14, hover: 14, turn: 12, dart: 6, pause: 9, graze: 22 },
  },
  {
    id: "moorish", name: "Moorish Idol", scientificName: "Zanclus cornutus",
    description: "Black and ivory bands with a long trailing dorsal streamer.",
    length: 1.13, height: 0.66, depth: 0.19, defaultCount: 2, maxCount: 14,
    cruiseSpeed: 0.59, minSpeed: .06, maxSpeed: 1.18, turnRate: 2,
    preferredDepth: [-2.4, 2.5], sizeVariation: .12, tailStyle: "delta",
    behaviourWeights: { explore: 31, plant: 14, depth: 14, hover: 14, turn: 12, dart: 6, pause: 9 },
  },
  {
    id: "butterfly", name: "Copperband Butterflyfish", scientificName: "Chelmon rostratus",
    description: "Narrow copper bands, a long snout and a false eye spot.",
    length: 0.98, height: 0.56, depth: 0.19, defaultCount: 3, maxCount: 18,
    cruiseSpeed: 0.49, minSpeed: .06, maxSpeed: 0.98, turnRate: 2,
    preferredDepth: [-2.4, 2.5], sizeVariation: .12, tailStyle: "delta",
    behaviourWeights: { explore: 31, plant: 14, depth: 14, hover: 14, turn: 12, dart: 6, pause: 9 },
  },
  {
    id: "gramma", name: "Royal Gramma", scientificName: "Gramma loreto",
    description: "Purple and gold, lingering near rock shelters.",
    length: 0.69, height: 0.23, depth: 0.14, defaultCount: 5, maxCount: 32,
    cruiseSpeed: 0.51, minSpeed: .06, maxSpeed: 1.02, turnRate: 2,
    preferredDepth: [-3.4, -.6], sizeVariation: .12, tailStyle: "round",
    behaviourWeights: { explore: 31, plant: 14, depth: 14, hover: 14, turn: 12, dart: 6, pause: 9 },
  },
];

export const SPECIES_BY_ID = Object.fromEntries(
  SPECIES.map((species) => [species.id, species]),
) as Record<SpeciesId, SpeciesDefinition>;

export function totalFish(settings: AquariumSettings): number {
  return SPECIES.reduce((total, species) => total + settings.stock[species.id], 0);
}

export const MAX_TOTAL_FISH = 180;

const marineSpecies = new Set<SpeciesId>(["blueTang", "clownfish", "yellowTang", "moorish", "butterfly", "gramma"]);

const alienHomes: Partial<Record<SpeciesId, Preset>> = {
  veilglass: "bloom", petalwing: "bloom", helixplume: "bloom",
  frillspine: "vents", chitinback: "vents", crownspike: "vents",
  orbitlure: "twilight", discveil: "twilight",
};

export function availableSpecies(preset: Preset) {
  const profile = presets[preset];
  return SPECIES.filter(({ id }) => "alien" in profile ? alienHomes[id] === preset
    : !alienHomes[id] && marineSpecies.has(id) === profile.marine);
}

export function stockForWater(preset: Preset, saved?: Partial<AquariumSettings["stock"]>) {
  const allowed = new Set(availableSpecies(preset).map(s => s.id));
  const stock = {} as AquariumSettings["stock"];
  let remaining = MAX_TOTAL_FISH;
  for (const { id, defaultCount, maxCount } of SPECIES) {
    const value = saved?.[id];
    const count = typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : defaultCount;
    stock[id] = allowed.has(id) ? Math.min(count, maxCount, remaining) : 0;
    remaining -= stock[id];
  }
  return stock;
}

export function selectHabitat(settings: AquariumSettings, preset: Preset): Partial<AquariumSettings> {
  const profile = presets[preset];
  const alternateStock = { ...settings.alternateStock };
  for (const { id } of availableSpecies(settings.preset)) alternateStock[id] = settings.stock[id];
  return {
    preset, vegetation: { ...profile.planting },
    stock: stockForWater(preset, alternateStock), alternateStock,
  };
}
