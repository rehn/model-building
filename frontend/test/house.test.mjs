// The exported STL must slice without repair: closed, outward, standing flat on z = 0, in print millimetres.
import { test } from "node:test";
import assert from "node:assert/strict";
import { exportStl, readStl, sanitize, wallTop, roofPoints, PLINTH_OUT, ROOF_T, FIELDS } from "../src/core/index.mjs";
import { inspect, rng } from "./check.mjs";

const HOUSES = {
  default: {},
  hip: {roofType: "hip"},
  "hip, deeper than wide": {roofType: "hip", width: 6, depth: 12},
  "hip, square (a pyramid)": {roofType: "hip", width: 8, depth: 8},
  "ridge front to back": {ridge: "depth"},
  "1½-plan": {floors: 1, halfStorey: true, kneeWall: 1.2},
  // (no door: at ground level its recess would notch the base)
  "no plinth, no overhang": {foundation: 0, overhang: 0, door: false},
  "smallest, flattest": {width: 2.5, depth: 2.5, floors: 1, floorHeight: 2.3, roofPitch: 5, overhang: 1.2},
  "largest, steepest": {width: 60, depth: 50, floors: 3, floorHeight: 12, roofPitch: 60, overhang: 1.2},
};

const solidOk = (name, r) => {
  const s = inspect(readStl(r.stl));
  assert.ok(s.closed, `${name}: every edge has one triangle on each side`);
  assert.equal(s.degenerate, 0, `${name}: no collapsed triangles`);
  assert.ok(s.volume > 0, `${name}: normals point out`);
  assert.ok(Math.abs(s.volume - r.volume) / r.volume < 1e-3, `${name}: STL volume matches the solid's`);
  assert.equal(s.minZ, 0, `${name}: stands on z = 0`);
  return s;
};

for (const [name, settings] of Object.entries(HOUSES)) {
  test(`${name}: a closed solid standing on its whole footprint`, async () => {
    const p = sanitize(settings), r = await exportStl(p, {scale: 87}), s = solidOk(name, r);
    const out = p.foundation > 0 ? PLINTH_OUT : 0, k = 1000 / 87;
    const foot = (p.width + 2 * out) * (p.depth + 2 * out) * k * k;
    assert.ok(Math.abs(s.bottomArea - foot) / foot < 1e-4, `${name}: base ${s.bottomArea} mm² is the footprint ${foot} mm²`);
  });
}

test("size in print mm: footprint plus overhang, up to the ridge, at 1:87 and 1:160", async () => {
  for (const scale of [87, 160]) {
    // (without the chimney, which stands above the ridge)
    const p = sanitize({chimney: false}), r = await exportStl(p, {scale}), k = 1000 / scale;
    const {zRidge} = roofPoints(p, wallTop(p), ROOF_T);
    const want = [p.width + 2 * p.overhang, p.depth + 2 * p.overhang, zRidge].map(x => x * k);
    r.size.forEach((x, i) => assert.ok(Math.abs(x - want[i]) < 1e-3, `1:${scale} axis ${i}: ${x} mm, want ${want[i]}`));
  }
});

test("at a small scale the roof is thickened to print (0.8 mm at the fascia)", async () => {
  // 1:500: 0.25 m of roof would be 0.5 mm, under what a 0.4 mm nozzle prints as an edge
  const p = sanitize({overhang: 1}), scale = 500, r = await exportStl(p, {scale});
  // (the fascia is the only face in the plane of the back eave)
  const zs = readStl(r.stl).flat().filter(q => Math.abs(q[1] - r.size[1] / 2) < 1e-4).map(q => q[2]);
  const fascia = Math.max(...zs) - Math.min(...zs);
  assert.ok(fascia >= 0.8 / Math.cos(p.roofPitch * Math.PI / 180) - 1e-3, `fascia ${fascia} mm`);
});

test("the same settings give the same STL, byte for byte", async () => {
  const a = await exportStl({roofType: "hip", halfStorey: true}), b = await exportStl({roofType: "hip", halfStorey: true});
  assert.deepEqual(a.stl, b.stl);
});

test("random settings always give a closed solid", async () => {
  const r = rng(20261212), pick = (k) => { const f = FIELDS[k]; return f.min + r() * (f.max - f.min); };
  for (let i = 0; i < 60; i++) {
    const settings = {
      width: pick("width"), depth: pick("depth"), floors: 1 + Math.floor(r() * 3), floorHeight: pick("floorHeight"),
      floor2Height: r() < 0.5 ? 0 : pick("floor2Height"), floor3Height: r() < 0.5 ? 0 : pick("floor3Height"),
      halfStorey: r() < 0.5, kneeWall: pick("kneeWall"), foundation: r() < 0.2 ? 0 : pick("foundation"),
      roofType: r() < 0.5 ? "gable" : "hip", ridge: r() < 0.5 ? "width" : "depth", roofPitch: pick("roofPitch"), overhang: r() < 0.2 ? 0 : pick("overhang"),
    };
    const scale = [50, 87, 100, 160, 200][Math.floor(r() * 5)];
    solidOk(`case ${i} at 1:${scale} ${JSON.stringify(settings)}`, await exportStl(settings, {scale}));
  }
});

test("presets are closed solids, in one piece and in parts", async () => {
  const {PRESETS, exportParts} = await import("../src/core/index.mjs");
  for (const {name, settings} of PRESETS) {
    solidOk(name, await exportStl(settings));
    for (const part of (await exportParts(settings)).parts) solidOk(`${name}, ${part.name}`, part);
  }
});

test("openEdges: 0 for a closed STL, more when a triangle is missing", async () => {
  const {openEdges} = await import("../src/core/index.mjs"), {stl} = await exportStl({});
  assert.equal(openEdges(stl), 0);
  // the same STL with its last triangle left out
  const cut = stl.slice(0, stl.length - 50);
  new DataView(cut.buffer, cut.byteOffset).setUint32(80, (stl.length - 84) / 50 - 1, true);
  assert.equal(openEdges(cut), 3);
  assert.deepEqual((await exportStl({})).warnings, []);
});
