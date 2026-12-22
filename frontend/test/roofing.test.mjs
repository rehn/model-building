// Roof coverings: which covering a roof has, that its relief prints, that it is on the roof's upper side only, and that
// the house is still closed solids with it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitize, exportParts, readStl, houseWarnings, loadManifold, printModel } from "../src/core/index.mjs";
import { roofingOf, roofPattern, roofingWarnings, ROOFINGS } from "../src/core/roofing.mjs";
import { wingsOf } from "../src/core/wings.mjs";
import { inspect } from "./check.mjs";

test("a roof's covering: the house's, or an extension's own; a flat roof is never tiled", () => {
  const p = sanitize({roofMaterial: "tiles", wings: [{id: 1, wall: "back", roofMaterial: "metal"}, {id: 2, wall: "front", pos: 0.2, width: 3}]});
  const [a, b] = wingsOf(p).wings;
  assert.deepEqual([roofingOf(p), roofingOf(p, a), roofingOf(p, b)], ["tiles", "metal", "tiles"]);
  const flat = sanitize({roofType: "flat", roofMaterial: "tiles", wings: [{wall: "back", roofMaterial: "seamed"}]});
  assert.deepEqual([roofingOf(flat), roofingOf(flat, wingsOf(flat).wings[0])], ["plain", "seamed"]);
  assert.equal(sanitize({roofMaterial: "thatch"}).roofMaterial, "plain");
  assert.equal(sanitize({wings: [{roofMaterial: "thatch"}]}).wings[0].roofMaterial, "");
});

test("every groove and every seam between them is at least a nozzle's line, at every scale", () => {
  for (const scale of [45, 87, 120, 160]) for (const kind of ROOFINGS) {
    const min = 0.4 * scale / 1000 - 1e-9, {rects, vees, wedges} = roofPattern(kind, [0, 0, 6, 4], scale);
    for (const [s0, x0, s1, x1] of rects) assert.ok(s1 - s0 >= min && x1 - x0 >= min, `${kind} 1:${scale}`);
    const cols = [...new Set(rects.map(r => r[0]))].sort((a, b) => a - b).map(a => rects.find(r => r[0] === a));
    for (let i = 1; i < cols.length; i++) assert.ok(cols[i][0] - cols[i - 1][2] >= min, `${kind} 1:${scale} seam`);
    for (const v of vees) assert.ok(v.w >= min);
    for (const w of wedges) assert.ok(w.c >= min);
  }
  assert.ok(roofPattern("tiles", [0, 0, 6, 4], 87).wedges.length >= 12, "a course every 0.33 m");
  assert.deepEqual(roofPattern("plain", [0, 0, 6, 4], 87), {rects: [], vees: [], wedges: []});
});

test("what can't print is widened, with a warning", () => {
  assert.deepEqual(roofingWarnings(sanitize({roofMaterial: "corrugated"}), [], 87), []);
  assert.match(houseWarnings({roofMaterial: "corrugated"}, {scale: 120}).join(" "), /Corrugated sheet metal on the roof: the waves are widened/);
});

const ROOFS = {gable: {}, hip: {roofType: "hip", width: 12, depth: 8}, "lean-to": {roofType: "flat", roofTilt: 12}, T: {wings: [{wall: "back", width: 4, depth: 4}]},
  annex: {floors: 2, wings: [{wall: "left", width: 4, depth: 3, floors: 1}, {wall: "front", pos: 0.25, width: 3, depth: 3, floors: 1}]}};

test("with each covering the house is closed solids, the relief on the roof's upper side: its underside and height as without", async () => {
  const M = await loadManifold();
  for (const [name, s0] of Object.entries(ROOFS)) {
    const plain = new Map((await exportParts(s0)).parts.map(q => [q.name, q]));
    for (const kind of ROOFINGS.filter(k => k !== "plain")) {
      const s = {...s0, roofMaterial: kind}, one = printModel(M, s);
      assert.equal(one.decompose().length, 1, `${name} ${kind}: one piece`);
      one.delete();
      for (const part of (await exportParts(s)).parts) {
        const q = inspect(readStl(part.stl), {flat: 0.05});
        assert.ok(q.closed && q.degenerate === 0 && q.volume > 0, `${name} ${kind} ${part.name}`);
        if (!/roof/.test(part.name)) continue;
        const was = plain.get(part.name), b = inspect(readStl(was.stl), {flat: 0.05});
        // (a lean-to is a flat roof: never tiled)
        if (s0.roofType === "flat" && kind === "tiles") assert.equal(part.volume, was.volume, `${name} ${kind}: felt`);
        else assert.ok(part.volume < was.volume, `${name} ${kind} ${part.name}: relief`);
        assert.ok(Math.abs(q.bottomArea - b.bottomArea) < 1e-6 * b.bottomArea + 1e-6, `${name} ${kind} ${part.name}: the underside as without`);
        assert.ok(Math.abs(part.size[2] - was.size[2]) < 1e-6, `${name} ${kind} ${part.name}: as high as without`);
      }
    }
  }
});

test("relief whose grooves fall on round measures, as edges in the walls do, still gives closed solids", async () => {
  // a groove's bottom at the height the attic's underside used to meet the walls (0.5 + 30 x 0.2 m); a log's groove
  // along the top of what is kept smooth over a flat extension (2.7 + 0.5 = 16 x 0.2 m)
  for (const [s, scale] of [[{roofType: "flat", floors: 2, halfStorey: true, foundation: 0.5, wallCladding: "horizontal", body: "hollow"}, 45],
    [{roofType: "flat", floors: 2, halfStorey: true, foundation: 0, wallCladding: "log", wings: [{wall: "front", width: 5, depth: 2.8, floors: 1}]}, 120]]) {
    for (const part of (await exportParts(s, {scale})).parts) {
      const q = inspect(readStl(part.stl));
      assert.ok(q.closed && q.degenerate === 0, `${JSON.stringify(s)} ${part.name}`);
    }
  }
});
