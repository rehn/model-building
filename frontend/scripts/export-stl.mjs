#!/usr/bin/env node
// Writes a house as STL: node scripts/export-stl.mjs [house.json] [-o house.stl] [--scale 87]
// Without a JSON file the default house is used.
import { readFileSync, writeFileSync } from "node:fs";
import { exportStl, DEFAULT_SCALE } from "../src/core/index.mjs";

const args = process.argv.slice(2);
let input = null, out = "house.stl", scale = DEFAULT_SCALE;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "-o") out = args[++i];
  else if (args[i] === "--scale") scale = Number(args[++i]);
  else input = args[i];
}
if (!(scale > 0)) { console.error("--scale must be a positive number, e.g. 87 for 1:87"); process.exit(2); }

const settings = input ? JSON.parse(readFileSync(input, "utf8")) : {};
const {stl, triangles, size} = await exportStl(settings, {scale});
writeFileSync(out, stl);
console.log(`${out}: 1:${scale}, ${size.map(x => x.toFixed(1)).join(" x ")} mm, ${triangles} triangles`);
