"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useUser } from "@/lib/useUser";
import { TopBar } from "@/components/TopBar";
import { BEDS, SCALES, printerOf, type Printer } from "@/lib/printer";

export default function SettingsPage() {
  const user = useUser();
  const [p, setP] = useState<Printer | null>(null);
  const [status, setStatus] = useState("");

  useEffect(() => {
    if (user) api.settings().then(s => setP(printerOf(s))).catch(e => setStatus(e.message));
  }, [user]);

  async function save(next: Printer) {
    setP(next);
    // (a size being typed is saved once it is a plate size)
    if (!next.bed.every(n => n >= 50 && n <= 1000)) { setStatus("Width and depth: 50 to 1000 mm"); return; }
    setStatus("Saving…");
    try {
      await api.saveSettings(next);
      setStatus("Saved");
    } catch (e) { setStatus(e instanceof Error ? e.message : "Could not save."); }
  }

  if (!user || !p) return user ? <TopBar user={user} /> : null;
  const preset = BEDS.find(b => b.bed[0] === p.bed[0] && b.bed[1] === p.bed[1]);
  return (
    <>
      <TopBar user={user} />
      <main className="page" style={{ maxWidth: 560 }}>
        <div className="page-head"><h2>Printer</h2><span className="hint">{status}</span></div>
        <p className="hint">The same for all your houses. Parts larger than the build plate are warned about when you export.</p>
        <label className="stack">Build plate
          <select value={preset ? preset.name : "custom"} onChange={e => {
            const b = BEDS.find(x => x.name === e.target.value);
            if (b) save({ ...p, bed: b.bed });
          }}>
            {BEDS.map(b => <option key={b.name}>{b.name}</option>)}
            <option value="custom">Other size</option>
          </select>
        </label>
        <div className="row" style={{ marginTop: 8 }}>
          <label className="stack">Width (mm)
            <input type="text" inputMode="numeric" value={p.bed[0]} onChange={e => save({ ...p, bed: [Number(e.target.value) || 0, p.bed[1]] })} />
          </label>
          <label className="stack">Depth (mm)
            <input type="text" inputMode="numeric" value={p.bed[1]} onChange={e => save({ ...p, bed: [p.bed[0], Number(e.target.value) || 0] })} />
          </label>
        </div>
        <label className="stack">Fit of windows and doors: room on each side (mm)
          <input type="text" inputMode="decimal" defaultValue={p.fit} onChange={e => { const v = Number(e.target.value); if (e.target.value !== "" && v >= 0 && v <= 1) save({ ...p, fit: v }); }} />
        </label>
        <p className="hint">The windows and the door are printed apart and pushed into their openings. Make it larger if they are too tight.</p>
        <label className="field check" style={{ marginTop: 14 }}>
          <input type="checkbox" checked={p.supports} onChange={e => save({ ...p, supports: e.target.checked })} />
          <span>Breakaway supports in the window and door holes of a hollow house</span>
        </label>
        <p className="hint">Thin ribs under the top of each hole, a layer short of it, so the top prints cleanly. Snap them out before the windows go in.</p>
        <label className="stack">Scale
          <select value={p.scale} onChange={e => save({ ...p, scale: Number(e.target.value) })}>
            {SCALES.map(s => <option key={s.scale} value={s.scale}>{s.name}</option>)}
          </select>
        </label>
      </main>
    </>
  );
}
