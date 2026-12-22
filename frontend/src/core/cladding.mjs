// Facade textures (claddings) as relief in the walls: which cladding each wall has, and its pattern of grooves in the
// wall's own coordinates (s along it, z up), sized so it prints. Names and settings as building-creator-fs25's
// (wallCladding, wallSplit, splitHeight, lowerCladding, panelSpacing, battenWidth, wallStyles), plus brick. Pure, no
// geometry library: house.mjs makes the grooves and cuts them into the walls.
import { floorsOf, wallTop } from "./settings.mjs";
import { wingsOf } from "./wings.mjs";
import { wallFrames, wingOfWall, WALLS } from "./openings.mjs";

export { CLADDINGS, SPLITS } from "./settings.mjs";
export const CLADDING_NAMES = {plaster: "Plaster (smooth)", lockpanel: "Board and batten", horizontal: "Horizontal boards", vertical: "Vertical boards",
  log: "Log wall", brick: "Brick", corrugated: "Corrugated sheet metal"};

/** The narrowest groove or ridge a 0.4 mm nozzle prints (mm), as house.mjs's MIN_RELIEF_MM. */
const MIN_RELIEF_MM = 0.4;
/** The corner boards' width, smooth, so relief from two walls never meets (m; at least 0.8 mm in print). */
const CORNER = 0.1, CORNER_MM = 0.8;
/** A board joint, as wide as it is at full scale (m), and at least what prints. */
const JOINT = 0.02;
/** Brick: a course (65 mm brick and a 10 mm joint), a brick and its joint along the wall, the joints (m). */
const COURSE = 0.075, BRICK = 0.26, BRICK_JOINT = 0.01;
/** Corrugated sheet metal: the pitch of its waves (m). */
const WAVE = 0.076;
/**
 * Added to the edges of what is left smooth (m): the grooves are on round measures (the plinth, board widths), and so
 * would those edges be; a V groove's point along such an edge leaves edges an STL can't close.
 */
const ODD = 0.0037;
/** How far over the plinth's top the relief begins (m). */
const ABOVE_PLINTH = 0.01;
/** The smooth band where the lower cladding meets the upper (a drip board), m; at least two nozzle widths. */
const DRIP = 0.06;

/** What a wall is clad in: {upper, lower, split, splitHeight}. The house's, over it an extension's own, over it the wall's own (wallStyles). */
export function claddingOf(p, wall) {
  const out = {upper: p.wallCladding, lower: p.lowerCladding, split: p.wallSplit, splitHeight: p.splitHeight}, id = wingOfWall(wall);
  const w = id && p.wings.find(x => x.id === id);
  if (w) {
    if (w.wallCladding) out.upper = w.wallCladding;
    if (w.lowerCladding) out.lower = w.lowerCladding;
    if (w.wallSplit) out.split = w.wallSplit;
    if (w.splitHeight > 0) out.splitHeight = w.splitHeight;
  }
  const own = (p.wallStyles || {})[wall] || {};
  if (own.wallCladding) out.upper = own.wallCladding;
  if (own.lowerCladding) out.lower = own.lowerCladding;
  return out;
}

/** The claddings of a wall from the ground up: [{kind, z0, z1}]; the lower part and the upper when it is split. */
function bands(p, wall, top) {
  // (from a little over the plinth: a groove ending in the plane of its top leaves edges an STL can't close)
  const c = claddingOf(p, wall), z0 = p.foundation > 0 ? p.foundation + ABOVE_PLINTH : 0;
  if (c.split === "one" || c.upper === c.lower && c.upper === "plaster") return [{kind: c.upper, z0, z1: top}];
  const id = wingOfWall(wall), w = id && wingsOf(p).wings.find(x => x.id === id);
  const at = c.split === "floor" ? p.foundation + (w ? w.hs : floorsOf(p))[0] : c.splitHeight;
  if (at <= z0 + DRIP || at >= top - DRIP) return [{kind: at <= z0 + DRIP ? c.upper : c.lower, z0, z1: top}];
  return [{kind: c.lower, z0, z1: at - DRIP / 2}, {kind: c.upper, z0: at + DRIP / 2, z1: top}];
}

/** Does any wall of the house have relief? */
export function hasRelief(p) {
  return Object.keys(wallFrames(p)).some(wall => bands(p, wall, 1e3).some(b => b.kind !== "plaster"));
}

/** How deep the relief is cut into the walls at 1:scale (m), or 0 when no wall has any. */
export const reliefDepth = (p, scale) => (hasRelief(p) ? p.reliefDepth * scale / 1000 : 0);

/**
 * The relief of every wall at 1:scale: [{wall, a, b, bands: [{kind, z0, z1, rects, vees}], keepOut}]. a..b is the
 * part of the wall between its corner boards. rects are grooves [s0, z0, s1, z1] cut to the relief's depth; vees are
 * V-shaped grooves {along: "s" | "z", at, w} (w their width at the face), across the band. keepOut are rectangles of
 * the wall left smooth: where an extension stands against it, with its roof's overhang. topOf(wall) is as high as the
 * relief need go on a wall (house.mjs knows the roofs; else well over the house's ridge).
 */
export function reliefOf(p, scale, topOf) {
  // (the corner board at least as wide as the relief is deep and a nozzle's line more: the relief of the other wall
  // reaches that far in from the corner, and the corner between the two must still print)
  const k = scale / 1000, min = MIN_RELIEF_MM * k, cb = Math.max(CORNER, CORNER_MM * k + p.reliefDepth * k), frames = wallFrames(p), {wings} = wingsOf(p);
  const high = wallTop(p) + Math.max(p.width, p.depth) * 2, out = [];
  for (const [wall, f] of Object.entries(frames)) {
    const a = cb, b = f.L - cb, top = topOf ? topOf(wall) : high;
    if (b - a < min) continue;
    const keepOut = WALLS.includes(wall) ? wings.filter(w => w.wall === wall).map(w => [w.s0 - p.overhang - cb - ODD, -1, w.s1 + p.overhang + cb + ODD, w.ridge + 0.5 + ODD]) : [];
    const list = bands(p, wall, top).filter(x => x.kind !== "plaster").map(x => ({...x, ...pattern(p, x.kind, a, b, x.z0, x.z1, min)}));
    if (list.length) out.push({wall, a, b, bands: list, keepOut});
  }
  return out;
}

/** Steps from lo to hi, every `step`, not on the ends. */
const steps = (lo, hi, step) => { const out = []; for (let x = lo + step; x < hi - 1e-9; x += step) out.push(x); return out; };

/** The grooves of one cladding over [a, b] x [z0, z1], with nothing narrower than `min` (the narrowest that prints). */
function pattern(p, kind, a, b, z0, z1, min) {
  const sp = p.panelSpacing, g = Math.max(JOINT, min), rects = [], vees = [];
  if (kind === "horizontal" && sp - g >= min) for (const z of steps(z0, z1, sp)) rects.push([a, z - g / 2, b, z + g / 2]);
  if (kind === "vertical" && sp - g >= min) for (const s of steps(a, b, sp)) rects.push([s - g / 2, z0, s + g / 2, z1]);
  if (kind === "lockpanel") {
    // the boards between the battens are recessed; a batten stands over each joint
    const bw = Math.max(p.battenWidth, min);
    if (sp - bw >= min) { const at = [a, ...steps(a, b, sp), b]; for (let i = 0; i + 1 < at.length; i++) { const s0 = at[i] + (i ? bw / 2 : 0), s1 = at[i + 1] - (i + 2 < at.length ? bw / 2 : 0); if (s1 - s0 >= min) rects.push([s0, z0, s1, z1]); } }
  }
  if (kind === "log") for (const z of steps(z0, z1, sp)) vees.push({along: "s", at: z, w: Math.max(sp * 0.5, 2 * min)});
  if (kind === "corrugated") { const pitch = Math.max(WAVE, 2 * min); for (const s of steps(a, b, pitch)) vees.push({along: "z", at: s, w: pitch / 2}); }
  if (kind === "brick") {
    const jb = Math.max(BRICK_JOINT, min), jh = Math.max(BRICK_JOINT, min);
    if (COURSE - jb >= min && BRICK - jh >= min) {
      let row = 0;
      // (whole courses only: a part of one at the top would be a sliver of brick between two joints)
      for (let z = z0; z + COURSE <= z1 + 1e-9; z += COURSE, row++) {
        const zt = z + COURSE;
        rects.push([a, zt - jb / 2, b, zt + jb / 2]);
        // head joints, half a brick along on every other course
        for (let s = a + (row % 2 ? BRICK / 2 : BRICK); s < b - 1e-9; s += BRICK) rects.push([s - jh / 2, z, s + jh / 2, zt]);
      }
    }
  }
  return {rects, vees};
}

/** What the claddings in use have to give up at 1:scale, each named: grooves widened or left out so they print. */
export function claddingWarnings(p, scale) {
  const k = scale / 1000, min = MIN_RELIEF_MM * k, used = new Set(), out = [];
  for (const wall of Object.keys(wallFrames(p))) for (const b of bands(p, wall, 1e3)) used.add(b.kind);
  const g = Math.max(JOINT, min), at = `at 1:${scale}`;
  if ((used.has("horizontal") || used.has("vertical")) && p.panelSpacing - g < min) out.push(`Boards are left out ${at}: they would be narrower than ${MIN_RELIEF_MM} mm.`);
  if (used.has("lockpanel")) {
    if (p.panelSpacing - Math.max(p.battenWidth, min) < min) out.push(`Board and batten is left out ${at}: the boards would be narrower than ${MIN_RELIEF_MM} mm.`);
    else if (p.battenWidth < min) out.push(`Board and batten: the battens are widened to ${MIN_RELIEF_MM} mm ${at}.`);
  }
  if (used.has("brick")) {
    if (COURSE - Math.max(BRICK_JOINT, min) < min) out.push(`Brick is left out ${at}: the bricks would be lower than ${MIN_RELIEF_MM} mm.`);
    else if (BRICK_JOINT < min) out.push(`Brick: the joints are widened to ${MIN_RELIEF_MM} mm ${at}, so the bricks look lower than they are.`);
  }
  if (used.has("corrugated") && WAVE < 2 * min) out.push(`Corrugated sheet metal: the waves are widened to ${(2 * MIN_RELIEF_MM).toFixed(1)} mm apart ${at}.`);
  return out;
}
