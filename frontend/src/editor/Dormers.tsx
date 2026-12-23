"use client";
// The dormers, as building-creator-fs25's Dormers section: add one of each type, choose one to change or remove it.
// The core cleans and lays them out (src/core/dormers.mjs).
import { useState } from "react";
import { DTYPES, DORMER_NAMES, DORM_DEF, DORMER_RANGES, dormersOf, slopeWall } from "@/core/dormers.mjs";
import { Range } from "@/editor/Structure";

type Settings = Record<string, unknown>;
type Dormer = { id: number; type: string; side: number; pos: number; w: number; wallH: number; setback: number; n: number; ww: number; wh: number };

const SLOPE_NAMES: Record<string, string> = { front: "Front", back: "Back", left: "Left", right: "Right" };

export function Dormers({ p, set }: { p: Settings; set: (list: Dormer[]) => void }) {
  const list = p.dormers as Dormer[], [chosen, setChosen] = useState(0);
  if (p.roofType === "flat") return <p className="hint">Dormers need a gable or hip roof.</p>;
  const d = list.find(x => x.id === chosen), problems = dormersOf(p).problems as Record<number, string>, R = DORMER_RANGES;
  const add = (type: string) => {
    // (as building-creator-fs25: on the front slope, beside those already there)
    const taken = list.filter(x => x.side === 1).length, id = list.length + 1;
    set([...list, { id, type, side: 1, pos: taken ? Math.min(0.85, 0.25 + taken * 0.5) : 0.5, ...DORM_DEF[type as keyof typeof DORM_DEF] }]);
    setChosen(id);
  };
  const change = (k: keyof Dormer, v: unknown) => set(list.map(x => (x.id === chosen ? { ...x, [k]: v } : x)));
  // (they are numbered in order, so the one after a removed one takes its number)
  const remove = () => { set(list.filter(x => x.id !== chosen)); setChosen(0); };
  return (
    <>
      <p className="hint">{p.halfStorey ? "Dormers sit on the long roof slopes." : "Dormers work best with the 1½-plan option under Floors."}</p>
      <div className="tactions">
        {(DTYPES as string[]).map(t => <button key={t} type="button" onClick={() => add(t)}>Add {(DORMER_NAMES as Record<string, string>)[t].toLowerCase()}</button>)}
      </div>
      {list.length > 0 && (
        <label className="field"><span>Change a dormer</span>
          <select value={chosen} onChange={e => setChosen(Number(e.target.value))}>
            <option value={0}>Choose a dormer</option>
            {list.map(x => <option key={x.id} value={x.id}>{`${x.id}. ${(DORMER_NAMES as Record<string, string>)[x.type]}, ${SLOPE_NAMES[slopeWall(p, x.side)].toLowerCase()}${problems[x.id] ? " ⚠" : ""}`}</option>)}
          </select>
        </label>
      )}
      {d && (
        <div className="tdetail">
          {problems[d.id] && <p className="warn">{problems[d.id]}</p>}
          <div className="field"><span>Type</span>
            <div className="seg" role="group" aria-label="Type">
              {(DTYPES as string[]).map(t => <button key={t} type="button" aria-pressed={d.type === t} onClick={() => change("type", t)}>{(DORMER_NAMES as Record<string, string>)[t]}</button>)}
            </div>
          </div>
          <div className="field"><span>Roof slope</span>
            <div className="seg" role="group" aria-label="Roof slope">
              {[1, -1].map(s => <button key={s} type="button" aria-pressed={d.side === s} onClick={() => change("side", s)}>{SLOPE_NAMES[slopeWall(p, s)]}</button>)}
            </div>
          </div>
          <Range label="Place along the roof" value={d.pos} min={R.pos[0]} max={R.pos[1]} step={0.01} unit="" set={v => change("pos", v)} />
          <Range label="Width" value={d.w} min={R.w[0]} max={R.w[1]} step={0.1} unit=" m" set={v => change("w", v)} />
          <Range label="Wall height above the attic floor" value={d.wallH} min={R.wallH[0]} max={R.wallH[1]} step={0.05} unit=" m" set={v => change("wallH", v)} />
          {d.type !== "frontespis" && <Range label="Set back from the eave wall" value={d.setback} min={R.setback[0]} max={R.setback[1]} step={0.05} unit=" m" set={v => change("setback", v)} />}
          <Range label="Windows" value={d.n} min={R.n[0]} max={R.n[1]} step={1} unit="" set={v => change("n", v)} />
          <Range label="Window width" value={d.ww} min={R.ww[0]} max={R.ww[1]} step={0.05} unit=" m" set={v => change("ww", v)} />
          <Range label="Window height" value={d.wh} min={R.wh[0]} max={R.wh[1]} step={0.05} unit=" m" set={v => change("wh", v)} />
          <div className="tactions">
            <button type="button" className="danger" onClick={remove}>Remove</button>
          </div>
        </div>
      )}
    </>
  );
}
