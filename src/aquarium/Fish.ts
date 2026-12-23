import { mulberry32 } from "./noise";
import * as THREE from "three";
import { FIN_FLUTTER, getFishGeometry } from "./fishGeometry";
import { createBodyMaterial, createFinMaterial, createFishUniforms } from "./fishMaterials";
import type { FishUniforms } from "./fishMaterials";
import { SPECIES_BY_ID } from "./species";
import { substrateHeight } from "./terrain";
import { getFishTextures } from "./textures";
import { TANK } from "./types";
import type { FishBehaviour, SpeciesDefinition, SpeciesId } from "./types";

export interface SwimObstacle {
  position: THREE.Vector3;
  radius: number;
}

export interface FishUpdateContext {
  dt: number;
  night: number;
  realDt: number;
  elapsed: number;
  fish: Fish[];
  plantZones: THREE.Vector3[];
  obstacles: SwimObstacle[];
  anemones?: THREE.Vector3[];
  reducedMotion: boolean;
}

const UP = new THREE.Vector3(0, 1, 0);
const FORWARD = new THREE.Vector3(1, 0, 0);
let nextFishId = 1;

/** Global size multiplier so fish read clearly against the large aquascape. */
const FISH_SCALE = 1.3;

/** Tail-beat tempo per species (larger, calmer fish beat more slowly). */
const BEAT: Record<SpeciesId, number> = {
  veilglass: 1.24, petalwing: 0.68, helixplume: 0.91, frillspine: 1.08, chitinback: 0.76, crownspike: 0.95, orbitlure: 0.82, discveil: 1.27,
  blueTang: .92, clownfish: .92, yellowTang: .92, moorish: .92, butterfly: .92, gramma: .92,
  neon: 1, guppy: 1, betta: 0.72, angelfish: 0.6, goldfish: 0.7, danio: 1.2, corydoras: 0.85,
};

function random(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

const visibleLimit = -15.5;

/** Randomly round a batch to 35/35/20/10, then mix species across the four zones. */
export function startingDepths(count: number): number[] {
  const offset = Math.random();
  const depths = Array.from({ length: count }, (_, i) => {
    const fraction = (i + offset) / count;
    if (fraction < .35) return random(-3, TANK.maxZ - .5);
    if (fraction < .70) return random(visibleLimit, -3);
    if (fraction < .90) return random(-40, visibleLimit);
    return random(TANK.minZ + 1, -40);
  });
  for (let i = depths.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [depths[i], depths[j]] = [depths[j], depths[i]];
  }
  return depths;
}

export class Fish {
  readonly id = nextFishId++;
  readonly species: SpeciesId;
  readonly definition: SpeciesDefinition;
  readonly root = new THREE.Group();
  readonly position = new THREE.Vector3();
  readonly destination = new THREE.Vector3();
  readonly direction = new THREE.Vector3(1, 0, 0);
  readonly velocity = new THREE.Vector3();

  navigationSeed = (Math.random() * 0xffffffff) >>> 0;
  nextTriggerInterval = random(60, 300);
  behaviour: FishBehaviour = "explore";
  removing = false;
  readyToDispose = false;

  private readonly rig = new THREE.Group();
  private readonly bodyMaterial: THREE.MeshStandardMaterial;
  private readonly finMaterial: THREE.MeshStandardMaterial;
  private readonly uniforms: FishUniforms;
  private readonly desiredDirection = new THREE.Vector3(1, 0, 0);
  private readonly toDestination = new THREE.Vector3();
  private readonly avoidance = new THREE.Vector3();
  private readonly scratch = new THREE.Vector3();
  private readonly relativeVelocity = new THREE.Vector3();
  private readonly passing = new THREE.Vector3();
  // Scaled half-axes of the torso, excluding the flexible fins.
  readonly bodyAxes = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  private readonly bodyRotation = new THREE.Quaternion();
  private readonly axisY = new THREE.Vector3();
  private readonly axisZ = new THREE.Vector3();
  private readonly orientationMatrix = new THREE.Matrix4();
  private readonly targetQuaternion = new THREE.Quaternion();
  private readonly size: number;
  private readonly floorClearance: number;
  private readonly bendPhase = random(0, Math.PI * 2);
  private triggerElapsed = 0;
  private stateTimer = random(3, 13);
  private speed: number;
  private targetSpeed: number;
  private readonly cruiseMultiplier = random(0.84, 1.16);
  private readonly curiosity = random(0.07, 0.28);
  private readonly sociability = random(0.65, 1);
  private readonly schoolCentre = new THREE.Vector3();
  private readonly schoolHeading = new THREE.Vector3();
  private visitCooldown = 0;
  private readonly turnMultiplier = random(0.85, 1.18);
  private swimPhase = random(0, Math.PI * 2);
  private hoverPhase = random(0, Math.PI * 2);
  private bank = 0;
  private turnBend = 0;
  private lastYaw = 0;
  private age = 0;
  private removalAge = 0;
  private reducedMotion = false;

  private readonly setDetail: (distant: boolean) => void;
  private readonly home = new THREE.Vector3();
  // Travel uses live randomness, independent of the habitat and paint seeds.
  private readonly visit = new THREE.Vector3();
  private trip: "home" | "outward" | "visiting" | "returning" = "home";
  private tripTimer = random(35, 840);
  private pending = 0;
  private realPending = 0;

  constructor(species: SpeciesId, readonly variant: number, paintSeed: number, readonly slot = 0, startZ = 0) {
    const paint = mulberry32(paintSeed);
    this.species = species;
    this.definition = SPECIES_BY_ID[species];
    this.size = FISH_SCALE * (1 + (paint() * 2 - 1) * this.definition.sizeVariation);
    this.floorClearance = species === "corydoras" ? 0.17 : 0.55;
    this.speed = this.definition.cruiseSpeed * random(0.45, 1.05);
    this.targetSpeed = this.speed;
    this.root.name = `${this.definition.name} ${this.id}`;
    this.root.add(this.rig);

    // Geometry and textures are shared per species/variant; only light-weight materials are per fish
    // because each fish animates its own swim wave through its own uniforms.
    const geometry = getFishGeometry(this.definition);
    const textures = getFishTextures(species, variant);
    this.uniforms = createFishUniforms(this.definition.length, FIN_FLUTTER[species], this.bendPhase, species, paintSeed);
    this.bodyMaterial = createBodyMaterial(textures, this.uniforms, 0.9 + paint() * 0.16);
    this.finMaterial = createFinMaterial(textures, this.uniforms);
    if (species === "veilglass") {
      this.bodyMaterial.transparent = true;
      this.bodyMaterial.opacity = .74;
    }

    const body = new THREE.Mesh(geometry.body, this.bodyMaterial);
    body.renderOrder = 2;
    const eyes = new THREE.Mesh(geometry.eyes, textures.eyeMaterial);
    eyes.renderOrder = 2;
    const fins = new THREE.Mesh(geometry.fins, this.finMaterial);
    fins.renderOrder = 3;
    this.rig.add(body, eyes, fins);
    this.setDetail = distant => {
      if (eyes.visible === !distant) return;
      const model = getFishGeometry(this.definition, distant);
      body.geometry = model.body;
      fins.geometry = model.fins;
      eyes.visible = !distant;
    };

    this.position.set(
      random(TANK.minX + 1, TANK.maxX - 1),
      random(this.definition.preferredDepth[0], this.definition.preferredDepth[1]),
      startZ,
    );
    if (species === "corydoras") {
      this.position.y = substrateHeight(this.position.x, this.position.z) + this.floorClearance;
    }
    this.position.y = Math.max(this.position.y, substrateHeight(this.position.x, this.position.z) + this.floorClearance);
    this.home.copy(this.position);
    this.root.visible = this.position.z > visibleLimit;
    if (this.root.visible) this.setDetail(startZ < -6);
    this.root.position.copy(this.position);
    this.direction.set(random(-1, 1), random(-0.25, 0.25), random(-1, 1)).normalize();
    this.desiredDirection.copy(this.direction);
    this.lastYaw = Math.atan2(-this.direction.z, this.direction.x);
    this.root.scale.setScalar(0.01);
    this.chooseBehaviour(true);
    this.updateOrientation(1);
  }

  private seededRandom(): number {
    this.navigationSeed = (Math.imul(this.navigationSeed, 1664525) + 1013904223) >>> 0;
    return this.navigationSeed / 4294967296;
  }

  private weightedBehaviour(): FishBehaviour {
    const entries = Object.entries(this.definition.behaviourWeights) as Array<[FishBehaviour, number]>;
    const total = entries.reduce((sum, entry) => sum + entry[1], 0);
    let roll = this.seededRandom() * total;
    for (const [behaviour, weight] of entries) {
      roll -= weight;
      if (roll <= 0) return behaviour;
    }
    return "explore";
  }

  private groundClearance(): number {
    return this.species === "corydoras" ? 0.19 : 0.65;
  }

  private randomDestination(far = false): void {
    const depths = this.definition.preferredDepth;
    let minX = TANK.minX + 0.65;
    let maxX = TANK.maxX - 0.65;
    if (far) {
      if (this.position.x > 0) maxX = -1;
      else minX = 1;
    }
    this.destination.set(
      minX + this.seededRandom() * (maxX - minX),
      depths[0] + this.seededRandom() * (depths[1] - depths[0]),
      clamp((this.trip === "visiting" ? this.visit.z : this.home.z) + this.seededRandom() * 9 - 4.5, TANK.minZ + .45, TANK.maxZ - .45),
    );
    this.destination.y = Math.max(
      this.destination.y,
      substrateHeight(this.destination.x, this.destination.z) + this.groundClearance(),
    );
  }

  private chooseBehaviour(initial = false, plantZones: THREE.Vector3[] = []): void {
    if (!initial) this.navigationSeed = (Math.random() * 0xffffffff) >>> 0;
    const cruise = this.definition.cruiseSpeed * this.cruiseMultiplier * random(0.91, 1.09);
    if (this.behaviour === "approach" && this.position.z > 2.35) {
      this.behaviour = "inspect";
    } else if (this.behaviour === "inspect") {
      this.behaviour = "depart";
    } else if (this.species !== "corydoras" && this.visitCooldown <= 0 &&
               this.position.z < 1.75 && this.seededRandom() < this.curiosity) {
      this.behaviour = "approach";
    } else {
      this.behaviour = this.weightedBehaviour();
    }

    switch (this.behaviour) {
      case "approach":
        this.visitCooldown = random(35, 65);
        this.destination.set(clamp(this.position.x + random(-2.5, 2.5), -4.7, 4.7),
          clamp(this.position.y + random(-0.8, 0.8), -1.4, 1.7), TANK.maxZ - 0.19);
        this.targetSpeed = cruise * 1.14;
        this.stateTimer = 3 + this.position.distanceTo(this.destination) / this.targetSpeed;
        break;
      case "inspect":
        this.stateTimer = random(1.6, 3.6);
        this.targetSpeed = this.definition.minSpeed;
        this.destination.copy(this.position);
        this.destination.z = TANK.maxZ;
        this.destination.x += random(-0.45, 0.45);
        break;
      case "depart":
        this.stateTimer = random(5, 9);
        this.targetSpeed = cruise;
        this.destination.copy(this.position);
        this.destination.x += (this.position.x > 0 ? -1 : 1) * random(3, 5);
        this.destination.z = random(0, 1.4);
        break;
      case "hover":
        this.stateTimer = random(3.5, 9);
        this.targetSpeed = this.definition.minSpeed;
        this.destination.copy(this.position).add(this.scratch.set(random(-0.3, 0.3), random(-0.15, 0.15), random(-0.3, 0.3)));
        break;
      case "pause":
        this.stateTimer = random(1.5, 4.5);
        this.targetSpeed = 0;
        this.destination.copy(this.position);
        break;
      case "rest":
        this.stateTimer = random(6, 15);
        this.targetSpeed = 0;
        this.destination.copy(this.position);
        this.destination.y = substrateHeight(this.position.x, this.position.z) + 0.18;
        break;
      case "dart":
        this.stateTimer = random(2.2, 5.5);
        this.targetSpeed = random(this.definition.maxSpeed * 0.7, this.definition.maxSpeed);
        this.randomDestination(true);
        if (this.species === "corydoras" && Math.random() < 0.45) this.destination.y = random(0.5, 3.3);
        break;
      case "depth":
        this.stateTimer = random(5, 12);
        this.targetSpeed = cruise * 0.65;
        this.destination.copy(this.position);
        this.destination.z = this.position.z > 0 ? random(-2.8, -1) : random(1, 2.8);
        this.destination.y = random(this.definition.preferredDepth[0], this.definition.preferredDepth[1]);
        this.destination.x = clamp(this.position.x + random(-2, 2), TANK.minX + 0.6, TANK.maxX - 0.6);
        this.destination.y = Math.max(
          this.destination.y,
          substrateHeight(this.destination.x, this.destination.z) + this.groundClearance(),
        );
        break;
      case "turn":
        this.stateTimer = random(3, 7);
        this.targetSpeed = cruise * 0.55;
        this.destination.copy(this.position).add(this.scratch.set(-this.direction.z, random(-0.25, 0.25), this.direction.x).multiplyScalar(random(1.2, 2.8)));
        this.clampDestination();
        break;
      case "plant": {
        this.stateTimer = random(6, 15);
        this.targetSpeed = cruise * random(0.35, 0.65);
        if (plantZones.length > 0) {
          const zone = plantZones[Math.floor(this.seededRandom() * plantZones.length)];
          this.destination.copy(zone).add(this.scratch.set(random(-0.8, 0.8), random(0.25, 1.6), random(-0.5, 0.5)));
          this.destination.y = clamp(this.destination.y, this.definition.preferredDepth[0], this.definition.preferredDepth[1]);
          this.clampDestination();
        } else this.randomDestination();
        break;
      }
      case "graze":
        this.stateTimer = random(5, 13);
        this.targetSpeed = cruise * random(0.25, 0.55);
        this.randomDestination();
        this.destination.y =
          substrateHeight(this.destination.x, this.destination.z) + (this.species === "corydoras" ? random(0.17, 0.24) : random(0.55, 0.72));
        break;
      case "explore":
        this.stateTimer = random(6, 16);
        this.targetSpeed = cruise * random(0.75, 1.12);
        this.randomDestination();
        break;
    }
    if (this.trip === "home" && this.species === "betta" && this.targetSpeed > .1) {
      this.destination.lerp(this.home, .78);
    }
    if (initial && this.behaviour !== "approach") this.stateTimer *= random(0.45, 1);
  }

  private clampDestination(): void {
    this.destination.set(
      clamp(this.destination.x, TANK.minX + 0.35, TANK.maxX - 0.35),
      clamp(this.destination.y, TANK.minY + 0.1, TANK.maxY - 0.25),
      clamp(this.destination.z, TANK.minZ + 0.3, TANK.maxZ - 0.3),
    );
  }

  private majorTrigger(plantZones: THREE.Vector3[]): void {
    this.navigationSeed = (Math.random() * 0xffffffff) >>> 0;
    this.nextTriggerInterval = random(60, 300);
    this.triggerElapsed = 0;
    this.chooseBehaviour(false, plantZones);
    if (Math.random() < 0.18) {
      this.targetSpeed = 0;
      this.stateTimer = Math.max(this.stateTimer, random(1.2, 3.5));
    }
  }

  glance: THREE.Vector3 | null = null;
  food: THREE.Vector3 | null = null;
  feedDelay = 0;
  feedPace = 0;

  canBite(point: THREE.Vector3) {
    return this.scratch.copy(this.position).addScaledVector(this.direction, this.definition.length * this.size * .48)
      .distanceToSquared(point) < (.19 + this.definition.length * this.size * .09) ** 2;
  }

  private planVisit(origin: THREE.Vector3, territorial: boolean): void {
    const [low, high] = this.definition.preferredDepth;
    const roll = Math.random();
    // Homebodies usually stay close. Even they can occasionally cross the tank.
    const nearby = territorial && roll < .83;
    let z: number;
    if (nearby) z = origin.z + random(-9, 4);
    else if (roll > .91) z = random(TANK.minZ + 1, TANK.minZ + 7);
    else if (origin.z < -8 && roll < .68) z = random(-3, 2.5);
    else z = random(TANK.minZ + 1, TANK.maxZ - .6);

    this.visit.set(
      nearby ? origin.x + random(-6, 6) : random(TANK.minX + 1, TANK.maxX - 1),
      Math.random() < .15 ? random(TANK.minY, TANK.maxY - .6) : random(low, high),
      z,
    );
    this.visit.x = clamp(this.visit.x, TANK.minX + .8, TANK.maxX - .8);
    this.visit.z = clamp(z, TANK.minZ + .8, TANK.maxZ - .6);
    // A short excursion still needs to clear the two-unit arrival radius.
    if (Math.hypot(this.visit.x - this.position.x, this.visit.z - this.position.z) < 3) {
      this.visit.x = this.position.x + (this.position.x > 0 ? -1 : 1) * random(3, 5);
    }
    this.visit.y = Math.max(this.visit.y, substrateHeight(this.visit.x, this.visit.z) + this.groundClearance());
  }

  private updateTrip(context: FishUpdateContext, dt: number): void {
    if (this.food) return;
    const hosts = context.anemones;
    const host = this.species === "clownfish" && hosts?.length
      ? hosts[Math.floor(this.slot / 2) % hosts.length] : undefined;
    const origin = host ?? this.home;
    const territorial = this.species === "betta" || this.species === "clownfish";
    this.tripTimer -= dt;

    if (this.trip === "home" && this.tripTimer <= 0) {
      this.planVisit(origin, territorial);
      this.trip = "outward";
      // A blocked waypoint should never trap a fish in transit.
      this.tripTimer = 45 + 3 * this.position.distanceTo(this.visit) / this.definition.cruiseSpeed;
    }
    if (this.trip === "outward" && this.position.distanceToSquared(this.visit) < 4) {
      this.trip = "visiting";
      // Start the stay on arrival so even slow fish get time to explore.
      this.tripTimer = territorial ? random(8, 36) : random(25, 155);
      this.stateTimer = 0;
    }
    if ((this.trip === "visiting" || this.trip === "outward") && this.tripTimer <= 0) {
      this.trip = "returning";
      this.tripTimer = 45 + 3 * this.position.distanceTo(origin) / this.definition.cruiseSpeed;
    }
    if (this.trip === "returning" && (this.position.distanceToSquared(origin) < 4 || this.tripTimer <= 0)) {
      this.trip = "home";
      this.tripTimer = random(310, 1050);
      this.stateTimer = 0;
    }

    const centre = this.trip === "home" || this.trip === "returning" ? origin : this.visit;
    const inTransit = this.trip === "outward" || this.trip === "returning";
    if (inTransit || Math.abs(this.position.z - centre.z) > 6) {
      this.behaviour = "explore";
      this.destination.copy(centre);
      this.targetSpeed = this.definition.cruiseSpeed;
    } else if (this.trip === "home" && host && this.destination.distanceToSquared(host) > 3) {
      this.destination.sub(host).setLength(1.25).add(host);
      this.destination.y = Math.max(host.y, this.destination.y);
    } else if (this.trip === "visiting" || centre.z < -8) {
      this.destination.z = clamp(this.destination.z, centre.z - 5, centre.z + 5);
      this.clampDestination();
    }
  }

  private steer(context: FishUpdateContext, dt: number): void {
    this.updateTrip(context, dt);
    this.toDestination.copy(this.food ?? this.destination).sub(this.position);
    const distance = this.toDestination.length();
    if (distance > 0.0001) this.desiredDirection.copy(this.toDestination).multiplyScalar(1 / distance);
    else this.desiredDirection.copy(this.direction);
    this.avoidance.set(0, 0, 0);

    const margin = 0.85;
    if (this.position.x < TANK.minX + margin) this.avoidance.x += (TANK.minX + margin - this.position.x) * 2.2;
    if (this.position.x > TANK.maxX - margin) this.avoidance.x -= (this.position.x - TANK.maxX + margin) * 2.2;
    const grounded = this.species === "corydoras" || this.behaviour === "graze" || this.behaviour === "rest";
    const floorHere = substrateHeight(this.position.x, this.position.z) + this.floorClearance + (grounded ? 0 : 0.3);
    if (this.position.y < floorHere) this.avoidance.y += (floorHere - this.position.y) * 2.5;
    if (!this.food && this.position.y > TANK.maxY - margin) this.avoidance.y -= (this.position.y - TANK.maxY + margin) * 2.5;
    if (this.position.z < TANK.minZ + margin * 0.55) this.avoidance.z += (TANK.minZ + margin * 0.55 - this.position.z) * 2.6;
    if (this.position.z > TANK.maxZ - margin * 0.55) this.avoidance.z -= (this.position.z - TANK.maxZ + margin * 0.55) * 2.6;

    for (const obstacle of context.obstacles) {
      this.scratch.copy(this.position).sub(obstacle.position);
      const distanceSq = this.scratch.lengthSq();
      const range = obstacle.radius + this.definition.length * this.size + 0.45;
      if (distanceSq < range * range && distanceSq > 0.0001) {
        const distanceToObstacle = Math.sqrt(distanceSq);
        this.avoidance.addScaledVector(this.scratch, (1 - distanceToObstacle / range) * 2.8 / distanceToObstacle);
      }
    }

    // Share the separation pass. Local neighbours influence cruising, but fish
    // can break away to dart, investigate plants or approach the glass.
    const schooling = !this.food && this.trip !== "outward" && this.trip !== "returning" && (this.species === "neon" || this.species === "danio" || this.species === "corydoras" || this.species === "angelfish") &&
      (this.behaviour === "explore" || this.behaviour === "depth" || this.behaviour === "turn" || this.behaviour === "graze");
    this.schoolCentre.set(0, 0, 0);
    this.schoolHeading.set(0, 0, 0);
    let weight = 0;
    const personalSpace = this.species === "betta" ? 1.15 : this.species === "angelfish" ? 0.8 : 0.52;
    for (const other of context.fish) {
      if (other === this || other.removing) continue;
      this.scratch.copy(this.position).sub(other.position);
      const distanceSq = this.scratch.lengthSq();
      if (schooling && (this.species !== "angelfish" || (this.slot >> 1) === (other.slot >> 1)) && other.species === this.species && distanceSq < 20.25) {
        const influence = 1 - distanceSq / 20.25;
        this.schoolCentre.addScaledVector(this.scratch, -influence);
        this.schoolHeading.addScaledVector(other.direction, influence);
        weight += influence;
      }
      // Steer toward the open side of the predicted closest approach. In a
      // head-on encounter both fish bear right in their own local frame.
      if (distanceSq < 16) {
        const relative = this.relativeVelocity.subVectors(this.velocity, other.velocity);
        const closing = -this.scratch.dot(relative);
        if (closing > 0) {
          const horizon = Math.min(1.4, closing / Math.max(.001, relative.lengthSq()));
          const offset = this.passing.copy(this.scratch).addScaledVector(relative, horizon);
          const clearance = .28 * (this.definition.length * this.size + other.definition.length * other.size);
          const miss = offset.length();
          if (miss < clearance) {
            if (miss < .08) offset.addScaledVector(this.relativeVelocity.crossVectors(this.direction, UP), .08 - miss);
            const urgency = Math.min(1, closing / (distanceSq * .7 + .001));
            this.avoidance.addScaledVector(offset.normalize(), 1.45 * urgency * (1 - miss / clearance));
          }
        }
      }
      const range = (this.species === "betta" && other.species === "betta" ? 3 : personalSpace) + (this.definition.length + other.definition.length) * 0.18;
      if (distanceSq < range * range && distanceSq > 0.00001) {
        const distanceToOther = Math.sqrt(distanceSq);
        this.avoidance.addScaledVector(this.scratch, (1 - distanceToOther / range) * 1.7 / distanceToOther);
      }
    }

    if (weight > 0) {
      const strength = this.sociability * Math.min(weight, 1) / weight;
      this.desiredDirection.addScaledVector(this.schoolCentre, 0.64 * strength);
      this.desiredDirection.addScaledVector(this.schoolHeading, 1.25 * strength);
      this.desiredDirection.normalize();
    }
    if (this.glance && !this.food && this.targetSpeed > 0) {
      this.scratch.copy(this.glance).sub(this.position);
      const interest = THREE.MathUtils.smoothstep(this.scratch.length(), .55, 1.6);
      this.desiredDirection.lerp(this.scratch.normalize(), .38 * interest).normalize();
    }
    this.desiredDirection.add(this.avoidance);
    if (this.desiredDirection.lengthSq() < 0.0001) this.desiredDirection.copy(this.direction);
    else this.desiredDirection.normalize();
    if (this.behaviour === "rest") {
      this.targetSpeed = Math.abs(this.position.y - this.destination.y) > 0.16 ? this.definition.minSpeed : 0;
    }
    if (!this.food && distance < 0.42 && this.behaviour !== "inspect" && this.behaviour !== "hover" && this.behaviour !== "pause" && this.behaviour !== "rest") {
      this.stateTimer = 0;
    }
  }

  private updateOrientation(dt: number): void {
    this.scratch.copy(this.direction).normalize();
    this.axisZ.crossVectors(this.scratch, UP);
    if (this.axisZ.lengthSq() < 0.001) this.axisZ.crossVectors(this.scratch, FORWARD);
    this.axisZ.normalize();
    this.axisY.crossVectors(this.axisZ, this.scratch).normalize();
    this.orientationMatrix.makeBasis(this.scratch, this.axisY, this.axisZ);
    this.targetQuaternion.setFromRotationMatrix(this.orientationMatrix);
    const turnSmoothing = 1 - Math.exp(-12 * dt);
    this.root.quaternion.slerp(this.targetQuaternion, turnSmoothing);
  }

  update(context: FishUpdateContext): void {
    this.pending += Math.min(context.dt, .08);
    this.realPending += Math.min(context.realDt, .1);
    const z = this.position.z;
    const interval = z < -16 ? .5 : z < -10 ? .1 : z < -5 ? .05 : 0;
    if (!this.removing && this.pending < interval) return;
    const dt = this.pending;
    const realDt = this.realPending;
    this.pending = this.realPending = 0;
    this.age += dt;
    this.feedDelay -= dt;
    this.reducedMotion = context.reducedMotion;
    if (this.removing) {
      this.removalAge += dt;
      const scale = this.size * Math.max(0, 1 - this.removalAge / 0.65);
      this.root.scale.setScalar(scale);
      if (this.removalAge >= 0.65) this.readyToDispose = true;
    } else {
      const appear = 1 - Math.exp(-this.age * 3.2);
      this.root.scale.setScalar(this.size * appear);
      this.triggerElapsed += realDt;
      this.stateTimer -= dt;
      this.visitCooldown -= dt;
      if (this.triggerElapsed >= this.nextTriggerInterval && this.behaviour !== "inspect" && this.behaviour !== "approach") this.majorTrigger(context.plantZones);
      if (this.stateTimer <= 0) this.chooseBehaviour(false, context.plantZones);
      this.steer(context, dt);
    }

    // Limit angular velocity even on a complete reversal. Keep the body
    // mostly level instead of rolling over when a waypoint is overhead.
    const turnRate = this.definition.turnRate * this.turnMultiplier;
    const targetYaw = Math.atan2(-this.desiredDirection.z, this.desiredDirection.x);
    const delta = targetYaw - this.lastYaw;
    const angle = Math.atan2(Math.sin(delta), Math.cos(delta));
    const yawStep = clamp(angle * 3, -turnRate, turnRate) * dt;
    if (!this.removing) {
      const heading = this.lastYaw + yawStep;
      const pitch = THREE.MathUtils.lerp(this.direction.y, clamp(this.desiredDirection.y, -0.55, 0.55), 1 - Math.exp(-turnRate * dt));
      const horizontal = Math.sqrt(1 - pitch * pitch);
      this.direction.set(Math.cos(heading) * horizontal, pitch, -Math.sin(heading) * horizontal);
    }
    // A short power stroke followed by a longer coast, staggered per fish.
    const cruising = this.targetSpeed > this.definition.minSpeed && this.behaviour !== "graze";
    const pulse = 0.5 + 0.5 * Math.sin(this.age * 2.3 * BEAT[this.species] + this.bendPhase);
    const effort = cruising && !this.reducedMotion ? pulse * pulse : 0.375;
    const pace = 1 + (effort - 0.375) * 0.5;
    const braking = 1 - 0.56 * Math.abs(angle) / Math.PI;
    // Ease into the glass so a fast fish has room to coast and turn away.
    const clearance = TANK.maxZ - this.position.z;
    const approachingGlass = this.direction.z > 0.1 && clearance < 1.1;
    const speedLimit = approachingGlass ? 1.8 * clearance / this.direction.z : this.definition.maxSpeed;
    const activity = 1 - context.night * (this.species === "corydoras" ? 0.08 : 0.52);
    let speed = this.targetSpeed * activity;
    if (this.food) {
      // Hold a snout length away when a flake is overhead. Let it drift into reach.
      const horizontal = Math.hypot(this.toDestination.x, this.toDestination.z);
      const reach = this.definition.length * this.size * .43;
      speed = this.definition.maxSpeed * this.feedPace * THREE.MathUtils.smoothstep(horizontal, reach * .65, reach + 1);
    }
    const goal = Math.min(speedLimit, this.definition.maxSpeed, speed * pace * braking);
    const response = goal > this.speed ? 3 : approachingGlass || this.food ? 5 : 1.65;
    this.speed += (goal - this.speed) * (1 - Math.exp(-response * dt));
    this.velocity.copy(this.direction).multiplyScalar(this.speed);
    if (!this.removing) this.position.addScaledVector(this.velocity, dt);
    this.constrainPosition();
    this.root.visible = this.position.z > visibleLimit;
    if (!this.root.visible) {
      this.lastYaw = Math.atan2(-this.direction.z, this.direction.x);
      return;
    }
    this.setDetail(this.position.z < -6);
    this.updateOrientation(dt);

    const yaw = Math.atan2(-this.direction.z, this.direction.x);
    let yawDelta = yaw - this.lastYaw;
    if (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
    if (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
    this.lastYaw = yaw;
    const yawRate = dt > 0 ? yawDelta / dt : 0;
    this.bank += (clamp(-yawRate * 0.085, -0.32, 0.32) - this.bank) * (1 - Math.exp(-3 * dt));
    this.turnBend += (clamp(-yawRate * 0.1, -0.26, 0.26) - this.turnBend) * (1 - Math.exp(-4 * dt));
    this.rig.rotation.x = this.bank;
    this.hoverPhase += dt * 0.8;
    this.rig.position.y = Math.sin(this.hoverPhase + this.bendPhase) * 0.018 * (this.reducedMotion ? 0.35 : 1);

    // Procedural swim animation: one travelling body wave plus fin flutter, all in the vertex shader.
    const u = this.uniforms;
    const speedRatio = clamp(this.speed / this.definition.maxSpeed, 0, 1);
    const idle = this.behaviour === "hover" || this.behaviour === "pause" || this.behaviour === "rest";
    const strokeRate = (idle ? 2.2 : 3.4 + speedRatio * 9.5) * BEAT[this.species];
    this.swimPhase += dt * strokeRate * (0.7 + effort * 0.8) * (this.reducedMotion ? 0.65 : 1);
    u.uPhase.value = this.swimPhase;
    u.uAmp.value = (0.04 + speedRatio * 0.075) * (0.55 + effort * 1.2) * (this.reducedMotion ? 0.7 : 1);
    u.uTurn.value = this.turnBend;
    u.uTime.value += dt;
    if (this.species === "orbitlure") {
      this.finMaterial.emissiveIntensity = .8 + .52 * Math.sin(u.uTime.value * 2.4 + this.slot);
    }
    u.uBreath.value += dt * (4.3 + 1.6 * BEAT[this.species] + 2.1 * speedRatio) * (this.reducedMotion ? 0.55 : 1);
    u.uFlapPhase.value += dt * (this.speed < 0.15 ? 7 : 4 + speedRatio * 3);
    u.uFlapAmp.value = (this.speed < 0.15 ? 0.05 : 0.026 + speedRatio * 0.012) * (this.reducedMotion ? 0.6 : 1);
  }

  constrainPosition(): void {
    this.position.x = clamp(this.position.x, TANK.minX, TANK.maxX);
    this.position.z = clamp(this.position.z, TANK.minZ, TANK.maxZ);
    const ground = substrateHeight(this.position.x, this.position.z) + this.floorClearance;
    this.position.y = clamp(this.position.y, Math.max(TANK.minY, ground), TANK.maxY);
    this.root.position.copy(this.position);
  }

  updateBodyAxes(): void {
    const q = this.bodyRotation.multiplyQuaternions(this.root.quaternion, this.rig.quaternion);
    const { length, height, depth } = this.definition;
    const scale = this.root.scale.x;
    this.bodyAxes[0].set(length * .53 * scale, 0, 0).applyQuaternion(q);
    this.bodyAxes[1].set(0, height * .56 * scale, 0).applyQuaternion(q);
    this.bodyAxes[2].set(0, 0, depth * .62 * scale).applyQuaternion(q);
  }

  /** Debug helper: place the fish at a fixed pose with a given swim phase (used by ?debug=lineup). */
  debugPose(x: number, y: number, z: number, yaw: number, phase: number): void {
    this.age = 10;
    this.position.set(x, y, z);
    this.root.position.copy(this.position);
    this.root.rotation.set(0, yaw, 0);
    this.root.scale.setScalar(this.size);
    this.uniforms.uPhase.value = phase;
    this.uniforms.uBreath.value = phase + this.bendPhase;
    this.uniforms.uTime.value = phase / 6;
    this.uniforms.uAmp.value = 0.07;
    this.uniforms.uFlapPhase.value = phase * 0.7;
  }

  beginRemoval(): void {
    this.removing = true;
    this.targetSpeed = Math.min(this.targetSpeed, 0.2);
  }

  dispose(): void {
    this.root.removeFromParent();
    this.bodyMaterial.dispose();
    this.finMaterial.dispose();
  }
}
