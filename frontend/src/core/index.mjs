// The core's entry: settings in, a printable STL out. Pure, no DOM: runs in the browser and in Node.
import Module from "manifold-3d";
import { printModel, printParts, fitsBed, DEFAULT_SCALE, DEFAULT_BED } from "./house.mjs";
import { meshToStl } from "./stl.mjs";

export { DEFAULTS, FIELDS, sanitize, floorsOf, wallTop } from "./settings.mjs";
export { houseSolid, printModel, printParts, fitsBed, roofPoints, DEFAULT_SCALE, DEFAULT_BED, MIN_FEATURE_MM, PLINTH_OUT, ROOF_T } from "./house.mjs";
export { meshToStl, readStl } from "./stl.mjs";

let ready = null;
/** The manifold-3d module, initialised once. */
export function loadManifold() {
  return ready || (ready = Module().then(M => (M.setup(), M)));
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
