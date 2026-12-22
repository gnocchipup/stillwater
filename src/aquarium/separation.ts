import { Vector3 } from "three";
import type { Fish } from "./Fish";

// Project a rotated ellipsoid onto a unit axis. Thin fish can pass side by
// side much closer than nose to nose, even when their silhouettes overlap.
function radius(fish: Fish, axis: Vector3) {
  const [forward, up, side] = fish.bodyAxes;
  return Math.sqrt(forward.dot(axis) ** 2 + up.dot(axis) ** 2 + side.dot(axis) ** 2);
}

const delta = new Vector3();
const normal = new Vector3();
const axis = new Vector3();
const before = new Vector3();

function displace(fish: Fish, distance: number) {
  before.copy(fish.position);
  fish.position.addScaledVector(normal, distance);
  fish.constrainPosition();
  return before.subVectors(fish.position, before).dot(normal);
}

function separate(a: Fish, b: Fish) {
  delta.subVectors(a.position, b.position);
  const reach = a.bodyAxes[0].length() + b.bodyAxes[0].length();
  if (delta.lengthSq() >= reach * reach) return false;

  // Try the centre line, both local frames and the common perpendicular
  // of the two spines. Prefer the smallest displacement, without bouncing.
  let correction = Infinity;
  for (let i = 0; i < 8; i++) {
    if (i < 3) axis.copy(a.bodyAxes[i]);
    else if (i < 6) axis.copy(b.bodyAxes[i - 3]);
    else if (i === 6) axis.crossVectors(a.bodyAxes[0], b.bodyAxes[0]);
    else axis.copy(delta);
    if (axis.lengthSq() < 1e-10) continue;
    axis.normalize();
    const distance = delta.dot(axis);
    const overlap = radius(a, axis) + radius(b, axis) - Math.abs(distance);
    if (overlap < 1e-6) return false;
    if (overlap < correction) {
      correction = overlap;
      normal.copy(axis).multiplyScalar(distance < 0 ? -1 : 1);
    }
  }
  if (!Number.isFinite(correction)) return false;
  // Give any movement blocked by glass or substrate to the other fish.
  const movedA = displace(a, correction * .5);
  const movedB = displace(b, movedA - correction);
  const residual = correction - movedA + movedB;
  if (residual > 1e-6) displace(a, residual);
  return true;
}

export function separateFish(fish: readonly Fish[]) {
  const ordered = fish.slice();
  let reach = 0;
  for (const f of fish) {
    f.updateBodyAxes();
    reach = Math.max(reach, 2 * f.bodyAxes[0].length());
  }
  for (let pass = 0; pass < 3; pass++) {
    ordered.sort((a,b) => a.position.z - b.position.z);
    let changed = false;
    for (let i = 1; i < fish.length; i++) {
      for (let j = i - 1; j >= 0; j--) {
        if (ordered[i].position.z - ordered[j].position.z > reach) break;
        if (separate(ordered[i], ordered[j])) changed = true;
      }
    }
    if (!changed) break;
  }
}
