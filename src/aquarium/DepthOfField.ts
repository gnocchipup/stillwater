import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import type { Fish } from "./Fish";
import type { AquariumSettings, EngineStats } from "./types";

/** One scene render supplies both colour and the actual animated geometry's depth. */
export class DepthOfField {
  private readonly target: THREE.WebGLRenderTarget;
  private readonly material: THREE.ShaderMaterial;
  private readonly quad: FullScreenQuad;
  private readonly bufferSize = new THREE.Vector2();
  private focusDistance = 0;
  private followFish: Fish | null = null;
  private followTimer = 0;
  private lowQuality = false;
  private resolutionScale = 1;

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      type: renderer.extensions.has("EXT_color_buffer_float") ? THREE.HalfFloatType : THREE.UnsignedByteType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
    });
    this.target.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    this.target.depthTexture.minFilter = THREE.NearestFilter;
    this.target.depthTexture.magFilter = THREE.NearestFilter;
    this.material = new THREE.ShaderMaterial({
      name: "Aquarium depth of field",
      uniforms: {
        tColor: { value: this.target.texture },
        tDepth: { value: this.target.depthTexture },
        uTexel: { value: new THREE.Vector2(1, 1) },
        uNear: { value: 0.1 },
        uFar: { value: 90 },
        uFocus: { value: 15 },
        uAperture: { value: 0.7 },
        uIntensity: { value: 0.55 },
        uMaxBlur: { value: 4 },
        uPixelScale: { value: 1 },
      },
      vertexShader: `varying vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `
        #include <common>
        #include <packing>
        uniform sampler2D tColor;
        uniform sampler2D tDepth;
        uniform vec2 uTexel;
        uniform float uNear;
        uniform float uFar;
        uniform float uFocus;
        uniform float uAperture;
        uniform float uIntensity;
        uniform float uMaxBlur;
        uniform float uPixelScale;
        varying vec2 vUv;

        void main() {
          vec4 color = texture2D(tColor, vUv);
          if (uIntensity > 0.001) {
            float depth = texture2D(tDepth, vUv).x;
            float distanceToCamera = -perspectiveDepthToViewZ(depth, uNear, uFar);
            float separation = max(0.0, abs(distanceToCamera - uFocus) - 0.65);
            float radius = min(uMaxBlur, separation * uAperture * uIntensity * 1.5) * uPixelScale;
            if (radius > 0.08) {
              vec2 d = uTexel * radius;
              vec4 sum = color * 2.4;
              sum += texture2D(tColor, vUv + vec2(d.x * 0.85, 0.0));
              sum += texture2D(tColor, vUv - vec2(d.x * 0.85, 0.0));
              sum += texture2D(tColor, vUv + vec2(0.0, d.y * 0.85));
              sum += texture2D(tColor, vUv - vec2(0.0, d.y * 0.85));
              #ifndef LOW_DOF_QUALITY
                sum += texture2D(tColor, vUv + d * vec2(0.7, 0.7)) * 0.7;
                sum += texture2D(tColor, vUv + d * vec2(-0.7, 0.7)) * 0.7;
                sum += texture2D(tColor, vUv + d * vec2(0.7, -0.7)) * 0.7;
                sum += texture2D(tColor, vUv + d * vec2(-0.7, -0.7)) * 0.7;
                sum += texture2D(tColor, vUv + vec2(d.x * 0.5, 0.0));
                sum += texture2D(tColor, vUv - vec2(d.x * 0.5, 0.0));
                sum += texture2D(tColor, vUv + vec2(0.0, d.y * 0.5));
                sum += texture2D(tColor, vUv - vec2(0.0, d.y * 0.5));
                sum += texture2D(tColor, vUv + d * vec2(0.25, 0.6)) * 0.65;
                sum += texture2D(tColor, vUv + d * vec2(-0.6, 0.25)) * 0.65;
                sum += texture2D(tColor, vUv + d * vec2(-0.25, -0.6)) * 0.65;
                sum += texture2D(tColor, vUv + d * vec2(0.6, -0.25)) * 0.65;
                color = sum / 15.8;
              #else
                color = sum / 6.4;
              #endif
            }
          }
          gl_FragColor = color;
          gl_FragColor.a = 1.0;
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.material);
  }

  resize(settings: AquariumSettings, quality: EngineStats["quality"]): void {
    const low = settings.dofEnabled && settings.dofIntensity > 0 && (settings.dofQuality === "low" || quality === "eco");
    if (low !== this.lowQuality) {
      this.lowQuality = low;
      this.material.defines = low ? { LOW_DOF_QUALITY: 1 } : {};
      this.material.needsUpdate = true;
    }
    this.resolutionScale = low ? 0.75 : 1;
    this.renderer.getDrawingBufferSize(this.bufferSize);
    const width = Math.max(1, Math.round(this.bufferSize.x * this.resolutionScale));
    const height = Math.max(1, Math.round(this.bufferSize.y * this.resolutionScale));
    const samples = quality === "eco" ? 0 : Math.min(4, this.renderer.capabilities.maxSamples);
    if (this.target.samples !== samples) {
      this.target.dispose();
      this.target.samples = samples;
    }
    this.target.setSize(width, height);
    this.material.uniforms.uTexel.value.set(1 / width, 1 / height);
    this.material.uniforms.uPixelScale.value = this.renderer.getPixelRatio() * this.resolutionScale;
  }

  private updateFocus(camera: THREE.PerspectiveCamera, settings: AquariumSettings, fish: readonly Fish[], dt: number): void {
    let plane = settings.dofFocus;
    if (settings.dofFollowFish) {
      this.followTimer -= dt;
      if (this.followTimer <= 0 || this.followFish?.removing) {
        let best: Fish | null = null;
        let bestScore = -Infinity;
        for (const candidate of fish) {
          if (candidate.removing || candidate.position.z < -0.1 || Math.abs(candidate.position.x) > 6.5) continue;
          const score = candidate.position.z - Math.abs(candidate.position.x) * 0.09 + Math.random() * 0.6;
          if (score > bestScore) { best = candidate; bestScore = score; }
        }
        this.followFish = best;
        this.followTimer = 9 + Math.random() * 7;
      }
      if (this.followFish && !this.followFish.removing) {
        plane += THREE.MathUtils.clamp((this.followFish.position.z - plane) * 0.45, -1.2, 1.2);
      }
    } else {
      this.followFish = null;
      this.followTimer = 0;
    }
    const targetDistance = Math.max(camera.near + 0.1, camera.position.z - plane);
    if (this.focusDistance === 0) this.focusDistance = targetDistance;
    this.focusDistance += (targetDistance - this.focusDistance) * (1 - Math.exp(-dt * 0.55));
    this.material.uniforms.uFocus.value = this.focusDistance;
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, settings: AquariumSettings, fish: readonly Fish[], dt: number): void {
    if (settings.dofEnabled && settings.dofIntensity > 0) this.updateFocus(camera, settings, fish, dt);
    const uniforms = this.material.uniforms;
    uniforms.uNear.value = camera.near;
    uniforms.uFar.value = camera.far;
    uniforms.uAperture.value = settings.dofAperture;
    uniforms.uIntensity.value = settings.dofEnabled ? settings.dofIntensity : 0;
    uniforms.uMaxBlur.value = settings.dofMaxBlur;
    this.renderer.setRenderTarget(this.target);
    this.renderer.render(scene, camera);
    this.renderer.setRenderTarget(null);
    this.quad.render(this.renderer);
  }

  dispose(): void {
    this.target.depthTexture?.dispose();
    this.target.dispose();
    this.material.dispose();
    this.quad.dispose();
  }
}