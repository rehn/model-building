// The core in a Web Worker: the page asks for a build and gets its result back, so it isn't frozen while a large house
// (a brick one takes seconds) is built. {id, op: "preview" | "parts" | "stl", settings, opts} in; {id, result} or
// {id, error} out, the meshes' and STLs' bytes moved, not copied.
import { previewMeshes, exportParts, exportStl } from "./index.mjs";

const OPS = {preview: previewMeshes, parts: exportParts, stl: exportStl};

/** The buffers in a result, to hand over to the page instead of copying them. */
function buffers(result) {
  const list = Array.isArray(result) ? result : result.parts || [result];
  return list.flatMap(x => [x.positions, x.stl]).filter(Boolean).map(a => a.buffer);
}

self.onmessage = async ({data: {id, op, settings, opts}}) => {
  try {
    const result = await OPS[op](settings, opts);
    self.postMessage({id, result}, buffers(result));
  } catch (e) {
    self.postMessage({id, error: e instanceof Error ? e.message : String(e)});
  }
};
