// The house as closed solids (manifold-3d). Metres while building, z up, x along the front wall (the front is -y),
// origin at the centre of the footprint on the ground; printModel and printParts scale to print millimetres.
import { sanitize, wallTop } from "./settings.mjs";
import { layoutOpenings, wallFrames } from "./openings.mjs";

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
  const W = p.width / 2, D = p.depth / 2, top = wallTop(p);
  // (at small scales the roof is thickened so its edges still print: roofShape)
  const roof = roofShape(p, top, scale);
  const outer = keep(Manifold.hull(roof.points));
  // everything under the roof's underside
  const under = keep(outer.translate([0, 0, -roof.tv]));
  const column = box(-W, -D, 0, W, D, roof.zTop + 1);
  const walls = [box(-W, -D, 0, W, D, top), keep(under.intersect(column))];
  if (p.foundation > 0) walls.push(box(-W - PLINTH_OUT, -D - PLINTH_OUT, 0, W + PLINTH_OUT, D + PLINTH_OUT, p.foundation));
  let body = keep(Manifold.union(walls));
  if (p.body === "hollow") {
    // a shell open at the base and the top (no ceiling inside that would need support); the roof rests on the wall tops
    const e = p.shell * scale / 1000;
    body = keep(body.subtract(box(-W + e, -D + e, -1, W - e, D - e, roof.zTop + 1)));
  }
  const cut = openingCuts(M, p, scale, fit, keep);
  if (cut.length) body = keep(body.subtract(keep(Manifold.union(cut))));
  const ribs = supports ? openingSupports(M, p, scale, fit, keep) : [];
  if (ribs.length) body = keep(Manifold.union([body, ...ribs]));
  return {roof, outer, under, body};
}

/** Sizes of the window and door inserts at this scale (m), and the fit between an insert and its opening. */
function insertSizes(p, scale, fit) {
  const mm = x => x * scale / 1000, e = mm(p.shell), hollow = p.body === "hollow";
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
  const x0 = z.fw, x1 = w - z.fw, y0 = z.fw, y1 = h - z.fw, b = BAR / 2, mx = (x0 + x1) / 2;
  const cols = !z.bars || q.style === "single" ? [[x0, x1]] : [[x0, mx - b], [mx + b, x1]];
  const rows = z.bars && q.style === "six" ? [[y0, y0 + (y1 - y0) / 3 - b], [y0 + (y1 - y0) / 3 + b, y0 + 2 * (y1 - y0) / 3 - b], [y0 + 2 * (y1 - y0) / 3 + b, y1]] : [[y0, y1]];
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
    kinds.get(key).places.push({i, at: insertPlacement(p, q, z)});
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
  const {Manifold} = M, w = p.chimneyW / 2;
  const alongX = p.roofType === "flat" ? true : p.roofType === "hip" ? p.width >= p.depth : p.ridge === "width";
  const half = (alongX ? p.width : p.depth) / 2 - w - 0.3, at = Math.max(0, half) * p.chimneyPos;
  const [cx, cy] = alongX ? [at, 0] : [0, at];
  const heights = [[0, 0], [-w, -w], [w, -w], [-w, w], [w, w]].map(([dx, dy]) => roof.surface(cx + dx, cy + dy));
  const foot = Math.min(...heights) - 0.1, top = Math.max(...heights) + p.chimneyH;
  const box = (h, z0, z1) => keep(Manifold.cube([2 * h, 2 * h, z1 - z0]).translate([cx - h, cy - h, z0]));
  const stack = keep(Manifold.union([box(w, foot, top), box(w + CAP_OUT, top - 0.001, top + CAP_H)]));
  return keep(stack.subtract(sink ? keep(outer.translate([0, 0, -sink])) : outer));
}

/** What the house has to leave out or change at this scale, for the person to know before printing. */
export function houseWarnings(settings, {scale = DEFAULT_SCALE} = {}) {
  const p = sanitize(settings), {openings, warnings} = layoutOpenings(p), out = [...warnings];
  if (BAR * 1000 / scale < MIN_RELIEF_MM && openings.some(q => q.type === "window" && q.style !== "single"))
    out.push(`Glazing bars are left out at 1:${scale}: they would be thinner than ${MIN_RELIEF_MM} mm.`);
  return out;
}

const deleteAll = list => { for (const m of list) m.delete(); };

/**
 * The house in metres as one Manifold, with empty openings for the window and door inserts (printed apart, see
 * printParts), and breakaway supports in them unless `supports` is false. `M` is the initialised manifold-3d module.
 */
export function houseSolid(M, settings, {scale = DEFAULT_SCALE, fit = DEFAULT_FIT, supports = true, chimney = true} = {}) {
  const p = sanitize(settings), tmp = [], keep = m => (tmp.push(m), m);
  const {roof, outer, under, body} = volumes(M, p, scale, fit, supports, keep);
  // The body up to the roof's underside, and the roof slab on it (over the walls, and the overhang). The slab reaches
  // OVERLAP into the body: resting exactly on it, the union may keep them as two solids touching, which an STL can't.
  const chim = chimney ? chimneySolid(M, p, roof, outer, OVERLAP, keep) : null;
  const solid = M.Manifold.union([body, keep(outer.subtract(keep(under.translate([0, 0, -OVERLAP])))), ...(chim ? [chim] : [])]);
  deleteAll(tmp);
  return solid;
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
 * [{type, solid}], one per opening, in the order of layoutOpenings.
 */
export function placedInserts(M, settings, {scale = DEFAULT_SCALE, fit = DEFAULT_FIT} = {}) {
  const p = sanitize(settings), tmp = [], keep = m => (tmp.push(m), m), out = [];
  for (const k of houseInserts(M, p, scale, fit, keep)) for (const {i, at} of k.places) out[i] = {type: k.type, solid: keep(k.solid.transform(at)).scale(1000 / scale)};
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
  const {roof, outer, under, body} = volumes(M, p, scale, fit, supports, keep);
  const k = 1000 / scale;
  const parts = [{name: "body", solid: body}];
  const slab = keep(outer.subtract(under));
  for (const f of roof.faces) {
    const prism = keep(Manifold.hull(f.poly.flatMap(([x, y]) => [[x, y, -1], [x, y, roof.zTop + 1]])));
    // tilting about the other axis by the face's angle, towards the side it falls to, lays it flat, outside up
    const [dx, dy] = f.side, a = f.angle;
    parts.push({name: f.name, solid: keep(keep(slab.intersect(prism)).rotate([dy * a, -dx * a, 0]))});
  }
  const chim = chimneySolid(M, p, roof, outer, 0, keep);
  // the chimney prints upside down, on its cap: it narrows going up, and its foot, shaped to the roof, comes last
  if (chim) parts.push({name: "chimney", solid: keep(chim.rotate([180, 0, 0]))});
  for (const k of houseInserts(M, p, scale, fit, keep)) parts.push({name: k.name, count: k.count, solid: k.solid});
  const out = parts.map(({name, count = 1, solid}) => {
    const mm = keep(solid.scale(k)), b = mm.boundingBox();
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
