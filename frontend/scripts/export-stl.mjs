#!/usr/bin/env node
// Writes a house as STL, by default as parts that print without support:
//   node scripts/export-stl.mjs [house.json] [-o house.stl] [--scale 87] [--bed 220x220] [--fit 0.2] [--no-supports] [--whole]
// Parts go to house-body.stl, house-roof-front.stl, house-window-100x125-x8.stl ...; --whole writes the house in one
// piece to house.stl, and its window and door inserts beside it (they are always printed apart).
// Without a JSON file the default house is used.
import { readFileSync, writeFileSync } from "node:fs";
import { exportStl, exportParts, DEFAULT_SCALE, DEFAULT_BED, DEFAULT_FIT } from "../src/core/index.mjs";

const args = process.argv.slice(2);
let input = null, out = "house.stl", scale = DEFAULT_SCALE, bed = DEFAULT_BED, fit = DEFAULT_FIT, supports = true, whole = false;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "-o") out = args[++i];
  else if (args[i] === "--scale") scale = Number(args[++i]);
  else if (args[i] === "--bed") bed = args[++i].split("x").map(Number);
  else if (args[i] === "--fit") fit = Number(args[++i]);
  else if (args[i] === "--no-supports") supports = false;
  else if (args[i] === "--whole") whole = true;
  else input = args[i];
}
if (!(scale > 0)) { console.error("--scale must be a positive number, e.g. 87 for 1:87"); process.exit(2); }
if (!(fit >= 0 && fit <= 1)) { console.error("--fit must be 0 to 1 mm"); process.exit(2); }
if (bed.length !== 2 || !bed.every(x => x > 0)) { console.error("--bed must be width x depth in mm, e.g. 220x220"); process.exit(2); }

const settings = input ? JSON.parse(readFileSync(input, "utf8")) : {};
const mm = size => size.map(x => x.toFixed(1)).join(" x ") + " mm";
const base = out.replace(/\.stl$/i, ""), {parts, warnings} = await exportParts(settings, {scale, bed, fit, supports});
if (whole) {
  const {stl, triangles, size, warnings: own} = await exportStl(settings, {scale, fit, supports});
  warnings.push(...own);
  writeFileSync(out, stl);
  console.log(`${out}: 1:${scale}, ${mm(size)}, ${triangles} triangles`);
}
for (const {name, stl, size, triangles} of parts) {
  if (whole && !/^(window|door)-/.test(name)) continue;
  writeFileSync(`${base}-${name}.stl`, stl);
  console.log(`${base}-${name}.stl: 1:${scale}, ${mm(size)}, ${triangles} triangles`);
}
for (const w of warnings) console.warn(`warning: ${w}`);
