"use client";
// The house as a tree in the left panel, as building-creator-fs25's: choose a window, door or extension to change it
// below the tree, or a wall to add one. The core builds the tree and does the adding (src/core/tree.mjs).
import { useEffect, useMemo, useRef, useState } from "react";
import { WING_DEFAULT } from "@/core/wings.mjs";
import { OPENING_RANGES, STYLES } from "@/core/openings.mjs";
import { buildingTree, addOpening, duplicateOpening, removeOpening, changeOpening, addWing, duplicateWing, removeWing, wallChoices, floorChoices, wallName } from "@/core/tree.mjs";
import { wallFrames } from "@/core/openings.mjs";
import { claddingOf } from "@/core/cladding.mjs";
import { CLADDING_OPTIONS, ROOFING_OPTIONS } from "@/editor/fields";

type Settings = Record<string, unknown>;
type Opening = { id: number; type: "window" | "door"; wall: string; floor: number; pos: number; w: number; h: number; sill: number; style: string };
type Wing = typeof WING_DEFAULT & { id: number };
type Node = { key: string; type: string; label: string; id?: number; wall?: string; floor?: number; hint?: string; warn?: string; off?: boolean; children?: Node[] };
type Result = { error?: string; id?: number; windows?: Opening[]; wings?: Wing[] };
type WallStyles = Record<string, { wallCladding?: string; lowerCladding?: string }>;
type Patch = { windows?: Opening[]; wings?: Wing[]; wallStyles?: WallStyles };

/** A choice of cladding where "" is to take it from the house (or the extension). */
function CladdingSelect({ label, value, inherit, set }: { label: string; value: string; inherit: string; set: (v: string) => void }) {
  return (
    <label className="field"><span>{label}</span>
      <select value={value} onChange={e => set(e.target.value)}>
        <option value="">{inherit}</option>
        {CLADDING_OPTIONS.map(([v, name]) => <option key={v} value={v}>{name}</option>)}
      </select>
    </label>
  );
}

const SIDES: [string, string][] = [["front", "Front"], ["back", "Back"], ["left", "Left"], ["right", "Right"]];
const STYLE_NAMES: Record<string, string> = { single: "One", two: "Two", six: "Six" };

export function Range({ label, value, min, max, step, unit, zero, shown, set }: { label: string; value: number; min: number; max: number; step: number; unit: string; zero?: string; shown?: string; set: (v: number) => void }) {
  return (
    <label className="field"><span>{label}</span>
      <output>{zero && value === 0 ? zero : shown ?? value.toFixed(step < 1 ? (step < 0.1 ? 2 : 1) : 0) + unit}</output>
      <input type="range" min={min} max={max} step={step} value={value} onChange={e => set(Number(e.target.value))} />
    </label>
  );
}

function Row({ n, depth, chosen, choose, folded, fold }: { n: Node; depth: number; chosen: string; choose: (k: string) => void; folded: Set<string>; fold: (k: string) => void }) {
  const kids = n.children ?? [], shut = folded.has(n.key);
  return (
    <>
      <li className={`tnode t-${n.type}${n.off ? " t-off" : ""}`} style={{ ["--d" as string]: depth }}>
        {kids.length ? <button type="button" className="caret" aria-label={shut ? "Unfold" : "Fold"} aria-expanded={!shut} onClick={() => fold(n.key)}>{shut ? "▸" : "▾"}</button> : <span className="caret" aria-hidden="true" />}
        <button type="button" className="tbtn" aria-pressed={chosen === n.key} onClick={() => choose(n.key)}>{n.label}{n.hint && <small> {n.hint}</small>}</button>
        {n.warn && <span className="twarn" role="img" tabIndex={0} title={n.warn} aria-label={n.warn}>⚠</span>}
      </li>
      {!shut && kids.map(c => <Row key={c.key} n={c} depth={depth + 1} chosen={chosen} choose={choose} folded={folded} fold={fold} />)}
    </>
  );
}

/** The keys of the rows above the one with `key`, or null when it isn't in the tree. */
function pathTo(n: Node, key: string): string[] | null {
  if (n.key === key) return [];
  for (const c of n.children ?? []) { const r = pathTo(c, key); if (r) return [n.key, ...r]; }
  return null;
}

function find(n: Node, key: string): Node | null {
  if (n.key === key) return n;
  for (const c of n.children ?? []) { const r = find(c, key); if (r) return r; }
  return null;
}

/**
 * The tree and, under it, what the chosen row lets you do. `patch` changes the house's windows and wings; `chosen` is
 * the key of the chosen row (the page's, as it can be chosen in the preview too).
 */
export function Structure({ p, patch, chosen, setChosen }: { p: Settings; patch: (c: Patch) => void; chosen: string; setChosen: (k: string) => void }) {
  const tree = useMemo(() => buildingTree(p) as Node & { lost: Node[] }, [p]);
  const [folded, setFolded] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const list = useRef<HTMLUListElement>(null);
  // the chosen row in sight: the rows above it unfolded, scrolled to (when it was clicked in the preview)
  useEffect(() => {
    const up = pathTo(tree, chosen) ?? [];
    setFolded(s => (up.some(k => s.has(k)) ? new Set([...s].filter(k => !up.includes(k))) : s));
    setError("");
  }, [chosen, tree]);
  useEffect(() => { list.current?.querySelector("[aria-pressed=true]")?.scrollIntoView({ block: "nearest" }); }, [chosen, folded]);
  const fold = (k: string) => setFolded(s => { const t = new Set(s); if (t.has(k)) t.delete(k); else t.add(k); return t; });
  const choose = (k: string) => setChosen(k);
  const node = find(tree, chosen) ?? tree.lost.find(n => n.key === chosen) ?? null;
  const windows = p.windows as Opening[], wings = p.wings as Wing[];

  // a result of the core's: the change made and its new thing chosen, or what was wrong said
  const apply = (r: Result, key?: (id: number) => string) => {
    if (r.error) { setError(r.error); return; }
    setError("");
    patch({ ...(r.windows ? { windows: r.windows } : {}), ...(r.wings ? { wings: r.wings } : {}) });
    if (key && r.id !== undefined) setChosen(key(r.id));
  };
  const opening = (id: number) => `opening:${id}`, wing = (id: number) => `wing:${id}`;

  let detail = null;
  if (node && (node.type === "window" || node.type === "door")) {
    const q = windows.find(x => x.id === node.id)!, r = OPENING_RANGES[q.type], L = (wallFrames(p) as Record<string, { L: number }>)[q.wall]?.L ?? 0;
    const change = (c: Partial<Opening>) => apply(changeOpening(p, q.id, c) as Result);
    detail = (
      <div className="tdetail">
        {node.warn && <p className="warn">{node.warn}</p>}
        <label className="field"><span>Wall</span>
          <select value={q.wall} onChange={e => change({ wall: e.target.value })}>
            {(wallChoices(p) as [string, string][]).map(([v, name]) => <option key={v} value={v}>{name}</option>)}
          </select>
        </label>
        {q.type === "window" && (
          <label className="field"><span>Floor</span>
            <select value={q.floor} onChange={e => change({ floor: Number(e.target.value) })}>
              {(floorChoices(p, q.wall) as [number, string][]).map(([v, name]) => <option key={v} value={v}>{name}</option>)}
            </select>
          </label>
        )}
        <Range label="Place along the wall" value={q.pos} min={0} max={1} step={0.01} unit="" shown={L ? `${(q.pos * L).toFixed(2)} m from the left` : undefined} set={v => change({ pos: v })} />
        <Range label="Width" value={q.w} min={r.w[0]} max={r.w[1]} step={0.05} unit=" m" set={v => change({ w: v })} />
        <Range label="Height" value={q.h} min={r.h[0]} max={r.h[1]} step={0.05} unit=" m" set={v => change({ h: v })} />
        {q.type === "window" && <>
          <Range label="Sill height above the floor" value={q.sill} min={OPENING_RANGES.window.sill[0]} max={OPENING_RANGES.window.sill[1]} step={0.05} unit=" m" set={v => change({ sill: v })} />
          <div className="field"><span>Panes</span>
            <div className="seg" role="group" aria-label="Panes">
              {STYLES.map(s => <button key={s} type="button" aria-pressed={q.style === s} onClick={() => change({ style: s })}>{STYLE_NAMES[s]}</button>)}
            </div>
          </div>
        </>}
        <div className="tactions">
          <button type="button" onClick={() => apply(duplicateOpening(p, q.id) as Result, opening)}>Duplicate</button>
          <button type="button" className="danger" onClick={() => { apply(removeOpening(p, q.id) as Result); setChosen(`wall:${q.wall}:${q.floor}`); }}>Remove</button>
        </div>
      </div>
    );
  } else if (node && node.type === "wing") {
    const w = wings.find(x => x.id === node.id)!;
    const change = (k: keyof Wing, v: unknown) => patch({ wings: wings.map(x => (x.id === w.id ? { ...x, [k]: v } : x)) });
    detail = (
      <div className="tdetail">
        {node.warn && <p className="warn">{node.warn}</p>}
        <div className="field"><span>Wall</span>
          <div className="seg" role="group" aria-label="Wall">
            {SIDES.map(([v, name]) => <button key={v} type="button" aria-pressed={w.wall === v} onClick={() => change("wall", v)}>{name}</button>)}
          </div>
        </div>
        <Range label="Place along the wall" value={w.pos} min={0} max={1} step={0.01} unit="" set={v => change("pos", v)} />
        <Range label="Width" value={w.width} min={2} max={20} step={0.1} unit=" m" set={v => change("width", v)} />
        <Range label="Depth (out from the wall)" value={w.depth} min={2} max={20} step={0.1} unit=" m" set={v => change("depth", v)} />
        <Range label="Floors" value={w.floors} min={0} max={3} step={1} unit="" zero="as the house" set={v => change("floors", v)} />
        <Range label="Roof pitch" value={w.pitch} min={0} max={60} step={1} unit="°" zero="as the house" set={v => change("pitch", v === 0 || v >= 5 ? v : 5)} />
        <CladdingSelect label="Cladding (the upper part when split)" value={w.wallCladding} inherit="As the house" set={v => change("wallCladding", v)} />
        <label className="field"><span>Two claddings</span>
          <select value={w.wallSplit} onChange={e => change("wallSplit", e.target.value)}>
            <option value="">As the house</option><option value="one">No, one</option><option value="floor">Yes, split at the top of the ground floor</option><option value="height">Yes, split at a height</option>
          </select>
        </label>
        {(w.wallSplit || p.wallSplit) === "height" && <Range label="Split height above the ground" value={w.splitHeight} min={0} max={10} step={0.05} unit=" m" zero="as the house" set={v => change("splitHeight", v === 0 || v >= 0.5 ? v : 0.5)} />}
        {(w.wallSplit || p.wallSplit) !== "one" && <CladdingSelect label="Lower part's cladding" value={w.lowerCladding} inherit="As the house" set={v => change("lowerCladding", v)} />}
        <label className="field"><span>Roof covering</span>
          <select value={w.roofMaterial} onChange={e => change("roofMaterial", e.target.value)}>
            <option value="">As the house</option>
            {ROOFING_OPTIONS.map(([v, name]) => <option key={v} value={v}>{name}</option>)}
          </select>
        </label>
        <div className="tactions">
          <button type="button" onClick={() => apply(duplicateWing(p, w.id) as Result, wing)}>Duplicate</button>
          <button type="button" className="danger" onClick={() => { apply(removeWing(p, w.id) as Result); setChosen("house"); }}>Remove</button>
        </div>
      </div>
    );
  } else if (node && node.type === "wall") {
    const wall = node.wall!, floor = node.floor!, own = !/^w\d/.test(wall), styles = (p.wallStyles ?? {}) as WallStyles, mine = styles[wall] ?? {};
    const inherit = own ? "As the house" : "As the extension", c = claddingOf(p, wall) as { split: string };
    const style = (k: "wallCladding" | "lowerCladding", v: string) => {
      const next = { ...mine, [k]: v || undefined }, rest = { ...styles };
      if (next.wallCladding || next.lowerCladding) rest[wall] = next; else delete rest[wall];
      patch({ wallStyles: rest });
    };
    detail = (
      <div className="tdetail">
        <p className="hint">The cladding is the whole wall&rsquo;s, on every floor.</p>
        <CladdingSelect label="This wall's cladding (the upper part when split)" value={mine.wallCladding ?? ""} inherit={inherit} set={v => style("wallCladding", v)} />
        {c.split !== "one" && <CladdingSelect label="This wall's lower part" value={mine.lowerCladding ?? ""} inherit={inherit} set={v => style("lowerCladding", v)} />}
        <div className="tactions">
          <button type="button" onClick={() => apply(addOpening(p, wall, floor, "window") as Result, opening)}>Add a window</button>
          {floor === 0 && <button type="button" onClick={() => apply(addOpening(p, wall, floor, "door") as Result, opening)}>Add a door</button>}
          {own && floor === 0 && <button type="button" onClick={() => apply(addWing(p, wall) as Result, wing)}>Add an extension</button>}
        </div>
      </div>
    );
  } else {
    detail = <p className="hint">Choose a wall to add a window, a door or an extension to it; choose one of those to change, duplicate or remove it.</p>;
  }

  return (
    <section>
      <h3>Structure</h3>
      <ul className="tree" aria-label="The house" ref={list}>
        <Row n={tree} depth={0} chosen={chosen} choose={choose} folded={folded} fold={fold} />
        {tree.lost.length > 0 && <>
          <li className="tnode t-lost" style={{ ["--d" as string]: 0 }}><span className="caret" aria-hidden="true" /><span className="tlabel">Not on the house</span></li>
          {tree.lost.map(n => <Row key={n.key} n={n} depth={1} chosen={chosen} choose={choose} folded={folded} fold={fold} />)}
        </>}
      </ul>
      {node && node.type !== "house" && <h4 className="tchosen">{node.type === "wall" ? `${wallName(node.wall!)}, ${node.key.startsWith("wall:w") ? `extension ${node.wall!.match(/^w(\d+)/)![1]}, ` : ""}${(floorChoices(p, node.wall!) as [number, string][]).find(([f]) => f === node.floor)?.[1].toLowerCase() ?? ""}` : node.label}</h4>}
      {error && <p className="warn" role="alert">{error}</p>}
      {detail}
    </section>
  );
}
