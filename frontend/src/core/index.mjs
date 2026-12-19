// The core's entry: settings in, a printable STL out. Pure, no DOM: runs in the browser and in Node.
import Module from "manifold-3d";
import { printModel, printParts, placedInserts, placedChimney, fitsBed, DEFAULT_SCALE, DEFAULT_BED, DEFAULT_FIT } from "./house.mjs";
import { meshToStl, openEdges } from "./stl.mjs";

export { DEFAULTS, FIELDS, sanitize, floorsOf, wallTop } from "./settings.mjs";
export { houseSolid, printModel, printParts, placedInserts, placedChimney, fitsBed, houseWarnings, roofPoints, DEFAULT_SCALE, DEFAULT_BED, DEFAULT_FIT, MIN_FEATURE_MM, PLINTH_OUT, ROOF_T } from "./house.mjs";
export { meshToStl, readStl, openEdges } from "./stl.mjs";

// (a rare meeting of faces can still leave an edge the STL can't close: said, so the slicer's repair can be asked for)
const openWarning = (name, n) => `${name}: ${n} edge${n > 1 ? "s" : ""} of the STL ${n > 1 ? "are" : "is"} not closed; let the slicer repair it.`;
export { PRESETS } from "./presets.mjs";

let ready = null;
/** The manifold-3d module, initialised once. `options` go to the module the first time (a browser may say where manifold.wasm is). */
export function loadManifold(options) {
  return ready || (ready = Module(options).then(M => (M.setup(), M)));
}

/** The house in one piece as binary STL bytes, with what a caller shows about it (mm). Its windows and door are
 * printed apart (the inserts of exportParts). */
export async function exportStl(settings, {scale = DEFAULT_SCALE, fit = DEFAULT_FIT, supports = true} = {}) {
  const M = await loadManifold(), m = printModel(M, settings, {scale, fit, supports});
  try {
    const status = m.status();
    if (status !== "NoError") throw new Error(`the solid is not valid: ${status}`);
    const b = m.boundingBox(), stl = meshToStl(m.getMesh()), open = openEdges(stl);
    return {
      stl, triangles: m.numTri(), volume: m.volume(),
      size: [0, 1, 2].map(i => b.max[i] - b.min[i]), warnings: open ? [openWarning("The house", open)] : [],
    };
  } finally { m.delete(); }
}

/**
 * The house as parts that print without support: [{name, count, stl, triangles, volume, size}] (count: how many to
 * print, more than one for the window inserts), and warnings for parts larger than the build plate `bed` ([x, y] mm).
 * `fit` is the room between an insert and its opening (mm); `supports` false leaves out the breakaway supports in
 * the openings of a hollow body.
 */
export async function exportParts(settings, {scale = DEFAULT_SCALE, bed = DEFAULT_BED, fit = DEFAULT_FIT, supports = true} = {}) {
  const M = await loadManifold(), parts = printParts(M, settings, {scale, fit, supports}), out = [], warnings = [];
  try {
    for (const part of parts) {
      const {name, count, solid} = part, status = solid.status();
      if (status !== "NoError") throw new Error(`${name}: the solid is not valid: ${status}`);
      const b = solid.boundingBox(), size = [0, 1, 2].map(i => b.max[i] - b.min[i]);
      const stl = meshToStl(solid.getMesh()), open = openEdges(stl);
      if (open) warnings.push(openWarning(name, open));
      out.push({name, count, stl, triangles: solid.numTri(), volume: solid.volume(), size});
      if (!fitsBed(size, bed)) warnings.push(`${name} is ${size[0].toFixed(0)} x ${size[1].toFixed(0)} mm, larger than the build plate (${bed[0]} x ${bed[1]} mm)`);
    }
  } finally { for (const {solid} of parts) solid.delete(); }
  return {parts: out, warnings};
}

/** Space between parts laid out side by side (mm). */
export const PART_GAP = 10;

/**
 * What the preview draws, in print mm: the house standing with its windows and door in place ("house"; the meshes
 * named "house", "chimney", "window" and "door"), or its print parts side by side along x as they lie on the plate ("parts").
 * [{name, positions (Float32Array, three corners per triangle), size}]
 */
export async function previewMeshes(settings, {scale = DEFAULT_SCALE, view = "house", fit = DEFAULT_FIT, supports = true} = {}) {
  const M = await loadManifold(), soup = m => {
    const {vertProperties: v, triVerts: t, numProp} = m.getMesh(), out = new Float32Array(t.length * 3);
    for (let i = 0; i < t.length; i++) for (let j = 0; j < 3; j++) out[3 * i + j] = v[t[i] * numProp + j];
    return out;
  };
  const size = m => { const b = m.boundingBox(); return [0, 1, 2].map(i => b.max[i] - b.min[i]); };
  if (view !== "parts") {
    // (the house as it stands, put together: its inserts are where the supports were)
    const m = printModel(M, settings, {scale, fit, supports: false, chimney: false}), inserts = placedInserts(M, settings, {scale, fit}), chimney = placedChimney(M, settings, {scale});
    try {
      return [{name: "house", positions: soup(m), size: size(m)},
        ...(chimney ? [{name: "chimney", positions: soup(chimney), size: size(chimney)}] : []),
        ...inserts.map(({type, id, solid}) => ({name: type, key: `opening:${id}`, positions: soup(solid), size: size(solid)}))];
    } finally { m.delete(); chimney?.delete(); for (const {solid} of inserts) solid.delete(); }
  }
  const parts = printParts(M, settings, {scale, fit, supports}), out = [];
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
