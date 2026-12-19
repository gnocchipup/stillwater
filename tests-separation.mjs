// Run with node tests-separation.mjs. Vite resolves the app's TypeScript imports.
import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({
  configFile: false, server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
try {
  const load = name => server.ssrLoadModule("/src/aquarium/" + name + ".ts");
  const { Fish } = await load("Fish");
  const { separateFish } = await load("separation");
  const { TANK } = await load("types");
  const { substrateHeight } = await load("terrain");
  const a = new Fish("danio", 0, 39);
  const b = new Fish("neon", 0, 72);
  const pair = [a, b];
  const span = dim => pair.reduce((sum, f) => sum + f.bodyAxes[dim].length(), 0);

  // Head-on contact should separate the noses without reversing velocity.
  a.debugPose(-.5, 0, 0, 0, 0);
  b.debugPose(.5, 0, 0, Math.PI, 0);
  a.velocity.set(1, 0, 0);
  separateFish(pair);
  assert.ok(b.position.x - a.position.x >= span(0) - 1e-6);
  assert.equal(a.velocity.x, 1);

  // Overlapping silhouettes at different depths should stay undisturbed.
  a.debugPose(0, 0, 0, 0, 0);
  b.debugPose(0, 0, .45, 0, 0);
  separateFish(pair);
  assert.equal(a.position.z, 0);
  assert.equal(b.position.z, .45);

  for (const order of [pair, [b, a]]) {
    a.debugPose(0, 0, TANK.maxZ, 0, 0);
    b.debugPose(0, 0, TANK.maxZ - .1, 0, 0);
    separateFish(order);
    assert.equal(a.position.z, TANK.maxZ);
    assert.ok(a.position.z - b.position.z >= span(2) - 1e-6);

    const ground = substrateHeight(0, 0) + .55;
    a.debugPose(0, ground, 0, 0, 0);
    b.debugPose(0, ground + .27, 0, 0);
    separateFish(order);
    assert.equal(a.position.y, ground);
    assert.ok(b.position.y - a.position.y >= span(1) - 1e-6);
    assert.ok(pair.every(f => f.position.equals(f.root.position)));
  }
  console.log("Fish separation passed");
} finally {
  await server.close();
}
