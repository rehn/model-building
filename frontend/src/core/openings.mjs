// The windows and doors, each an object of its own (the `windows` list, as building-creator-fs25 has it): cleaning
// them, and where they go on the walls. Pure, no geometry library.
import { floorsOf, wallTop } from "./settings.mjs";
import { mainFrames, wingsOf } from "./wings.mjs";
import { dormersOf } from "./dormers.mjs";

export const WALLS = ["front", "back", "left", "right"];
/** Nearest an opening comes to a corner (m). */
export const EDGE = 0.3;
/** Room kept above an opening for its frame and the lintel (m). */
export const ABOVE = 0.2;
/** Least space between two openings on a wall, so their frames don't meet (m). */
export const CLEAR = 0.2;
/** At most this many windows and doors. */
export const MAX_OPENINGS = 200;

export const WINDOW_DEFAULT = {w: 1.0, h: 1.25, sill: 0.85, style: "two"};
export const DOOR_DEFAULT = {w: 1.0, h: 2.1};
/** [min, max] of a window's and a door's sizes (m). */
export const OPENING_RANGES = {
  window: {w: [0.4, 2.5], h: [0.4, 2.4], sill: [0.2, 2]},
  door: {w: [0.7, 6], h: [1.8, 5]},
};
export const STYLES = ["single", "two", "six"];

/**
 * Each wall seen from outside, the house's, its wings' (w1End, w1Left, w1Right ...) and its dormers' (d1 its front,
 * d1Left, d1Right its cheeks): o = its left end at the ground on the outer face, u = along it to the right, n = out of
 * the house, L = length (m). The front is -y.
 */
export function wallFrames(p) {
  const out = mainFrames(p);
  for (const w of wingsOf(p).wings) Object.assign(out, w.frames);
  for (const d of dormersOf(p).dormers) Object.assign(out, d.frames);
  return out;
}

const WING_WALL = /^w(\d+)(End|Left|Right)$/;
/** The id of the wing a wall belongs to (w2Left: 2), or 0 for the house's own walls. */
export const wingOfWall = wall => { const m = WING_WALL.exec(wall); return m ? +m[1] : 0; };

/** The house's gable walls, where a half storey has windows (none under a hip or flat roof). */
export function gableWalls(p) {
  if (!p.halfStorey || p.roofType !== "gable") return [];
  return p.ridge === "width" ? ["left", "right"] : ["front", "back"];
}

/**
 * The floors of a wall that can have windows: [{floor, z (its floor above the ground), h (its height, or null for the
 * half storey under the roof)}]. A wing's walls have its floors; the house's gables the half storey too.
 */
export function wallFloors(p, wall, wings = wingsOf(p).wings) {
  const id = wingOfWall(wall), w = id && wings.find(x => x.id === id);
  if (id && !w) return [];
  const hs = w ? w.hs : floorsOf(p), out = [];
  let z = p.foundation;
  hs.forEach((h, floor) => { out.push({floor, z, h}); z += h; });
  if (!w && gableWalls(p).includes(wall)) out.push({floor: hs.length, z, h: null});
  return out;
}

const num = (v, [lo, hi], d) => { v = +v; return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };

/**
 * The windows list, cleaned: each with every field in range and an id of its own, on one of the house's walls or one
 * of a wing in `wings` (the cleaned wings); a door on the ground floor.
 */
export function cleanOpenings(arr, wings) {
  if (!Array.isArray(arr)) return [];
  const ids = new Set(wings.map(w => w.id)), list = arr.filter(q => q && typeof q === "object" && (WALLS.includes(q.wall) || ids.has(wingOfWall(q.wall)))).slice(0, MAX_OPENINGS);
  const used = new Set(), out = [];
  for (const q of list) {
    const type = q.type === "door" ? "door" : "window", r = OPENING_RANGES[type], d = type === "door" ? DOOR_DEFAULT : WINDOW_DEFAULT;
    const id = Number.isInteger(q.id) && q.id > 0 && !used.has(q.id) ? q.id : 0;
    if (id) used.add(id);
    out.push({
      id, type, wall: q.wall,
      floor: type === "door" ? 0 : Math.round(num(q.floor, [0, 3], 0)),
      pos: num(q.pos, [0, 1], 0.5),
      w: num(q.w, r.w, d.w), h: num(q.h, r.h, d.h),
      sill: type === "door" ? 0 : num(q.sill, r.sill, d.sill),
      style: type === "door" ? "plain" : STYLES.includes(q.style) ? q.style : d.style,
    });
  }
  let next = Math.max(0, ...used) + 1;
  for (const q of out) if (!q.id) q.id = next++;
  return out;
}

/** What a window or door is called where the person sees it. */
export const openingName = q => `${q.type === "door" ? "Door" : "Window"} ${q.id}`;

/**
 * Where the windows and doors of a house (sanitized settings) go: {openings: [{id, wall, floor, type, style, s0, s1,
 * z0, z1}] in metres (a dormer's windows last, their ids "d1-1" ...), s along the wall from its left end seen from outside, z above the ground; warnings; problems:
 * {id: why}}. One that doesn't fit (on a floor its wall hasn't got, behind a wing, over another, out from under the
 * roof) is left out, and says why; a window too tall for its floor is made lower, a door says so.
 */
export function layoutOpenings(p) {
  const frames = wallFrames(p), {wings, warnings: wingWarnings} = wingsOf(p), out = [], warnings = [...wingWarnings], problems = {};
  const say = (q, msg) => { problems[q.id] = msg; warnings.push(msg); };
  // where a wing stands against one of the house's walls, up to its roof (a lower wing leaves the floors over it)
  const covering = (wall, z) => wings.find(w => w.wall === wall && z < w.ridge + 0.3);
  const tanP = Math.tan(p.roofPitch * Math.PI / 180), top = wallTop(p);
  // doors first: a window is the one to give way
  const list = [...p.windows.filter(q => q.type === "door"), ...p.windows.filter(q => q.type !== "door")];
  for (const q of list) {
    const name = openingName(q), f = frames[q.wall];
    if (!f) { say(q, `${name} is left out: its extension isn't built.`); continue; }
    const fl = wallFloors(p, q.wall, wings).find(x => x.floor === q.floor);
    if (!fl) { say(q, `${name} is left out: its wall has no floor ${q.floor + 1}.`); continue; }
    const L = f.L, w = Math.min(q.w, L - 2 * EDGE);
    if (w < 0.3) { say(q, `${name} is left out: its wall is too short.`); continue; }
    const c = Math.min(L - EDGE - w / 2, Math.max(EDGE + w / 2, q.pos * L)), s0 = c - w / 2, s1 = c + w / 2;
    let z0, z1;
    if (q.type === "door") {
      const h = Math.min(q.h, fl.h - ABOVE);
      if (h < q.h) say(q, `${name} is lowered to ${h.toFixed(2)} m to fit under the ground floor's ceiling.`);
      [z0, z1] = [fl.z, fl.z + h];
    } else if (fl.h === null) {
      // the half storey: under the roof's underside over the gable
      const under = s => top + Math.min(s, L - s) * tanP;
      [z0, z1] = [fl.z + q.sill, fl.z + q.sill + q.h];
      if (z1 + ABOVE > Math.min(under(s0), under(s1))) { say(q, `${name} is left out: there is no room for it under the roof.`); continue; }
    } else {
      const h = Math.min(q.h, fl.h - q.sill - ABOVE);
      if (h < 0.3) { say(q, `${name} is left out: its sill is too high for the floor.`); continue; }
      [z0, z1] = [fl.z + q.sill, fl.z + q.sill + h];
    }
    const wing = WALLS.includes(q.wall) && covering(q.wall, z0);
    if (wing && s0 < wing.s1 + 0.1 && wing.s0 - 0.1 < s1) { say(q, `${name} is left out: extension ${wing.id} stands against the wall there.`); continue; }
    const hit = out.find(o => o.wall === q.wall && o.s0 < s1 + CLEAR && s0 < o.s1 + CLEAR && o.z0 < z1 + CLEAR && z0 < o.z1 + CLEAR);
    if (hit) { say(q, `${name} is left out: it is over ${openingName(hit).toLowerCase()}.`); continue; }
    out.push({id: q.id, wall: q.wall, floor: q.floor, type: q.type, style: q.style, s0, s1, z0, z1});
  }
  // the dormers' windows, spread along their front walls by their own settings (dormers.mjs)
  for (const d of dormersOf(p).dormers) out.push(...d.windows);
  return {openings: out, warnings, problems};
}
