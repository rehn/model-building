// Houses saved before windows and doors were objects of their own, and building-creator-fs25's recipe fields: window
// counts per wall, one window size, one door. sanitize turns them into the `windows` list once, laid out as
// building-creator-fs25's genRow does it. Pure, no geometry library.
import { floorsOf, wallTop } from "./settings.mjs";
import { wingsOf } from "./wings.mjs";
import { wallFrames, WALLS, EDGE, ABOVE } from "./openings.mjs";

export const RECIPE_DEFAULTS = {
  winFront: 2, winBack: 3, winLeft: 1, winRight: 1, winW: 1.0, winH: 1.25, sill: 0.85, winStyle: "two",
  door: true, doorWall: "front", doorPos: 0, doorW: 1.0, doorH: 2.1,
};

const RECIPE_FIELDS = {
  winFront: {min: 0, max: 8, int: true},
  winBack: {min: 0, max: 8, int: true},
  winLeft: {min: 0, max: 8, int: true},
  winRight: {min: 0, max: 8, int: true},
  winW: {min: 0.4, max: 2.5},
  winH: {min: 0.4, max: 2.4},
  sill: {min: 0.2, max: 2},
  winStyle: {options: ["single", "two", "six"]},
  door: {bool: true},
  doorWall: {options: WALLS},
  doorPos: {min: -1, max: 1},
  doorW: {min: 0.7, max: 6},
  doorH: {min: 1.8, max: 5},
};

/** A wing's window counts, from before they were objects: on its end and on each side, per floor. */
const WING_RECIPE = {winEnd: 1, winSide: 1};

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

function recipeOf(src) {
  const out = {};
  for (const [k, f] of Object.entries(RECIPE_FIELDS)) {
    const v = src[k], d = RECIPE_DEFAULTS[k];
    if (f.bool) out[k] = typeof v === "boolean" ? v : d;
    else if (f.options) out[k] = f.options.includes(v) ? v : d;
    else {
      let n = typeof v === "number" && Number.isFinite(v) ? v : d;
      if (f.int) n = Math.round(n);
      out[k] = Math.min(f.max, Math.max(f.min, n));
    }
  }
  return out;
}

const WIN_KEY = {front: "winFront", back: "winBack", left: "winLeft", right: "winRight"};

/**
 * The windows and door of the recipe fields in `src` (and the window counts on its raw wings), as the `windows` list
 * of the sanitized house `p`: [{id, type, wall, floor, pos, w, h, sill, style}]. They go where the recipe used to lay
 * them out; the door keeps the height asked for, so the layout still says when it is lowered.
 */
export function fromRecipe(p, src) {
  const r = recipeOf(src && typeof src === "object" ? src : {}), frames = wallFrames(p), hs = floorsOf(p), out = [];
  const {wings} = wingsOf(p), raw = Array.isArray(src && src.wings) ? src.wings.filter(w => w && typeof w === "object") : [];
  const counts = id => { const w = raw.find(x => x.id === id) || raw[id - 1] || {}; const n = (v, d) => Number.isFinite(+v) ? Math.max(0, Math.min(8, Math.round(+v))) : d; return [n(w.winEnd, WING_RECIPE.winEnd), n(w.winSide, WING_RECIPE.winSide)]; };
  const floorAt = f => p.foundation + hs.slice(0, f).reduce((a, b) => a + b, 0);
  const covered = (wall, f) => wings.filter(w => w.wall === wall && floorAt(f) < w.ridge + 0.3).map(w => [w.s0 - 0.1, w.s1 + 0.1]);
  const add = (wall, floor, type, s0, s1, h, sill, style) => out.push({id: out.length + 1, type, wall, floor, pos: (s0 + s1) / 2 / frames[wall].L, w: s1 - s0, h, sill, style});
  const blocked = {};
  if (r.door) {
    const L = frames[r.doorWall].L, w = Math.min(r.doorW, L - 2 * EDGE);
    const c = L / 2 + r.doorPos * Math.max(0, L / 2 - w / 2 - EDGE);
    if (w > 0 && !covered(r.doorWall, 0).some(([a, b]) => c - w / 2 < b && a < c + w / 2)) {
      add(r.doorWall, 0, "door", c - w / 2, c + w / 2, r.doorH, 0, "plain");
      blocked[r.doorWall] = [[c - w / 2, c + w / 2]];
    }
  }
  const rows = WALLS.map(wall => ({wall, n: r[WIN_KEY[wall]], hs}));
  for (const w of wings) {
    const [end, side] = counts(w.id);
    rows.push({wall: `w${w.id}End`, n: end, hs: w.hs}, {wall: `w${w.id}Left`, n: side, hs: w.hs}, {wall: `w${w.id}Right`, n: side, hs: w.hs});
  }
  for (const {wall, n, hs: whs} of rows) {
    const L = frames[wall].L, w = Math.min(r.winW, L - 2 * EDGE);
    if (!n || w <= 0) continue;
    for (let f = 0; f < whs.length; f++) {
      const h = Math.min(r.winH, whs[f] - r.sill - ABOVE);
      if (h < 0.3) continue;
      const {at} = spread(n, w, L, [...(f === 0 ? blocked[wall] || [] : []), ...(WALLS.includes(wall) ? covered(wall, f) : [])]);
      for (const s of at) add(wall, f, "window", s - w / 2, s + w / 2, h, r.sill, r.winStyle);
    }
  }
  // a half storey's windows in the gables, as many as on that wall's floors below, where they fit under the roof
  if (p.halfStorey && p.roofType === "gable") {
    const tanP = Math.tan(p.roofPitch * Math.PI / 180), top = wallTop(p), f = hs.length, z0 = floorAt(f) + r.sill;
    for (const wall of p.ridge === "width" ? ["left", "right"] : ["front", "back"]) {
      const n = r[WIN_KEY[wall]], L = frames[wall].L, w = Math.min(r.winW, L - 2 * EDGE), gap = w + 0.6;
      const under = s => top + Math.min(s, L - s) * tanP, wingsHere = covered(wall, f);
      for (let i = 0; i < n; i++) {
        const s = L / 2 + (i - (n - 1) / 2) * gap;
        if (s - w / 2 < EDGE || z0 + r.winH + ABOVE > Math.min(under(s - w / 2), under(s + w / 2)) || wingsHere.some(([a, b]) => s - w / 2 < b && a < s + w / 2)) continue;
        add(wall, f, "window", s - w / 2, s + w / 2, r.winH, r.sill, r.winStyle);
      }
    }
  }
  return out;
}
