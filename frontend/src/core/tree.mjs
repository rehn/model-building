// The house as a tree for the editor's left panel, as building-creator-fs25's buildingTree: the house, its floors, on
// each floor its walls, and on each wall its windows, doors and extensions; an extension has its own floors and walls.
// And what the tree does: add, duplicate and remove a window, a door or an extension. Pure, no geometry library.
import { wingsOf, MAX_WINGS, WING_DEFAULT } from "./wings.mjs";
import { layoutOpenings, wallFloors, wallFrames, wingOfWall, openingName, WALLS, WINDOW_DEFAULT, DOOR_DEFAULT } from "./openings.mjs";

const WALL_NAMES = {front: "Front wall", back: "Back wall", left: "Left wall", right: "Right wall", End: "End wall", Left: "Left side", Right: "Right side"};
/** What a wall is called in the tree: Front wall, or End wall, Left side, Right side of an extension. */
export const wallName = wall => WALL_NAMES[wall] || WALL_NAMES[wall.replace(/^w\d+/, "")] || wall;

/** What a floor is called: Ground floor, Floor 2 ..., Half storey (the one under the roof, a wall without a height). */
const floorName = fl => (fl.h === null ? "Half storey" : fl.floor === 0 ? "Ground floor" : `Floor ${fl.floor + 1}`);

const cm = x => Math.round(x * 100);

/**
 * The tree: {key, type: "house", label, children: floors}; a floor {key, type: "floor", label, children: walls}; a
 * wall {key, type: "wall", wall, floor, label, children}; a window or door {key, type, id, label, hint, warn}; an
 * extension {key, type: "wing", id, label, hint, warn, off (not built), children: its floors}. `lost` lists the windows
 * and doors that are on no wall of the tree (a floor the wall hasn't got, an extension not built).
 */
export function buildingTree(p) {
  const {wings, problems: wingProblems} = wingsOf(p), {openings, problems} = layoutOpenings(p), frames = wallFrames(p);
  const placed = new Map(openings.map(q => [q.id, q]));
  const shown = new Set();
  const openingNode = q => {
    shown.add(q.id);
    const at = placed.get(q.id), size = at ? `${cm(at.s1 - at.s0)} × ${cm(at.z1 - at.z0)}` : `${cm(q.w)} × ${cm(q.h)}`;
    return {key: `opening:${q.id}`, type: q.type, id: q.id, label: openingName(q), hint: size, warn: problems[q.id]};
  };
  // where along its wall a thing is, to list them left to right as seen from outside
  const along = (wall, x) => (x.type === "wing" ? x.at : x.pos * (frames[wall] ? frames[wall].L : 1));
  const wallNode = (wall, fl, standing) => {
    const items = p.windows.filter(q => q.wall === wall && q.floor === fl.floor).map(q => ({at: along(wall, q), node: openingNode(q)}));
    for (const w of standing) items.push({at: w.at, node: w.node});
    items.sort((a, b) => a.at - b.at);
    return {key: `wall:${wall}:${fl.floor}`, type: "wall", wall, floor: fl.floor, label: wallName(wall), children: items.map(i => i.node)};
  };
  const floorsOfWalls = (walls, prefix) => {
    const levels = new Map();
    for (const wall of walls) for (const fl of wallFloors(p, wall, wings)) {
      if (!levels.has(fl.floor)) levels.set(fl.floor, {fl, walls: []});
      levels.get(fl.floor).walls.push(wall);
    }
    return [...levels.values()].sort((a, b) => a.fl.floor - b.fl.floor).map(({fl, walls: ws}) => ({key: `${prefix}floor:${fl.floor}`, type: "floor", floor: fl.floor, label: floorName(fl),
      children: ws.map(wall => wallNode(wall, fl, fl.floor === 0 ? wingNodes.filter(w => w.wall === wall) : []))}));
  };
  // the extensions, on the ground floor of the wall they stand on
  const wingNodes = p.wings.map(w => {
    const built = wings.find(x => x.id === w.id), walls = ["End", "Left", "Right"].map(s => `w${w.id}${s}`);
    const node = {key: `wing:${w.id}`, type: "wing", id: w.id, label: `Extension ${w.id}`, hint: `${(built ? built.ww : w.width).toFixed(1)} × ${w.depth.toFixed(1)} m`,
      warn: wingProblems[w.id], off: !built, children: []};
    return {wall: w.wall, at: built ? built.sc : w.pos * frames[w.wall].L, node, walls};
  });
  for (const w of wingNodes) if (!w.node.off) w.node.children = floorsOfWalls(w.walls, `w${w.node.id}:`);
  const tree = {key: "house", type: "house", label: "House", children: floorsOfWalls(WALLS, "")};
  tree.lost = p.windows.filter(q => !shown.has(q.id)).map(q => ({...openingNode(q), warn: problems[q.id] || `${openingName(q)} is on no wall of the house.`}));
  return tree;
}

const nextId = list => Math.max(0, ...list.map(x => x.id)) + 1;

/** The ids of the windows and doors the layout puts on the house. */
const placedIds = p => new Set(layoutOpenings(p).openings.map(q => q.id));

/**
 * The windows list with `q` put on its wall where it fits: as near `near` (0 to 1 along the wall) as it can, or, with
 * no `near`, where it has the most room. None of the others is pushed off. null if there is no room for it.
 */
function placed(p, q, near) {
  const before = placedIds(p), others = p.windows.filter(x => x.id !== q.id), L = (wallFrames(p)[q.wall] || {}).L;
  if (!L) return null;
  let best = null;
  for (let i = 0; i <= 100; i++) {
    const pos = i / 100, windows = [...others, {...q, pos}], {openings} = layoutOpenings({...p, windows});
    const me = openings.find(x => x.id === q.id);
    if (!me || [...before].some(id => id !== q.id && !openings.some(x => x.id === id))) continue;
    // the room it has: to the nearest opening beside it on that wall, or to the corner
    const beside = openings.filter(x => x !== me && x.wall === me.wall && x.z0 < me.z1 && me.z0 < x.z1);
    const room = Math.min(me.s0, L - me.s1, ...beside.map(x => Math.max(x.s0 - me.s1, me.s0 - x.s1)));
    const score = near === undefined ? room - Math.abs(pos - 0.5) * 1e-3 : -Math.abs(pos - near);
    if (!best || score > best.score) best = {score, windows};
  }
  return best && best.windows;
}

/** {windows, id} with a new window or door on `wall` (on its floor `floor`), the size of the last one of its kind; or {error}. */
export function addOpening(p, wall, floor, type) {
  if (type === "door" && floor !== 0) return {error: "A door goes on the ground floor."};
  if (!wallFloors(p, wall).some(fl => fl.floor === floor)) return {error: `${wallName(wall)} has no such floor.`};
  const last = [...p.windows].reverse().find(q => q.type === type), d = type === "door" ? {...DOOR_DEFAULT, sill: 0, style: "plain"} : WINDOW_DEFAULT;
  const id = nextId(p.windows), q = {id, type, wall, floor, pos: 0.5, w: last ? last.w : d.w, h: last ? last.h : d.h, sill: last ? last.sill : d.sill, style: last ? last.style : d.style};
  const windows = placed(p, q);
  return windows ? {windows, id} : {error: `There is no room for another ${type} there.`};
}

/** {windows, id} with a copy of the window or door `id` beside it on its wall, or {error}. */
export function duplicateOpening(p, id) {
  const q = p.windows.find(x => x.id === id);
  if (!q) return {error: "There is no such window or door."};
  const copy = {...q, id: nextId(p.windows)}, windows = placed(p, copy, q.pos);
  return windows ? {windows, id: copy.id} : {error: `There is no room for another ${q.type} on that wall.`};
}

export const removeOpening = (p, id) => ({windows: p.windows.filter(q => q.id !== id)});

/**
 * The window or door `id` changed by `patch`. Put on another wall, it keeps its place along it and goes to the
 * nearest floor that wall has (a door to the ground floor).
 */
export function changeOpening(p, id, patch) {
  return {windows: p.windows.map(q => {
    if (q.id !== id) return q;
    const next = {...q, ...patch}, floors = wallFloors(p, next.wall).map(fl => fl.floor);
    if (next.type === "door") next.floor = 0;
    else if (floors.length && !floors.includes(next.floor)) next.floor = Math.min(Math.max(...floors), Math.max(Math.min(...floors), next.floor));
    return next;
  })};
}

/**
 * The wings and windows with the wing `w` (its id new) on its wall, where it is built as asked and takes the fewest
 * windows and doors off the house; with a window on its end and on each side on each floor where they fit. null when
 * there is nowhere.
 */
function placeWing(p, w, prefer, windowsOf = () => []) {
  const before = placedIds(p), standing = wingsOf(p).wings.map(x => x.id);
  let best = null;
  for (const pos of [prefer, 0.5, 0.25, 0.75, 0.15, 0.85, 0.35, 0.65, 0.05, 0.95].filter(x => x !== undefined)) {
    const wings = [...p.wings, {...w, pos}], {wings: built, problems} = wingsOf({...p, wings});
    // the others must all still be built
    if (!built.some(x => x.id === w.id) || standing.some(id => !built.some(x => x.id === id))) continue;
    const q = {...p, wings}, lost = [...before].filter(id => !placedIds(q).has(id)).length, cost = lost * 10 + (problems[w.id] ? 1 : 0);
    if (!best || cost < best.cost) best = {cost, wings};
    if (cost === 0) break;
  }
  if (!best) return null;
  let q = {...p, wings: best.wings};
  for (const x of windowsOf(q)) {
    const windows = placed(q, {...x, id: nextId(q.windows)}, x.pos);
    if (windows) q = {...q, windows};
  }
  return {wings: q.wings, windows: q.windows, id: w.id};
}

/** {wings, windows, id} with a new extension on the house's wall `wall`, or {error}. */
export function addWing(p, wall) {
  if (p.wings.length >= MAX_WINGS) return {error: `A house has at most ${MAX_WINGS} extensions.`};
  const id = nextId(p.wings), last = [...p.windows].reverse().find(q => q.type === "window") || WINDOW_DEFAULT;
  const windowsOf = q => {
    const out = [], built = wingsOf(q).wings.find(x => x.id === id);
    if (built) for (let f = 0; f < built.hs.length; f++) for (const side of ["End", "Left", "Right"])
      out.push({type: "window", wall: `w${id}${side}`, floor: f, pos: 0.5, w: last.w, h: last.h, sill: last.sill, style: last.style});
    return out;
  };
  return placeWing(p, {...WING_DEFAULT, id, wall}, undefined, windowsOf) || {error: `There is no room for an extension on the ${wall} wall.`};
}

/** {wings, windows, id} with a copy of the extension `id` and its windows: on the same wall if there is room, else on another. */
export function duplicateWing(p, id) {
  const w = p.wings.find(x => x.id === id);
  if (!w) return {error: "There is no such extension."};
  if (p.wings.length >= MAX_WINGS) return {error: `A house has at most ${MAX_WINGS} extensions.`};
  const nid = nextId(p.wings), key = wall => wall.replace(`w${id}`, `w${nid}`);
  const windowsOf = () => p.windows.filter(q => wingOfWall(q.wall) === id).map(q => ({...q, wall: key(q.wall)}));
  for (const wall of [w.wall, ...WALLS.filter(x => x !== w.wall)]) {
    const r = placeWing(p, {...w, id: nid, wall}, wall === w.wall ? 1 - w.pos : undefined, windowsOf);
    if (r && !wingsOf({...p, wings: r.wings}).problems[nid]) return r;
  }
  return {error: "There is no room for another extension like it."};
}

/** The extension `id` taken away, and the windows and doors on its walls with it. */
export const removeWing = (p, id) => ({wings: p.wings.filter(w => w.id !== id), windows: p.windows.filter(q => wingOfWall(q.wall) !== id)});

/** Every wall a window can go on, with what it is called: [[wall, name]]. */
export function wallChoices(p) {
  const out = WALLS.map(w => [w, wallName(w)]);
  for (const w of wingsOf(p).wings) for (const s of ["End", "Left", "Right"]) out.push([`w${w.id}${s}`, `Extension ${w.id}: ${wallName(s).toLowerCase()}`]);
  return out;
}

/** The floors of a wall, [[floor, name]], for choosing one. */
export const floorChoices = (p, wall) => wallFloors(p, wall).map(fl => [fl.floor, floorName(fl)]);

/**
 * Boxes round the extensions in the preview, in print mm at 1:scale ([{key, min, max}]): to click one there, and to
 * show the one chosen. From the ground to the top of its roof, over its walls.
 */
export function wingBoxes(p, scale) {
  const k = 1000 / scale;
  return wingsOf(p).wings.map(w => ({key: `wing:${w.id}`, min: [w.rect[0] * k, w.rect[1] * k, 0], max: [w.rect[2] * k, w.rect[3] * k, (w.ridge + 0.3) * k]}));
}
