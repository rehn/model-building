// Window and door inserts: one part per kind and size, printable lying flat, and fitting their openings.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitize, loadManifold, printModel, placedInserts, exportParts, readStl, DEFAULT_FIT } from "../src/core/index.mjs";
import { layoutOpenings } from "../src/core/openings.mjs";
import { inspect, rng } from "./check.mjs";

const inserts = parts => parts.filter(p => /^(window|door)-/.test(p.name));

test("one insert per kind and size, named by size in cm, with how many to print", async () => {
  const p = sanitize({}), {openings} = layoutOpenings(p), ins = inserts((await exportParts(p)).parts);
  assert.deepEqual(ins.map(i => i.name).sort(), [`door-100x210-x1`, `window-100x125-x${openings.length - 1}`]);
  assert.equal(ins.reduce((a, i) => a + i.count, 0), openings.length);
});

test("inserts are closed solids that lie on a whole flat face", async () => {
  for (const settings of [{}, {winStyle: "six"}, {winStyle: "single", body: "hollow"}, {doorW: 2.4, doorH: 2.2}]) {
    for (const part of inserts((await exportParts(settings)).parts)) {
      const s = inspect(readStl(part.stl), {flat: 1e-4}), name = `${JSON.stringify(settings)} ${part.name}`;
      assert.ok(s.closed && s.degenerate === 0 && s.volume > 0, `${name}: a closed solid`);
      assert.equal(s.minZ, 0, `${name}: on the plate`);
      // the face on the plate is the insert's whole outline less its panes: most of its footprint
      assert.ok(s.bottomArea > 0.3 * part.size[0] * part.size[1], `${name}: lies on a face, ${s.bottomArea} mm²`);
    }
  }
});

/** The volume where two solids overlap (mm³). */
const overlap = (a, b) => { const x = a.intersect(b), v = x.volume(); x.delete(); return v; };

test("each insert fits its opening without touching the wall, solid and hollow", async () => {
  const M = await loadManifold();
  for (const settings of [{}, {body: "hollow"}, {body: "hollow", shell: 1.2, winStyle: "six"}, {floors: 1, halfStorey: true, roofPitch: 45}]) {
    for (const scale of [45, 87, 160]) {
      // (as put together: the supports are broken out before the inserts go in)
      const house = printModel(M, settings, {scale, supports: false}), placed = placedInserts(M, settings, {scale});
      assert.equal(placed.length, layoutOpenings(sanitize(settings)).openings.length);
      const {openings} = layoutOpenings(sanitize(settings));
      placed.forEach(({type, solid}, i) => {
        const name = `${JSON.stringify(settings)} 1:${scale} ${type}`;
        assert.ok(overlap(house, solid) < 1e-6, `${name} clear of the wall`);
        // its frame covers the gap round it: wider than the opening and the fit on both sides
        const q = openings[i], b = solid.boundingBox(), along = Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1]);
        assert.ok(along > (q.s1 - q.s0) * 1000 / scale + 2 * DEFAULT_FIT, `${name} frame covers the gap`);
        solid.delete();
      });
      house.delete();
    }
  }
});

test("random houses give closed, flat inserts", async () => {
  const r = rng(909);
  for (let i = 0; i < 30; i++) {
    const settings = {body: r() < 0.5 ? "hollow" : "solid", shell: 1.2 + r() * 3, winStyle: ["single", "two", "six"][Math.floor(r() * 3)],
      winW: 0.4 + r() * 2, winH: 0.4 + r() * 2, doorW: 0.7 + r() * 4, doorH: 1.8 + r() * 1.5, floorHeight: 2.4 + r() * 2};
    const scale = [45, 87, 120, 160][Math.floor(r() * 4)];
    for (const part of inserts((await exportParts(settings, {scale})).parts)) {
      const s = inspect(readStl(part.stl));
      assert.ok(s.closed && s.degenerate === 0 && s.volume > 0 && s.minZ === 0, `case ${i} 1:${scale} ${part.name} ${JSON.stringify(settings)}`);
    }
  }
});
