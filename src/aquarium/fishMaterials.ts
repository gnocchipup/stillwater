import * as THREE from "three";
import { patchStandard } from "./shaderChunks";
import type { FishTextureSet } from "./textures";

/** Per-fish animation uniforms, shared by that fish's body and fin materials. */
export interface FishUniforms {
  uLen: THREE.IUniform<number>;
  uPhase: THREE.IUniform<number>;
  uAmp: THREE.IUniform<number>;
  uBend: THREE.IUniform<number>;
  uTurn: THREE.IUniform<number>;
  uTime: THREE.IUniform<number>;
  uFlutter: THREE.IUniform<number>;
  uFlapPhase: THREE.IUniform<number>;
  uFlapAmp: THREE.IUniform<number>;
}

export function createFishUniforms(length: number, flutter: number, bend: number): FishUniforms {
  return {
    uLen: { value: length },
    uPhase: { value: 0 },
    uAmp: { value: 0.04 },
    uBend: { value: bend },
    uTurn: { value: 0 },
    uTime: { value: 0 },
    uFlutter: { value: flutter },
    uFlapPhase: { value: 0 },
    uFlapAmp: { value: 0.03 },
  };
}

const WAVE_DECL = /* glsl */ `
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
float fenv = fq * fq;
transformed.z += (uAmp * fenv * sin(uPhase - 5.2 * fq + uBend) + uTurn * fq * fq) * uLen;
transformed.y += sin(uPhase * 0.5 + uBend) * 0.004 * uLen * fq;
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
    key: "fish-body-v2",
    uniforms: { ...uniformMap(u), uRim: { value: rim } },
    vertexDecl: WAVE_DECL,
    replaceBeginVertex: WAVE_BODY,
    fragmentDecl: "uniform vec3 uRim;",
    fragmentEmissive: /* glsl */ `
      float rimF = pow(1.0 - saturate(dot(normalize(normal), normalize(vViewPosition))), 2.6);
      totalEmissiveRadiance += uRim * rimF * 0.55;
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
    depthWrite: false,
    roughness: 0.6,
    metalness: 0,
  });
  patchStandard(material, {
    key: "fish-fin-v2",
    uniforms: uniformMap(u),
    vertexDecl: `${WAVE_DECL}\nattribute float aFlap;`,
    replaceBeginVertex: WAVE_FIN,
  });
  return material;
}
