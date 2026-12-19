// Roof coverings as relief on the roof's upper side: which covering a roof has, and its pattern in a roof face's own
// coordinates (s along the eave, x up the slope), sized so it prints. Names as building-creator-fs25's roofMaterial.
// Pure, no geometry library: house.mjs makes the grooves and cuts them into the roof slabs.
export { ROOFINGS } from "./settings.mjs";

export const ROOFING_NAMES = {plain: "Plain (smooth)", tiles: "Concrete tiles", metal: "Standing seam metal", seamed: "Swedish sheet metal (falsad plåt)", corrugated: "Corrugated sheet metal"};

/** The narrowest groove or ridge a 0.4 mm nozzle prints (mm), as house.mjs's MIN_RELIEF_MM. */
const MIN_RELIEF_MM = 0.4;
/** Concrete tiles: a course up the slope (m). */
const COURSE = 0.33;
/** Standing seam metal: seams this far apart; Swedish sheet metal: seams, and cross seams up the slope, staggered (m). */
const SEAMS = 0.5, SWEDISH = 0.6, CROSS = 2.0;
/** A seam's width at full scale (m), and at least what prints. */
const SEAM = 0.03;
/** Corrugated sheet metal: the pitch of its waves (m), as on the walls. */
const WAVE = 0.076;
/** The smooth edge along the eaves, verges, ridge and hips (m; at least 0.8 mm in print, and the relief's depth). */
const EDGE = 0.1, EDGE_MM = 0.8;

/** The covering of the house's roof, or of the extension `wing`'s: its own, else the house's. A flat roof can't be tiled (it is felt). */
export function roofingOf(p, wing) {
  const kind = wing && wing.roofMaterial ? wing.roofMaterial : p.roofMaterial;
  const flat = wing ? wing.type === "flat" || p.roofType === "flat" : p.roofType === "flat";
  return flat && kind === "tiles" ? "plain" : kind;
}

/** How wide the smooth edges of a roof face are at 1:scale (m). */
export const roofEdge = (p, scale) => Math.max(EDGE, (EDGE_MM + p.reliefDepth) * scale / 1000);

/**
 * The grooves of a covering over the face's box [s0, s1] x [x0, x1] at 1:scale: {rects, vees, wedges}. rects are
 * grooves [s0, x0, s1, x1] to the relief's depth; vees V grooves {along: "z", at, w} down the slope; wedges the tiles'
 * courses {at, c}: from the face at `at` down to the relief's depth at at + c, where the next course steps up.
 */
export function roofPattern(kind, [s0, x0, s1, x1], scale) {
  const min = MIN_RELIEF_MM * scale / 1000, sw = Math.max(SEAM, min), rects = [], vees = [], wedges = [];
  const along = (lo, hi, step) => { const out = []; for (let x = lo; x < hi + step; x += step) out.push(x); return out; };
  if (kind === "tiles") for (const at of along(x0, x1, COURSE)) wedges.push({at, c: COURSE});
  if (kind === "metal" || kind === "seamed") {
    // the pans between the seams are recessed; Swedish sheet metal's are cut by cross seams, half a sheet along on every other pan
    const step = kind === "metal" ? SEAMS : SWEDISH, seams = along(s0, s1, step);
    seams.forEach((s, i) => {
      if (i + 1 >= seams.length) return;
      const a = s + sw / 2, b = seams[i + 1] - sw / 2;
      if (kind === "metal") { rects.push([a, x0 - 1, b, x1 + 1]); return; }
      const cross = along(x0 - (i % 2 ? CROSS / 2 : 0), x1, CROSS);
      for (let j = 0; j + 1 < cross.length; j++) rects.push([a, cross[j] + sw / 2, b, cross[j + 1] - sw / 2]);
    });
  }
  // (a wave's bottom not on the face's edge, which would leave edges an STL can't close)
  if (kind === "corrugated") { const pitch = Math.max(WAVE, 2 * min); for (const at of along(s0 + pitch / 2, s1, pitch)) vees.push({along: "z", at, w: pitch / 2}); }
  return {rects, vees, wedges};
}

/** What the roof coverings in use have to give up at 1:scale. */
export function roofingWarnings(p, wings, scale) {
  const min = MIN_RELIEF_MM * scale / 1000, used = new Set([roofingOf(p), ...wings.map(w => roofingOf(p, w))]);
  return used.has("corrugated") && WAVE < 2 * min ? [`Corrugated sheet metal on the roof: the waves are widened to ${(2 * MIN_RELIEF_MM).toFixed(1)} mm apart at 1:${scale}.`] : [];
}
