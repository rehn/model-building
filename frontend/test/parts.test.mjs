// Parts for printing without support: the body stands on its footprint, each roof face lies flat on its underside,
// every part is a closed solid, and the body and roof together are exactly the whole house (windows and doors are
// inserts of their own: test/inserts.test.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { exportParts, exportStl, readStl, sanitize, wallTop, roofPoints, fitsBed, PLINTH_OUT, ROOF_T, FIELDS } from "../src/core/index.mjs";
import { inspect, rng } from "./check.mjs";

const FLAT = 1e-4;
// (window and door inserts go into openings: not part of the house in one piece; the chimney stands on the roof)
const isInsert = name => /^(window|door)-/.test(name);
const shell = byName => Object.keys(byName).filter(n => !isInsert(n) && n !== "chimney").sort();

/** Checks every part; returns {byName: {name: inspect()}, volume: sum}. */
async function checkParts(label, settings, scale = 87) {
  const {parts} = await exportParts(settings, {scale}), byName = {};
  let volume = 0;
  for (const part of parts) {
    const s = inspect(readStl(part.stl), {flat: FLAT}), name = `${label}, ${part.name}`;
    assert.ok(s.closed, `${name}: every edge has one triangle on each side`);
    assert.equal(s.degenerate, 0, `${name}: no collapsed triangles`);
    assert.ok(s.volume > 0, `${name}: normals point out`);
    assert.equal(s.minZ, 0, `${name}: stands on z = 0`);
    byName[part.name] = {...s, size: part.size};
    if (!isInsert(part.name)) volume += part.volume;
  }
  const whole = await exportStl(settings, {scale});
  // (1e-3: in one piece the roof reaches OVERLAP into the body, which adds a sliver under the overhang)
  assert.ok(Math.abs(volume - whole.volume) / whole.volume < 1e-3, `${label}: parts ${volume} mm³ make the whole house ${whole.volume} mm³`);
  return {byName, volume};
}

test("gable roof: body and two roof halves, front and back, or left and right when the ridge runs front to back", async () => {
  assert.deepEqual(shell((await checkParts("gable", {})).byName), ["body", "roof-back", "roof-front"]);
  assert.deepEqual(shell((await checkParts("gable, ridge depth", {ridge: "depth"})).byName), ["body", "roof-left", "roof-right"]);
});

test("hip roof: body and four roof faces, also when it is a pyramid", async () => {
  for (const settings of [{roofType: "hip"}, {roofType: "hip", width: 8, depth: 8}, {roofType: "hip", width: 6, depth: 12}])
    assert.deepEqual(shell((await checkParts(JSON.stringify(settings), settings)).byName), ["body", "roof-back", "roof-front", "roof-left", "roof-right"]);
});

test("the body stands on its whole footprint and ends at the roof's underside", async () => {
  const p = sanitize({}), k = 1000 / 87, {byName: {body}} = await checkParts("default", p);
  const foot = (p.width + 2 * PLINTH_OUT) * (p.depth + 2 * PLINTH_OUT) * k * k;
  assert.ok(Math.abs(body.bottomArea - foot) / foot < 1e-4, `base ${body.bottomArea} mm², footprint ${foot} mm²`);
  const {zRidge, tv} = roofPoints(p, wallTop(p), ROOF_T);
  assert.ok(Math.abs(body.size[2] - (zRidge - tv) * k) < 1e-3, `body height ${body.size[2]} mm`);
});

test("roof faces lie flat on their whole underside, one roof thickness high", async () => {
  for (const settings of [{}, {roofType: "hip"}, {roofPitch: 60, overhang: 1.2}]) {
    const p = sanitize(settings), k = 1000 / 87, {byName} = await checkParts(JSON.stringify(settings), p);
    const {A, B} = roofPoints(p, wallTop(p), ROOF_T), cos = Math.cos(p.roofPitch * Math.PI / 180);
    const roofs = Object.entries(byName).filter(([n]) => n.startsWith("roof-")).map(([, s]) => s);
    // the undersides together cover the roof's plan, A x B per quarter, sloped
    const want = 4 * A * B / cos * k * k, got = roofs.reduce((a, s) => a + s.bottomArea, 0);
    assert.ok(Math.abs(got - want) / want < 1e-3, `${JSON.stringify(settings)}: undersides ${got} mm², want ${want}`);
    for (const s of roofs) assert.ok(Math.abs(s.size[2] - ROOF_T * k) < 1e-3, `lies flat: ${s.size[2]} mm high`);
  }
});

test("parts larger than the build plate are warned about; turned either way counts", async () => {
  assert.ok(fitsBed([200, 100, 50], [220, 220]));
  assert.ok(fitsBed([250, 150, 50], [256, 180]) && fitsBed([150, 250, 50], [256, 180]));
  assert.ok(!fitsBed([230, 10, 5], [220, 220]));
  assert.deepEqual((await exportParts({}, {bed: [220, 220]})).warnings, []);
  const {warnings} = await exportParts({width: 30, depth: 12}, {bed: [256, 256]});
  assert.deepEqual(warnings.map(w => w.split(" ")[0]).sort(), ["body", "roof-back", "roof-front"]);
});

test("random settings always give closed parts that make the whole house", async () => {
  const r = rng(1213), pick = k => { const f = FIELDS[k]; return f.min + r() * (f.max - f.min); };
  for (let i = 0; i < 40; i++) {
    const settings = {
      width: pick("width"), depth: pick("depth"), floors: 1 + Math.floor(r() * 3), floorHeight: pick("floorHeight"),
      halfStorey: r() < 0.5, kneeWall: pick("kneeWall"), foundation: r() < 0.2 ? 0 : pick("foundation"),
      roofType: r() < 0.5 ? "gable" : "hip", ridge: r() < 0.5 ? "width" : "depth", roofPitch: pick("roofPitch"), overhang: r() < 0.2 ? 0 : pick("overhang"),
    };
    await checkParts(`case ${i} ${JSON.stringify(settings)}`, settings, [50, 87, 160][Math.floor(r() * 3)]);
  }
});

test("preview: the house as one mesh, or its parts side by side without touching", async () => {
  const {previewMeshes, PART_GAP} = await import("../src/core/index.mjs");
  const [house, ...inserts] = await previewMeshes({}, {view: "house"});
  assert.ok(house.positions.length > 0 && house.positions.length % 9 === 0);
  assert.equal(house.name, "house");
  assert.deepEqual([...new Set(inserts.map(i => i.name))].sort(), ["chimney", "door", "window"]);
  const parts = await previewMeshes({roofType: "hip"}, {view: "parts"});
  assert.equal(parts.filter(p => !isInsert(p.name) && p.name !== "chimney").length, 5);
  const spans = parts.map(p => { const xs = p.positions.filter((_, i) => i % 3 === 0); return [Math.min(...xs), Math.max(...xs)]; });
  for (let i = 1; i < spans.length; i++) assert.ok(spans[i][0] - spans[i - 1][1] >= PART_GAP - 1e-3, `gap before part ${i}`);
});
