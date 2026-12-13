import { cleanWings } from "./wings.mjs";

// The house's settings. Names, defaults and ranges follow building-creator-fs25 (model.mjs DEFAULTS and SCHEMA),
// so its presets and saves can be copied over.

export const DEFAULTS = {
  width: 10, depth: 7, floors: 2, floorHeight: 2.7, floor2Height: 0, floor3Height: 0,
  halfStorey: false, kneeWall: 0.9, foundation: 0.4,
  roofType: "gable", ridge: "width", roofPitch: 38, overhang: 0.5,
  // a flat roof leans roofTilt degrees, rising towards the wall tiltHigh (0: flat); as building-creator-fs25
  roofTilt: 0, tiltHigh: "back",
  // the chimney, on the ridge (chimneyPos -1 to 1 along it, 0 in the middle), chimneyH above the roof
  chimney: true, chimneyPos: 0.44, chimneyW: 0.6, chimneyH: 0.8,
  // (window counts per wall and floor, size and door as building-creator-fs25's recipe fields; openings.mjs lays them out)
  winFront: 2, winBack: 3, winLeft: 1, winRight: 1, winW: 1.0, winH: 1.25, sill: 0.85, winStyle: "two",
  door: true, doorWall: "front", doorPos: 0, doorW: 1.0, doorH: 2.1,
  // solid (an ornament: windows are recesses) or hollow (to light: a shell, windows are holes); shell in print mm
  body: "solid", shell: 2.0,
  // extensions on the walls (wings.mjs cleans them)
  wings: [],
};

/** Numbers: [min, max]; `zero`: 0 is allowed below min and means "as the ground floor". */
export const FIELDS = {
  width: {min: 2.5, max: 60},
  depth: {min: 2.5, max: 50},
  floors: {min: 1, max: 3, int: true},
  floorHeight: {min: 2.3, max: 12},
  floor2Height: {min: 2.2, max: 9, zero: true},
  floor3Height: {min: 2.2, max: 9, zero: true},
  kneeWall: {min: 0.2, max: 1.6},
  foundation: {min: 0, max: 1.2},
  roofPitch: {min: 5, max: 60},
  overhang: {min: 0, max: 1.2},
  halfStorey: {bool: true},
  roofType: {options: ["gable", "hip", "flat"]},
  roofTilt: {min: 0, max: 30},
  tiltHigh: {options: ["back", "front", "left", "right"]},
  chimney: {bool: true},
  chimneyPos: {min: -1, max: 1},
  chimneyW: {min: 0.4, max: 1.2},
  chimneyH: {min: 0.3, max: 2},
  ridge: {options: ["width", "depth"]},
  winFront: {min: 0, max: 8, int: true},
  winBack: {min: 0, max: 8, int: true},
  winLeft: {min: 0, max: 8, int: true},
  winRight: {min: 0, max: 8, int: true},
  winW: {min: 0.4, max: 2.5},
  winH: {min: 0.4, max: 2.4},
  sill: {min: 0.2, max: 2},
  winStyle: {options: ["single", "two", "six"]},
  door: {bool: true},
  doorWall: {options: ["front", "back", "left", "right"]},
  doorPos: {min: -1, max: 1},
  doorW: {min: 0.7, max: 6},
  doorH: {min: 1.8, max: 5},
  body: {options: ["solid", "hollow"]},
  shell: {min: 1.2, max: 5},
};

/** Settings as the core uses them: every field present and in range, unknown keys dropped. */
export function sanitize(obj) {
  const p = sanitizeFields(obj);
  p.wings = cleanWings(obj && obj.wings);
  return p;
}

function sanitizeFields(obj) {
  const src = obj && typeof obj === "object" ? obj : {}, out = {};
  for (const [k, f] of Object.entries(FIELDS)) {
    const v = src[k], d = DEFAULTS[k];
    if (f.bool) out[k] = typeof v === "boolean" ? v : d;
    else if (f.options) out[k] = f.options.includes(v) ? v : d;
    else {
      let n = typeof v === "number" && Number.isFinite(v) ? v : d;
      if (f.int) n = Math.round(n);
      out[k] = f.zero && n <= 0 ? 0 : Math.min(f.max, Math.max(f.min, n));
    }
  }
  return out;
}

/** The heights of the full floors, ground floor first (m). */
export function floorsOf(p) {
  return [p.floorHeight, p.floor2Height || p.floorHeight, p.floor3Height || p.floorHeight].slice(0, p.floors);
}

/** Height of the top of the walls above the ground (m): plinth, full floors and the knee wall of a half storey. */
export function wallTop(p) {
  return p.foundation + floorsOf(p).reduce((a, b) => a + b, 0) + (p.halfStorey ? p.kneeWall : 0);
}
