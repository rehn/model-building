// Flat and lean-to roofs, and the chimney.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitize, wallTop, exportParts, readStl, loadManifold, printModel } from "../src/core/index.mjs";
import { FLAT_T, TILT_T } from "../src/core/house.mjs";
import { inspect } from "./check.mjs";

const SCALE = 87, k = 1000 / SCALE;
const partsOf = async (settings, opts) => Object.fromEntries((await exportParts(settings, opts)).parts.map(p => [p.name, {...p, ...inspect(readStl(p.stl), {flat: 1e-4})}]));
const closed = (name, s) => assert.ok(s.closed && s.degenerate === 0 && s.volume > 0 && s.minZ === 0, `${name}: a closed solid on the plate`);

test("a flat roof: one slab, lying flat, 30 cm thick, as wide as the house and its overhang", async () => {
  const p = sanitize({roofType: "flat", overhang: 0.4, chimney: false}), parts = await partsOf(p);
  for (const [name, s] of Object.entries(parts)) closed(name, s);
  const roof = parts.roof, area = (p.width + 0.8) * (p.depth + 0.8) * k * k;
  assert.ok(Math.abs(roof.size[2] - FLAT_T * k) < 1e-3, `thickness ${roof.size[2]}`);
  assert.ok(Math.abs(roof.bottomArea - area) / area < 1e-4, "lies on its whole underside");
  // the body ends at the top of the walls
  assert.ok(Math.abs(parts.body.size[2] - wallTop(p) * k) < 1e-3);
});

test("a lean-to rises towards the wall it is told, and its slab lies flat", async () => {
  for (const tiltHigh of ["front", "back", "left", "right"]) {
    const p = sanitize({roofType: "flat", roofTilt: 12, tiltHigh, overhang: 0.3, chimney: false}), parts = await partsOf(p);
    for (const [name, s] of Object.entries(parts)) closed(`${tiltHigh} ${name}`, s);
    const T = 12 * Math.PI / 180, span = (tiltHigh === "left" || tiltHigh === "right" ? p.width : p.depth);
    // the body's high wall reaches the roof's underside: the low wall's height plus the rise across the house
    assert.ok(Math.abs(parts.body.size[2] - (wallTop(p) + span * Math.tan(T)) * k) < 1e-3, `${tiltHigh}: body height`);
    assert.ok(Math.abs(parts.roof.size[2] - TILT_T * k) < 1e-3, `${tiltHigh}: slab thickness ${parts.roof.size[2]}`);
    const area = (p.width + 0.6) * (p.depth + 0.6) / Math.cos(T) * k * k;
    assert.ok(Math.abs(parts.roof.bottomArea - area) / area < 1e-3, `${tiltHigh}: lies on its whole underside`);
    // the high side: the house in one piece is highest over that wall
    const M = await loadManifold(), m = printModel(M, p), mesh = m.getMesh(), v = mesh.vertProperties;
    let hi = [0, 0, -Infinity];
    for (let i = 0; i < v.length; i += 3) if (v[i + 2] > hi[2]) hi = [v[i], v[i + 1], v[i + 2]];
    const dir = {front: [0, -1], back: [0, 1], left: [-1, 0], right: [1, 0]}[tiltHigh];
    assert.ok(hi[0] * dir[0] + hi[1] * dir[1] > 0, `${tiltHigh}: highest on that side`);
    m.delete();
  }
});

test("the chimney: its own part, printed on its cap, standing on the roof by its shaped foot", async () => {
  for (const settings of [{}, {roofType: "hip"}, {roofType: "flat"}, {roofType: "flat", roofTilt: 20}, {ridge: "depth", chimneyPos: -1}, {roofType: "hip", width: 8, depth: 8}]) {
    const p = sanitize(settings), parts = await partsOf(p), c = parts.chimney, name = JSON.stringify(settings);
    closed(`${name} chimney`, c);
    // on the plate by its whole cap
    const cap = (2 * (p.chimneyW / 2 + 0.06) * k) ** 2;
    assert.ok(Math.abs(c.bottomArea - cap) / cap < 1e-3, `${name}: lies on its cap`);
    // it stands chimneyH over the roof's highest point under it, with its cap on top, and its foot reaches down the roof
    assert.ok(c.size[2] / k >= p.chimneyH + 0.1 - 1e-6, `${name}: ${c.size[2] / k} m tall`);
  }
  assert.ok(!("chimney" in await partsOf({chimney: false})), "none when there is no chimney");
});

test("the chimney's foot follows the roof: it meets the roof's top, not cutting into it or floating", async () => {
  const M = await loadManifold();
  for (const settings of [{}, {roofType: "hip", chimneyPos: 0.2}, {roofType: "flat", roofTilt: 15}]) {
    // in one piece it is joined to the roof (one solid); its foot is shaped so it does not stand proud of it
    const p = sanitize(settings), withC = printModel(M, p), without = printModel(M, {...p, chimney: false});
    assert.equal(withC.genus(), without.genus(), `${JSON.stringify(settings)}: joined, no gap under it`);
    assert.ok(withC.volume() > without.volume());
    withC.delete(); without.delete();
  }
});
