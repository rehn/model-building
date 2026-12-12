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
 * stands out, the sill under a window, and a glazing bar's width. */
export const RECESS = 0.15, FRAME = 0.08, RELIEF = 0.04, SILL_OUT = 0.04, SILL_H = 0.05, BAR = 0.05;
/** The rebate inside a hollow body's window, for a clear sheet: its width round the hole and depth (print mm). */
export const REBATE_MM = 0.8;
/** How far the roof slab of a house in one piece reaches down into the body (m): 0.02 mm at 1:87. */
const OVERLAP = 0.002;
/** Build plate of a common FDM printer (mm), used when none is given. */
export const DEFAULT_BED = [220, 220];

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

// The volumes both the whole house and its parts are made from. `keep` collects what is to be deleted.
function volumes(M, p, scale, keep) {
  const {Manifold} = M;
  const box = (x0, y0, z0, x1, y1, z1) => keep(Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]));
  const W = p.width / 2, D = p.depth / 2, top = wallTop(p);
  // At small scales the roof is thickened so its edges still print.
  const t = Math.max(ROOF_T, MIN_FEATURE_MM * scale / 1000);
  const roof = roofPoints(p, top, t);
  const outer = keep(Manifold.hull(roof.points));
  // everything under the roof's underside
  const under = keep(outer.translate([0, 0, -roof.tv]));
  const column = box(-W, -D, 0, W, D, roof.zRidge + 1);
  const walls = [box(-W, -D, 0, W, D, top), keep(under.intersect(column))];
  if (p.foundation > 0) walls.push(box(-W - PLINTH_OUT, -D - PLINTH_OUT, 0, W + PLINTH_OUT, D + PLINTH_OUT, p.foundation));
  let body = keep(Manifold.union(walls));
  if (p.body === "hollow") {
    // a shell open at the base and the top (no ceiling inside that would need support); the roof rests on the wall tops
    const e = p.shell * scale / 1000;
    body = keep(body.subtract(box(-W + e, -D + e, -1, W - e, D - e, roof.zRidge + 1)));
  }
  const {cut, add} = openingVolumes(M, p, scale, keep);
  if (cut.length) body = keep(body.subtract(keep(Manifold.union(cut))));
  if (add.length) body = keep(Manifold.union([body, ...add]));
  return {roof, outer, under, body};
}

/**
 * The volumes that make the windows and doors: `cut` from the body (recesses, holes, glazing rebates) and `add`
 * to it (frames, sills, glazing bars), and what had to be left out. A solid body has recesses; a hollow one has
 * windows through the wall with a rebate inside for a clear sheet, and recessed doors so no light leaks there.
 */
export function openingVolumes(M, p, scale, keep = m => m) {
  const {Manifold} = M, mm = x => x * scale / 1000, frames = wallFrames(p), cut = [], add = [];
  const relief = Math.max(RELIEF, mm(MIN_RELIEF_MM)), fw = Math.max(FRAME, mm(MIN_RELIEF_MM));
  const hollow = p.body === "hollow", e = mm(p.shell);
  // a box in a wall's own coordinates: s along it, z up, d out of the wall (0 = its outer face)
  const wbox = (wall, s0, s1, z0, z1, d0, d1) => {
    const {o, u, n} = frames[wall], pts = [];
    for (const s of [s0, s1]) for (const d of [d0, d1]) for (const z of [z0, z1]) pts.push([o[0] + u[0] * s + n[0] * d, o[1] + u[1] * s + n[1] * d, z]);
    return keep(Manifold.hull(pts));
  };
  const bars = mm(MIN_RELIEF_MM) <= BAR;
  for (const q of layoutOpenings(p).openings) {
    const {wall, s0, s1, z0, z1} = q, win = q.type === "window";
    const deep = hollow ? (win ? e + 0.01 : Math.max(0, Math.min(RECESS, e - mm(MIN_FEATURE_MM)))) : RECESS;
    if (deep > 0) cut.push(wbox(wall, s0, s1, z0, z1, -deep, 0.01));
    let back = -deep;
    if (hollow && win) {
      const rw = mm(REBATE_MM), rd = Math.min(mm(REBATE_MM), e - mm(MIN_FEATURE_MM));
      cut.push(wbox(wall, s0 - rw, s1 + rw, z0 - rw, z1 + rw, -e - 0.01, -e + rd));
      back = -e + rd;
    }
    // the frame round the opening (none under a door) and a sill under a window
    const ring = wbox(wall, s0 - fw, s1 + fw, win ? z0 - fw : z0, z1 + fw, -0.005, relief);
    add.push(keep(ring.subtract(wbox(wall, s0, s1, z0 - 1, z1, -1, 1))));
    if (win) add.push(wbox(wall, s0 - fw - SILL_OUT, s1 + fw + SILL_OUT, z0 - fw - SILL_H, z0 - fw, -0.005, 2 * relief));
    if (win && bars && q.style !== "single") {
      // bars in front of the glass: at the back of a recess, or through the wall in front of the rebate
      // (in a hollow wall they start just in front of the rebate: flush with it they would meet it along an edge, which an STL can't keep closed)
      const d0 = hollow ? back + 0.002 : back - 0.005, d1 = hollow ? 0 : back + relief, mid = (s0 + s1) / 2;
      add.push(wbox(wall, mid - BAR / 2, mid + BAR / 2, z0 - 0.005, z1 + 0.005, d0, d1));
      // (the crossing bars sit a little deeper: faces of two bars in one plane can be kept as touching, not joined)
      if (q.style === "six") for (const z of [z0 + (z1 - z0) / 3, z0 + 2 * (z1 - z0) / 3]) add.push(wbox(wall, s0 - 0.005, s1 + 0.005, z - BAR / 2, z + BAR / 2, d0 + 0.002, d1 - 0.003));
    }
  }
  return {cut, add};
}

/** What the house has to leave out or change at this scale, for the person to know before printing. */
export function houseWarnings(settings, {scale = DEFAULT_SCALE} = {}) {
  const p = sanitize(settings), {openings, warnings} = layoutOpenings(p), out = [...warnings];
  if (BAR * 1000 / scale < MIN_RELIEF_MM && openings.some(q => q.type === "window" && q.style !== "single"))
    out.push(`Glazing bars are left out at 1:${scale}: they would be thinner than ${MIN_RELIEF_MM} mm.`);
  return out;
}

const deleteAll = list => { for (const m of list) m.delete(); };

/** The house in metres as one Manifold. `M` is the initialised manifold-3d module. */
export function houseSolid(M, settings, {scale = DEFAULT_SCALE} = {}) {
  const p = sanitize(settings), tmp = [], keep = m => (tmp.push(m), m);
  const {outer, under, body} = volumes(M, p, scale, keep);
  // The body up to the roof's underside, and the roof slab on it (over the walls, and the overhang). The slab reaches
  // OVERLAP into the body: resting exactly on it, the union may keep them as two solids touching, which an STL can't.
  const solid = M.Manifold.union([body, keep(outer.subtract(keep(under.translate([0, 0, -OVERLAP]))))]);
  deleteAll(tmp);
  return solid;
}

/** The house in print millimetres at 1:scale, standing on z = 0. */
export function printModel(M, settings, {scale = DEFAULT_SCALE} = {}) {
  const m = houseSolid(M, settings, {scale}), mm = m.scale(1000 / scale);
  m.delete();
  return mm;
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
 * up to the roof's underside) standing up, and one slab per roof face lying on its underside, outside up.
 * Each part is centred on the origin, standing on z = 0. [{name, solid}]
 */
export function printParts(M, settings, {scale = DEFAULT_SCALE} = {}) {
  const p = sanitize(settings), tmp = [], keep = m => (tmp.push(m), m), {Manifold} = M;
  const {roof, outer, under, body} = volumes(M, p, scale, keep);
  const k = 1000 / scale, P = p.roofPitch;
  const parts = [{name: "body", solid: body}];
  const slab = keep(outer.subtract(under));
  for (const f of roofFaces(roof, p.roofType === "hip")) {
    const prism = keep(Manifold.hull(f.poly.flatMap(([u, v]) => [roof.world([u, v, -1]), roof.world([u, v, roof.zRidge + 1])])));
    // the face's outward direction in the plan: tilting about the other axis by the pitch lays it flat, outside up
    const [dx, dy] = roof.world([...f.side, 0]);
    parts.push({name: `roof-${SIDE_NAMES[`${dx},${dy}`]}`, solid: keep(keep(slab.intersect(prism)).rotate([dy * P, -dx * P, 0]))});
  }
  const out = parts.map(({name, solid}) => {
    const mm = keep(solid.scale(k)), b = mm.boundingBox();
    return {name, solid: mm.translate([-(b.min[0] + b.max[0]) / 2, -(b.min[1] + b.max[1]) / 2, -b.min[2]])};
  });
  deleteAll(tmp);
  return out;
}

/** Whether a part's footprint fits the build plate, turned either way. */
export function fitsBed(size, bed = DEFAULT_BED) {
  const [a, b] = [size[0], size[1]].sort((x, y) => x - y), [c, d] = [...bed].sort((x, y) => x - y);
  return a <= c && b <= d;
}
