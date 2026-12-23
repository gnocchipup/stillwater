import { presets } from "./presets";
import { DEFAULT_SETTINGS, VEGETATION_KINDS, type AquariumSettings } from "./types";
import { MAX_TOTAL_FISH, stockForWater } from "./species";

const key = "stillwater.aquarium.v1";
export const newSeed = () => Math.floor(Math.random() * 2 ** 32);

export function loadSettings(): AquariumSettings {
  const settings = structuredClone(DEFAULT_SETTINGS);
  settings.habitatSeed = newSeed();
  settings.fishSeed = newSeed();
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? "{}") ?? {};
    if (typeof data.preset === "string" && Object.keys(presets).includes(data.preset)) settings.preset = data.preset;
    const ranges = {
      habitatSeed: [0, 0xffffffff], fishSeed: [0, 0xffffffff],
      lighting: [0.4, 1.5], particleDensity: [0, 1], animationSpeed: [0.35, 1.6],
      volume: [0, 1], dofIntensity: [0, 1], dofFocus: [-3.5, 3.5],
      dofAperture: [0.1, 2], dofMaxBlur: [1, 7],
    };
    for (const field of Object.keys(ranges) as Array<keyof typeof ranges>) {
      const [min, max] = ranges[field];
      const value = data[field];
      if (Number.isFinite(value) && value >= min && value <= max) settings[field] = value;
    }
    for (const [field, value] of Object.entries(settings)) {
      if (typeof value === "boolean" && typeof data[field] === "boolean")
        Object.assign(settings, { [field]: data[field] });
    }
    if (["auto", "high", "balanced", "eco"].includes(data.quality)) settings.quality = data.quality;
    if (["low", "standard"].includes(data.dofQuality)) settings.dofQuality = data.dofQuality;
    settings.stock = stockForWater(settings.preset, data.stock);
    // Keep previously mixed species available in their own water type.
    const other: AquariumSettings["stock"] = { ...DEFAULT_SETTINGS.stock };
    settings.alternateStock = {};
    for (const id of Object.keys(other) as Array<keyof typeof other>) {
      if (!settings.stock[id] && data.stock?.[id] > 0 && !data.alternateStock?.[id]) {
        settings.alternateStock[id] = data.stock[id];
      } else if (Number.isInteger(data.alternateStock?.[id])) settings.alternateStock[id] = data.alternateStock[id];
    }
    // Missing entries use each species’ default count when first selected.
    for (const kind of VEGETATION_KINDS) {
      const density = data.vegetation?.[kind];
      if (Number.isFinite(density) && density >= 0 && density <= 1) settings.vegetation[kind] = density;
    }
    // Rock placement avoids the fish present at regeneration. Replay those same exclusions.
    if (Array.isArray(data.clearances)) settings.clearances = data.clearances.slice(0, MAX_TOTAL_FISH)
      .filter((p: unknown) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite));
  } catch { /* Storage can be unavailable for local files. */ }
  return settings;
}

export function saveSettings(settings: AquariumSettings) {
  try { localStorage.setItem(key, JSON.stringify(settings)); } catch { /* Session only. */ }
}
