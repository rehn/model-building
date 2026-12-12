// The core's entry: settings in, a printable STL out. Pure, no DOM: runs in the browser and in Node.
import Module from "manifold-3d";
import { printModel, printParts, fitsBed, DEFAULT_SCALE, DEFAULT_BED } from "./house.mjs";
import { meshToStl } from "./stl.mjs";

export { DEFAULTS, FIELDS, sanitize, floorsOf, wallTop } from "./settings.mjs";
export { houseSolid, printModel, printParts, fitsBed, houseWarnings, roofPoints, DEFAULT_SCALE, DEFAULT_BED, MIN_FEATURE_MM, PLINTH_OUT, ROOF_T } from "./house.mjs";
export { meshToStl, readStl } from "./stl.mjs";
export { PRESETS } from "./presets.mjs";

let ready = null;
/** The manifold-3d module, initialised once. `options` go to the module the first time (a browser may say where manifold.wasm is). */
export function loadManifold(options) {
  return ready || (ready = Module(options).then(M => (M.setup(), M)));
}

/** The house as binary STL bytes, with what a caller shows about it (mm). */
export async function exportStl(settings, {scale = DEFAULT_SCALE} = {}) {
  const M = await loadManifold(), m = printModel(M, settings, {scale});
  try {
    const status = m.status();
    if (status !== "NoError") throw new Error(`the solid is not valid: ${status}`);
    const b = m.boundingBox();
    return {
      stl: meshToStl(m.getMesh()), triangles: m.numTri(), volume: m.volume(),
      size: [0, 1, 2].map(i => b.max[i] - b.min[i]),
    };
  } finally { m.delete(); }
}

/**
 * The house as parts that print without support: [{name, stl, triangles, volume, size}], and warnings for parts
 * larger than the build plate `bed` ([x, y] mm).
 */
export async function exportParts(settings, {scale = DEFAULT_SCALE, bed = DEFAULT_BED} = {}) {
  const M = await loadManifold(), parts = printParts(M, settings, {scale}), out = [], warnings = [];
  try {
    for (const {name, solid} of parts) {
      const status = solid.status();
      if (status !== "NoError") throw new Error(`${name}: the solid is not valid: ${status}`);
      const b = solid.boundingBox(), size = [0, 1, 2].map(i => b.max[i] - b.min[i]);
      out.push({name, stl: meshToStl(solid.getMesh()), triangles: solid.numTri(), volume: solid.volume(), size});
      if (!fitsBed(size, bed)) warnings.push(`${name} is ${size[0].toFixed(0)} x ${size[1].toFixed(0)} mm, larger than the build plate (${bed[0]} x ${bed[1]} mm)`);
    }
  } finally { for (const {solid} of parts) solid.delete(); }
  return {parts: out, warnings};
}

/** Space between parts laid out side by side (mm). */
export const PART_GAP = 10;

/**
 * What the preview draws, in print mm: the house standing ("house"), or its print parts side by side along x as they
 * lie on the plate ("parts"). [{name, positions (Float32Array, three corners per triangle), size}]
 */
export async function previewMeshes(settings, {scale = DEFAULT_SCALE, view = "house"} = {}) {
  const M = await loadManifold(), soup = m => {
    const {vertProperties: v, triVerts: t, numProp} = m.getMesh(), out = new Float32Array(t.length * 3);
    for (let i = 0; i < t.length; i++) for (let j = 0; j < 3; j++) out[3 * i + j] = v[t[i] * numProp + j];
    return out;
  };
  const size = m => { const b = m.boundingBox(); return [0, 1, 2].map(i => b.max[i] - b.min[i]); };
  if (view !== "parts") {
    const m = printModel(M, settings, {scale});
    try { return [{name: "house", positions: soup(m), size: size(m)}]; } finally { m.delete(); }
  }
  const parts = printParts(M, settings, {scale}), out = [];
  const total = parts.reduce((a, p) => a + size(p.solid)[0], 0) + PART_GAP * (parts.length - 1);
  let x = -total / 2;
  for (const {name, solid} of parts) {
    const s = size(solid), moved = solid.translate([x + s[0] / 2, 0, 0]);
    out.push({name, positions: soup(moved), size: s});
    moved.delete(); solid.delete();
    x += s[0] + PART_GAP;
  }
  return out;
}
