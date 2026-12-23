import { presets, type Preset } from "./presets";
import * as THREE from "three";
import { mulberry32 } from "./noise";
import { patchStandard, type SharedFx } from "./shaderChunks";
import { substrateHeight } from "./terrain";
import type { SwimObstacle } from "./Fish";

export function buildColonies(group: THREE.Group, fx: SharedFx, seed: number, preset: Preset, obstacles: SwimObstacle[]) {
  if ("alien" in presets[preset]) {
    buildAlienScenery(group, seed, preset, obstacles);
    return [];
  }
  const reef = presets[preset].marine;
  const lagoon = preset === "lagoon";
  const canyon = preset === "canyon";
  const palette = lagoon ? [0xf2b75c,0x60d7be,0xff937f] : canyon ?
    [0x9e64dc,0xd25697,0x5c8fea,0xf39252] : [0xdb6941,0xb26fce,0xffac48,0xf07c92,0x42bdb0];
  const colonies = lagoon ? 22 : canyon ? 54 : reef ? 44 : 34;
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
  for (let i=0; i<colonies; i++) {
    const host = reef && i<4;
    const x = host ? [-5.6,3.7,-1.85,6.6][i] : canyon ?
      (i%2 ? 1 : -1)*(3.6+rnd()*4.3) : rnd()*16-8;
    const z = host ? [1.6,1.3,.72,-.15][i] : reef && i<(lagoon ? 13 : canyon ? 36 : 25) ? -3.7+rnd()*4 : -5-rnd()*8;
    const base = new THREE.Vector3(x,substrateHeight(x,z)-.06,z);
    const h = host ? .68 : lagoon ? .28+rnd()*.65 : canyon ? 1.5+rnd()*2.4 : reef ? .5+rnd()*1.85 : 1+rnd()*4.7;
    const colour = new THREE.Color(host ? 0xff968e : reef ?
      palette[i%palette.length] : 0x407855);
    if (host) hosts.push(base.clone().add(new THREE.Vector3(0,.98,0)));
    if (reef && !host) obstacles.push({position:base.clone().addScaledVector(up,h*.45),radius:h*.4});
    for (let j=0;j<(host ? 68 : 12);j++) {
      const a = j*2.4, spread = Math.sqrt(rnd());
      const ray = new THREE.Vector3(Math.cos(a),0,Math.sin(a));
      const root = base.clone().addScaledVector(ray,spread*(host ? .42 : .19));
      const d = ray.clone().multiplyScalar(spread*h*.42);
      d.y = h*(.69+.41*rnd()-.28*spread);
      if (canyon && !host) d.z *= .22;
      if (lagoon && !host) d.multiplyScalar(1.1);
      const tone = colour.clone().multiplyScalar(.66+rnd()*.65);
      segment(root,d,host ? .047 : .074,tone);
      if (host) segment(root.add(d),up.clone().multiplyScalar(.11),.058,new THREE.Color(0xffdfac));
      else if (lagoon) {
        // Flat, overlapping plates above the sandy lagoon bed.
        part.position.copy(root).add(d);
        part.quaternion.identity();
        part.scale.set(.24,.046,.21);
        part.updateMatrix();
        mesh.setMatrixAt(count,part.matrix);
        mesh.setColorAt(count++,tone);
      }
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

function buildAlienScenery(group: THREE.Group, seed: number, preset: Preset, obstacles: SwimObstacle[]) {
  const rnd = mulberry32(seed ^ 9741);
  const garden = preset === "bloom", vents = preset === "vents";
  const stone = new THREE.InstancedMesh(
    vents ? new THREE.CylinderGeometry(.55,1,1,8) : new THREE.DodecahedronGeometry(1),
    new THREE.MeshStandardMaterial({ roughness:.87 }), 256);
  const lights = new THREE.InstancedMesh(new THREE.SphereGeometry(1,10,7),
    new THREE.MeshBasicMaterial(), 512);
  stone.count = lights.count = 0;
  const part = new THREE.Object3D();
  function place(mesh: THREE.InstancedMesh, colour: number, x:number,y:number,z:number,
    w:number,h:number,d:number, angle=0) {
    part.position.set(x,y,z);
    part.scale.set(w,h,d);
    part.rotation.set(0,angle,0);
    part.updateMatrix();
    mesh.setMatrixAt(mesh.count,part.matrix);
    mesh.setColorAt(mesh.count++,new THREE.Color(colour));
  }
  if (preset === "twilight") {
    // Frame the open swimming channel with a broken basalt vault.
    for (let i=0;i<=36;i++) {
      const a = i*Math.PI/36;
      const x = 8*Math.cos(a), y = -3.9+9*Math.sin(a);
      place(stone,0x423966,x,y,-5,1+rnd(),1+rnd(),1.3,i);
      place(lights,0x7ebfff,x*.88,y-.83,-3.9,.05,.1+rnd()*.36,.05);
      obstacles.push({position:new THREE.Vector3(x,y,-5),radius:1.36});
    }
  }
  for (let i=0;i<32;i++) {
    const x = (i%2 ? 1 : -1)*(rnd()*5.9+2), z = 1.5-rnd()*12;
    const y = substrateHeight(x,z)-.1;
    const h = .45+rnd()*(vents ? 2.35 : 1.2);
    if (garden) {
      const top = i%3 ? y+h : 3.82+rnd()*.48;
      const colour = [0x57ffd9,0xf68acf,0x9f99ff][i%3];
      place(stone,0x267578,x,top-h/2,z,.035,h*.54,.035);
      for (let j=0;j<8;j++) {
        const a = j*Math.PI/4;
        place(lights,colour,x+.23*Math.cos(a),top,z-.23*Math.sin(a),.24,.042,.078,a);
      }
      place(lights,0xffedab,x,top+.045,z,.12,.085,.12);
    } else {
      obstacles.push({position:new THREE.Vector3(x,y+h*.5,z),radius:h*.46});
      for (let j=0;j<4;j++) {
        const px = x+.38*Math.sin(j*2), pz = z+.38*Math.cos(j*2);
        const height = j ? h*(.4+.52*rnd()) : h;
        place(stone,vents ? 0x51333c : 0x39355d,px,y+height/2,pz,.29,vents ? height : height*.58,.29);
        place(lights,vents ? 0xff783a : 0x669fff,px,y+height,pz,.15,vents ? .035 : .19,.15);
      }
    }
  }
  group.add(stone,lights);
}
