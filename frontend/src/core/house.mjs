// The house as closed solids (manifold-3d). Metres while building, z up, x along the front wall (the front is -y),
// origin at the centre of the footprint on the ground; printModel and printParts scale to print millimetres.
import { sanitize, wallTop } from "./settings.mjs";

/** How far the plinth stands out from the walls (as building-creator-fs25's PLINTH_OUT). */
export const PLINTH_OUT = 0.06;
/** Thickness of the roof (rafters and covering), at full scale. */
export const ROOF_T = 0.25;
/** The thinnest a wall or roof edge may print on FDM with a 0.4 mm nozzle (mm). */
export const MIN_FEATURE_MM = 0.8;
export const DEFAULT_SCALE = 87;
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
  const walls = [box(-W, -D, 0, W, D, top)];
  if (p.foundation > 0) walls.push(box(-W - PLINTH_OUT, -D - PLINTH_OUT, 0, W + PLINTH_OUT, D + PLINTH_OUT, p.foundation));
  return {roof, outer, under, column, walls};
}

const deleteAll = list => { for (const m of list) m.delete(); };

/** The house in metres as one Manifold. `M` is the initialised manifold-3d module. */
export function houseSolid(M, settings, {scale = DEFAULT_SCALE} = {}) {
  const p = sanitize(settings), tmp = [], keep = m => (tmp.push(m), m);
  const {outer, under, column, walls} = volumes(M, p, scale, keep);
  // Over the walls the roof volume is kept whole (it fills the attic); outside them only a slab of the roof's
  // thickness is left, which is the overhang.
  const solid = M.Manifold.union([...walls, keep(outer.subtract(keep(under.subtract(column))))]);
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
  const {roof, outer, under, column, walls} = volumes(M, p, scale, keep);
  const k = 1000 / scale, P = p.roofPitch;
  const parts = [{name: "body", solid: keep(Manifold.union([...walls, keep(under.intersect(column))]))}];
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
