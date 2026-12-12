#!/usr/bin/env node
// Writes a house as STL, by default as parts that print without support:
//   node scripts/export-stl.mjs [house.json] [-o house.stl] [--scale 87] [--bed 220x220] [--whole]
// Parts go to house-body.stl, house-roof-front.stl ...; --whole writes the house in one piece to house.stl.
// Without a JSON file the default house is used.
import { readFileSync, writeFileSync } from "node:fs";
import { exportStl, exportParts, DEFAULT_SCALE, DEFAULT_BED } from "../src/core/index.mjs";

const args = process.argv.slice(2);
let input = null, out = "house.stl", scale = DEFAULT_SCALE, bed = DEFAULT_BED, whole = false;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "-o") out = args[++i];
  else if (args[i] === "--scale") scale = Number(args[++i]);
  else if (args[i] === "--bed") bed = args[++i].split("x").map(Number);
  else if (args[i] === "--whole") whole = true;
  else input = args[i];
}
if (!(scale > 0)) { console.error("--scale must be a positive number, e.g. 87 for 1:87"); process.exit(2); }
if (bed.length !== 2 || !bed.every(x => x > 0)) { console.error("--bed must be width x depth in mm, e.g. 220x220"); process.exit(2); }

const settings = input ? JSON.parse(readFileSync(input, "utf8")) : {};
const mm = size => size.map(x => x.toFixed(1)).join(" x ") + " mm";
if (whole) {
  const {stl, triangles, size} = await exportStl(settings, {scale});
  writeFileSync(out, stl);
  console.log(`${out}: 1:${scale}, ${mm(size)}, ${triangles} triangles`);
} else {
  const {parts, warnings} = await exportParts(settings, {scale, bed});
  const base = out.replace(/\.stl$/i, "");
  for (const {name, stl, size, triangles} of parts) {
    writeFileSync(`${base}-${name}.stl`, stl);
    console.log(`${base}-${name}.stl: 1:${scale}, ${mm(size)}, ${triangles} triangles`);
  }
  for (const w of warnings) console.warn(`warning: ${w}`);
}
