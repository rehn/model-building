// Where the windows and doors go: the recipe settings (window counts per wall, size, door) laid out on the walls,
// as building-creator-fs25's genRow does it. Pure, no geometry library.
import { floorsOf, wallTop } from "./settings.mjs";

export const WALLS = ["front", "back", "left", "right"];
/** Nearest an opening comes to a corner (m). */
export const EDGE = 0.3;
/** Room kept above an opening for its frame and the lintel (m). */
const ABOVE = 0.2;

/**
 * Each wall seen from outside: o = its left end at the ground on the outer face, u = along it to the right,
 * n = out of the house, L = length (m). The front is -y.
 */
export function wallFrames(p) {
  const W = p.width / 2, D = p.depth / 2;
  return {
    front: {o: [-W, -D], u: [1, 0], n: [0, -1], L: p.width},
    right: {o: [W, -D], u: [0, 1], n: [1, 0], L: p.depth},
    back: {o: [W, D], u: [-1, 0], n: [0, 1], L: p.width},
    left: {o: [-W, D], u: [0, -1], n: [-1, 0], L: p.depth},
  };
}

/** Least space between two windows (m). */
const GAP = 0.3;

/**
 * Centres of up to n windows of width w on a wall of length L, kept clear of the blocked spans [a, b] (doors), of
 * the corners and of each other; `dropped` is how many did not fit.
 */
export function spread(n, w, L, blocked) {
  if (n <= 0) return {at: [], dropped: 0};
  const lo = w / 2 + EDGE, hi = L - w / 2 - EDGE, half = w / 2 + 0.25;
  const clear = s => blocked.every(([a, b]) => s + half <= a || s - half >= b);
  // Evenly spaced, one slot more per door and the slot nearest each door left out (a door in the middle gets a window either side) ...
  const slots = Array.from({length: n + blocked.length}, (_, i) => (i + 0.5) / (n + blocked.length) * L);
  for (const [a, b] of blocked) {
    const c = (a + b) / 2;
    let bi = 0;
    slots.forEach((s, i) => { if (Math.abs(s - c) < Math.abs(slots[bi] - c)) bi = i; });
    slots.splice(bi, 1);
  }
  const apart = slots.every((s, i) => i === 0 || s - slots[i - 1] >= w + GAP - 1e-9);
  if (apart && slots.every(s => s >= lo - 1e-9 && s <= hi + 1e-9 && clear(s))) return {at: slots, dropped: 0};
  // ... else spread them over the stretches between the doors, as many as each has room for.
  const free = [];
  let at = lo;
  for (const [a, b] of [...blocked].sort((x, y) => x[0] - y[0])) { if (a - half >= at) free.push([at, a - half]); at = Math.max(at, b + half); }
  if (hi >= at) free.push([at, hi]);
  const cap = free.map(([a, b]) => Math.floor((b - a) / (w + GAP) + 1e-9) + 1);
  const m = Math.min(n, cap.reduce((x, y) => x + y, 0));
  // windows per stretch by its room (its length plus one window), largest remainders first, never more than it holds
  const room = free.map(([a, b]) => b - a + 2 * half), total = room.reduce((x, y) => x + y, 0) || 1;
  const k = room.map((r, i) => Math.min(cap[i], Math.floor(m * r / total)));
  for (let left = m - k.reduce((x, y) => x + y, 0); left > 0; left--) {
    let best = -1;
    room.forEach((r, i) => { if (k[i] < cap[i] && (best < 0 || m * r / total - k[i] > m * room[best] / total - k[best])) best = i; });
    k[best]++;
  }
  const out = [];
  free.forEach(([a, b], i) => { for (let j = 0; j < k[i]; j++) out.push(k[i] === 1 ? (a + b) / 2 : a + (b - a) * j / (k[i] - 1)); });
  return {at: out, dropped: n - m};
}

const WIN_KEY = {front: "winFront", back: "winBack", left: "winLeft", right: "winRight"};

/**
 * The openings of a house (sanitized settings): [{wall, floor, type: "window" | "door", style, s0, s1, z0, z1}] in metres,
 * s along the wall from its left end seen from outside, z above the ground; and warnings about what had to give way.
 */
export function layoutOpenings(p) {
  const frames = wallFrames(p), hs = floorsOf(p), out = [], warnings = [];
  const floorAt = f => p.foundation + hs.slice(0, f).reduce((a, b) => a + b, 0);
  const doors = {};
  if (p.door) {
    const L = frames[p.doorWall].L, w = Math.min(p.doorW, L - 2 * EDGE);
    const c = L / 2 + p.doorPos * Math.max(0, L / 2 - w / 2 - EDGE), h = Math.min(p.doorH, hs[0] - ABOVE);
    if (h < p.doorH) warnings.push(`The door is lowered to ${h.toFixed(2)} m to fit under the ground floor's ceiling.`);
    out.push({wall: p.doorWall, floor: 0, type: "door", style: "plain", s0: c - w / 2, s1: c + w / 2, z0: p.foundation, z1: p.foundation + h});
    doors[p.doorWall] = [[c - w / 2, c + w / 2]];
  }
  for (const wall of WALLS) {
    const n = p[WIN_KEY[wall]], L = frames[wall].L, w = Math.min(p.winW, L - 2 * EDGE);
    if (!n || w <= 0) continue;
    for (let f = 0; f < hs.length; f++) {
      const h = Math.min(p.winH, hs[f] - p.sill - ABOVE);
      if (h < 0.3) { warnings.push(`No windows on floor ${f + 1}: the sill is too high for the floor.`); continue; }
      const z0 = floorAt(f) + p.sill, {at, dropped} = spread(n, w, L, f === 0 ? doors[wall] || [] : []);
      if (dropped) warnings.push(`${dropped} window${dropped > 1 ? "s" : ""} on the ${wall} wall, floor ${f + 1}, left out: no room.`);
      for (const s of at) out.push({wall, floor: f, type: "window", style: p.winStyle, s0: s - w / 2, s1: s + w / 2, z0, z1: z0 + h});
    }
  }
  // A half storey has windows in the gables, as many as on that wall's floors below, where they fit under the roof.
  if (p.halfStorey && p.roofType === "gable") {
    const tanP = Math.tan(p.roofPitch * Math.PI / 180), top = wallTop(p), f = hs.length, z0 = floorAt(f) + p.sill;
    for (const wall of p.ridge === "width" ? ["left", "right"] : ["front", "back"]) {
      const n = p[WIN_KEY[wall]], L = frames[wall].L, w = Math.min(p.winW, L - 2 * EDGE), gap = w + 0.6;
      const under = s => top + Math.min(s, L - s) * tanP;   // the roof's underside over the gable
      let dropped = 0;
      for (let i = 0; i < n; i++) {
        const s = L / 2 + (i - (n - 1) / 2) * gap, z1 = z0 + p.winH;
        if (s - w / 2 < EDGE || z1 + ABOVE > Math.min(under(s - w / 2), under(s + w / 2))) { dropped++; continue; }
        out.push({wall, floor: f, type: "window", style: p.winStyle, s0: s - w / 2, s1: s + w / 2, z0, z1});
      }
      if (dropped) warnings.push(`${dropped} window${dropped > 1 ? "s" : ""} in the ${wall} gable left out: no room under the roof.`);
    }
  }
  return {openings: out, warnings};
}
