// Extensions (wings): their rules, their windows, and that the house with them prints: a roof with no holes where the
// roofs meet, flat roof parts, a hollow body open into them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitize, wallTop, loadManifold, printModel, exportParts, readStl } from "../src/core/index.mjs";
import { cleanWings, wingsOf, MAX_WINGS, WING_DEFAULT } from "../src/core/wings.mjs";
import { layoutOpenings, wallFrames } from "../src/core/openings.mjs";
import { inspect, rng } from "./check.mjs";

const wingsFor = s => wingsOf(sanitize(s));

test("cleanWings: defaults, ranges, at most four", () => {
  const [w] = cleanWings([{}]);
  assert.deepEqual(w, {id: 1, ...WING_DEFAULT});
  const [x] = cleanWings([{wall: "roof", width: 100, depth: 1, floors: 2.6, pitch: 2}]);
  assert.deepEqual([x.wall, x.width, x.depth, x.floors, x.pitch], ["back", 50, 2, 3, 5]);
  assert.equal(cleanWings(Array.from({length: 7}, () => ({}))).length, MAX_WINGS);
  assert.deepEqual(cleanWings("no"), []);
});

test("the kind of wing follows from where it stands and how high it is", () => {
  const kinds = s => wingsFor(s).wings.map(w => w.type);
  assert.deepEqual(kinds({wings: [{wall: "back"}]}), ["valley"], "on an eave wall, as high: a valley");
  assert.deepEqual(kinds({floors: 2, wings: [{wall: "back", floors: 1, width: 3}]}), ["eave"], "lower: under the eaves");
  assert.deepEqual(kinds({wings: [{wall: "left", width: 3}]}), ["gable"], "on a gable wall: an annex");
  assert.deepEqual(kinds({roofType: "flat", wings: [{wall: "left"}]}), ["flat"]);
  const hip = wingsFor({roofType: "hip", width: 12, depth: 8, wings: [{wall: "left"}]});
  assert.equal(hip.wings.length, 0);
  assert.match(hip.warnings.join(" "), /hip roof an extension goes on a long side/);
});

test("a wing is narrowed to fit: under the house's ridge, under its gable, on its wall", () => {
  const p = sanitize({wings: [{wall: "back", width: 20}]}), [v] = wingsOf(p).wings;
  const ridge = wallTop(p) + p.depth / 2 * Math.tan(p.roofPitch * Math.PI / 180);
  assert.ok(v.ridge <= ridge, "a valley's ridge stays under the house's");
  assert.ok(v.ww < 20 && v.ww <= p.width);
  const g = wingsFor({wings: [{wall: "left", width: 7}]});
  assert.ok(g.wings[0].ww < 7);
  assert.match(g.warnings.join(" "), /narrowed/);
});

test("wings too close together are left out, with a warning", () => {
  const {wings, warnings} = wingsFor({width: 12, wings: [{wall: "back", pos: 0.3, width: 4}, {wall: "back", pos: 0.45, width: 4}]});
  assert.equal(wings.length, 1);
  assert.match(warnings.join(" "), /too close to extension 1/);
});

test("windows: on a wing's end and sides, and none on the house's wall behind it", () => {
  const p = sanitize({winBack: 6, wings: [{wall: "back", pos: 0.5, width: 5, winEnd: 2, winSide: 1}]}), [w] = wingsOf(p).wings;
  const {openings} = layoutOpenings(p), count = wall => openings.filter(q => q.wall === wall).length;
  assert.deepEqual([count("w1End"), count("w1Left"), count("w1Right")], [2 * p.floors, p.floors, p.floors]);
  for (const q of openings.filter(q => q.wall === "back")) assert.ok(q.s1 <= w.s0 || q.s0 >= w.s1, `window at ${q.s0}..${q.s1} clear of the wing ${w.s0}..${w.s1}`);
  // every opening is on its wall
  const frames = wallFrames(p);
  for (const q of openings) assert.ok(q.s0 >= 0 && q.s1 <= frames[q.wall].L, `${q.wall} ${q.s0}..${q.s1}`);
});

test("a door behind a wing is left out, with a warning", () => {
  const p = sanitize({wings: [{wall: "back", pos: 0.5}], windows: [{type: "door", wall: "back", pos: 0.5}]});
  const {openings, warnings, problems} = layoutOpenings(p);
  assert.ok(!openings.some(q => q.type === "door"));
  assert.match(problems[1], /Door 1 is left out: extension 1 stands against the wall/);
  assert.ok(warnings.includes(problems[1]));
});

const SHAPES = {
  L: {wings: [{wall: "back", pos: 0.8, width: 5, depth: 4}]},
  T: {wings: [{wall: "back", pos: 0.5, width: 4, depth: 5}]},
  U: {width: 14, wings: [{wall: "back", pos: 0.15, width: 4, depth: 4}, {wall: "back", pos: 0.85, width: 4, depth: 4}]},
  Z: {width: 12, wings: [{wall: "back", pos: 0.85, width: 4, depth: 4}, {wall: "front", pos: 0.15, width: 4, depth: 4}]},
  "lower and an annex": {floors: 2, wings: [{wall: "front", pos: 0.25, width: 4, depth: 3, floors: 1}, {wall: "left", width: 4, depth: 3, floors: 1}]},
  "steeper wing": {wings: [{wall: "back", width: 4, depth: 4, pitch: 50}]},
  hip: {roofType: "hip", width: 12, depth: 8, wings: [{wall: "front", width: 4, depth: 4}]},
  flat: {roofType: "flat", wings: [{wall: "left", width: 4, depth: 4}, {wall: "back", width: 3, depth: 3, floors: 1}]},
  "lean-to": {roofType: "flat", roofTilt: 10, tiltHigh: "back", wings: [{wall: "front", width: 4, depth: 3}]},
};

test("with wings the house in one piece has no holes: the roofs close where they meet", async () => {
  const M = await loadManifold();
  for (const [name, s] of Object.entries(SHAPES)) {
    assert.ok(wingsFor(s).wings.length === (s.wings || []).length, `${name}: all its wings are built`);
    // a solid body with recessed openings: any gap in the roof would be a hole through it
    const m = printModel(M, {...s, chimney: false});
    assert.equal(m.genus(), 0, `${name}: no holes`);
    m.delete();
  }
});

test("with wings every part is a closed solid on the plate, the roof parts lying flat", async () => {
  for (const [name, s] of Object.entries(SHAPES)) {
    for (const part of (await exportParts(s)).parts) {
      const q = inspect(readStl(part.stl), {flat: 1e-4});
      assert.ok(q.closed && q.degenerate === 0 && q.volume > 0 && q.minZ === 0, `${name} ${part.name}`);
      if (/roof/.test(part.name)) assert.ok(q.bottomArea > 0.25 * part.size[0] * part.size[1] || part.size[2] < 6, `${name} ${part.name} lies flat`);
    }
  }
});

test("a hollow body opens into its wings: no wall between", async () => {
  const M = await loadManifold(), p = sanitize({body: "hollow", wings: [{wall: "back", width: 5, depth: 4}]}), [w] = wingsOf(p).wings;
  const house = printModel(M, p), k = 1000 / 87, z = (p.foundation + 0.5) * k;
  // a thin box across the house's back wall, halfway along the wing: empty
  const [x, y] = w.at(w.sc, 0), e = p.shell, box = M.Manifold.cube([4, 4 * e, 4], true).translate([x * k, y * k, z + 5]);
  const inWall = house.intersect(box);
  assert.ok(inWall.volume() < 1e-9, `the house's wall is open into the wing (${inWall.volume()} mm³ left)`);
  inWall.delete(); box.delete(); house.delete();
});

test("random wings give closed parts", async () => {
  const r = rng(5150);
  for (let i = 0; i < 20; i++) {
    const s = {roofType: ["gable", "hip", "flat"][Math.floor(r() * 3)], width: 8 + r() * 10, depth: 6 + r() * 6, floors: 1 + Math.floor(r() * 2), body: r() < 0.5 ? "hollow" : "solid",
      wings: Array.from({length: 1 + Math.floor(r() * 3)}, () => ({wall: ["front", "back", "left", "right"][Math.floor(r() * 4)], pos: r(), width: 2 + r() * 6, depth: 2 + r() * 5, floors: Math.floor(r() * 3), pitch: r() < 0.5 ? 0 : 10 + r() * 45}))};
    for (const part of (await exportParts(s)).parts) {
      const q = inspect(readStl(part.stl));
      assert.ok(q.closed && q.degenerate === 0 && q.volume > 0, `case ${i} ${part.name} ${JSON.stringify(s)}`);
    }
  }
});
