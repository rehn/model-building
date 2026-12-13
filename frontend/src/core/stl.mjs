// Binary STL: an 80-byte header, the triangle count, then 50 bytes per triangle (normal, three corners, 0).

// (a header that starts with "solid" makes some readers take the file for ASCII STL)
const HEADER = "binary STL, model-building, mm, z up";

/** A manifold-3d Mesh as binary STL bytes. */
export function meshToStl(mesh) {
  const {numProp, vertProperties: v, triVerts: tri} = mesh, n = tri.length / 3;
  const buf = new ArrayBuffer(84 + 50 * n), dv = new DataView(buf);
  for (let i = 0; i < HEADER.length; i++) dv.setUint8(i, HEADER.charCodeAt(i));
  dv.setUint32(80, n, true);
  let o = 84;
  for (let k = 0; k < n; k++) {
    const c = [0, 1, 2].map(j => { const b = tri[3 * k + j] * numProp; return [v[b], v[b + 1], v[b + 2]]; });
    const e1 = c[1].map((x, j) => x - c[0][j]), e2 = c[2].map((x, j) => x - c[0][j]);
    const nv = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const len = Math.hypot(...nv) || 1;
    for (const x of nv) { dv.setFloat32(o, x / len, true); o += 4; }
    for (const q of c) for (const x of q) { dv.setFloat32(o, x, true); o += 4; }
    dv.setUint16(o, 0, true); o += 2;
  }
  return new Uint8Array(buf);
}

/** Triangles of a binary STL: [[[x, y, z] x3] ...]. */
export function readStl(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), n = dv.getUint32(80, true), out = [];
  for (let k = 0, o = 84; k < n; k++, o += 50) {
    const c = [];
    for (let j = 0; j < 3; j++) c.push([0, 1, 2].map(i => dv.getFloat32(o + 12 + 12 * j + 4 * i, true)));
    out.push(c);
  }
  return out;
}

/**
 * How many edges of a binary STL are not closed (each edge needs exactly one triangle on each side, the other way
 * round), with its corners welded by their exact float32 values, as a slicer reads them. 0: a closed solid.
 */
export function openEdges(bytes) {
  const tris = readStl(bytes), ids = new Map(), edges = new Map();
  const id = q => { const k = q.join(","); if (!ids.has(k)) ids.set(k, ids.size); return ids.get(k); };
  for (const t of tris) {
    const v = t.map(id);
    for (let j = 0; j < 3; j++) { const k = `${v[j]}>${v[(j + 1) % 3]}`; edges.set(k, (edges.get(k) || 0) + 1); }
  }
  let open = 0;
  for (const [k, n] of edges) { const [a, b] = k.split(">"); if (n !== 1 || edges.get(`${b}>${a}`) !== 1) open++; }
  return open;
}
