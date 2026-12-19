import { smoothstep } from "./noise";
import { TANK } from "./types";

// The single active tank shares this profile across meshes, shadows and swimming.
let relief = 1;
export function setRelief(value: number) { relief = value; }

/**
 * Height of the sand surface at a world (x, z) position.
 * The substrate slopes upward toward the back glass and gathers in gentle side
 * mounds, which gives the aquascape depth. Plants, rocks, pebbles and bottom
 * dwelling fish all sample this one function so they sit on the same ground.
 */
export function substrateHeight(x: number, z: number): number {
  const base = TANK.floorY + 0.12;
  const back = smoothstep(1.5, -4.0, z);
  // A shallow winding channel narrows toward the rear between the banks.
  const channel = Math.abs(x - 0.76 * Math.sin(z * 0.85));
  const bank = smoothstep(1.1 - 0.45 * back, 4.7 - back, channel);
  const slope = back * (0.66 + 0.48 * bank) + 0.18 * bank * smoothstep(3.8, 0, z);
  const left = Math.exp(-(((x + 7.2) / 2.4) ** 2));
  const right = Math.exp(-(((x - 7.4) / 2.2) ** 2));
  const mounds = (0.46 * left + 0.37 * right) * (0.35 + 0.65 * back);
  const dunes =
    (Math.sin(x * 0.9 + z * 0.55) * 0.045 + Math.sin(z * 1.7 - x * 0.4) * 0.03 + Math.sin(x * 2.3 + z * 1.9) * 0.012) *
    smoothstep(4.0, 2.5, z);
  return base + relief * (slope + mounds) + dunes;
}
