import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitize, DEFAULTS, FIELDS, floorsOf, wallTop } from "../src/core/settings.mjs";

test("sanitize: nothing gives the defaults, and the windows and door of the default recipe", () => {
  for (const s of [undefined, {}]) {
    const {windows, ...rest} = sanitize(s);
    assert.deepEqual(rest, DEFAULTS);
    assert.equal(windows.length, 2 * (2 + 3 + 1 + 1) + 1);
  }
});

test("sanitize: numbers are clamped, rounded where whole, and junk falls back to the default", () => {
  const p = sanitize({width: 100, depth: 1, floors: 2.6, roofPitch: "steep", overhang: NaN, foundation: -1});
  assert.equal(p.width, FIELDS.width.max);
  assert.equal(p.depth, FIELDS.depth.min);
  assert.equal(p.floors, 3);
  assert.equal(p.roofPitch, DEFAULTS.roofPitch);
  assert.equal(p.overhang, DEFAULTS.overhang);
  assert.equal(p.foundation, 0);
});

test("sanitize: choices and checkboxes only take their own values; unknown keys are dropped", () => {
  const p = sanitize({roofType: "dome", ridge: "depth", halfStorey: "yes", colour: "red"});
  assert.equal(p.roofType, "gable");
  assert.equal(p.ridge, "depth");
  assert.equal(p.halfStorey, false);
  assert.ok(!("colour" in p));
});

test("upper floors at 0 are as high as the ground floor", () => {
  const p = sanitize({floors: 3, floorHeight: 3, floor2Height: 0, floor3Height: 2.5});
  assert.deepEqual(floorsOf(p), [3, 3, 2.5]);
  assert.equal(sanitize({floor2Height: 1}).floor2Height, 2.2);
});

test("wallTop: plinth, floors and the knee wall of a half storey", () => {
  const p = sanitize({floors: 1, floorHeight: 2.5, foundation: 0.5, halfStorey: true, kneeWall: 1});
  assert.equal(wallTop(p), 4);
});
