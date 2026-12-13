"use client";
// The editor's list of extensions (wings): add one, change it, take it away. The core cleans and lays them out
// (src/core/wings.mjs); what it leaves out or narrows is said among the warnings.
import { MAX_WINGS, WING_DEFAULT } from "@/core/wings.mjs";

type Wing = typeof WING_DEFAULT & { id?: number };

const WALLS: [string, string][] = [["front", "Front"], ["back", "Back"], ["left", "Left"], ["right", "Right"]];

function Range({ label, value, min, max, step, unit, zero, set }: { label: string; value: number; min: number; max: number; step: number; unit: string; zero?: string; set: (v: number) => void }) {
  return (
    <label className="field"><span>{label}</span>
      <output>{zero && value === 0 ? zero : value.toFixed(step < 1 ? (step < 0.1 ? 2 : 1) : 0) + unit}</output>
      <input type="range" min={min} max={max} step={step} value={value} onChange={e => set(Number(e.target.value))} />
    </label>
  );
}

export function Wings({ wings, set }: { wings: Wing[]; set: (w: Wing[]) => void }) {
  const change = (i: number, k: keyof Wing, v: unknown) => set(wings.map((w, j) => (j === i ? { ...w, [k]: v } : w)));
  return (
    <section>
      <h3>Extensions</h3>
      {wings.map((w, i) => (
        <div key={i} className="wing">
          <div className="field"><span>Extension {i + 1}</span><button type="button" className="danger" onClick={() => set(wings.filter((_, j) => j !== i))}>Remove</button></div>
          <div className="field"><span>Wall</span>
            <div className="seg" role="group" aria-label={`Wall of extension ${i + 1}`}>
              {WALLS.map(([v, name]) => <button key={v} type="button" aria-pressed={w.wall === v} onClick={() => change(i, "wall", v)}>{name}</button>)}
            </div>
          </div>
          <Range label="Place along the wall" value={w.pos} min={0} max={1} step={0.01} unit="" set={v => change(i, "pos", v)} />
          <Range label="Width" value={w.width} min={2} max={20} step={0.1} unit=" m" set={v => change(i, "width", v)} />
          <Range label="Depth (out from the wall)" value={w.depth} min={2} max={20} step={0.1} unit=" m" set={v => change(i, "depth", v)} />
          <Range label="Floors" value={w.floors} min={0} max={3} step={1} unit="" zero="as the house" set={v => change(i, "floors", v)} />
          <Range label="Roof pitch" value={w.pitch} min={0} max={60} step={1} unit="°" zero="as the house" set={v => change(i, "pitch", v === 0 || v >= 5 ? v : 5)} />
          <Range label="Windows on its end, per floor" value={w.winEnd} min={0} max={8} step={1} unit="" set={v => change(i, "winEnd", v)} />
          <Range label="Windows on each side, per floor" value={w.winSide} min={0} max={8} step={1} unit="" set={v => change(i, "winSide", v)} />
        </div>
      ))}
      {wings.length < MAX_WINGS && <button type="button" onClick={() => set([...wings, { ...WING_DEFAULT }])}>Add an extension</button>}
      <p className="hint">On the house&rsquo;s walls, up to {MAX_WINGS}: L, T, U and Z shaped houses. Its roof meets the house&rsquo;s in a valley, or runs under the eaves when it is lower.</p>
    </section>
  );
}
