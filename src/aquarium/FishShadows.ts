import * as THREE from "three";
import type { Fish } from "./Fish";
import { substrateHeight } from "./terrain";

/**
 * Soft contact shadows cast by every fish onto the substrate, drawn with a single
 * instanced quad mesh. Shadows grow fainter and wider the higher the fish swims,
 * which gives a strong, cheap depth cue.
 */
export class FishShadows {
  readonly mesh: THREE.InstancedMesh;
  private readonly strength: THREE.InstancedBufferAttribute;
  private readonly dummy = new THREE.Object3D();

  constructor(private readonly capacity: number) {
    const geometry = new THREE.PlaneGeometry(1, 1);
    geometry.rotateX(-Math.PI / 2);
    this.strength = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
    this.strength.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("aStrength", this.strength);
    const material = new THREE.ShaderMaterial({
      vertexShader: `attribute float aStrength; varying vec2 vUv; varying float vS;
        void main() { vUv = uv; vS = aStrength; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec2 vUv; varying float vS;
        void main() {
          float d = length(vUv * 2.0 - 1.0);
          float a = smoothstep(1.0, 0.1, d);
          gl_FragColor = vec4(0.0, 0.015, 0.02, a * a * vS);
        }`,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  update(fish: readonly Fish[]): void {
    let n = 0;
    for (const f of fish) {
      if (f.position.z < -9) continue;
      if (n >= this.capacity) break;
      const ground = substrateHeight(f.position.x, f.position.z);
      const height = Math.max(0, f.position.y - ground);
      const grow = 1 + height * 0.16;
      const scale = f.root.scale.x;
      const length = f.definition.length * scale * 1.2 * grow;
      const width = f.definition.length * scale * 0.4 * grow;
      this.dummy.position.set(f.position.x + 0.12, ground + 0.03, f.position.z + 0.1);
      this.dummy.rotation.set(0, Math.atan2(-f.direction.z, f.direction.x), 0);
      this.dummy.scale.set(length, 1, width);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(n, this.dummy.matrix);
      this.strength.setX(n, 0.34 * Math.max(0, 1 - height / 5.5) * Math.min(1, scale * 2));
      n += 1;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.strength.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
