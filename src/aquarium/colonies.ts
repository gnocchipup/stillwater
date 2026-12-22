import * as THREE from "three";
import { mulberry32 } from "./noise";
import { patchStandard, type SharedFx } from "./shaderChunks";
import { substrateHeight } from "./terrain";
import type { SwimObstacle } from "./Fish";

export function buildColonies(group: THREE.Group, fx: SharedFx, seed: number, reef: boolean, obstacles: SwimObstacle[]) {
  const rnd = mulberry32(seed ^ 58432);
  const hosts: THREE.Vector3[] = [];
  const material = new THREE.MeshStandardMaterial({ roughness: .78 });
  patchStandard(material, {
    key: "colony-sway", caustics: true,
    uniforms: { uTime: fx.uTime, uCaustic: fx.uCaustic, uLighting: fx.uLighting, uSway: fx.uSway },
    vertexDecl: "uniform float uTime; uniform float uSway;",
    vertexAfterBegin: `
      float tip = smoothstep(-1.,1.,position.y);
      transformed.x += uSway * tip * tip * sin(uTime*1.4+instanceMatrix[3].x*5.) * 4.;
    `,
  });
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1,7,6),material,3200);
  const part = new THREE.Object3D();
  const up = new THREE.Vector3(0,1,0);
  let count = 0;
  function segment(start: THREE.Vector3, offset: THREE.Vector3, r: number, colour: THREE.Color) {
    part.position.copy(start).addScaledVector(offset,.5);
    part.scale.set(r,offset.length()*.6,r);
    part.quaternion.setFromUnitVectors(up,offset.clone().normalize());
    part.updateMatrix();
    mesh.setMatrixAt(count,part.matrix);
    mesh.setColorAt(count++,colour);
  }
  for (let i=0; i<(reef ? 44 : 34); i++) {
    const host = reef && i<4;
    const x = host ? [-5.6,3.7,-1.85,6.6][i] : rnd()*16-8;
    const z = host ? [1.6,1.3,.72,-.15][i] : reef && i<25 ? -3.7+rnd()*4 : -5-rnd()*8;
    const base = new THREE.Vector3(x,substrateHeight(x,z)-.06,z);
    const h = host ? .68 : reef ? .5+rnd()*1.85 : 1+rnd()*4.7;
    const colour = new THREE.Color(host ? 0xff968e : reef ?
      [0xdb6941,0xb26fce,0xffac48,0xf07c92,0x42bdb0][i%5] : 0x407855);
    if (host) hosts.push(base.clone().add(new THREE.Vector3(0,.98,0)));
    if (reef && !host) obstacles.push({position:base.clone().addScaledVector(up,h*.45),radius:h*.4});
    for (let j=0;j<(host ? 68 : 12);j++) {
      const a = j*2.4, spread = Math.sqrt(rnd());
      const ray = new THREE.Vector3(Math.cos(a),0,Math.sin(a));
      const root = base.clone().addScaledVector(ray,spread*(host ? .42 : .19));
      const d = ray.clone().multiplyScalar(spread*h*.42);
      d.y = h*(.69+.41*rnd()-.28*spread);
      const tone = colour.clone().multiplyScalar(.66+rnd()*.65);
      segment(root,d,host ? .047 : .074,tone);
      if (host) segment(root.add(d),up.clone().multiplyScalar(.11),.058,new THREE.Color(0xffdfac));
      else if (reef) for (let k=0;k<3;k++) {
        const branch = ray.clone().multiplyScalar((k%2 ? -.19 : .21)*h);
        branch.y = .31*h;
        segment(root.clone().addScaledVector(d,.26+.22*k),branch,.045,tone);
      }
    }
  }
  mesh.count = count;
  group.add(mesh);
  return hosts;
}
