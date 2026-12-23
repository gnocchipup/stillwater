// Run with node tests-separation.mjs. Vite resolves the app's TypeScript imports.
import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({
  configFile: false, server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
try {
  const load = name => server.ssrLoadModule("/src/aquarium/" + name + ".ts");
  const { Fish, startingDepths } = await load("Fish");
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

  const { mulberry32 } = await load("noise");
  const { SPECIES, MAX_TOTAL_FISH, availableSpecies, selectHabitat, totalFish } = await load("species");
  const { DEFAULT_SETTINGS } = await load("types");
  const { loadSettings, saveSettings } = await load("storage");
  let saved;
  globalThis.localStorage = { getItem: () => saved, setItem: (_, value) => { saved = value; } };
  saveSettings({ ...DEFAULT_SETTINGS, stock: { ...DEFAULT_SETTINGS.stock, neon: 12, clownfish: 4 } });
  let settings = loadSettings();
  assert.equal(settings.stock.clownfish, 0);
  assert.equal(totalFish(settings), 25);
  for (const preset of ["lagoon", "canyon", "reef", "river", "planted", "blackwater", "stillwater"]) {
    const salt = ["lagoon", "canyon", "reef"].includes(preset);
    settings = { ...settings, ...selectHabitat(settings, preset) };
    assert.equal(availableSpecies(preset).length, salt ? 6 : 7);
    assert.equal(settings.stock.clownfish, salt ? 4 : 0);
    assert.equal(settings.stock.neon, salt ? 0 : 12);
    assert.equal(totalFish(settings), availableSpecies(preset).reduce((sum, s) => sum + settings.stock[s.id], 0));
    saveSettings(settings);
    settings = loadSettings();
  }
  for (const [preset, count] of [["bloom",3],["vents",3],["twilight",2]]) {
    settings = { ...settings, ...selectHabitat(settings, preset) };
    const species = availableSpecies(preset);
    assert.equal(species.length, count);
    assert.equal(totalFish(settings), species.reduce((sum,s) => sum+s.defaultCount,0));
    settings.stock[species[0].id] = 0;
    saveSettings(settings);
    settings = loadSettings();
  }
  for (const preset of ["bloom","vents","twilight","reef","river"]) {
    settings = { ...settings, ...selectHabitat(settings, preset) };
    if (preset === "reef") assert.equal(settings.stock.clownfish,4);
    else if (preset === "river") assert.equal(settings.stock.neon,12);
    else assert.equal(settings.stock[availableSpecies(preset)[0].id],0);
  }
  delete globalThis.localStorage;
  const { Group } = await import("three");
  const { buildColonies } = await load("colonies");
  for (const preset of ["bloom","vents","twilight"]) {
    const group = new Group();
    buildColonies(group, {}, 42, preset, []);
    assert.ok(group.children.length > 0);
    for (const mesh of group.children) {
      assert.ok(mesh.count > 0 && mesh.count <= mesh.instanceMatrix.count);
      mesh.computeBoundingSphere();
      assert.ok(Number.isFinite(mesh.boundingSphere.radius));
    }
  }
  assert.equal(TANK.frontZ - TANK.backZ, 72);
  console.log("Habitat switching and stock migration passed");
  const { getFishGeometry } = await load("fishGeometry");
  for (const species of SPECIES) {
    for (const far of [false,true]) {
      const model = getFishGeometry(species, far);
      for (const geo of Object.values(model)) assert.ok(Number.isFinite(geo.boundingSphere.radius));
    }
  }
  const original = Math.random;
  Math.random = mulberry32(744);
  try {
    // Same paint seed, different live random draws. Start each pair at the same point.
    for (const { id } of SPECIES) {
      const twins = [new Fish(id, 0, 123), new Fish(id, 0, 123)];
      const host = twins[0].position.clone();
      const ctx = {dt:.05, realDt:.05, elapsed:0, night:0, fish:[], plantZones:[], obstacles:[], anemones:[host], reducedMotion:false};
      for (const f of twins) {
        f.position.copy(host);
        f.home.copy(host);
        f.tripTimer = 0;
        f.update(ctx);
        assert.equal(f.trip, "outward");
        assert.ok(f.visit.distanceTo(host) >= 3);
      }
      assert.equal(twins[0].size, twins[1].size);
      assert.ok(!twins[0].visit.equals(twins[1].visit), id + " repeated a seeded trip");
      assert.ok(!twins[0].position.equals(twins[1].position));
      const first = twins[0].visit.clone();
      const traveller = twins[0];
      const phases = new Set();
      for (let i=0; i<20000; i++) {
        ctx.elapsed += ctx.dt;
        traveller.update(ctx);
        phases.add(traveller.trip);
        if (traveller.trip === "home") break;
      }
      assert.ok(phases.has("visiting") && phases.has("returning") && phases.has("home"), id + " " + [...phases]);
      traveller.tripTimer = 0;
      traveller.update(ctx);
      assert.ok(!first.equals(traveller.visit), id + " reused a destination");
      twins.forEach(f => f.dispose());
    }
    console.log("Independent round trips passed for every species");
    Math.random = mulberry32(744);
    const counts = depths => {
      const bins = [0, 0, 0, 0];
      for (const z of depths) {
        assert.ok(z >= TANK.minZ && z <= TANK.maxZ);
        bins[z >= -3 ? 0 : z > -15.5 ? 1 : z >= -40 ? 2 : 3]++;
      }
      return bins;
    };
    for (const n of [1, 18, 24, 180]) {
      for (let round = 0; round < 100; round++) {
        const bins = counts(startingDepths(n));
        [.35, .35, .20, .10].forEach((weight, i) => assert.ok(Math.abs(bins[i] - n * weight) < 1));
      }
    }
    const depths = startingDepths(MAX_TOTAL_FISH);
    assert.deepEqual(counts(depths), [63, 63, 36, 18]);
    assert.ok(depths.slice(0,25).some(z => z < -15.5));
    const fish = Array.from({length:MAX_TOTAL_FISH}, (_,i) =>
      new Fish(i<80 ? "neon" : i<160 ? "danio" : "blueTang",0,i,i,depths[i]));
    const ctx = {dt:.05, realDt:.05, elapsed:0, night:0, fish, plantZones:[], obstacles:[], reducedMotion:false};
    const hidden = new Set(fish.filter(f=>!f.root.visible));
    const far = new Set(fish.filter(f => f.position.z < -40));
    assert.equal(far.size, 18);
    assert.equal(hidden.size, 54);
    const returned = new Set();
    for (let step=0;step<5200;step++) {
      ctx.elapsed += ctx.dt;
      for (const f of fish) {
        f.update(ctx);
        if (hidden.has(f) && f.root.visible && f.position.z > -5) returned.add(f.id);
      }
      separateFish(fish);
    }
    assert.ok([...far].some(f => returned.has(f.id)));
    assert.ok(hidden.size > 50 && returned.size > 0 && returned.size < hidden.size / 2);
    assert.ok(fish.every(f=>Number.isFinite(f.position.length()) && f.position.z >= TANK.minZ && f.position.z <= TANK.maxZ));
    console.log(fish.length, "residents,", hidden.size, "initially hidden,", returned.size, "visited the foreground");
  } finally {
    Math.random = original;
  }
} finally {
  await server.close();
}
