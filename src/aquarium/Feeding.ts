import * as THREE from "three";
import type { Fish } from "./Fish";
import { substrateHeight } from "./terrain";
import { TANK, type SpeciesId } from "./types";

// Lowest feeding height, detection radius and fraction of burst speed.
const habits: Record<SpeciesId, [number, number, number]> = {
  veilglass: [-1, 4, .78], petalwing: [0.4, 4, .78], helixplume: [-2, 4, .78], frillspine: [-2.6, 4, .78], chitinback: [-3.6, 4, .78], crownspike: [-2, 4, .78], orbitlure: [-1.8, 4, .78], discveil: [-2.7, 4, .78],
  blueTang: [-3.5, 4, .75], clownfish: [-3.5, 4, .75], yellowTang: [-3.5, 4, .75], moorish: [-3.5, 4, .75], butterfly: [-3.5, 4, .75], gramma: [-3.5, 4, .75],
  danio: [0, 4.2, .75], guppy: [.6, 3.8, .85], betta: [1, 3.6, .82],
  neon: [-1.8, 3.2, .68], angelfish: [-2, 3.8, .74], goldfish: [-3.6, 4, .86],
  corydoras: [-5, 4.5, .72],
};

export class Feeding {
  readonly group = new THREE.Group();
  private readonly geometry = new THREE.IcosahedronGeometry(.06, 0);
  private readonly material = new THREE.MeshStandardMaterial({ color: 0xf6ae53, roughness: .9 });
  private readonly flakes = Array.from({ length: 9 }, () => {
    const mesh = new THREE.Mesh(this.geometry, this.material);
    mesh.visible = false;
    this.group.add(mesh);
    return { mesh, age: 0, float: 0, rate: 0, settled: false, owner: null as Fish | null, lease: 0 };
  });
  private cooldown = 0;

  drop(x: number, z: number) {
    const free = this.flakes.filter(f => !f.mesh.visible);
    if (this.cooldown > 0 || free.length < 3) return false;
    this.cooldown = 4;
    for (let i = 0; i < 3; i++) {
      const f = free[i];
      f.mesh.visible = true;
      f.mesh.position.set(x + (i - 1) * .24, TANK.surfaceY - .07, z + Math.random() * .5 - .25);
      f.age = 0;
      f.float = 1 + Math.random() * 1.7;
      f.rate = .32 + i * .095;
      f.settled = false;
    }
    return true;
  }

  update(dt: number, fish: Fish[]) {
    this.cooldown -= dt;
    let active = 0;
    for (const f of this.flakes) {
      if (!f.mesh.visible) continue;
      const p = f.mesh.position;
      f.age += dt;
      if (f.settled) p.y = substrateHeight(p.x, p.z) + .04;
      else {
        const t = f.age - f.float;
        p.x += Math.sin(t * .9 + f.rate * 21) * .14 * dt;
        p.z += Math.cos(t * 1.2) * .065 * dt;
        p.y -= f.rate * THREE.MathUtils.smoothstep(t, 0, 1.6) * dt;
        f.mesh.rotation.set(t * .8, t, Math.sin(t * 2) * .7);
        const bed = substrateHeight(p.x, p.z) + .04;
        if (p.y <= bed) {
          p.y = bed;
          f.settled = true;
          f.mesh.rotation.x = f.mesh.rotation.z = 0;
        }
      }
      const fade = Math.min(1, (43 - f.age) / 4);
      f.mesh.scale.set(1.15, .46, .8).multiplyScalar(Math.max(0, fade));
      const owner = f.owner;
      if (fade <= 0 || owner?.canBite(p)) f.mesh.visible = false;
      if (!owner) continue;
      f.lease -= dt;
      if (!f.mesh.visible || owner.removing || f.lease <= 0 || p.y < habits[owner.species][0]) {
        owner.food = null;
        owner.feedDelay = 7;
        f.owner = null;
      } else active++;
    }
    for (const f of this.flakes) {
      if (active >= 2) break;
      if (!f.mesh.visible || f.owner || f.age < .45 || f.age > 39) continue;
      const p = f.mesh.position;
      let best = Infinity;
      for (const candidate of fish) {
        if (candidate.removing || candidate.food || candidate.feedDelay > 0) continue;
        if (f.settled !== (candidate.species === "corydoras")) continue;
        const [low, radius] = habits[candidate.species];
        const distance = candidate.position.distanceTo(p);
        if (p.y >= low && distance < radius && distance < best) {
          best = distance;
          f.owner = candidate;
        }
      }
      if (f.owner) {
        f.owner.food = p;
        f.owner.feedPace = habits[f.owner.species][2];
        f.lease = 9;
        active++;
      }
    }
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
