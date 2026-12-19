// The house as a tree (the editor's left panel) and what the tree does: add, duplicate and remove windows, doors and extensions.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitize } from "../src/core/settings.mjs";
import { layoutOpenings } from "../src/core/openings.mjs";
import { wingsOf } from "../src/core/wings.mjs";
import { buildingTree, addOpening, duplicateOpening, removeOpening, changeOpening, addWing, duplicateWing, removeWing } from "../src/core/tree.mjs";

const find = (n, f) => { if (f(n)) return n; for (const c of n.children || []) { const r = find(c, f); if (r) return r; } return null; };
const all = (n, f, out = []) => { if (f(n)) out.push(n); for (const c of n.children || []) all(c, f, out); return out; };
const win = (wall, floor, pos, extra = {}) => ({type: "window", wall, floor, pos, w: 1, h: 1.2, sill: 0.9, style: "two", ...extra});
const house = (s = {}) => sanitize({width: 12, depth: 8, floors: 2, windows: [{type: "door", wall: "front", pos: 0.5}, win("front", 0, 0.2), win("front", 1, 0.5), win("back", 0, 0.1)],
  wings: [{id: 1, wall: "back", pos: 0.6, width: 4, depth: 3, floors: 1}], ...s});

test("tree: the house, its floors, on each its four walls, on each wall its windows, doors and extensions left to right", () => {
  const t = buildingTree(house());
  assert.deepEqual(t.children.map(c => c.label), ["Ground floor", "Floor 2"]);
  const [g, up] = t.children;
  assert.deepEqual(g.children.map(c => c.label), ["Front wall", "Back wall", "Left wall", "Right wall"]);
  assert.deepEqual(g.children[0].children.map(c => c.label), ["Window 2", "Door 1"], "left to right: the window at 0.2, the door in the middle");
  assert.deepEqual(up.children[0].children.map(c => c.label), ["Window 3"]);
  // the back wall seen from outside runs from right to left: pos 0.1 is near its start, the wing at 0.6 after it
  assert.deepEqual(g.children[1].children.map(c => c.type), ["window", "wing"]);
  assert.deepEqual(up.children[1].children, [], "the extension stands on the ground floor's wall");
  assert.deepEqual(t.lost, []);
});

test("tree: an extension has its floors and its three walls, with their windows", () => {
  const p = house({windows: [win("w1End", 0, 0.5)]}), wing = find(buildingTree(p), n => n.type === "wing");
  assert.equal(wing.label, "Extension 1");
  assert.deepEqual(wing.children.map(c => c.label), ["Ground floor"], "one floor");
  assert.deepEqual(wing.children[0].children.map(c => c.label), ["End wall", "Left side", "Right side"]);
  assert.deepEqual(wing.children[0].children[0].children.map(c => c.label), ["Window 1"]);
});

test("tree: a half storey is a floor with the gable walls; what can't be built is marked; what is on no wall is listed apart", () => {
  const t = buildingTree(sanitize({floors: 1, halfStorey: true, ridge: "width", windows: []}));
  assert.deepEqual(t.children.map(c => [c.label, c.children.map(w => w.wall)]), [["Ground floor", ["front", "back", "left", "right"]], ["Half storey", ["left", "right"]]]);
  const p = sanitize({width: 12, floors: 1, wings: [{id: 1, wall: "back", pos: 0.3, width: 4}, {id: 2, wall: "back", pos: 0.45, width: 4}],
    windows: [win("front", 2, 0.5), win("w2End", 0, 0.5), win("back", 0, 0.32)]});
  const t2 = buildingTree(p), off = find(t2, n => n.type === "wing" && n.id === 2);
  assert.ok(off.off && /too close/.test(off.warn) && off.children.length === 0);
  assert.deepEqual(t2.lost.map(n => n.id).sort(), [1, 2], "the window on floor 3 and the one on the extension not built");
  assert.match(find(t2, n => n.id === 3 && n.type === "window").warn, /extension 1 stands against the wall/);
});

test("add a window or a door: where there is the most room, the size of the last one, none of the others pushed off", () => {
  const p = house(), r = addOpening(p, "front", 0, "window");
  assert.ok(r.windows, r.error);
  const q = sanitize({...p, windows: r.windows}), {openings, problems} = layoutOpenings(q);
  assert.equal(openings.length, layoutOpenings(p).openings.length + 1);
  assert.deepEqual(problems, {});
  const added = openings.find(o => o.id === r.id);
  assert.ok(added.s0 > 12 * 0.5, "on the side of the door with room, not beside the window at 0.2");
  assert.equal(addOpening(p, "front", 1, "door").error, "A door goes on the ground floor.");
  assert.ok(addOpening(p, "front", 2, "window").error, "no floor 3");
  // a wall full up
  let s = sanitize({width: 4, depth: 6, floors: 1, windows: []}), n = 0;
  for (let r2; !(r2 = addOpening(s, "front", 0, "window")).error; n++) s = sanitize({...s, windows: r2.windows});
  assert.ok(n >= 2 && n <= 3, `${n} windows on a 4 m wall`);
  assert.match(addOpening(s, "front", 0, "window").error, /no room/);
});

test("duplicate a window: a copy with its own id beside it; remove it again", () => {
  const p = house(), r = duplicateOpening(p, 2);
  assert.ok(r.windows, r.error);
  const copy = r.windows.find(q => q.id === r.id), orig = p.windows.find(q => q.id === 2);
  assert.notEqual(r.id, 2);
  for (const k of ["type", "wall", "floor", "w", "h", "sill", "style"]) assert.equal(copy[k], orig[k], k);
  assert.ok(Math.abs(copy.pos - orig.pos) < 0.25, "near the original");
  assert.deepEqual(layoutOpenings(sanitize({...p, windows: r.windows})).problems, {});
  assert.deepEqual(removeOpening(sanitize({...p, windows: r.windows}), r.id).windows, p.windows);
});

test("change a window's wall: it goes to a floor that wall has; a door stays on the ground floor", () => {
  const p = house(), r = changeOpening(p, 3, {wall: "w1End"});
  assert.equal(r.windows.find(q => q.id === 3).floor, 0, "the one-floor extension has only a ground floor");
  assert.equal(changeOpening(p, 1, {wall: "back", floor: 1}).windows.find(q => q.id === 1).floor, 0);
});

test("add an extension: built where it takes no window off, with windows of its own; remove it and its windows go too", () => {
  const p = house(), r = addWing(p, "front");
  assert.ok(r.wings, r.error);
  const q = sanitize({...p, ...r});
  assert.ok(wingsOf(q).wings.some(w => w.id === r.id && w.wall === "front"));
  assert.deepEqual(layoutOpenings(q).problems, {}, "nothing left out");
  assert.ok(q.windows.some(w => w.wall === `w${r.id}End`), "a window on its end");
  const gone = sanitize({...q, ...removeWing(q, r.id)});
  assert.ok(!gone.wings.some(w => w.id === r.id) && !gone.windows.some(w => w.wall.startsWith(`w${r.id}`)));
  assert.deepEqual(gone.windows, p.windows);
  const full = sanitize({width: 20, wings: [1, 2, 3, 4].map(i => ({id: i, wall: "back", pos: i / 5, width: 2.5}))});
  assert.match(addWing(full, "front").error, /at most 4/);
});

test("duplicate an extension: a copy with its windows on its own walls, and the ids the extensions keep", () => {
  const p = house({windows: [win("w1End", 0, 0.5)]}), r = duplicateWing(p, 1);
  assert.ok(r.wings, r.error);
  const q = sanitize({...p, ...r});
  assert.deepEqual(q.wings.map(w => w.id), [1, r.id]);
  assert.ok(q.windows.some(w => w.wall === `w${r.id}End`) && q.windows.some(w => w.wall === "w1End"));
  assert.equal(wingsOf(q).wings.length, 2);
  // the first one taken away: the copy keeps its id and its windows
  const left = sanitize({...q, ...removeWing(q, 1)});
  assert.deepEqual(left.wings.map(w => w.id), [r.id]);
  assert.ok(left.windows.some(w => w.wall === `w${r.id}End`));
});

test("the preview knows which insert is which window, and where each extension is", async () => {
  const { loadManifold, placedInserts } = await import("../src/core/index.mjs");
  const { wingBoxes } = await import("../src/core/tree.mjs");
  const M = await loadManifold(), p = house(), inserts = placedInserts(M, p);
  assert.deepEqual(inserts.map(q => q.id).sort(), layoutOpenings(p).openings.map(q => q.id).sort());
  for (const q of inserts) q.solid.delete();
  const [b] = wingBoxes(p, 87), k = 1000 / 87;
  assert.equal(b.key, "wing:1");
  assert.ok(b.min[1] >= 4 * k - 1e-9 && b.max[1] <= (4 + 3) * k + 1e-9, "behind the back wall, as deep as the extension");
  assert.ok(b.max[2] > 0);
});
