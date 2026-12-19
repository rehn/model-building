// Windows and doors: where they go, and that they are recesses in a solid body and holes in a hollow one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitize, floorsOf, FIELDS, loadManifold, printParts, exportParts, readStl, houseWarnings } from "../src/core/index.mjs";
import { layoutOpenings, wallFrames, EDGE } from "../src/core/openings.mjs";
import { spread } from "../src/core/recipe.mjs";
import { inspect, rng } from "./check.mjs";

const overlap = (a, b) => a.wall === b.wall && a.s0 < b.s1 && b.s0 < a.s1 && a.z0 < b.z1 && b.z0 < a.z1;

/** Every opening is on its wall, under its floor's ceiling, and none overlap. */
function laidOutWell(p) {
  const {openings} = layoutOpenings(p), frames = wallFrames(p), hs = floorsOf(p);
  for (const q of openings) {
    const L = frames[q.wall].L;
    assert.ok(q.s0 >= EDGE - 1e-9 && q.s1 <= L - EDGE + 1e-9, `${q.type} on ${q.wall} within the wall: ${q.s0}..${q.s1} of ${L}`);
    if (q.floor < hs.length) {
      const ceiling = p.foundation + hs.slice(0, q.floor + 1).reduce((a, b) => a + b, 0);
      assert.ok(q.z1 <= ceiling, `${q.type} on ${q.wall}, floor ${q.floor} under its ceiling`);
    }
  }
  openings.forEach((a, i) => openings.slice(i + 1).forEach(b => assert.ok(!overlap(a, b), `${JSON.stringify(a)} and ${JSON.stringify(b)} overlap`)));
  return openings;
}

test("spread: evenly along the wall, and clear of a door", () => {
  assert.deepEqual(spread(2, 1, 10, []), {at: [2.5, 7.5], dropped: 0});
  for (const s of spread(3, 1, 10, [[4.5, 5.5]]).at) assert.ok(s + 0.5 <= 4.5 || s - 0.5 >= 5.5, `window at ${s} clear of the door`);
  assert.equal(spread(4, 1, 10, [[4.5, 5.5]]).at.length, 4);
  // more than fit: as many as there is room for, the rest counted as dropped
  const many = spread(8, 1.5, 6, []);
  assert.ok(many.at.length >= 1 && many.at.length + many.dropped === 8);
  many.at.forEach((s, i) => i && assert.ok(s - many.at[i - 1] >= 1.5 + 0.3 - 1e-9));
});

test("the default house: 2, 3, 1 and 1 windows per floor and a door in the front", () => {
  const p = sanitize({}), openings = laidOutWell(p), count = (wall, type = "window") => openings.filter(q => q.wall === wall && q.type === type).length;
  assert.deepEqual([count("front"), count("back"), count("left"), count("right"), count("front", "door")], [4, 6, 2, 2, 1]);
  const door = openings.find(q => q.type === "door");
  assert.equal(door.z0, p.foundation);
  assert.ok(Math.abs((door.s0 + door.s1) / 2 - p.width / 2) < 1e-9, "door in the middle");
});

test("a door taller than the ground floor is lowered, with a warning", () => {
  const {openings, warnings} = layoutOpenings(sanitize({doorH: 4, floorHeight: 2.5}));
  assert.ok(openings.find(q => q.type === "door").z1 - 0.4 <= 2.5 - 0.2 + 1e-9);
  assert.match(warnings.join(" "), /Door 1 is lowered/);
});

test("a half storey gets gable windows where they fit under the roof", () => {
  const p = sanitize({floors: 1, halfStorey: true, kneeWall: 1, roofPitch: 45, winLeft: 1, winRight: 2}), openings = laidOutWell(p);
  assert.equal(openings.filter(q => q.floor === 1).length, 3);
  const flat = sanitize({floors: 1, halfStorey: true, kneeWall: 0.2, roofPitch: 10, winLeft: 1});
  assert.equal(flat.windows.filter(q => q.floor === 1).length, 0, "the window counts of an old house give none where there is no room");
  const asked = layoutOpenings({...flat, windows: [{id: 1, type: "window", wall: "left", floor: 1, pos: 0.5, w: 1, h: 1.25, sill: 0.85, style: "two"}]});
  assert.equal(asked.openings.length, 0);
  assert.match(asked.problems[1], /no room for it under the roof/);
});

test("random settings lay out without overlaps", () => {
  const range = {...FIELDS, winW: {min: 0.4, max: 2.5}, winH: {min: 0.4, max: 2.4}, sill: {min: 0.2, max: 2}, doorPos: {min: -1, max: 1}, doorW: {min: 0.7, max: 6}, doorH: {min: 1.8, max: 5}};
  const r = rng(77), pick = k => { const f = range[k]; return f.min + r() * (f.max - f.min); };
  for (let i = 0; i < 200; i++) laidOutWell(sanitize({
    width: pick("width"), depth: pick("depth"), floors: 1 + Math.floor(r() * 3), floorHeight: pick("floorHeight"), halfStorey: r() < 0.5,
    roofPitch: pick("roofPitch"), winFront: Math.floor(r() * 9), winBack: Math.floor(r() * 9), winLeft: Math.floor(r() * 9), winRight: Math.floor(r() * 9),
    winW: pick("winW"), winH: pick("winH"), sill: pick("sill"), door: r() < 0.8, doorWall: ["front", "back", "left", "right"][Math.floor(r() * 4)],
    doorPos: pick("doorPos"), doorW: pick("doorW"), doorH: pick("doorH"),
  }));
});

test("windows and doors put anywhere: those that fit are laid out without overlaps, the rest say why", () => {
  const r = rng(78), walls = ["front", "back", "left", "right", "w1End", "w1Left", "w1Right", "w7End"];
  for (let i = 0; i < 200; i++) {
    const windows = Array.from({length: Math.floor(r() * 30)}, () => ({type: r() < 0.15 ? "door" : "window", wall: walls[Math.floor(r() * walls.length)], floor: Math.floor(r() * 4), pos: r(),
      w: 0.4 + r() * 3, h: 0.4 + r() * 3, sill: 0.2 + r() * 1.5, style: "two"}));
    const p = sanitize({width: 6 + r() * 14, depth: 5 + r() * 8, floors: 1 + Math.floor(r() * 3), halfStorey: r() < 0.5, roofPitch: 20 + r() * 35, wings: [{id: 1, wall: "back", depth: 3}], windows});
    const placed = laidOutWell(p), {problems} = layoutOpenings(p);
    assert.equal(placed.length + Object.keys(problems).filter(id => !placed.some(q => q.id === +id)).length, p.windows.length, "each is laid out or says why not");
    assert.ok(p.windows.every(q => q.wall !== "w7End"), "none on a wing the house hasn't got");
  }
});

const genusOfBody = async settings => {
  const M = await loadManifold(), parts = printParts(M, settings);
  try { return parts.find(q => q.name === "body").solid.genus(); } finally { for (const q of parts) q.solid.delete(); }
};

test("solid body: windows and doors are recesses, nothing goes through", async () => {
  assert.equal(await genusOfBody({}), 0);
  assert.equal(await genusOfBody({winStyle: "six"}), 0);
});

test("hollow body: a shell open at base and top, with a hole through it for each window and the door", async () => {
  const holes = s => layoutOpenings(sanitize(s)).openings.length;
  const none = {body: "hollow", winFront: 0, winBack: 0, winLeft: 0, winRight: 0};
  assert.equal(await genusOfBody({...none, door: false}), 1, "a tube without openings");
  assert.equal(await genusOfBody(none), 2, "and a door");
  // (the glazing bars are on the inserts, so the panes don't change the body)
  assert.equal(await genusOfBody({body: "hollow", winStyle: "six"}), 1 + holes({}));
});

test("houses with openings are closed solids, solid or hollow, at different scales", async () => {
  const r = rng(4242);
  for (let i = 0; i < 60; i++) {
    const settings = {
      body: r() < 0.5 ? "hollow" : "solid", shell: 1.2 + r() * 3, winStyle: ["single", "two", "six"][Math.floor(r() * 3)],
      roofType: r() < 0.5 ? "gable" : "hip", halfStorey: r() < 0.5, floors: 1 + Math.floor(r() * 3), width: 6 + r() * 12, depth: 5 + r() * 8,
      winFront: Math.floor(r() * 5), winBack: Math.floor(r() * 5), winLeft: Math.floor(r() * 3), winRight: Math.floor(r() * 3), doorWall: ["front", "back", "left", "right"][Math.floor(r() * 4)],
    };
    const scale = [45, 87, 120, 160][Math.floor(r() * 4)];
    for (const part of (await exportParts(settings, {scale})).parts) {
      const s = inspect(readStl(part.stl));
      assert.ok(s.closed && s.degenerate === 0 && s.volume > 0, `case ${i} 1:${scale} ${part.name} ${JSON.stringify(settings)}`);
    }
  }
});

test("glazing bars thinner than a nozzle are left out, with a warning", () => {
  assert.deepEqual(houseWarnings({}, {scale: 87}), []);
  assert.match(houseWarnings({}, {scale: 160}).join(" "), /Glazing bars are left out at 1:160/);
  assert.deepEqual(houseWarnings({winStyle: "single"}, {scale: 160}), []);
});
