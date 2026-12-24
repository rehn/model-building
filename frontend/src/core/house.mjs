// The house as closed solids (manifold-3d). Metres while building, z up, x along the front wall (the front is -y),
// origin at the centre of the footprint on the ground; printModel and printParts scale to print millimetres.
import { sanitize, wallTop, chimneyPlace } from "./settings.mjs";
import { layoutOpenings, wallFrames, wingOfWall } from "./openings.mjs";
import { wingsOf, INTO } from "./wings.mjs";
import { reliefOf, reliefDepth, claddingWarnings } from "./cladding.mjs";
import { roofingOf, roofPattern, roofEdge, roofingWarnings } from "./roofing.mjs";
import { dormersOf, dormerOfWall } from "./dormers.mjs";

/** How far the plinth stands out from the walls (as building-creator-fs25's PLINTH_OUT). */
export const PLINTH_OUT = 0.06;
/** Thickness of the roof (rafters and covering), at full scale. */
export const ROOF_T = 0.25;
/** The thinnest a wall or roof edge may print on FDM with a 0.4 mm nozzle (mm). */
export const MIN_FEATURE_MM = 0.8;
export const DEFAULT_SCALE = 87;
/** The narrowest relief (frames, glazing bars) a 0.4 mm nozzle prints (mm). */
export const MIN_RELIEF_MM = 0.4;
/** Openings at full scale (m): how far a window or door is set into a solid wall, the frame's width and how far it
 * stands out, the sill under a window, and a glazing bar's width (each at least what prints, see insertSizes). */
export const RECESS = 0.15, FRAME = 0.08, RELIEF = 0.04, SILL_OUT = 0.04, SILL_H = 0.05, BAR = 0.05;
/** The rebate inside a hollow body's window, for a clear sheet: its width round the hole and depth (print mm). */
export const REBATE_MM = 0.8;
/** Breakaway supports in the holes of a hollow body (print mm): a rib's thickness, the room between ribs, and the gap
 * between a rib and the hole's top (one layer). */
export const SUPPORT_RIB_MM = 0.8, SUPPORT_PITCH_MM = 4, SUPPORT_GAP_MM = 0.2;
/** The smallest pane of a window insert (m); smaller, the bars around it are left out. */
const MIN_PANE = 0.03;
/** How much lower a wing's eaves (or flat roof) are than the house's at the same height (m): 0.06 mm at 1:87. */
const LOWER = 0.005;
/** How far under the roof's underside the facade's relief stops, and over the roof a dormer's wall stands on (m): 0.1 mm at 1:87. */
const UNDER_ROOF = 0.01, ABOVE_ROOF = 0.01;
/** A component smaller than this (m³, a cube of 0.1 mm at full scale) is a sliver left by cutting, not a part. */
const SLIVER = 1e-12;
/** How far the roof slab of a house in one piece reaches down into the body (m): 0.02 mm at 1:87. */
const OVERLAP = 0.002;
/** Build plate of a common FDM printer (mm), used when none is given. */
export const DEFAULT_BED = [220, 220];
/** Room between a window or door insert and its opening, on each side (print mm). */
export const DEFAULT_FIT = 0.2;

/**
 * Corner points of the roof's outer volume: a gable or hip roof over the footprint grown by the overhang,
 * with a vertical fascia of the roof's own thickness at the eaves. u runs along the ridge, v across it.
 */
export function roofPoints(p, top, t) {
  const P = p.roofPitch * Math.PI / 180, tanP = Math.tan(P), o = p.overhang, tv = t / Math.cos(P);
  // (a hip roof's ridge runs along the longer side, as in building-creator-fs25's layout.mjs)
  const ridgeX = p.roofType === "hip" ? p.width >= p.depth : p.ridge === "width";
  const A = (ridgeX ? p.width : p.depth) / 2 + o, B = (ridgeX ? p.depth : p.width) / 2 + o;
  // The roof's underside rests on the walls' outer top edge, so it is lower than the walls' top at the fascia.
  const zLow = top - o * tanP, zFascia = zLow + tv, zRidge = top + (B - o) * tanP + tv;
  // Hip planes have the same pitch as the long sides: the ridge stops B short of each end.
  const r = p.roofType === "hip" ? Math.max(0, A - B) : A;
  const uv = [];
  for (const su of [-1, 1]) for (const sv of [-1, 1]) uv.push([su * A, sv * B, zLow], [su * A, sv * B, zFascia]);
  uv.push([-r, 0, zRidge], [r, 0, zRidge]);
  const world = ([u, v, z]) => ridgeX ? [u, v, z] : [v, u, z];
  return {points: uv.map(world), tv, zRidge, A, B, r, ridgeX, world};
}

/** Thickness of a flat roof, and of a leaning one (m), as building-creator-fs25. */
export const FLAT_T = 0.3, TILT_T = 0.14;
const WALL_NORMAL = {front: [0, -1], back: [0, 1], left: [-1, 0], right: [1, 0]};

/**
 * The roof of any type: `points` whose hull is its outer volume (from the eaves' underside up), its thickness straight
 * up (tv), its highest point (zTop), its faces as printed parts ({name, poly in the plan, side it falls towards,
 * angle}), and `surface(x, y)`, the height of its top at a point inside the walls.
 */
export function roofShape(p, top, scale) {
  const thick = t => Math.max(t, MIN_FEATURE_MM * scale / 1000);
  if (p.roofType === "flat") {
    // a flat roof, or a lean-to rising towards tiltHigh: its underside rests on the low wall's outer top edge
    const T = p.roofTilt * Math.PI / 180, tanT = Math.tan(T), o = p.overhang, tv = thick(p.roofTilt > 0 ? TILT_T : FLAT_T) / Math.cos(T);
    const [nx, ny] = WALL_NORMAL[p.tiltHigh], H = (nx ? p.width : p.depth) / 2, W = p.width / 2 + o, D = p.depth / 2 + o;
    const under = (x, y) => top + (x * nx + y * ny + H) * tanT, zLow = top - o * tanT, points = [];
    for (const x of [-W, W]) for (const y of [-D, D]) points.push([x, y, zLow], [x, y, under(x, y)], [x, y, under(x, y) + tv]);
    const e = W + D + 1;
    return {
      points, tv, zTop: top + (2 * H + o) * tanT + tv, surface: (x, y) => under(x, y) + tv,
      faces: [{name: "roof", poly: [[-e, -e], [e, -e], [e, e], [-e, e]], side: [-nx, -ny], angle: p.roofTilt}],
    };
  }
  const r = roofPoints(p, top, thick(ROOF_T)), tanP = Math.tan(p.roofPitch * Math.PI / 180), hip = p.roofType === "hip";
  const zFascia = r.zRidge - (r.B - p.overhang) * tanP - p.overhang * tanP;
  return {
    points: r.points, tv: r.tv, zTop: r.zRidge,
    surface: (x, y) => {
      const [u, v] = r.ridgeX ? [x, y] : [y, x], side = zFascia + (r.B - Math.abs(v)) * tanP;
      return hip ? Math.min(side, zFascia + (r.A - Math.abs(u)) * tanP) : side;
    },
    faces: roofFaces(r, hip).map(f => {
      const [dx, dy] = r.world([...f.side, 0]);
      return {name: `roof-${SIDE_NAMES[`${dx},${dy}`]}`, poly: f.poly.map(([u, v]) => r.world([u, v, 0]).slice(0, 2)), side: [dx, dy], angle: p.roofPitch};
    }),
  };
}

// The volumes both the whole house and its parts are made from. `keep` collects what is to be deleted.
function volumes(M, p, scale, fit, supports, keep) {
  const {Manifold} = M;
  const box = (x0, y0, z0, x1, y1, z1) => keep(Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]));
  // (a hollow wall with relief is thicker by its depth, so it is still the shell's thickness in the grooves)
  const W = p.width / 2, D = p.depth / 2, top = wallTop(p), e = p.shell * scale / 1000 + reliefDepth(p, scale);
  // (at small scales the roof is thickened so its edges still print: roofShape)
  const roof = roofShape(p, top, scale);
  const outer = keep(Manifold.hull(roof.points));
  // everything under the roof's underside
  const under = keep(outer.translate([0, 0, -roof.tv]));
  const column = box(-W, -D, 0, W, D, roof.zTop + 1);
  // The walls and the attic as one: everything under the roof's underside, down to the ground, in the plan. (Walls and
  // attic made apart and joined leave a seam along the walls' faces where the attic's underside met them; a groove of
  // the facade's relief in its plane leaves edges an STL can't close.)
  const down = (pts, tv) => keep(Manifold.hull(pts.flatMap(([x, y, z]) => [[x, y, z - tv], [x, y, -1]])));
  const parts = [keep(down(roof.points, roof.tv).intersect(column))], inner = [];
  if (p.foundation > 0) parts.push(box(-W - PLINTH_OUT, -D - PLINTH_OUT, 0, W + PLINTH_OUT, D + PLINTH_OUT, p.foundation));
  inner.push(box(-W + e, -D + e, -1, W - e, D - e, roof.zTop + 1));
  // the wings: walls and plinth reaching INTO the house's wall; their attic under their own roof, also where it reaches into the house's
  const wings = wingsOf(p).wings.map(w => wingRoof(M, p, w, scale, keep));
  // A wing's roof reaching into the house (a valley's, up to the house's ridge) stays inside the house's walls there:
  // past them, under the house's eaves or verge, its own eaves would stick out.
  for (const r of wings) {
    r.outer = keep(r.outer.intersect(keep(Manifold.union([column, r.clip]))));
    r.under = keep(r.outer.translate([0, 0, -r.tv]));
  }
  for (const {w, under: uw, column: cw, zTop, points, tv} of wings) {
    const wb = (s0, s1, d0, d1, z0, z1) => keep(Manifold.hull([[s0, d0], [s1, d0], [s1, d1], [s0, d1]].flatMap(([s, d]) => [[...w.at(s, d), z0], [...w.at(s, d), z1]])));
    // (its wall tops and plinth LOWER than the house's, like its roof, so none of their faces lie in the house's planes)
    // (its walls and attic as one, as the house's; and its attic where it reaches into the house)
    parts.push(keep(down(points, tv).intersect(cw)), keep(uw.intersect(column)));
    if (p.foundation > LOWER) parts.push(wb(w.s0 - PLINTH_OUT, w.s1 + PLINTH_OUT, -INTO, w.wd + PLINTH_OUT, 0, p.foundation - LOWER));
    // hollow: its inside opens into the house's, through the house's wall
    inner.push(wb(w.s0 + e, w.s1 - e, -e - 0.01, w.wd - e, -1, Math.max(zTop, roof.zTop) + 1));
  }
  // the dormers: everything under their roofs, within their walls, as the house's attic is
  const dormers = dormersOf(p).dormers.map(d => dormerRoof(M, d, roof, keep));
  for (const r of dormers) parts.push(r.block);
  let body = keep(Manifold.union(parts));
  // hollow: a shell open at the base and the top (no ceiling inside that would need support); the roof rests on the wall tops.
  // A dormer's front wall and cheeks stand on the ground inside the house, the only way they print without support; it is
  // open to the house behind them.
  if (p.body === "hollow") {
    let hollow = keep(Manifold.union(inner));
    const walls = dormers.map(r => r.walls(e)).filter(Boolean);
    if (walls.length) hollow = keep(hollow.subtract(keep(Manifold.union(walls))));
    body = keep(body.subtract(hollow));
  }
  const relief = reliefCuts(M, p, scale, fit, roof, keep);
  if (relief) body = keep(body.subtract(relief));
  const cut = openingCuts(M, p, scale, fit, keep);
  if (cut.length) body = keep(body.subtract(keep(Manifold.union(cut))));
  const ribs = supports ? openingSupports(M, p, scale, fit, keep) : [];
  if (ribs.length) body = keep(Manifold.union([body, ...ribs]));
  const inset = box(-W + INTO, -D + INTO, 0, W - INTO, D - INTO, roof.zTop + 1);
  return {roof, outer, under, column, inset, body, wings, dormers, roofRelief: roofReliefs(M, p, scale, roof, wings, dormers, keep)};
}

/**
 * A dormer's roof and what it is cut into the house by (dormers.mjs lays it out): its outer volume and under it (its
 * roof as thick straight up as the house's, so the two meet in one line), its block (everything under its roof's
 * underside within its walls, from the ground), the hole it makes in the house's roof (`sink` smaller, so the roof
 * reaches into it in the house in one piece), its walls in a hollow body (a shell `e` thick) and its faces as parts.
 */
function dormerRoof(M, d, roof, keep) {
  const {Manifold, CrossSection} = M, tv = roof.tv, points = d.points(tv), zTop = Math.max(...points.map(q => q[2]));
  const poly = pts => keep(new CrossSection([pts], "NonZero"));
  const prism = cs => keep(keep(cs.extrude(zTop + 2)).translate([0, 0, -1]));
  const outer = keep(Manifold.hull(points)), low = d.points(tv, -tv), under = keep(Manifold.hull(low));
  const down = keep(Manifold.hull(low.flatMap(([x, y, z]) => [[x, y, z], [x, y, -1]])));
  const column = keep(Manifold.hull(d.column.flatMap(([x, y]) => [[x, y, 0], [x, y, zTop + 1]])));
  return {
    d, outer, under, tv, zTop, block: keep(down.intersect(column)),
    hole: sink => prism(sink ? keep(poly(d.hole).offset(-sink, "Miter")) : poly(d.hole)),
    // (a little outside its block, so no face of what is hollowed out lies in one of the block's)
    walls: e => { const ring = keep(keep(poly(d.walls).offset(OVERLAP, "Miter")).subtract(poly(d.inside(e)))); return ring.isEmpty() ? null : prism(ring); },
    faces: d.faces.map(f => ({...f, angle: d.pitch})),
  };
}

/**
 * A wing's roof, as roofShape's for the house: outer volume, under it, its column (the wing's plan, up high), its top
 * and its faces as parts. A pitched one has its ridge along the wing, from dStart (the house's ridge for a valley) out
 * over its end; a flat one is a slab on its walls.
 */
function wingRoof(M, p, w, scale, keep) {
  const {Manifold} = M, o = p.overhang, thick = t => Math.max(t, MIN_FEATURE_MM * scale / 1000);
  const P = (s, d, z) => [...w.at(s, d), z], plan = (s0, s1, d0, d1) => [[s0, d0], [s1, d0], [s1, d1], [s0, d1]].map(([s, d]) => w.at(s, d));
  const sA = w.s0 - o, sB = w.s1 + o, d1 = w.wd + o, points = [];
  let tv, zTop, faces;
  // (a wing's roof sits LOWER than the house's would at the same height: two roofs as high meet with faces in one plane,
  // which leaves flat triangles where they cross)
  if (w.type === "flat") {
    tv = thick(FLAT_T);
    for (const s of [sA, sB]) for (const d of [w.dStart, d1]) points.push(P(s, d, w.top - LOWER), P(s, d, w.top + tv - LOWER));
    zTop = w.top + tv - LOWER;
    faces = [{name: `wing${w.id}-roof`, poly: plan(sA - 1, sB + 1, w.dStart - 1, d1 + 1), side: [0, 0], angle: 0}];
  } else {
    tv = thick(ROOF_T) / Math.cos(w.pitch * Math.PI / 180);
    const zLow = w.top - o * w.tanW - LOWER;
    zTop = w.top + w.ww / 2 * w.tanW + tv;
    for (const d of [w.dStart, d1]) {
      for (const s of [sA, sB]) points.push(P(s, d, zLow), P(s, d, zLow + tv));
      points.push(P(w.sc, d, zTop));
    }
    // two faces, either side of its ridge, falling towards the wing's sides
    const side = sign => [sign * w.m.u[0] + 0, sign * w.m.u[1] + 0];
    faces = [[-1, sA - 1, w.sc], [1, w.sc, sB + 1]].map(([sign, a, b]) =>
      ({name: `wing${w.id}-roof-${SIDE_NAMES[side(sign).join(",")]}`, poly: plan(a, b, w.dStart - 1, d1 + 1), side: side(sign), angle: w.pitch}));
  }
  const outer = keep(Manifold.hull(points));
  const prism = pts => keep(Manifold.hull(pts.flatMap(([x, y]) => [[x, y, -1], [x, y, zTop + 100]])));
  const column = prism(plan(w.s0, w.s1, -INTO, w.wd));
  // its roof's plan outside the house's wall, reaching INTO the wall: with the house's walls, what its roof is clipped to
  // (from inside the wall, so no cut lies in the wall's plane)
  const clip = prism(plan(sA, sB, -INTO, d1 + 1));
  return {w, outer, points, under: keep(outer.translate([0, 0, -tv])), tv, column, clip, zTop, faces};
}

/**
 * The roof as slabs: the house's, and each wing's where it is not the house's. The house's has holes where a wing's attic
 * reaches into it; a wing's stops at the house's roof and wall. `sink` lowers what the slabs are cut by, so in the house
 * in one piece they reach into the body (and a wing's slab into the house's) instead of only touching.
 */
function roofSlabs(M, v, body, sink, keep) {
  const {Manifold} = M, down = m => sink ? keep(m.translate([0, 0, -sink])) : m;
  const wingUnder = v.wings.map(r => down(r.under));
  // (the house's attic as it cuts a wing's roof stops INTO inside its walls: ending in the walls' plane, it would leave
  // the wing's roof touching the wall there instead of reaching into it)
  const houseSlab = keep(v.outer.subtract(v.under)), houseAttic = keep(down(v.under).intersect(v.inset));
  const main = keep(v.outer.subtract(keep(Manifold.union([down(v.under), ...wingUnder, ...v.dormers.map(r => r.hole(sink))]))));
  // A dormer's roof where it is over the house's (or, in one piece, reaching into it, but not into the attic)
  const dormers = v.dormers.map((r, i) => {
    let slab = keep(r.outer.subtract(keep(Manifold.union([down(r.under), sink ? houseAttic : keep(v.outer.subtract(r.hole(0)))]))));
    if (v.roofRelief.dormers[i]) slab = keep(slab.subtract(v.roofRelief.dormers[i]));
    return {r, slab};
  });
  const wings = v.wings.map((r, i) => {
    let slab = keep(r.outer.subtract(keep(Manifold.union([down(r.under), houseAttic]))));
    // (as parts it is cut by the house's slab and the body, which it would otherwise overlap)
    if (!sink) slab = keep(keep(slab.subtract(houseSlab)).subtract(body));
    if (v.roofRelief.wings[i]) slab = keep(slab.subtract(v.roofRelief.wings[i]));
    return {r, slab};
  });
  return {main: v.roofRelief.main ? keep(main.subtract(v.roofRelief.main)) : main, wings, dormers};
}

/**
 * The facade's relief as one solid to cut from the walls (null when no wall has any): each wall's grooves (cladding.mjs)
 * from the relief's depth inside the wall's face to past it, kept to the wall's part between its corner boards, out
 * of where an extension stands against it, and out from under the inserts' flanges round the openings.
 */
function reliefCuts(M, p, scale, fit, roof, keep) {
  if (!reliefDepth(p, scale)) return null;
  const {Manifold, CrossSection} = M, dep = reliefDepth(p, scale), out = dep * 0.5, frames = wallFrames(p), cuts = [];
  // (a groove's side in the plane of an opening's would leave edges an STL can't close; under the flange it isn't seen)
  const z = insertSizes(p, scale, fit), m = z.lip + 0.005, openings = layoutOpenings(p).openings, built = wingsOf(p).wings, dormers = dormersOf(p).dormers;
  // The roof's underside along a wall (s along it): the relief stops a little under it, in the wall's plane. (Ending in
  // the underside, a groove leaves edges an STL can't close when the roof is cut from the body; ending under the eaves
  // short of the face, a hollow inside the wall.)
  const underside = (wall, f) => {
    const id = wingOfWall(wall), w = id && built.find(x => x.id === id), dm = dormers.find(x => x.id === dormerOfWall(wall));
    if (dm) return s => dm.under(...dm.local([f.o[0] + f.u[0] * s, f.o[1] + f.u[1] * s]));
    if (!w) return s => roof.surface(f.o[0] + f.u[0] * s, f.o[1] + f.u[1] * s) - roof.tv;
    const low = w.top - LOWER;
    return wall.endsWith("End") && w.type !== "flat" ? s => low + (w.ww / 2 - Math.abs(s - w.ww / 2)) * w.tanW : () => low;
  };
  // A dormer's wall stands on the house's roof (a frontespis's front wall on the eave wall): its relief starts a little
  // over it. Other walls' from the ground (bands keeps them over the plinth).
  const floor = (wall, f) => {
    const dm = dormers.find(x => x.id === dormerOfWall(wall));
    if (!dm) return null;
    const front = wall === `d${dm.id}` && dm.frontFloor !== null;
    return s => (front ? dm.frontFloor : roof.surface(f.o[0] + f.u[0] * s, f.o[1] + f.u[1] * s)) + ABOVE_ROOF;
  };
  // (sampled: the underside along a wall is a tent, so the line between samples is under it)
  const capLine = {}, floorLine = {}, samples = f => Array.from({length: 65}, (_, i) => f.L * i / 64);
  for (const [wall, f] of Object.entries(frames)) {
    const under = underside(wall, f), on = floor(wall, f);
    capLine[wall] = samples(f).reverse().map(s => [s, under(s) - UNDER_ROOF]);
    floorLine[wall] = on ? samples(f).map(s => [s, on(s)]) : [[0, -1], [f.L, -1]];
  }
  const walls = reliefOf(p, scale, wall => Math.max(...capLine[wall].map(([, z]) => z)));
  const rect = ([s0, z0, s1, z1]) => keep(CrossSection.square([s1 - s0, z1 - z0]).translate([s0, z0]));
  for (const {wall, a, b, bands, keepOut: byWings} of walls) {
    const {o, u, n} = frames[wall];
    // (where a dormer's cheek goes under the roof its floor is over its cap: that part of the outline winds the other way, and is left out)
    const cap = keep(new CrossSection([[...floorLine[wall], ...capLine[wall]]]));
    const keepOut = [...byWings, ...openings.filter(q => q.wall === wall).map(q => [q.s0 - m, q.z0 - m - (q.type === "window" ? z.sillH : 0), q.s1 + m, q.z1 + m])];
    // (wall coordinates: x along it, y up, z out of it from the relief's bottom; the matrix is column-major)
    const place = x => keep(x.transform([u[0], u[1], 0, 0, 0, 0, 1, 0, n[0], n[1], 0, 0, o[0] - n[0] * dep, o[1] - n[1] * dep, 0, 1]));
    for (const band of bands) {
      let room = keep(rect([a, band.z0, b, band.z1]).intersect(cap));
      if (keepOut.length) room = keep(room.subtract(keep(CrossSection.union(keepOut.map(rect)))));
      const g = grooves(M, room, band, dep, keep);
      if (g) cuts.push(place(g));
    }
  }
  return cuts.length ? keep(Manifold.union(cuts)) : null;
}

/**
 * The grooves of a pattern (a wall's cladding, cladding.mjs, or a roof face's covering, roofing.mjs) kept to `room`, a
 * region of the face, as a solid in the face's own coordinates: x and y in its plane, z out of it from the relief's
 * bottom (0) to past the face (dep). null if nothing is left. rects are grooves to the relief's depth; vees V grooves
 * along x ("s") or y ("z"); wedges the steps of tiles, along x, from the face at y = at down to the depth at at + c.
 */
function grooves(M, room, {rects = [], vees = [], wedges = []}, dep, keep) {
  if (room.isEmpty()) return null;
  const {Manifold, CrossSection} = M, out = dep * 0.5, t = dep + out, {min, max} = room.bounds(), solids = [];
  const rect = ([x0, y0, x1, y1]) => keep(CrossSection.square([x1 - x0, y1 - y0]).translate([x0, y0]));
  if (rects.length) {
    const g = keep(keep(CrossSection.union(rects.map(rect))).intersect(room));
    if (!g.isEmpty()) solids.push(keep(g.extrude(t)));
  }
  // V grooves and wedges are longer than the room, so only the room ends them (two ends in one plane leave edges an STL can't close)
  const x0 = min[0] - 1, x1 = max[0] + 1, y0 = min[1] - 1, y1 = max[1] + 1, inRoom = () => keep(room.extrude(t + 1).translate([0, 0, -0.5]));
  if (vees.length) {
    // its point at the relief's depth, as wide as w at the face (and wider past it)
    const wide = w => w * t / dep / 2;
    const list = vees.map(({along, at, w}) => keep(Manifold.hull(along === "s"
      ? [x0, x1].flatMap(x => [[x, at, 0], [x, at - wide(w), t], [x, at + wide(w), t]])
      : [y0, y1].flatMap(y => [[at, y, 0], [at - wide(w), y, t], [at + wide(w), y, t]]))));
    solids.push(keep(keep(Manifold.union(list)).intersect(inRoom())));
  }
  if (wedges.length) {
    // each reaches back over the step below it, in the air there, so that wedges overlap instead of touching
    const top = dep + 2 * out, list = wedges.map(({at, c}) => {
      const back = c / 4, pts = [[at - back, dep + back * dep / c], [at + c, 0], [at + c, top + dep], [at - back, top + dep]];
      return keep(Manifold.hull([x0, x1].flatMap(x => pts.map(([y, z]) => [x, y, z]))));
    });
    solids.push(keep(keep(Manifold.union(list)).intersect(inRoom())));
  }
  const live = solids.filter(m => !m.isEmpty());
  return live.length ? keep(Manifold.union(live)) : null;
}

/**
 * The roof coverings' relief (roofing.mjs) as solids to cut from the roof slabs: {main, wings: [one per wing in
 * v.wings], dormers: [one per dormer]}, each null without relief. Each face's pattern is laid in its plane, kept off
 * its edges (eaves, verges, ridge, hips), off where a wing's or a dormer's roof meets the house's, and off from under
 * the chimney. A dormer's roof has the house's covering.
 */
function roofReliefs(M, p, scale, roof, wings, dormers, keep) {
  const {Manifold, CrossSection} = M, dep = p.reliefDepth * scale / 1000, edge = roofEdge(p, scale), none = {main: null, wings: wings.map(() => null), dormers: dormers.map(() => null)};
  const kinds = [roofingOf(p), ...wings.map(r => roofingOf(p, r.w))];
  if (kinds.every(k => k === "plain")) return none;
  // (either way round: a face's region and a wing's are clockwise in the plan as often as not)
  const poly = pts => keep(new CrossSection([pts], "NonZero"));
  // a face's relief: its plane z = a + tan(angle) x up the slope (x along -side in the plan), its region in the plan
  const faceCut = (kind, face, a, region) => {
    let [sx, sy] = face.side;
    if (!sx && !sy) [sx, sy] = [0, -1];
    const th = face.angle * Math.PI / 180, c = Math.cos(th), sn = Math.sin(th);
    // (to the face's coordinates: s along the eave, x up the slope; then back, with z out of the face)
    const local = keep(keep(region.transform([-sy, -sx / c, 0, sx, -sy / c, 0, 0, 0, 1])).offset(-edge, "Miter"));
    if (local.isEmpty()) return null;
    const {min, max} = local.bounds(), g = grooves(M, local, roofPattern(kind, [min[0], min[1], max[0], max[1]], scale), dep, keep);
    if (!g) return null;
    const e2 = [-sx * c, -sy * c, sn], e3 = [sx * sn, sy * sn, c];
    return keep(g.transform([-sy, sx, 0, 0, ...e2, 0, ...e3, 0, -e3[0] * dep, -e3[1] * dep, a - e3[2] * dep, 1]));
  };
  const planeAt = (face, [x, y], z) => {
    let [sx, sy] = face.side;
    if (!sx && !sy) [sx, sy] = [0, -1];
    return z - Math.tan(face.angle * Math.PI / 180) * -(sx * x + sy * y);
  };
  const cuts = {main: null, wings: [], dormers: dormers.map(() => null)};
  // the house's roof: its outline, less where wings' valleys meet it and the chimney stands
  if (kinds[0] !== "plain") {
    const xs = roof.points.map(q => q[0]), ys = roof.points.map(q => q[1]);
    let outline = poly([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)], [Math.min(...xs), Math.max(...ys)]]);
    const off = [];
    for (const {w, zTop} of wings) {
      if (w.type !== "valley") continue;
      // where its ridge goes under the house's roof
      let lo = w.dStart, hi = p.overhang;
      for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (zTop > roof.surface(...w.at(w.sc, mid))) hi = mid; else lo = mid; }
      off.push(poly([w.at(w.s0 - p.overhang - edge, p.overhang + edge), w.at(w.s1 + p.overhang + edge, p.overhang + edge), w.at(w.sc, lo - edge)]));
    }
    const ch = chimneyPlace(p);
    if (ch) { const h = ch.w + CAP_OUT + edge; off.push(poly([[ch.x - h, ch.y - h], [ch.x + h, ch.y - h], [ch.x + h, ch.y + h], [ch.x - h, ch.y + h]])); }
    for (const {d} of dormers) off.push(keep(poly(d.roof).offset(edge, "Miter")));
    if (off.length) outline = keep(outline.subtract(keep(CrossSection.union(off))));
    const list = [];
    for (const face of roof.faces) {
      const region = keep(outline.intersect(poly(face.poly)));
      // (a point well inside the face, to place its plane)
      const at = [face.side[0] * 0.45 * p.width, face.side[1] * 0.45 * p.depth];
      const m = faceCut(kinds[0], face, planeAt(face, at, roof.surface(...at)), region);
      if (m) list.push(m);
    }
    if (list.length) cuts.main = keep(Manifold.union(list));
  }
  // a wing's roof: out past the house's eaves
  wings.forEach(({w, zTop, faces}, i) => {
    cuts.wings.push(null);
    if (kinds[i + 1] === "plain") return;
    const o = p.overhang, region = poly([w.at(w.s0 - o, o), w.at(w.s1 + o, o), w.at(w.s1 + o, w.wd + o), w.at(w.s0 - o, w.wd + o)]), list = [];
    for (const face of faces) {
      // (its ridge is on its centre line, at its top; a flat one's top is level)
      const f = w.type === "flat" ? {...face, side: [w.m.n[0], w.m.n[1]]} : face;
      const m = faceCut(kinds[i + 1], f, planeAt(f, w.at(w.sc, w.wd), zTop), keep(region.intersect(poly(face.poly))));
      if (m) list.push(m);
    }
    if (list.length) cuts.wings[i] = keep(Manifold.union(list));
  });
  // a dormer's roof: the house's covering, each face kept off its edges and where it meets the house's roof
  if (kinds[0] !== "plain") dormers.forEach(({d, tv, faces}, i) => {
    const list = [];
    for (const f of faces) {
      const pt = d.at(...f.at), m = faceCut(kinds[0], f, planeAt(f, pt, d.under(...f.at) + tv), poly(f.region));
      if (m) list.push(m);
    }
    if (list.length) cuts.dormers[i] = keep(Manifold.union(list));
  });
  return cuts;
}

/** Sizes of the window and door inserts at this scale (m), and the fit between an insert and its opening. */
function insertSizes(p, scale, fit) {
  const mm = x => x * scale / 1000, e = mm(p.shell) + reliefDepth(p, scale), hollow = p.body === "hollow";
  const rd = Math.min(mm(REBATE_MM), e - mm(MIN_FEATURE_MM));
  const c = mm(fit), fw = Math.max(FRAME, mm(MIN_FEATURE_MM)), ft = Math.max(RELIEF, mm(MIN_FEATURE_MM));
  return {
    c, fw, ft, rd, e, hollow,
    // the flange reaches past the opening, over the gap, by at least a nozzle's width
    lip: c + Math.max(0.03, mm(MIN_RELIEF_MM)),
    sillOut: Math.max(SILL_OUT, mm(MIN_RELIEF_MM)), sillH: Math.max(SILL_H, mm(MIN_FEATURE_MM)),
    leaf: Math.max(RELIEF, mm(MIN_RELIEF_MM)),
    bars: mm(MIN_RELIEF_MM) <= BAR,
    // how far the insert goes into the wall: in front of the rebate in a hollow wall, through it for a door, short of a recess's back
    plug: type => hollow ? (type === "window" ? e - rd : e) : Math.min(RECESS - 0.005, Math.max(mm(MIN_FEATURE_MM), RECESS - mm(MIN_RELIEF_MM))),
  };
}

/**
 * What is cut from the body for the windows and doors: an opening the size of the insert and the fit round it. A solid
 * body has recesses; a hollow one has holes through the wall, and a rebate inside each window for a clear sheet.
 */
function openingCuts(M, p, scale, fit, keep) {
  const z = insertSizes(p, scale, fit), wbox = wallBox(M, p, keep), cut = [];
  for (const q of layoutOpenings(p).openings) {
    const win = q.type === "window", bottom = win ? q.z0 - z.c : q.z0;
    cut.push(wbox(q.wall, q.s0 - z.c, q.s1 + z.c, bottom, q.z1 + z.c, z.hollow ? -z.e - 0.01 : -RECESS, 0.01));
    if (z.hollow && win) {
      const rw = mm2m(REBATE_MM, scale);
      cut.push(wbox(q.wall, q.s0 - z.c - rw, q.s1 + z.c + rw, bottom - rw, q.z1 + z.c + rw, -z.e - 0.01, -z.e + z.rd));
    }
  }
  return cut;
}

const mm2m = (x, scale) => x * scale / 1000;

/** A box in a wall's own coordinates: s along it, z up, d out of the wall (0 = its outer face). */
function wallBox(M, p, keep) {
  const frames = wallFrames(p);
  return (wall, s0, s1, z0, z1, d0, d1) => {
    const {o, u, n} = frames[wall], pts = [];
    for (const s of [s0, s1]) for (const d of [d0, d1]) for (const h of [z0, z1]) pts.push([o[0] + u[0] * s + n[0] * d, o[1] + u[1] * s + n[1] * d, h]);
    return keep(M.Manifold.hull(pts));
  };
}

/**
 * Breakaway supports under the top of each hole through a hollow wall (its top is a bridge as wide as the opening):
 * thin ribs across the wall, standing on the hole's foot and stopping a layer short of its top, so the top prints
 * over them as over a slicer's support, and they snap off. A recess in a solid wall needs none: its top reaches only
 * RECESS into the wall and is held on three sides.
 */
function openingSupports(M, p, scale, fit, keep) {
  if (p.body !== "hollow") return [];
  const z = insertSizes(p, scale, fit), wbox = wallBox(M, p, keep), mm = x => mm2m(x, scale), out = [];
  const t = mm(SUPPORT_RIB_MM), side = mm(0.1);
  for (const q of layoutOpenings(p).openings) {
    const win = q.type === "window", a = q.s0 - z.c, b = q.s1 + z.c, foot = win ? q.z0 - z.c : q.z0, top = q.z1 + z.c - mm(SUPPORT_GAP_MM);
    // in front of a window's rebate, and clear of both faces of the wall
    const d0 = -z.e + (win ? z.rd : 0) + side, d1 = -side;
    // each rib reaches a little into the hole's foot, so it is joined to the wall and not just touching it (or stands on the plate)
    const z0 = foot > 0 ? foot - mm(0.05) : 0, n = Math.max(1, Math.round((b - a) / mm(SUPPORT_PITCH_MM)) - 1);
    if (top - z0 < t) continue;
    for (let i = 1; i <= n; i++) { const x = a + (b - a) * i / (n + 1); out.push(wbox(q.wall, x - t / 2, x + t / 2, z0, top, d0, d1)); }
  }
  return out;
}

/**
 * One window or door insert in metres, lying as it prints: a window on its front (flange, sill and glazing bars on
 * the plate, the plug that goes into the wall on top), a door on its back (the leaf on the plate, the frame round it
 * on top, set forward of the leaf). x runs along the opening's width and y up it, from its lower left corner.
 */
function insertSolid(M, q, z, keep) {
  const {Manifold, CrossSection} = M, w = q.s1 - q.s0, h = q.z1 - q.z0, plug = z.plug(q.type);
  const rect = (x0, y0, x1, y1) => keep(CrossSection.square([x1 - x0, y1 - y0]).translate([x0, y0]));
  const slab = (cs, z0, z1) => keep(keep(Manifold.extrude(cs, z1 - z0)).translate([0, 0, z0]));
  if (q.type === "door") {
    // the frame's legs start a hair above the threshold, so no face of theirs lies in the plane of the leaf's foot
    const frame = keep(rect(-z.lip, 0.001, w + z.lip, h + z.lip).subtract(rect(z.fw, -1, w - z.fw, h - z.fw)));
    return keep(Manifold.union([slab(rect(0, 0, w, h), 0, plug + z.ft - z.leaf), slab(frame, plug, plug + z.ft)]));
  }
  const face = keep(rect(-z.lip, -z.lip, w + z.lip, h + z.lip).add(rect(-z.lip - z.sillOut, -z.lip - z.sillH, w + z.lip + z.sillOut, -z.lip + 0.001)));
  // the plug starts inside the flange, so the two share no face
  const solid = keep(Manifold.union([slab(face, 0, z.ft), slab(rect(0, 0, w, h), z.ft / 2, z.ft + plug)]));
  // the panes are cut through it all at once; what stays between them is the glazing bars
  const x0 = z.fw, x1 = w - z.fw, y0 = z.fw, y1 = h - z.fw, b = BAR / 2;
  // a window too small for its frame at this scale is blind; the bars only where the panes between them still have room
  if (x1 - x0 < MIN_PANE || y1 - y0 < MIN_PANE) return solid;
  const split = (a, c, n) => n === 1 || (c - a) / n - 2 * b < MIN_PANE ? [[a, c]] : Array.from({length: n}, (_, i) => [a + (c - a) * i / n + (i ? b : 0), a + (c - a) * (i + 1) / n - (i < n - 1 ? b : 0)]);
  const cols = split(x0, x1, z.bars && q.style !== "single" ? 2 : 1), rows = split(y0, y1, z.bars && q.style === "six" ? 3 : 1);
  const panes = cols.flatMap(([a, c]) => rows.map(([d, e]) => slab(rect(a, d, c, e), -1, z.ft + plug + 1)));
  return keep(solid.subtract(keep(Manifold.union(panes))));
}

/**
 * The column-major matrix that puts an insert from insertSolid into its opening in the wall. A window lies on its
 * front, so it is turned over: mirrored, which is the same for a window as it is symmetric.
 */
function insertPlacement(p, q, z) {
  const {o, u, n} = wallFrames(p)[q.wall];
  if (q.type === "door") {
    const d = -z.plug("door");
    return [u[0], u[1], 0, 0, 0, 0, 1, 0, n[0], n[1], 0, 0, o[0] + u[0] * q.s0 + n[0] * d, o[1] + u[1] * q.s0 + n[1] * d, q.z0, 1];
  }
  return [u[0], u[1], 0, 0, 0, 0, 1, 0, -n[0], -n[1], 0, 0, o[0] + u[0] * q.s0 + n[0] * z.ft, o[1] + u[1] * q.s0 + n[1] * z.ft, q.z0, 1];
}

/**
 * The inserts of a house, one per kind and size: [{name, count, solid (metres, as it prints), places (matrices, one per
 * opening)}]. The name gives the size in cm and how many to print: window-100x125-x8.
 */
function houseInserts(M, p, scale, fit, keep) {
  const z = insertSizes(p, scale, fit), kinds = new Map();
  layoutOpenings(p).openings.forEach((q, i) => {
    const cm = x => Math.round(x * 100), key = `${q.type}-${q.style}-${cm(q.s1 - q.s0)}x${cm(q.z1 - q.z0)}`;
    if (!kinds.has(key)) kinds.set(key, {q, type: q.type, size: `${cm(q.s1 - q.s0)}x${cm(q.z1 - q.z0)}`, places: []});
    kinds.get(key).places.push({i, id: q.id, at: insertPlacement(p, q, z)});
  });
  return [...kinds.values()].map(k => ({name: `${k.type}-${k.size}-x${k.places.length}`, type: k.type, count: k.places.length, solid: insertSolid(M, k.q, z, keep), places: k.places}));
}

/** How much wider the chimney's cap is than the chimney, on each side, and how high (m), as building-creator-fs25. */
const CAP_OUT = 0.06, CAP_H = 0.1;

/**
 * The chimney, standing on the roof (its foot shaped to the roof's top), or null without one. On the ridge, chimneyPos
 * along it; on a flat roof along the front. `sink` lets it reach into the roof (the house in one piece).
 */
function chimneySolid(M, p, roof, outer, sink, keep) {
  if (!p.chimney) return null;
  const {Manifold} = M, {x: cx, y: cy, w} = chimneyPlace(p);
  const heights = [[0, 0], [-w, -w], [w, -w], [-w, w], [w, w]].map(([dx, dy]) => roof.surface(cx + dx, cy + dy));
  const foot = Math.min(...heights) - 0.1, top = Math.max(...heights) + p.chimneyH;
  const box = (h, z0, z1) => keep(Manifold.cube([2 * h, 2 * h, z1 - z0]).translate([cx - h, cy - h, z0]));
  const stack = keep(Manifold.union([box(w, foot, top), box(w + CAP_OUT, top - 0.001, top + CAP_H)]));
  return keep(stack.subtract(sink ? keep(outer.translate([0, 0, -sink])) : outer));
}

/** What the house has to leave out or change at this scale, for the person to know before printing. */
export function houseWarnings(settings, {scale = DEFAULT_SCALE} = {}) {
  const p = sanitize(settings), {openings, warnings} = layoutOpenings(p), out = [...warnings, ...dormersOf(p).warnings, ...claddingWarnings(p, scale), ...roofingWarnings(p, wingsOf(p).wings, scale)];
  if (BAR * 1000 / scale < MIN_RELIEF_MM && openings.some(q => q.type === "window" && q.style !== "single"))
    out.push(`Glazing bars are left out at 1:${scale}: they would be thinner than ${MIN_RELIEF_MM} mm.`);
  return out;
}

const deleteAll = list => { for (const m of list) m.delete(); };

/**
 * The solid without the empty slivers that cutting can leave (components of no volume, touching the rest along an
 * edge): an STL can't keep such an edge closed. A new Manifold.
 */
function withoutSlivers(M, m) {
  const comps = m.decompose(), keep = comps.filter(c => Math.abs(c.volume()) > SLIVER);
  const out = keep.length === comps.length ? m.translate([0, 0, 0]) : M.Manifold.compose(keep);
  for (const c of comps) c.delete();
  return out;
}

/**
 * The house in metres as one Manifold, with empty openings for the window and door inserts (printed apart, see
 * printParts), and breakaway supports in them unless `supports` is false. `M` is the initialised manifold-3d module.
 */
export function houseSolid(M, settings, {scale = DEFAULT_SCALE, fit = DEFAULT_FIT, supports = true, chimney = true} = {}) {
  const p = sanitize(settings), tmp = [], keep = m => (tmp.push(m), m);
  const v = volumes(M, p, scale, fit, supports, keep);
  // The body up to the roof's underside, and the roof slabs on it (over the walls, and the overhang). The slabs reach
  // OVERLAP into the body: resting exactly on it, the union may keep them as solids touching, which an STL can't.
  const slabs = roofSlabs(M, v, v.body, OVERLAP, keep);
  const chim = chimney ? chimneySolid(M, p, v.roof, v.outer, OVERLAP, keep) : null;
  const solid = keep(M.Manifold.union([v.body, slabs.main, ...slabs.wings.map(x => x.slab), ...slabs.dormers.map(x => x.slab), ...(chim ? [chim] : [])]));
  const clean = withoutSlivers(M, solid);
  deleteAll(tmp);
  return clean;
}

/** The house in print millimetres at 1:scale, standing on z = 0. */
export function printModel(M, settings, {scale = DEFAULT_SCALE, fit = DEFAULT_FIT, supports = true, chimney = true} = {}) {
  const m = houseSolid(M, settings, {scale, fit, supports, chimney}), mm = m.scale(1000 / scale);
  m.delete();
  return mm;
}

/** The chimney standing on the roof, in print mm, or null without one (the preview draws it in its own colour). */
export function placedChimney(M, settings, {scale = DEFAULT_SCALE} = {}) {
  const p = sanitize(settings), tmp = [], keep = m => (tmp.push(m), m);
  const roof = roofShape(p, wallTop(p), scale), c = chimneySolid(M, p, roof, keep(M.Manifold.hull(roof.points)), 0, keep);
  const out = c ? c.scale(1000 / scale) : null;
  deleteAll(tmp);
  return out;
}

/**
 * The window and door inserts placed in their openings, in print mm, as the house looks put together:
 * [{type, id (the opening's), solid}], one per opening, in the order of layoutOpenings.
 */
export function placedInserts(M, settings, {scale = DEFAULT_SCALE, fit = DEFAULT_FIT} = {}) {
  const p = sanitize(settings), tmp = [], keep = m => (tmp.push(m), m), out = [];
  for (const k of houseInserts(M, p, scale, fit, keep)) for (const {i, id, at} of k.places) out[i] = {type: k.type, id, solid: keep(k.solid.transform(at)).scale(1000 / scale)};
  deleteAll(tmp);
  return out;
}

/**
 * The roof's faces as regions of the plan, in (u, v): a gable roof has two, a hip roof four, split along the ridge
 * and the hips (lines at 45 degrees from the corners, as all faces have one pitch). The regions reach 1 m past the
 * roof, so no cut runs along the roof's own edge.
 */
function roofFaces({A, B, r}, hip) {
  const e = 1, faces = [
    {side: [0, 1], poly: [[-A - e, B + e], [A + e, B + e], [r, 0], [-r, 0]]},
    {side: [0, -1], poly: [[-A - e, -B - e], [A + e, -B - e], [r, 0], [-r, 0]]},
  ];
  if (!hip) for (const f of faces) f.poly = f.poly.map(([u, v]) => [Math.sign(u) * (A + e), v]);
  else faces.push(
    {side: [1, 0], poly: [[A + e, B + e], [A + e, -B - e], [r, 0]]},
    {side: [-1, 0], poly: [[-A - e, B + e], [-A - e, -B - e], [-r, 0]]});
  return faces;
}

const SIDE_NAMES = {"0,-1": "front", "0,1": "back", "-1,0": "left", "1,0": "right"};

/**
 * The house as parts that print without support, in print mm at 1:scale: the body (walls, plinth and the attic
 * up to the roof's underside) standing up, one slab per roof face lying on its underside, outside up, and one window
 * or door insert of each kind and size, `count` of which are needed. Each part is centred on the origin, standing on
 * z = 0. [{name, count, solid}]
 */
export function printParts(M, settings, {scale = DEFAULT_SCALE, fit = DEFAULT_FIT, supports = true} = {}) {
  const p = sanitize(settings), tmp = [], keep = m => (tmp.push(m), m), {Manifold} = M;
  const v = volumes(M, p, scale, fit, supports, keep), {roof, outer, body} = v;
  const k = 1000 / scale;
  const parts = [{name: "body", solid: body}];
  const slabs = roofSlabs(M, v, body, 0, keep);
  const zTop = Math.max(roof.zTop, ...v.wings.map(r => r.zTop));
  const faces = [...roof.faces.map(f => ({f, slab: slabs.main})), ...[...slabs.wings, ...slabs.dormers].flatMap(({r, slab}) => r.faces.map(f => ({f, slab})))];
  for (const {f, slab} of faces) {
    const prism = keep(Manifold.hull(f.poly.flatMap(([x, y]) => [[x, y, -1], [x, y, zTop + 1]])));
    const piece = keep(slab.intersect(prism));
    if (piece.isEmpty()) continue;
    // tilting about the other axis by the face's angle, towards the side it falls to, lays it flat, outside up
    const [dx, dy] = f.side, a = f.angle;
    parts.push({name: f.name, solid: keep(piece.rotate([dy * a, -dx * a, 0]))});
  }
  const chim = chimneySolid(M, p, roof, outer, 0, keep);
  // the chimney prints upside down, on its cap: it narrows going up, and its foot, shaped to the roof, comes last
  if (chim) parts.push({name: "chimney", solid: keep(chim.rotate([180, 0, 0]))});
  for (const k of houseInserts(M, p, scale, fit, keep)) parts.push({name: k.name, count: k.count, solid: k.solid});
  const out = parts.map(({name, count = 1, solid}) => {
    const mm = keep(keep(withoutSlivers(M, solid)).scale(k)), b = mm.boundingBox();
    return {name, count, solid: mm.translate([-(b.min[0] + b.max[0]) / 2, -(b.min[1] + b.max[1]) / 2, -b.min[2]])};
  });
  deleteAll(tmp);
  return out;
}

/** Whether a part's footprint fits the build plate, turned either way. */
export function fitsBed(size, bed = DEFAULT_BED) {
  const [a, b] = [size[0], size[1]].sort((x, y) => x - y), [c, d] = [...bed].sort((x, y) => x - y);
  return a <= c && b <= d;
}
