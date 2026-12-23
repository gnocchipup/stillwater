import * as THREE from "three";
import { patchStandard } from "./shaderChunks";
import type { FishTextureSet } from "./textures";
import type { SpeciesId } from "./types";
import { mulberry32 } from "./noise";

/** Per-fish animation uniforms, shared by that fish's body and fin materials. */
export interface FishUniforms {
  uLen: THREE.IUniform<number>;
  uPhase: THREE.IUniform<number>;
  uAmp: THREE.IUniform<number>;
  uBend: THREE.IUniform<number>;
  uTurn: THREE.IUniform<number>;
  uTime: THREE.IUniform<number>;
  uBreath: THREE.IUniform<number>;
  uFlutter: THREE.IUniform<number>;
  uFlapPhase: THREE.IUniform<number>;
  uFlapAmp: THREE.IUniform<number>;
  uPigment: THREE.IUniform<THREE.Matrix3>;
  uMark: THREE.IUniform<THREE.Vector4>;
  uAccent: THREE.IUniform<THREE.Color>;
  uRigidity: THREE.IUniform<number>;
}

// Limit hue shifts for species with identifying stripes. Ornamental strains
// can use the whole colour wheel. Body and fins share one permanent palette.
const HUE_RANGE: Record<SpeciesId, number> = {
  veilglass: 7, petalwing: 7, helixplume: 7, frillspine: 7, chitinback: 7, crownspike: 7, orbitlure: 7, discveil: 7,
  blueTang: 8, clownfish: 8, yellowTang: 8, moorish: 8, butterfly: 8, gramma: 8,
  guppy: 180, betta: 180, angelfish: 36, goldfish: 16, danio: 30, neon: 24, corydoras: 18,
};

export function createFishUniforms(length: number, flutter: number, bend: number, species: SpeciesId, seed: number): FishUniforms {
  const random = mulberry32(seed);
  const angle = THREE.MathUtils.degToRad((random() * 2 - 1) * HUE_RANGE[species]);
  const rotation = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(1, 1, 1).normalize(), angle);
  const ornamental = species === "guppy" || species === "betta";
  const hue = ornamental ? random() : species === "goldfish" ? 0.02 + random() * 0.1
    : random() < 0.5 ? 0.055 + random() * 0.09 : 0.45 + random() * 0.18;
  const accent = new THREE.Color().setHSL(hue, 0.48 + random() * 0.42, 0.36 + random() * 0.24);
  const strength = ornamental || species === "angelfish" ? 0.35 + random() * 0.5 : 0.16 + random() * 0.24;
  return {
    uPigment: { value: new THREE.Matrix3().setFromMatrix4(rotation) },
    uMark: { value: new THREE.Vector4(random() * 100, random() * 100, 3 + random() * 5, strength) },
    uAccent: { value: accent },
    uRigidity: { value: species === "angelfish" ? 0.72 : 0.22 },
    uLen: { value: length },
    uPhase: { value: 0 },
    uAmp: { value: 0.04 },
    uBend: { value: bend },
    uTurn: { value: 0 },
    uTime: { value: 0 },
    uBreath: { value: bend },
    uFlutter: { value: flutter },
    uFlapPhase: { value: 0 },
    uFlapAmp: { value: 0.03 },
  };
}

const WAVE_DECL = /* glsl */ `
uniform float uRigidity;
uniform float uBreath;
uniform float uLen; uniform float uPhase; uniform float uAmp; uniform float uBend; uniform float uTurn;
uniform float uTime; uniform float uFlutter; uniform float uFlapPhase; uniform float uFlapAmp;
`;

/*
 * One travelling wave drives body, tail and fins together: displacement grows
 * quadratically toward the tail, so the head stays steady while the peduncle and
 * caudal fin whip with a natural phase lag. uTurn adds a C-curve while turning.
 */
const WAVE_BODY = /* glsl */ `
vec3 transformed = vec3(position);
float fq = max(0.0, 0.5 - position.x / uLen);
float fenv = fq * fq * mix(1.0 - uRigidity, 1.0, smoothstep(0.48, 1.08, fq));
transformed.z += fenv * (uAmp * sin(uPhase - 5.2 * fq + uBend) + uTurn) * uLen;
transformed.y += sin(uPhase * 0.5 + uBend) * 0.004 * uLen * fq;
`;

// The gill cover follows the intake stroke. Keep the eyes and upper jaw steady.
const BODY_BREATH = /* glsl */ `${WAVE_BODY}
float lat = cos(uv.y * 6.2831853);
// Warp the inherited pattern without shifting the eye, gill or mouth.
float mask = smoothstep(0.0, 0.18, uv.x) * (1.0 - smoothstep(0.66, 0.8, uv.x));
vec2 shift = vec2(0.038 * sin(uv.x * 8.0 + uMark.x + lat * 1.5),
                  0.011 * sin(uv.x * 9.0 + uMark.y) * sin(uv.y * 6.2831853)) * mask;
vMapUv += shift;
vBumpMapUv += shift;
#ifdef USE_EMISSIVEMAP
  vEmissiveMapUv += shift;
#endif
float cover = 1.0 - smoothstep(0.012, 0.065, abs(uv.x - 0.805 - 0.03 * lat * lat));
float intake = 0.5 + 0.5 * sin(uBreath);
float exhale = 0.5 + 0.5 * sin(uBreath - 1.7);
transformed.z += position.z * cover * exhale * 0.105;
float jaw = smoothstep(0.935, 0.99, uv.x) * (1.0 - smoothstep(-0.55, 0.05, lat));
transformed.y -= jaw * intake * intake * uLen * 0.009 * smoothstep(0.0, 0.01, fq);
`;

const WAVE_FIN = /* glsl */ `${WAVE_BODY}
float fe = uv.x;
transformed.z += sin(uTime * 3.3 + position.x * 9.0 / uLen + uv.y * 17.0 + uBend) * uFlutter * uLen * fe * fe;
/*
 * Paired fins row: both sides sweep backwards together and feather outward from the root
 * (the phase lag along fe trails the tip). abs() keeps the stroke symmetrical, so the left
 * and right fins beat in the same direction the way a hovering fish sculls for position.
 */
float stroke = sin(uFlapPhase - fe * 1.35);
transformed.x -= abs(aFlap) * stroke * uFlapAmp * uLen * 1.6;
transformed.z += aFlap * stroke * uFlapAmp * uLen * 1.15;
`;

function uniformMap(u: FishUniforms): Record<string, THREE.IUniform> {
  return { ...u };
}

const PIGMENT = /* glsl */ `
uniform mat3 uPigment;
uniform vec4 uMark;
uniform vec3 uAccent;
vec3 pigment(vec3 base, vec2 coord, float amount) {
  vec2 p = coord * uMark.z + uMark.xy;
  float marble = vnoise(p) * 0.67 + vnoise(p * 2.61) * 0.33;
  float patchMask = smoothstep(0.5, 0.73, marble);
  vec3 colour = max(vec3(0.0), uPigment * base);
  // Retain the dark bars and scale relief beneath the coloured patches.
  float lightness = dot(colour, vec3(0.3, 0.55, 0.15));
  return mix(colour, uAccent * lightness * 1.45, patchMask * amount * uMark.w);
}
`;

export function createBodyMaterial(textures: FishTextureSet, u: FishUniforms, tint: number): THREE.MeshStandardMaterial {
  const look = textures.look;
  const material = new THREE.MeshStandardMaterial({
    map: textures.body,
    bumpMap: textures.bump,
    bumpScale: look.bumpScale,
    emissiveMap: textures.emissive ?? undefined,
    emissive: textures.emissive ? 0xffffff : 0x000000,
    emissiveIntensity: look.emissiveIntensity,
    roughness: look.roughness,
    metalness: look.metalness,
    envMapIntensity: 1.15,
  });
  material.color.setScalar(tint);
  const rim = new THREE.Color(look.rim[0], look.rim[1], look.rim[2]);
  patchStandard(material, {
    key: "fish-body-v4",
    noise: true,
    uniforms: { ...uniformMap(u), uRim: { value: rim } },
    vertexDecl: WAVE_DECL + "uniform vec4 uMark;",
    replaceBeginVertex: BODY_BREATH,
    fragmentDecl: PIGMENT + "uniform vec3 uRim;",
    fragmentColor: /* glsl */ `
      float latitude = cos(vMapUv.y * 6.2831853);
      diffuseColor.rgb = pigment(diffuseColor.rgb, vec2(vMapUv.x, latitude * 0.34), 1.0);
      diffuseColor.rgb *= 1.0 - 0.31 * smoothstep(0.1, 0.97, latitude);
    `,
    fragmentEmissive: /* glsl */ `
      totalEmissiveRadiance = max(vec3(0.0), uPigment * totalEmissiveRadiance);
      float rimF = pow(1.0 - saturate(dot(normalize(normal), normalize(vViewPosition))), 2.6);
      // Use the scale relief so each glint stays on its scale during turns.
      float relief = texture2D(bumpMap, vBumpMapUv).r;
      float flank = smoothstep(0.08, 0.29, vMapUv.x) * (1.0 - smoothstep(0.72, 0.82, vMapUv.x));
      float pearl = smoothstep(0.43, 0.57, relief) * flank;
      vec3 sheen = mix(uRim, uRim.brg, smoothstep(0.12, 0.7, rimF) * 0.55);
      float glint = pow(max(0.0, dot(normal, normalize(normalize(vViewPosition) + vec3(-0.36, 0.8, 0.48)))), 32.0);
      totalEmissiveRadiance += uRim * rimF * 0.16 + sheen * pearl * (0.38 * glint + 0.14 * rimF);
    `,
  });
  return material;
}

export function createFinMaterial(textures: FishTextureSet, u: FishUniforms): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    map: textures.fin,
    emissiveMap: textures.fin,
    emissive: 0xffffff,
    emissiveIntensity: 0.2,
    transparent: true,
    side: THREE.DoubleSide,
    // The focus pass needs the animated fin's depth, even over open water.
    // Keep alpha blending for the membrane and skip transparent texels.
    depthWrite: true,
    alphaTest: 0.01,
    roughness: 0.6,
    metalness: 0,
  });
  patchStandard(material, {
    key: "fish-fin-v4",
    noise: true,
    fragmentDecl: PIGMENT,
    fragmentColor: "diffuseColor.rgb = pigment(diffuseColor.rgb, vMapUv * vec2(0.55, 1.6), 0.85);",
    fragmentEmissive: "totalEmissiveRadiance = max(vec3(0.0), uPigment * totalEmissiveRadiance);",
    uniforms: uniformMap(u),
    vertexDecl: `${WAVE_DECL}\nattribute float aFlap;`,
    replaceBeginVertex: WAVE_FIN,
    fragmentBeforeOutput: /* glsl */ `
      float edge = 1.0 - abs(dot(normal, normalize(vViewPosition)));
      outgoingLight += vec3(0.04, 0.07, 0.08) * edge * edge;
      diffuseColor.a *= mix(0.88, 1.0, edge);
    `,
  });
  return material;
}
