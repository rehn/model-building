// Breakaway supports in the holes of a hollow body: ribs that stand on each hole's foot and stop a layer under its top.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitize, loadManifold, printModel, exportParts, readStl, DEFAULT_FIT } from "../src/core/index.mjs";
import { layoutOpenings, wallFrames } from "../src/core/openings.mjs";
import { SUPPORT_GAP_MM, SUPPORT_RIB_MM } from "../src/core/house.mjs";
import { inspect } from "./check.mjs";

const SCALE = 87, k = 1000 / SCALE;

/** How much of the house is in a box in a wall's coordinates (s, z in m; d in m out of the wall), in mm³. */
function filled(M, house, p, wall, s0, s1, z0, z1, d0, d1) {
  const {o, u, n} = wallFrames(p)[wall], pts = [];
  for (const s of [s0, s1]) for (const d of [d0, d1]) for (const z of [z0, z1]) pts.push([(o[0] + u[0] * s + n[0] * d) * k, (o[1] + u[1] * s + n[1] * d) * k, z * k]);
  const box = M.Manifold.hull(pts), x = house.intersect(box), v = x.volume();
  box.delete(); x.delete();
  return v;
}

test("a solid body has no supports: its recesses print without", async () => {
  const M = await loadManifold(), a = printModel(M, {}), b = printModel(M, {}, {supports: false});
  assert.equal(a.volume(), b.volume());
  a.delete(); b.delete();
});

test("in a hollow body each hole has ribs from its foot to a layer under its top", async () => {
  const M = await loadManifold();
  for (const settings of [{body: "hollow"}, {body: "hollow", doorW: 2.4, doorH: 2.2, shell: 1.2}, {body: "hollow", foundation: 0}]) {
    const p = sanitize(settings), house = printModel(M, p, {scale: SCALE}), bare = printModel(M, p, {scale: SCALE, supports: false});
    assert.ok(house.volume() > bare.volume(), "supports add material");
    const c = DEFAULT_FIT / k, e = p.shell / k, gap = SUPPORT_GAP_MM / k, t = SUPPORT_RIB_MM / k;
    for (const q of layoutOpenings(p).openings) {
      const name = `${JSON.stringify(settings)} ${q.type} on ${q.wall}`, foot = q.type === "window" ? q.z0 - c : q.z0, top = q.z1 + c;
      // nothing in the layer under the hole's top: the top prints over a gap and the ribs come away
      assert.ok(filled(M, house, p, q.wall, q.s0 - c, q.s1 + c, top - gap + 1e-4, top - 1e-4, -e + 1e-4, -1e-4) < 1e-9, `${name}: a gap under the top`);
      // ribs across the hole halfway up, and just above its foot
      for (const z of [(foot + top) / 2, foot + 2 * t]) assert.ok(filled(M, house, p, q.wall, q.s0, q.s1, z, z + t, -e, 0) > 0, `${name}: ribs at ${z.toFixed(2)} m`);
    }
    house.delete(); bare.delete();
  }
});

test("the body with supports is still one closed solid", async () => {
  for (const settings of [{body: "hollow"}, {body: "hollow", winStyle: "six", foundation: 0, shell: 3}]) {
    const body = (await exportParts(settings)).parts.find(x => x.name === "body"), s = inspect(readStl(body.stl));
    assert.ok(s.closed && s.degenerate === 0 && s.volume > 0, JSON.stringify(settings));
  }
});
