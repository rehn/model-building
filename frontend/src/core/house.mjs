// The house as one closed solid (manifold-3d). Metres while building, z up, x along the front wall,
// origin at the centre of the footprint on the ground; printModel scales it to print millimetres.
import { sanitize, wallTop } from "./settings.mjs";

/** How far the plinth stands out from the walls (as building-creator-fs25's PLINTH_OUT). */
export const PLINTH_OUT = 0.06;
/** Thickness of the roof (rafters and covering), at full scale. */
export const ROOF_T = 0.25;
/** The thinnest a wall or roof edge may print on FDM with a 0.4 mm nozzle (mm). */
export const MIN_FEATURE_MM = 0.8;
export const DEFAULT_SCALE = 87;

/**
 * Corner points of the roof's outer volume: a gable or hip roof over the footprint grown by the overhang,
 * with a vertical fascia of the roof's own thickness at the eaves.
 */
export function roofPoints(p, top, t) {
  const tanP = Math.tan(p.roofPitch * Math.PI / 180), o = p.overhang, tv = t / Math.cos(p.roofPitch * Math.PI / 180);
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
  return {points: uv.map(([u, v, z]) => ridgeX ? [u, v, z] : [v, u, z]), tv, zRidge};
}

/** The house in metres as a Manifold. `M` is the initialised manifold-3d module. */
export function houseSolid(M, settings, {scale = DEFAULT_SCALE} = {}) {
  const p = sanitize(settings), {Manifold} = M, tmp = [];
  const keep = m => (tmp.push(m), m);
  const box = (x0, y0, z0, x1, y1, z1) => keep(Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]));
  const W = p.width / 2, D = p.depth / 2, top = wallTop(p);
  // At small scales the roof is thickened so its edges still print.
  const t = Math.max(ROOF_T, MIN_FEATURE_MM * scale / 1000);
  const {points, tv, zRidge} = roofPoints(p, top, t);
  const outer = keep(Manifold.hull(points));
  // Over the walls the roof volume is kept whole (it fills the attic); outside them only a slab of the roof's
  // thickness is left, which is the overhang.
  const below = keep(keep(outer.translate([0, 0, -tv])).subtract(box(-W, -D, 0, W, D, zRidge + 1)));
  const parts = [box(-W, -D, 0, W, D, top), keep(outer.subtract(below))];
  if (p.foundation > 0) parts.push(box(-W - PLINTH_OUT, -D - PLINTH_OUT, 0, W + PLINTH_OUT, D + PLINTH_OUT, p.foundation));
  const solid = Manifold.union(parts);
  for (const m of tmp) m.delete();
  return solid;
}

/** The house in print millimetres at 1:scale, standing on z = 0. */
export function printModel(M, settings, {scale = DEFAULT_SCALE} = {}) {
  const m = houseSolid(M, settings, {scale}), mm = m.scale(1000 / scale);
  m.delete();
  return mm;
}
