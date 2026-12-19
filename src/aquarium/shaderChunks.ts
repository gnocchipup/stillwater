import * as THREE from "three";

/** Uniforms shared by every environment material so one write updates the whole scene. */
export interface SharedFx {
  uTime: THREE.IUniform<number>;
  uCaustic: THREE.IUniform<number>;
  uLighting: THREE.IUniform<number>;
  uSway: THREE.IUniform<number>;
}

export function createSharedFx(): SharedFx {
  return {
    uTime: { value: 0 },
    uCaustic: { value: 1 },
    uLighting: { value: 1 },
    uSway: { value: 0.07 },
  };
}

export const NOISE_GLSL = /* glsl */ `
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float hash31(vec3 p3) { p3 = fract(p3 * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float vnoise3(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(hash31(i), hash31(i + vec3(1,0,0)), f.x), mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y);
  float b = mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x), mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y);
  return mix(a, b, f.z);
}
float fbm3(vec3 p) {
  float a = 0.5; float s = 0.0;
  for (int i = 0; i < 4; i++) { s += a * vnoise3(p); p = p * 2.03 + vec3(7.1, 3.7, 1.3); a *= 0.5; }
  return s / 0.9375;
}
`;

/** Tileable, animated caustic web (domain-warped interference pattern). */
export const CAUSTICS_GLSL = /* glsl */ `
float causticPattern(vec2 uv, float t) {
  const float TAU = 6.28318530718;
  vec2 p = mod(uv * TAU, TAU) - 250.0;
  vec2 i = p;
  float c = 1.0;
  const float inten = 0.005;
  for (int n = 0; n < 4; n++) {
    float tt = t * (1.0 - (3.5 / float(n + 1)));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / inten), p.y / (cos(i.y + tt) / inten)));
  }
  c /= 4.0;
  c = 1.17 - pow(c, 1.4);
  return pow(abs(c), 8.0);
}
`;

const WORLD_POS_VERT = /* glsl */ `
vec4 wpTmp = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  wpTmp = instanceMatrix * wpTmp;
#endif
vWPos = (modelMatrix * wpTmp).xyz;
`;

const CAUSTIC_APPLY = /* glsl */ `
{
  vec3 wN = inverseTransformDirection(normal, viewMatrix);
  float upFace = clamp(wN.y * 0.65 + 0.35, 0.0, 1.0);
  float depthFade = exp(-max(0.0, 4.65 - vWPos.y) * 0.07);
  float wave = sin(vWPos.x * 1.7 + uTime * 0.45) * cos(vWPos.z * 2.1 - uTime * 0.32);
  float cc = causticPattern(vWPos.xz * 0.27 + vWPos.y * 0.04 + wave * 0.045, uTime * 0.5);
  outgoingLight += diffuseColor.rgb * vec3(0.55, 0.95, 0.88) * cc * upFace * depthFade * uCaustic * uLighting * 0.85;
}
`;

export interface MaterialPatch {
  /** Program cache key. Materials sharing a key share one compiled program. */
  key: string;
  uniforms?: Record<string, THREE.IUniform>;
  /** Adds a world-position varying (vWPos) to both stages. */
  world?: boolean;
  /** Adds animated caustic light on top of the lit result (implies world + uTime/uCaustic/uLighting). */
  caustics?: boolean;
  /** Includes noise helper functions in the fragment stage. */
  noise?: boolean;
  vertexDecl?: string;
  replaceBeginVertex?: string;
  vertexAfterBegin?: string;
  vertexAfterProject?: string;
  fragmentDecl?: string;
  fragmentColor?: string;
  fragmentEmissive?: string;
  fragmentBeforeOutput?: string;
}

/**
 * Injects custom GLSL into a built-in lit material, keeping three.js lighting,
 * fog, tone mapping and environment reflections intact.
 */
export function patchStandard(material: THREE.Material, patch: MaterialPatch): void {
  const needsWorld = Boolean(patch.world || patch.caustics);
  material.onBeforeCompile = (shader) => {
    if (patch.uniforms) Object.assign(shader.uniforms, patch.uniforms);
    let vs = shader.vertexShader;
    let fs = shader.fragmentShader;

    vs = vs.replace("#include <common>", `#include <common>\n${needsWorld ? "varying vec3 vWPos;" : ""}\n${patch.vertexDecl ?? ""}`);
    if (patch.replaceBeginVertex) {
      vs = vs.replace("#include <begin_vertex>", patch.replaceBeginVertex);
    } else if (patch.vertexAfterBegin) {
      vs = vs.replace("#include <begin_vertex>", `#include <begin_vertex>\n${patch.vertexAfterBegin}`);
    }
    if (needsWorld || patch.vertexAfterProject) {
      vs = vs.replace(
        "#include <project_vertex>",
        `#include <project_vertex>\n${needsWorld ? WORLD_POS_VERT : ""}\n${patch.vertexAfterProject ?? ""}`,
      );
    }

    const includeNoise = patch.noise || patch.caustics;
    fs = fs.replace(
      "#include <common>",
      `#include <common>
${needsWorld ? "varying vec3 vWPos;" : ""}
${includeNoise ? NOISE_GLSL : ""}
${patch.caustics ? `uniform float uTime; uniform float uCaustic; uniform float uLighting;\n${CAUSTICS_GLSL}` : ""}
${patch.fragmentDecl ?? ""}`,
    );
    if (patch.fragmentColor) fs = fs.replace("#include <color_fragment>", `#include <color_fragment>\n${patch.fragmentColor}`);
    if (patch.fragmentEmissive) fs = fs.replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n${patch.fragmentEmissive}`);
    if (patch.fragmentBeforeOutput || patch.caustics) {
      fs = fs.replace(
        "#include <opaque_fragment>",
        `${patch.fragmentBeforeOutput ?? ""}\n${patch.caustics ? CAUSTIC_APPLY : ""}\n#include <opaque_fragment>`,
      );
    }
    shader.vertexShader = vs;
    shader.fragmentShader = fs;
  };
  material.customProgramCacheKey = () => patch.key;
}

/** Disposes any textures referenced by a material, then the material itself. */
export function disposeMaterial(material: THREE.Material): void {
  const record = material as unknown as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    const value = record[key];
    if (value instanceof THREE.Texture) value.dispose();
  }
  material.dispose();
}
