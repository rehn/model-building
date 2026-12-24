// Dormers on the house's roof slopes: a frontespis (its front wall the eave wall carried up), a gable dormer and a shed
// dormer, set back from the eaves. Settings and rules from building-creator-fs25's model.mjs (cleanDormers, DORM_DEF
// and its dormer layout), so its houses copy over. Pure, no geometry library: house.mjs builds them.
import { floorsOf, wallTop, chimneyPlace } from "./settings.mjs";
import { wingsOf } from "./wings.mjs";

export const DTYPES = ["frontespis", "gable", "shed"];
export const DORMER_NAMES = {frontespis: "Frontespis", gable: "Gable dormer", shed: "Shed dormer"};
/** A new dormer of each type, as building-creator-fs25's DORM_DEF: width, wall height above the attic floor, how far
 * back from the eave wall, its windows: how many, their width and height (m). */
export const DORM_DEF = {
  frontespis: {w: 3.2, wallH: 2.1, setback: 0.8, n: 2, ww: 0.9, wh: 1.1},
  gable: {w: 1.8, wallH: 1.9, setback: 0.9, n: 1, ww: 0.9, wh: 1.0},
  shed: {w: 2.6, wallH: 1.9, setback: 0.9, n: 2, ww: 0.8, wh: 1.0},
};
/** [min, max] of a dormer's numbers (m; n a count). */
export const DORMER_RANGES = {pos: [0, 1], w: [1, 6], wallH: [1.2, 3], setback: [0.2, 2.5], n: [1, 4], ww: [0.4, 1.6], wh: [0.5, 1.6]};
export const MAX_DORMERS = 12;

/** Thickness of a pitched roof as house.mjs's ROOF_T (m): where its top is, for the windows' sills. */
const ROOF_T = 0.25;
/** How far a dormer's roof reaches past its cheeks, and past a set-back dormer's front wall (m), as building-creator-fs25. */
const SIDE_OVER = 0.15, FRONT_OVER = 0.25;
/** A shed dormer's roof is this much as steep as the house's. */
const SHED = 0.35;
/**
 * How far a frontespis's front wall stands inside the eave wall's plane (m): 0.06 mm at 1:87. In the plane, the seam
 * where the two meet would cross the facade's grooves and leave edges an STL can't close.
 */
export const FACE_IN = 0.005;
/** How far back past where a dormer's roof goes under the house's its volume reaches, hidden in the roof (m). */
const BACK = 0.1;
/**
 * How far past where a dormer's roof goes under the house's the hole in the house's roof reaches (m): ending there, it
 * would meet both roofs' tops in one line, which leaves edges an STL can't close.
 */
const PAST = 0.01;
/** Room kept round the chimney (m): its cap (0.06) and the roof's smooth edge round it. */
const CHIMNEY_ROOM = 0.25;

const clampN = (v, [lo, hi], d) => { v = +v; return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };

/** The dormers list, cleaned as building-creator-fs25's: at most MAX_DORMERS, numbered in order, every field in range. */
export function cleanDormers(arr) {
  if (!Array.isArray(arr)) return [];
  return arr.filter(d => d && DTYPES.includes(d.type)).slice(0, MAX_DORMERS).map((d, i) => {
    const df = DORM_DEF[d.type], R = DORMER_RANGES;
    return {id: i + 1, type: d.type, side: +d.side < 0 ? -1 : 1, pos: clampN(d.pos, R.pos, 0.5), w: clampN(d.w, R.w, df.w),
      wallH: clampN(d.wallH, R.wallH, df.wallH), setback: clampN(d.setback, R.setback, df.setback), n: Math.round(clampN(d.n, R.n, df.n)),
      ww: clampN(d.ww, R.ww, df.ww), wh: clampN(d.wh, R.wh, df.wh)};
  });
}

/** The house's wall under a roof slope: side 1 is the front (the right when the ridge runs front to back), as building-creator-fs25. */
export function slopeWall(p, side) {
  const ridgeX = p.roofType === "hip" ? p.width >= p.depth : p.ridge === "width";
  return ridgeX ? (side > 0 ? "front" : "back") : (side > 0 ? "right" : "left");
}

/**
 * The dormers as built: {dormers, warnings, problems}. Each is laid out in the roof's terms: a along the ridge from its
 * middle, b across it from the ridge out to its side's eaves; at(a, b) is the point in the plan, under(a, b) the
 * height of its roof's underside there. bFace is its front wall's plane, b0 the back of its volume (hidden in the
 * house's roof), bfront its roof's front edge; hole is the plan of where it rises out of the house's roof (for a
 * frontespis on through the eaves), roof the plan of its roof. A dormer that can't be built is left out with a warning.
 */
export function dormersOf(p) {
  const list = cleanDormers(p.dormers), out = [], warnings = [], problems = {};
  if (!list.length) return {dormers: out, warnings, problems};
  const say = (d, msg) => { warnings.push(msg); problems[d.id] = msg; };
  const ridgeX = p.roofType === "hip" ? p.width >= p.depth : p.ridge === "width";
  const Lr = ridgeX ? p.width : p.depth, S = (ridgeX ? p.depth : p.width) / 2, o = p.overhang, top = wallTop(p);
  const tanP = Math.tan(p.roofPitch * Math.PI / 180), tanS = tanP * SHED, cosP = Math.cos(p.roofPitch * Math.PI / 180);
  const attic = p.foundation + floorsOf(p).reduce((a, b) => a + b, 0);
  // the house's roof: its underside b from the ridge, and (hip) how far along the ridge its long face reaches there
  const Um = b => top + (S - b) * tanP;
  const reach = b => (p.roofType === "hip" ? Math.max(0, Lr / 2 - S) + b : Lr / 2);
  const {wings} = wingsOf(p), ch = chimneyPlace(p);
  for (const d of list) {
    const name = `Dormer ${d.id}`;
    if (p.roofType === "flat") { say(d, `${name} is left out: a flat roof has no dormers.`); continue; }
    const s = d.side, fr = d.type === "frontespis", shed = d.type === "shed", hw = Math.min(d.w, Lr - 1) / 2, hwr = hw + SIDE_OVER;
    const bf = fr ? S : Math.max(0.6, S - d.setback);
    // the bottom of its front wall: the eave wall's top, or the house's roof's top where it stands
    const yb = fr ? top : Um(bf) + ROOF_T / cosP;
    // its walls' top (the underside of its roof over its cheeks), staying under the house's ridge
    let ye = Math.max(attic + d.wallH, yb + 0.9), bV;
    if (shed) { ye = Math.min(ye, top + S * tanP - bf * tanS - 0.3 * (tanP - tanS)); bV = (top + S * tanP - ye - bf * tanS) / (tanP - tanS); }
    else { ye = Math.min(ye, top + (S - hw - 0.3) * tanP); bV = S - (ye - top) / tanP - hw; }
    if (ye - yb < 0.7 || bV < 0.25) { say(d, `${name} is left out: there is no room for it under the ridge (make the roof steeper or the dormer lower or narrower).`); continue; }
    const b0 = bV - BACK, lim = reach(b0) - 0.2 - hwr;
    if (lim < 0) { say(d, `${name} is left out: the roof is too short for it.`); continue; }
    const ac = Math.min(lim, Math.max(-lim, (d.pos - 0.5) * Lr));
    const at = (a, b) => (ridgeX ? [ac + a + 0, -s * b + 0] : [s * b + 0, -(ac + a) + 0]);
    const along = (a0, a1) => (ridgeX ? [ac + a0, ac + a1] : [-(ac + a1), -(ac + a0)]);
    const clash = out.find(X => X.s === s && Math.abs(X.ac - ac) < X.hwr + hwr + 0.2);
    if (clash) { say(d, `${name} is left out: it is too close to dormer ${clash.id}.`); continue; }
    // a wing on the wall under this slope meets its roof there
    const wall = slopeWall(p, s), [u0, u1] = along(-hwr, hwr);
    const wing = wings.find(w => w.wall === wall && (ridgeX ? w.rect[0] : w.rect[1]) - o - 0.3 < u1 && u0 < (ridgeX ? w.rect[2] : w.rect[3]) + o + 0.3);
    if (wing) { say(d, `${name} is left out: extension ${wing.id} meets the roof there.`); continue; }
    if (ch) {
      // (the chimney on the ridge, with its cap and room round it: clear of where this one's roof meets the house's)
      const room = ch.w + CHIMNEY_ROOM, a0 = (ridgeX ? ch.x : -ch.y) - ac - room, a1 = a0 + 2 * room;
      const near = a0 > 0 ? a0 : a1 < 0 ? -a1 : 0, meets = shed ? bV : bV + Math.min(near, hwr);
      if (near < hwr && meets < room) { say(d, `${name} is left out: it is too close to the chimney.`); continue; }
    }
    const bFace = fr ? S - FACE_IN : bf, bfront = fr ? S + Math.min(0.6, Math.max(0.2, o)) : bf + FRONT_OVER;
    // where its roof goes under the house's: at its eaves (a frontespis's and a gable dormer's) bE, at its ridge bV
    const bE = shed ? bV : bV + hw, bEr = shed ? bV : bV + hwr;
    const under = shed ? (a, b) => ye + (bf - b) * tanS : a => ye + (hw - Math.abs(a)) * tanP;
    const toWorld = q => q.map(([a, b]) => at(a, b)), bCut = fr ? S + o + 1 : bFace;
    const n = ridgeX ? [0, -s] : [s, 0], side = ridgeX ? [1, 0] : [0, -1];
    const frame = (p0, p1, nn) => {
      const u = [-nn[1] + 0, nn[0] + 0], [x, y] = p0[0] * u[0] + p0[1] * u[1] <= p1[0] * u[0] + p1[1] * u[1] ? [p0, p1] : [p1, p0];
      return {o: x, u, n: nn, L: Math.hypot(y[0] - x[0], y[1] - x[1])};
    };
    const front = frame(at(-hw, bFace), at(hw, bFace), n);
    // (its cheeks named as seen from in front of it)
    const leftA = front.o[0] === at(-hw, bFace)[0] && front.o[1] === at(-hw, bFace)[1] ? -hw : hw;
    const cheek = a => frame(at(a, bFace), at(a, bE), a > 0 ? side : side.map(x => -x + 0));
    const built = {
      id: d.id, type: d.type, s, wall, ac, hw, hwr, bf, bFace, bfront, b0, bV, bE, ye, yb, tanD: shed ? tanS : tanP, pitch: Math.atan(shed ? tanS : tanP) * 180 / Math.PI,
      n, side, at, under,
      // (a, b) of a point in the plan
      local: ([x, y]) => (ridgeX ? [x - ac, -s * y] : [-y - ac, s * x]),
      // its front wall's bottom when that is not on the house's roof (a frontespis's, on the eave wall)
      frontFloor: fr ? Um(bFace) : null,
      column: toWorld([[-hw, b0], [hw, b0], [hw, bFace], [-hw, bFace]]),
      // (its point cut off: on its ridge, where its roof is split into two parts, it would leave a sliver of no thickness)
      hole: toWorld(shed ? [[-hw, bCut], [hw, bCut], [hw, bV - PAST], [-hw, bV - PAST]] : [[-hw, bCut], [hw, bCut], [hw, bE - PAST], [PAST / 2, bV - PAST / 2], [-PAST / 2, bV - PAST / 2], [-hw, bE - PAST]]),
      walls: toWorld(shed ? [[-hw, bFace], [hw, bFace], [hw, bV], [-hw, bV]] : [[-hw, bFace], [hw, bFace], [hw, bE], [0, bV], [-hw, bE]]),
      inside: e => toWorld([[-hw + e, b0 - 1], [hw - e, b0 - 1], [hw - e, bFace - e], [-hw + e, bFace - e]]),
      roof: toWorld(shed ? [[-hwr, bfront], [hwr, bfront], [hwr, bV], [-hwr, bV]] : [[-hwr, bfront], [hwr, bfront], [hwr, bEr], [0, bV], [-hwr, bEr]]),
      // the corners of its roof's outer volume, from b0 to its front edge, tv its thickness straight up, and (as the
      // house's) down to a level under its eaves; `lift` moves them up (-tv: the volume under it, its top exactly the
      // roof's underside, not a rounding off it)
      points: (tv, lift = 0) => [b0, bfront].flatMap(b => (shed
        ? [-hwr, hwr].flatMap(a => [[...at(a, b), under(a, b) + lift], [...at(a, b), under(a, b) + (tv + lift)], [...at(a, b), under(0, bfront) - 1 + lift]])
        : [[...at(-hwr, b), under(hwr) + lift], [...at(-hwr, b), under(hwr) + (tv + lift)], [...at(hwr, b), under(hwr) + lift], [...at(hwr, b), under(hwr) + (tv + lift)], [...at(0, b), under(0) + (tv + lift)]])),
      // its roof's faces as parts: a shed's one, falling to the eaves; a gable roof's two, either side of its ridge (region
      // the face's own part of its roof, at a point on it)
      faces: shed ? [{name: `dormer${d.id}-roof`, poly: toWorld([[-hwr - 1, b0 - 1], [hwr + 1, b0 - 1], [hwr + 1, bfront + 1], [-hwr - 1, bfront + 1]]), side: n, region: toWorld([[-hwr, bfront], [hwr, bfront], [hwr, bV], [-hwr, bV]]), at: [0, bfront]}]
        : [1, -1].map(g => ({name: `dormer${d.id}-roof-${g * leftA < 0 ? "left" : "right"}`, poly: toWorld([[0, b0 - 1], [g * (hwr + 1), b0 - 1], [g * (hwr + 1), bfront + 1], [0, bfront + 1]]),
          side: side.map(x => g * x + 0), region: toWorld([[0, bfront], [g * hwr, bfront], [g * hwr, bEr], [0, bV]]), at: [g * hwr / 2, bfront]})),
      frames: {[`d${d.id}`]: front, [`d${d.id}Left`]: cheek(leftA), [`d${d.id}Right`]: cheek(-leftA)},
    };
    // its windows, spread along its front wall as building-creator-fs25 does: sills 0.8 m over the attic's floor (and
    // at least 0.15 m over the wall's bottom), each under the wall's top
    const topAt = sv => under(sv - hw, bf), slot = 2 * hw / d.n, z0 = yb + Math.max(0.15, attic + 0.8 - yb);
    built.windows = [];
    for (let i = 0; i < d.n; i++) {
      // (s runs from the wall's left end seen from outside, which is at a = leftA)
      const ww = Math.min(d.ww, slot - 0.3), c = slot * (i + 0.5), z1 = Math.min(z0 + d.wh, Math.min(topAt(c - ww / 2 - 0.1), topAt(c + ww / 2 + 0.1)) - 0.15);
      if (ww >= 0.3 && z1 - z0 >= 0.4) built.windows.push({id: `d${d.id}-${i + 1}`, wall: `d${d.id}`, floor: -1, type: "window", style: "two", s0: c - ww / 2, s1: c + ww / 2, z0, z1});
    }
    out.push(built);
  }
  return {dormers: out, warnings, problems};
}

/** The id of the dormer a wall belongs to (d2, d2Left: 2), or 0. */
export const dormerOfWall = wall => { const m = /^d(\d+)(Left|Right)?$/.exec(wall); return m ? +m[1] : 0; };
