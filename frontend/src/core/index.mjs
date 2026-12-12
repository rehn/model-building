// The core's entry: settings in, a printable STL out. Pure, no DOM: runs in the browser and in Node.
import Module from "manifold-3d";
import { printModel, DEFAULT_SCALE } from "./house.mjs";
import { meshToStl } from "./stl.mjs";

export { DEFAULTS, FIELDS, sanitize, floorsOf, wallTop } from "./settings.mjs";
export { houseSolid, printModel, roofPoints, DEFAULT_SCALE, MIN_FEATURE_MM, PLINTH_OUT, ROOF_T } from "./house.mjs";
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
