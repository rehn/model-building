// Dormers: their rules and windows, and that a house with them prints: closed parts, the roof parts lying flat, the
// light of a hollow body reaching their windows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitize, wallTop, loadManifold, printModel, exportParts, readStl, houseWarnings } from "../src/core/index.mjs";
import { cleanDormers, dormersOf, DORM_DEF, MAX_DORMERS } from "../src/core/dormers.mjs";
import { layoutOpenings, wallFrames } from "../src/core/openings.mjs";
import { inspect, rng } from "./check.mjs";

const dormersFor = s => dormersOf(sanitize(s));
const THREE = {halfStorey: true, dormers: [{type: "frontespis"}, {type: "gable", side: 1, pos: 0.12}, {type: "shed", side: 1, pos: 0.87, w: 2}]};

test("cleanDormers: as building-creator-fs25's, defaults by type, ranges, at most twelve", () => {
  const [d] = cleanDormers([{type: "gable"}]);
  assert.deepEqual(d, {id: 1, type: "gable", side: 1, pos: 0.5, ...DORM_DEF.gable});
  const [x] = cleanDormers([{type: "shed", side: -3, w: 100, n: 2.6, wh: 0}]);
  assert.deepEqual([x.side, x.w, x.n, x.wh], [-1, 6, 3, 0.5]);
  assert.deepEqual(cleanDormers([{type: "tower"}, {}]), []);
  assert.equal(cleanDormers(Array.from({length: 15}, () => ({type: "shed"}))).length, MAX_DORMERS);
});

test("a dormer is on the slope it says, its front wall where it should be", () => {
  const p = sanitize(THREE), {dormers, warnings} = dormersOf(p);
  assert.deepEqual(warnings, []);
  const [fr, gable] = dormers;
  // side 1 is the front (-y) under a ridge along the front, as building-creator-fs25
  assert.equal(fr.frames.d1.n[1], -1);
  assert.ok(Math.abs(fr.frames.d1.o[1] + p.depth / 2) < 0.01, "a frontespis's front wall is in the eave wall");
  assert.ok(gable.frames.d2.o[1] > -p.depth / 2 + 0.5, "a gable dormer's is set back from it");
  assert.ok(gable.ye > wallTop(p) && fr.ye > wallTop(p));
  const right = dormersFor({ridge: "depth", width: 8, depth: 11, dormers: [{type: "gable", side: 1}]}).dormers[0];
  assert.deepEqual(right.frames.d1.n, [1, 0], "with the ridge front to back, side 1 is the right");
});

test("dormers that can't be built are left out, with a warning", () => {
  const why = s => dormersFor(s).warnings.join(" ");
  assert.match(why({roofType: "flat", dormers: [{type: "shed"}]}), /Dormer 1 is left out: a flat roof has no dormers/);
  assert.match(why({chimney: false, dormers: [{type: "gable", pos: 0.5}, {type: "gable", pos: 0.55}]}), /Dormer 2 is left out: it is too close to dormer 1/);
  assert.match(why({dormers: [{type: "shed", pos: 0.72, w: 3}]}), /too close to the chimney/);
  assert.match(why({roofPitch: 12, dormers: [{type: "gable"}]}), /no room for it under the ridge/);
  assert.match(why({wings: [{wall: "front", pos: 0.5}], dormers: [{type: "gable", side: 1, pos: 0.5}]}), /extension 1 meets the roof there/);
  assert.ok(houseWarnings({roofType: "flat", dormers: [{type: "shed"}]}).some(w => /Dormer 1/.test(w)));
  // on the other slope, or along the roof, there is room
  assert.equal(dormersFor({chimney: false, dormers: [{type: "gable", pos: 0.5}, {type: "gable", side: -1, pos: 0.55}]}).dormers.length, 2);
});

test("a dormer's windows are on its front wall, under its roof", () => {
  const p = sanitize(THREE), frames = wallFrames(p), {openings} = layoutOpenings(p), {dormers} = dormersOf(p);
  for (const d of dormers) {
    const mine = openings.filter(q => q.wall === `d${d.id}`), want = cleanDormers(p.dormers)[d.id - 1].n;
    assert.equal(mine.length, want, `dormer ${d.id} has its ${want} windows`);
    for (const q of mine) {
      assert.ok(q.s0 > 0 && q.s1 < frames[q.wall].L, `${q.id} along its wall`);
      assert.ok(q.z0 > d.yb && q.z1 < d.ye + d.hw * d.tanD, `${q.id} between the roof it stands on and its own`);
    }
  }
});

test("with dormers the house in one piece has no holes: their roofs close against the house's", async () => {
  const M = await loadManifold();
  for (const s of [THREE, {...THREE, ridge: "depth", width: 8, depth: 11}, {roofType: "hip", width: 13, depth: 8, chimney: false, dormers: [{type: "gable"}, {type: "frontespis", side: -1}]}]) {
    assert.equal(dormersFor(s).warnings.length, 0);
    const m = printModel(M, s);
    assert.equal(m.genus(), 0, JSON.stringify(s));
    m.delete();
  }
});

test("with dormers every part is closed and on the plate, a dormer's roof lying flat", async () => {
  const s = {...THREE, wallCladding: "horizontal", roofMaterial: "tiles"}, {parts, warnings} = await exportParts(s);
  assert.deepEqual(warnings, []);
  assert.deepEqual(parts.filter(x => /^dormer/.test(x.name)).map(x => x.name).sort(), ["dormer1-roof-left", "dormer1-roof-right", "dormer2-roof-left", "dormer2-roof-right", "dormer3-roof"]);
  for (const part of parts) {
    const q = inspect(readStl(part.stl), {flat: 1e-4});
    assert.ok(q.closed && q.degenerate === 0 && q.volume > 0 && q.minZ === 0, part.name);
    if (/roof/.test(part.name)) assert.ok(q.bottomArea > 0.25 * part.size[0] * part.size[1], `${part.name} lies flat`);
  }
});

test("a hollow body's light reaches a dormer's windows: the roof is open under it", async () => {
  const M = await loadManifold(), p = sanitize({...THREE, body: "hollow"}), k = 1000 / 87;
  for (const d of dormersOf(p).dormers) {
    // a thin column in the middle of the dormer, from under the house's roof up into the dormer: empty
    const b = (d.bV + d.bFace) / 2, [x, y] = d.at(0, b), z0 = wallTop(p) - 0.5, z1 = d.ye - 0.1;
    const house = printModel(M, p), box = M.Manifold.cube([2, 2, (z1 - z0) * k], true).translate([x * k, y * k, (z0 + z1) / 2 * k]), left = house.intersect(box);
    assert.ok(left.volume() < 1e-9, `dormer ${d.id}: ${left.volume()} mm³ in the way`);
    left.delete(); box.delete(); house.delete();
  }
});

test("random dormers give closed parts", async () => {
  const r = rng(4242), pick = a => a[Math.floor(r() * a.length)];
  for (let i = 0; i < 16; i++) {
    const s = {roofType: pick(["gable", "gable", "hip"]), ridge: pick(["width", "depth"]), width: 8 + r() * 8, depth: 7 + r() * 5, floors: 1 + Math.floor(r() * 2), halfStorey: r() < 0.6,
      roofPitch: 25 + r() * 30, overhang: r() * 0.8, body: pick(["solid", "hollow"]), chimney: r() < 0.5, chimneyPos: r() * 2 - 1,
      wallCladding: pick(["plaster", "horizontal", "vertical", "lockpanel", "log", "corrugated"]), roofMaterial: pick(["plain", "tiles", "metal", "seamed", "corrugated"]),
      wings: r() < 0.3 ? [{wall: pick(["front", "back", "left", "right"]), pos: r(), width: 3 + r() * 3, depth: 3}] : [],
      dormers: Array.from({length: 1 + Math.floor(r() * 3)}, () => ({type: pick(["frontespis", "gable", "shed"]), side: pick([1, -1]), pos: r(), w: 1 + r() * 3, wallH: 1.2 + r() * 1.5, setback: 0.2 + r() * 1.5, n: 1 + Math.floor(r() * 3)}))};
    for (const part of (await exportParts(s)).parts) {
      const q = inspect(readStl(part.stl));
      assert.ok(q.closed && q.degenerate === 0 && q.volume > 0, `case ${i} ${part.name} ${JSON.stringify(s)}`);
    }
  }
});
