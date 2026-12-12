// Checks an STL the way a slicer sees it, without manifold-3d: corners welded by their exact float32 values.

/**
 * {closed, degenerate, volume, minZ, bottomArea, box}: closed = every edge has exactly one triangle on each side,
 * with opposite directions (2-manifold and consistently wound); volume > 0 = normals point out; bottomArea = the area
 * of downward faces within `flat` mm of z = 0 (a part turned to lie flat lands a few float steps off).
 */
export function inspect(tris, {flat = 0} = {}) {
  const ids = new Map(), edges = new Map();
  const id = q => { const k = q.join(","); if (!ids.has(k)) ids.set(k, ids.size); return ids.get(k); };
  let degenerate = 0, volume = 0, bottomArea = 0;
  const box = {min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity]};
  for (const t of tris) {
    const v = t.map(id);
    if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) degenerate++;
    for (let j = 0; j < 3; j++) { const k = `${v[j]}>${v[(j + 1) % 3]}`; edges.set(k, (edges.get(k) || 0) + 1); }
    const [a, b, c] = t;
    volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if ([a, b, c].every(q => Math.abs(q[2]) <= flat) && nz < 0) bottomArea += -nz / 2;
    for (const q of t) for (let i = 0; i < 3; i++) { box.min[i] = Math.min(box.min[i], q[i]); box.max[i] = Math.max(box.max[i], q[i]); }
  }
  let closed = true;
  for (const [k, n] of edges) { const [a, b] = k.split(">"); if (n !== 1 || edges.get(`${b}>${a}`) !== 1) { closed = false; break; } }
  return {closed, degenerate, volume, minZ: box.min[2], bottomArea, box};
}

/** A repeatable random number generator (mulberry32), so a failing case can be found again. */
export function rng(seed) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
