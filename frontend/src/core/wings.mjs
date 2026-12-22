// Extensions (wings) on the house's walls: L, T, U and Z shaped houses. Settings and rules from building-creator-fs25's
// layout.mjs wingsOf: a wing on an eave wall meets the roof in a valley (or, lower, runs up under the eaves), one on a
// gable wall is an annex under the gable, and under a flat roof it has a flat roof. Wings stand on the house only.
import { floorsOf, wallTop, CLADDINGS, SPLITS, ROOFINGS } from "./settings.mjs";

export const MAX_WINGS = 4;
// (its cladding and roof covering "" and its split height 0: the house's)
export const WING_DEFAULT = {wall: "back", pos: 0.5, width: 5, depth: 4, floors: 0, pitch: 0, wallCladding: "", lowerCladding: "", wallSplit: "", splitHeight: 0, roofMaterial: ""};
const WALLS = ["front", "back", "left", "right"];
/** Thickness of the roof as roofShape has it for a pitched roof (m); a wing under the eaves stays this far under them. */
const ROOF_T = 0.25;
/** How far a wing's walls and roof reach into the house's wall, so the two are joined, not just touching (m). */
export const INTO = 0.02;

const clampN = (v, lo, hi, d) => { v = +v; return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };

/**
 * The wings list, cleaned: up to MAX_WINGS, each with every field in range and an id of its own, which it keeps (its
 * windows are on its walls by it: w2End ...).
 */
export function cleanWings(arr) {
  if (!Array.isArray(arr)) return [];
  const list = arr.filter(w => w && typeof w === "object").slice(0, MAX_WINGS), used = new Set();
  const ids = list.map(w => (Number.isInteger(w.id) && w.id > 0 && !used.has(w.id) ? (used.add(w.id), w.id) : 0));
  let next = Math.max(0, ...used) + 1;
  return list.map((w, i) => ({
    id: ids[i] || next++,
    wall: WALLS.includes(w.wall) ? w.wall : WING_DEFAULT.wall,
    pos: clampN(w.pos, 0, 1, WING_DEFAULT.pos),
    width: clampN(w.width, 2, 50, WING_DEFAULT.width),
    depth: clampN(w.depth, 2, 50, WING_DEFAULT.depth),
    // 0: as many floors as the house; the pitch 0: the house's
    floors: Math.round(clampN(w.floors, 0, 3, 0)),
    pitch: +w.pitch > 0 ? clampN(w.pitch, 5, 60, 0) : 0,
    wallCladding: CLADDINGS.includes(w.wallCladding) ? w.wallCladding : "",
    lowerCladding: CLADDINGS.includes(w.lowerCladding) ? w.lowerCladding : "",
    wallSplit: SPLITS.includes(w.wallSplit) ? w.wallSplit : "",
    splitHeight: +w.splitHeight > 0 ? clampN(w.splitHeight, 0.5, 10, 0) : 0,
    roofMaterial: ROOFINGS.includes(w.roofMaterial) ? w.roofMaterial : "",
  }));
}

/** The house's own walls seen from outside: o its left end on the outer face, u along it, n out of the house, L its length. */
export function mainFrames(p) {
  const W = p.width / 2, D = p.depth / 2;
  return {
    front: {o: [-W, -D], u: [1, 0], n: [0, -1], L: p.width},
    right: {o: [W, -D], u: [0, 1], n: [1, 0], L: p.depth},
    back: {o: [W, D], u: [-1, 0], n: [0, 1], L: p.width},
    left: {o: [-W, D], u: [0, -1], n: [-1, 0], L: p.depth},
  };
}

/**
 * The wings as built: {wings: [{id, wall, type, s0, s1, sc, ww, wd, hs, top, pitch, tanW, ridge, dStart, frames, at}],
 * warnings}. s runs along the house's wall, d out of it; at(s, d) is the point in the plan. type is "valley", "eave",
 * "gable" or "flat"; ridge the height of the top of its roof at the house's wall; dStart how far into the house its roof
 * reaches (to the house's ridge for a valley). A wing that can't be built is left out with a warning; problems has
 * what was said about each wing by its id.
 */
export function wingsOf(p) {
  const list = cleanWings(p.wings), frames = mainFrames(p), out = [], warnings = [], problems = {};
  if (!list.length) return {wings: out, warnings, problems};
  const tanP = Math.tan(p.roofPitch * Math.PI / 180), o = p.overhang, top = wallTop(p), F = p.foundation;
  const ridgeX = p.roofType === "hip" ? p.width >= p.depth : p.ridge === "width";
  const span = ridgeX ? p.depth : p.width, Lr = ridgeX ? p.width : p.depth, eave = top - o * tanP;
  for (const w of list) {
    const m = frames[w.wall], name = `Extension ${w.id}`, say = msg => { warnings.push(msg); problems[w.id] = msg; };
    const hs = floorsOf(p).slice(0, w.floors > 0 ? Math.min(w.floors, p.floors) : p.floors);
    const topW = F + hs.reduce((a, b) => a + b, 0), pitch = w.pitch || p.roofPitch, tanW = Math.tan(pitch * Math.PI / 180);
    const alongRidge = (Math.abs(m.u[0]) > 0.5) === ridgeX;
    let type, hl, maxW = Infinity, dStart = -INTO;
    if (p.roofType === "flat") { type = "flat"; hl = m.L / 2 - 0.3; }
    else if (alongRidge) {
      hl = (p.roofType === "hip" ? Lr / 2 : Lr / 2 + Math.min(o, 0.5) - o);
      // as wide as it is, its ridge is at topW + ww/2 tan: at the house's eaves or above, it meets the roof in a valley
      // (and stays under the house's ridge); lower, it runs up to the wall and stays under the eaves
      const wMin = 2 * (eave - topW) / tanW;
      if (w.width >= wMin) { type = "valley"; maxW = 2 * (top + span / 2 * tanP - 0.05 - topW) / tanW; dStart = -span / 2; }
      else { type = "eave"; maxW = 2 * (eave - ROOF_T - 0.1 - topW) / tanW; }
    } else if (p.roofType === "gable") {
      type = "gable";
      hl = span / 2 - ROOF_T / tanP - 0.05;
    } else { say(`${name} is left out: on a hip roof an extension goes on a long side.`); continue; }
    hl = Math.min(hl, m.L / 2 - 0.3);
    let ww = Math.min(w.width, 2 * hl, maxW);
    if (type === "gable") {
      // its roof stays under the house's gable: narrower until its top is under the house's roof at the wall
      const under = s => top + Math.min(s, m.L - s) * tanP, fits = (sc, ww) => {
        const b = ww / 2, roofAt = s => topW + (b - Math.abs(s - sc)) * tanW + 0.3;
        return [sc - b, sc, sc + b].every(s => roofAt(s) <= under(s) - 0.05);
      };
      while (ww >= 2 && !fits(m.L / 2, ww)) ww -= 0.1;
    }
    if (ww < 2) { say(`${name} is left out: there isn't room for it on that wall (make the house bigger, the extension lower or the overhang smaller).`); continue; }
    if (ww < w.width - 1e-9) say(`${name} is narrowed to ${ww.toFixed(2)} m to fit.`);
    const cmax = hl - ww / 2, c = Math.min(cmax, Math.max(-cmax, (w.pos - 0.5) * m.L));
    const sc = m.L / 2 + c, s0 = sc - ww / 2, s1 = sc + ww / 2, wd = w.depth;
    const at = (s, d) => [m.o[0] + m.u[0] * s + m.n[0] * d, m.o[1] + m.u[1] * s + m.n[1] * d];
    const neg = v => v.map(x => -x + 0), id = w.id;
    const a = at(s0, 0), b = at(s1, wd), rect = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
    // one whose eaves would touch another wing's is left out (two on one wall too close, two meeting at a corner)
    const g = 2 * o + 0.05, clash = out.find(q => q.rect[0] - g < rect[2] && rect[0] - g < q.rect[2] && q.rect[1] - g < rect[3] && rect[1] - g < q.rect[3]);
    if (clash) { say(`${name} is left out: it is too close to extension ${clash.id} (their eaves would touch).`); continue; }
    const ridge = type === "flat" ? topW : topW + ww / 2 * tanW;
    out.push({
      id, wall: w.wall, type, roofMaterial: w.roofMaterial, s0, s1, sc, ww, wd, hs, top: topW, pitch, tanW, ridge, dStart, rect, at, m,
      frames: {
        [`w${id}End`]: {o: at(s0, wd), u: m.u, n: m.n, L: ww},
        [`w${id}Left`]: {o: at(s0, 0), u: m.n, n: neg(m.u), L: wd},
        [`w${id}Right`]: {o: at(s1, wd), u: neg(m.n), n: m.u, L: wd},
      },
    });
  }
  return {wings: out, warnings, problems};
}
