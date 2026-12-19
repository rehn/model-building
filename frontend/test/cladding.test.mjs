// Facade textures: which cladding each wall has, that the grooves print (nothing narrower than a nozzle's line, or a
// warning that names the cladding), and that a clad house is still closed solids.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitize, loadManifold, printModel, exportParts, readStl, houseWarnings } from "../src/core/index.mjs";
import { claddingOf, reliefOf, claddingWarnings, CLADDINGS } from "../src/core/cladding.mjs";
import { inspect } from "./check.mjs";

const MIN = s => 0.4 * s / 1000;

test("a wall's cladding: the house's, over it an extension's, over it the wall's own", () => {
  const p = sanitize({wallCladding: "lockpanel", lowerCladding: "brick", wallSplit: "floor", wings: [{id: 1, wall: "back", wallCladding: "log", wallSplit: "one"}],
    wallStyles: {front: {wallCladding: "vertical"}, w1End: {wallCladding: "horizontal"}, nowhere: {wallCladding: "log"}, left: {wallCladding: "dome"}}});
  assert.deepEqual(claddingOf(p, "back"), {upper: "lockpanel", lower: "brick", split: "floor", splitHeight: 2.7});
  assert.equal(claddingOf(p, "front").upper, "vertical");
  assert.deepEqual([claddingOf(p, "w1Left").upper, claddingOf(p, "w1Left").split], ["log", "one"]);
  assert.equal(claddingOf(p, "w1End").upper, "horizontal");
  assert.deepEqual(Object.keys(p.wallStyles), ["front", "w1End"], "walls the house hasn't got and unknown claddings are dropped");
  assert.equal(sanitize({wallCladding: "glass"}).wallCladding, "plaster");
});

test("split: the lower cladding up to the top of the ground floor or a height, a smooth drip board between", () => {
  const p = sanitize({wallCladding: "vertical", lowerCladding: "horizontal", wallSplit: "height", splitHeight: 1.5, wings: []});
  const front = reliefOf(p, 87).find(w => w.wall === "front");
  assert.deepEqual(front.bands.map(b => b.kind), ["horizontal", "vertical"]);
  assert.ok(front.bands[0].z1 < 1.5 && front.bands[1].z0 > 1.5 && front.bands[1].z0 - front.bands[0].z1 >= 0.05);
  assert.ok(front.bands[0].z0 > p.foundation, "the plinth stays smooth");
  assert.deepEqual(reliefOf(sanitize({}), 87), [], "plaster: no relief");
});

test("every groove and every ridge between grooves is at least a nozzle's line, at every scale", () => {
  for (const scale of [45, 87, 120, 160]) for (const kind of CLADDINGS) for (const panelSpacing of [0.12, 0.2, 0.4]) for (const battenWidth of [0.03, 0.1]) {
    const p = sanitize({wallCladding: kind, panelSpacing, battenWidth}), min = MIN(scale) - 1e-9;
    for (const {a, b, bands} of reliefOf(p, scale)) for (const band of bands) {
      for (const [s0, z0, s1, z1] of band.rects) assert.ok(s1 - s0 >= min && z1 - z0 >= min, `${kind} 1:${scale} groove ${s1 - s0} x ${z1 - z0}`);
      // what is left between parallel grooves (boards, battens, bricks)
      const rows = band.rects.filter(r => r[2] - r[0] >= b - a - 1e-9).map(r => [r[1], r[3]]).sort((x, y) => x[0] - y[0]);
      const cols = band.rects.filter(r => r[3] - r[1] >= band.z1 - band.z0 - 1e-9).map(r => [r[0], r[2]]).sort((x, y) => x[0] - y[0]);
      for (const list of [rows, cols]) for (let i = 1; i < list.length; i++) assert.ok(list[i][0] - list[i - 1][1] >= min, `${kind} 1:${scale} ridge ${list[i][0] - list[i - 1][1]}`);
      for (const v of band.vees) assert.ok(v.w >= min, `${kind} 1:${scale} V groove`);
    }
  }
});

test("what can't print is widened or left out, with a warning that names the cladding", () => {
  assert.deepEqual(claddingWarnings(sanitize({wallCladding: "lockpanel"}), 87), []);
  assert.match(claddingWarnings(sanitize({wallCladding: "lockpanel", battenWidth: 0.03}), 87).join(" "), /Board and batten: the battens are widened/);
  assert.match(claddingWarnings(sanitize({wallCladding: "brick"}), 87).join(" "), /Brick: the joints are widened to 0.4 mm/);
  assert.match(claddingWarnings(sanitize({wallCladding: "brick"}), 160).join(" "), /Brick is left out at 1:160/);
  assert.equal(reliefOf(sanitize({wallCladding: "brick"}), 160).flatMap(w => w.bands.flatMap(b => b.rects)).length, 0);
  assert.match(claddingWarnings(sanitize({wallCladding: "corrugated"}), 120).join(" "), /Corrugated sheet metal: the waves are widened/);
  assert.match(houseWarnings({wallCladding: "plaster", lowerCladding: "brick", wallSplit: "floor"}, {scale: 87}).join(" "), /Brick/, "the lower part's too, among the house's warnings");
});

test("clad houses are closed solids, in one piece and in parts, solid and hollow, with an extension", async () => {
  const M = await loadManifold();
  for (const kind of CLADDINGS.filter(c => c !== "brick" && c !== "plaster")) for (const body of ["solid", "hollow"]) {
    const s = {wallCladding: kind, body, wings: [{wall: "back", width: 4, depth: 3, wallCladding: kind === "log" ? "vertical" : ""}], wallStyles: {left: {wallCladding: "horizontal"}}};
    const m = printModel(M, s, {chimney: false});
    assert.equal(m.decompose().length, 1, `${kind} ${body}: one piece, no hollows inside`);
    m.delete();
    for (const part of (await exportParts(s)).parts) {
      const q = inspect(readStl(part.stl));
      assert.ok(q.closed && q.degenerate === 0 && q.volume > 0, `${kind} ${body} ${part.name}`);
    }
  }
});

test("the relief takes from the walls; a hollow wall is as thick as its shell in the grooves too", async () => {
  const M = await loadManifold(), vol = s => { const m = printModel(M, {...s, chimney: false}); try { return m.volume(); } finally { m.delete(); } };
  assert.ok(vol({wallCladding: "horizontal"}) < vol({}));
  assert.ok(vol({wallCladding: "horizontal", reliefDepth: 1}) < vol({wallCladding: "horizontal", reliefDepth: 0.4}));
  // a thin box through the front wall at a groove, from outside to inside: the wall left there is the shell
  const p = sanitize({body: "hollow", wallCladding: "horizontal", windows: []}), k = 1000 / 87, [band] = reliefOf(p, 87).find(w => w.wall === "front").bands;
  const [, z0, , z1] = band.rects[3], zg = (z0 + z1) / 2, house = printModel(M, p, {chimney: false, supports: false});
  const probe = M.Manifold.cube([1, 20, 0.05]).translate([-0.5, -p.depth / 2 * k - 5, zg * k - 0.025]), wall = house.intersect(probe);
  const b = wall.boundingBox(), thick = b.max[1] - b.min[1];
  assert.ok(Math.abs(thick - p.shell) < 0.02, `${thick} mm of wall in the groove (shell ${p.shell} mm)`);
  wall.delete(); probe.delete(); house.delete();
});
