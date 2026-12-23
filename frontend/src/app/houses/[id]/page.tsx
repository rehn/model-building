"use client";
import { Fragment, use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import JSZip from "jszip";
import { api, ApiError, type House } from "@/lib/api";
import { useUser } from "@/lib/useUser";
import { printerOf, SCALES, type Printer } from "@/lib/printer";
import { SECTIONS, rangeOf, type Control } from "@/editor/fields";
import { Preview, type PreviewHandle, type PreviewMesh } from "@/editor/Preview";
import { Structure } from "@/editor/Structure";
import { Dormers } from "@/editor/Dormers";
import { sanitize } from "@/core/settings.mjs";
import { fitsBed, houseWarnings } from "@/core/house.mjs";
import { buildPreview, buildParts, buildStl } from "@/editor/builder";
import { wingBoxes } from "@/core/tree.mjs";

type Settings = Record<string, unknown>;
type View = "house" | "parts";
/** How long after the last change the house is saved (ms). */
const SAVE_AFTER = 1000;

const fmt = (n: number, step: number) => n.toFixed(step < 0.1 ? 2 : step < 1 ? 1 : 0);
const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") || "house";

function download(name: string, data: Blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(data);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

function Field({ c, p, set }: { c: Control; p: Settings; set: (k: string, v: unknown) => void }) {
  if (c.when && !c.when(p)) return null;
  if (c.kind === "check") {
    return <label className="field check"><input type="checkbox" checked={!!p[c.k]} onChange={e => set(c.k, e.target.checked)} /><span>{c.label}</span></label>;
  }
  if (c.kind === "choice") {
    return (
      <div className="field"><span>{c.label}</span>
        <div className="seg" role="group" aria-label={c.label}>
          {c.options.map(([v, name]) => <button key={v} type="button" aria-pressed={p[c.k] === v} onClick={() => set(c.k, v)}>{name}</button>)}
        </div>
      </div>
    );
  }
  if (c.kind === "select") {
    return (
      <label className="field"><span>{c.label}</span>
        <select value={String(p[c.k])} onChange={e => set(c.k, e.target.value)}>
          {c.options.map(([v, name]) => <option key={v} value={v}>{name}</option>)}
        </select>
      </label>
    );
  }
  const [min, max] = rangeOf(c.k), v = Number(p[c.k]);
  return (
    <label className="field"><span>{c.label}</span>
      <output>{c.zero && v === 0 ? c.zero : fmt(v, c.step) + c.unit}</output>
      <input type="range" min={min} max={max} step={c.step} value={v} onChange={e => set(c.k, Number(e.target.value))} />
    </label>
  );
}

export default function EditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const user = useUser();
  const [house, setHouse] = useState<House | null>(null);
  const [data, setData] = useState<Settings | null>(null);
  const [name, setName] = useState("");
  const [printer, setPrinter] = useState<Printer>(printerOf(null));
  const [view, setView] = useState<View>("house");
  const [meshes, setMeshes] = useState<PreviewMesh[]>([]);
  const [sizes, setSizes] = useState<{ name: string; size: number[] }[]>([]);
  const [status, setStatus] = useState("");
  const [bad, setBad] = useState(false);
  const [busy, setBusy] = useState("");
  const [building, setBuilding] = useState(false);
  // the row chosen in the structure tree, or clicked in the preview
  const [chosen, setChosen] = useState("house");
  const preview = useRef<PreviewHandle>(null);
  const thumbDone = useRef(false), version = useRef(0), pending = useRef<{ name?: string; data?: Settings } | null>(null), timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!user) return;
    api.house(id).then(h => { setHouse(h); setData(h.data); setName(h.name); version.current = h.version; }).catch(e => { setStatus(e.message); setBad(true); });
    api.settings().then(s => setPrinter(printerOf(s))).catch(() => {});
  }, [user, id]);

  const p = useMemo(() => (data ? sanitize(data) as Settings : null), [data]);
  const boxes = useMemo(() => (p && view === "house" ? wingBoxes(p, printer.scale) : []), [p, view, printer.scale]);

  // Rebuild the solid for the preview after each change, off the page's thread; an older build that finishes late, or is
  // passed over for a newer one (null), is dropped.
  const build = useRef(0);
  useEffect(() => {
    if (!p) return;
    const n = ++build.current;
    setBuilding(true);
    buildPreview<(PreviewMesh & { size: number[] })[]>(p, { scale: printer.scale, view, fit: printer.fit, supports: printer.supports }).then(list => {
      if (!list || n !== build.current) return;
      setBuilding(false);
      setMeshes(list);
      // (the house view lists the house's size; the parts view each part, the inserts with how many to print)
      setSizes(list.filter(m => view === "parts" || m.name === "house").map(({ name, size }) => ({ name, size })));
    }).catch(e => { if (n === build.current) setBuilding(false); setStatus(`The model could not be built: ${e.message}`); setBad(true); });
  }, [p, printer.scale, printer.fit, printer.supports, view]);

  const save = useCallback(async () => {
    const change = pending.current;
    if (!change) return;
    pending.current = null;
    setStatus("Saving…");
    try {
      const h = await api.updateHouse(id, { ...change, thumbnail: preview.current?.snapshot(), version: version.current });
      version.current = h.version;
      setStatus("Saved");
      setBad(false);
    } catch (e) {
      if (e instanceof ApiError && e.code === "version_conflict") setStatus("This house was changed somewhere else. Reload the page to get that version.");
      else { setStatus(e instanceof Error ? e.message : "Could not save."); pending.current = { ...change, ...(pending.current ?? {}) }; }
      setBad(true);
    }
  }, [id]);

  const change = useCallback((c: { name?: string; data?: Settings }) => {
    pending.current = { ...pending.current, ...c };
    setStatus("Unsaved changes");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(save, SAVE_AFTER);
  }, [save]);

  // A new house gets its picture for the list once it has been drawn.
  useEffect(() => {
    if (house && !house.thumbnail && meshes.length && !thumbDone.current) { thumbDone.current = true; change({}); }
  }, [house, meshes, change]);

  // (a change still waiting is saved when the page is left)
  useEffect(() => () => { if (timer.current) { clearTimeout(timer.current); save(); } }, [save]);

  // (saved with its windows, doors and extensions as the core has them: a house from before they were objects keeps them as they were first laid out)
  const patch = (c: Settings) => {
    const next = { ...data, windows: p?.windows, wings: p?.wings, ...c };
    setData(next);
    change({ data: next });
  };
  const set = (k: string, v: unknown) => patch({ [k]: v });

  async function exportFiles(whole: boolean) {
    if (!p) return;
    setBusy(whole ? "whole" : "parts");
    try {
      const base = slug(name), zip = new JSZip(), opts = { scale: printer.scale, bed: printer.bed, fit: printer.fit, supports: printer.supports };
      type Part = { name: string; stl: Uint8Array };
      const { parts, warnings } = await buildParts<{ parts: Part[]; warnings: string[] }>(p, opts), said = [...warnings];
      if (whole) {
        // the house in one piece, and its window and door inserts, which are always printed apart
        const one = await buildStl<{ stl: Uint8Array; warnings: string[] }>(p, opts);
        zip.file(`${base}.stl`, one.stl);
        said.push(...one.warnings);
        for (const part of parts.filter(x => /^(window|door)-/.test(x.name))) zip.file(`${base}-${part.name}.stl`, part.stl);
      } else {
        for (const part of parts) zip.file(`${base}-${part.name}.stl`, part.stl);
      }
      download(`${base}-${whole ? "one-piece" : "parts"}.zip`, await zip.generateAsync({ type: "blob" }));
      if (said.length) { setStatus(said.join(" ")); setBad(true); }
    } catch (e) {
      setStatus(`Export failed: ${e instanceof Error ? e.message : e}`);
      setBad(true);
    } finally { setBusy(""); }
  }

  async function setScale(scale: number) {
    const next = { ...printer, scale };
    setPrinter(next);
    await api.saveSettings(next).catch(() => {});
  }

  if (!user) return null;
  const tooBig = view === "parts" ? sizes.filter(s => !fitsBed(s.size, printer.bed)) : [];
  const warnings = p ? houseWarnings(p, { scale: printer.scale }) : [];
  return (
    <div className="editor-page">
      <div className="editor-bar">
        <Link className="btn back" href="/">&larr; My houses</Link>
        <input className="name" aria-label="Name of the house" value={name} maxLength={100}
          onChange={e => { setName(e.target.value); if (e.target.value.trim()) change({ name: e.target.value }); }} />
        <span className={`status${bad ? " bad" : ""}`} role="status">{status}</span>
        <button className="primary" disabled={!p || !!busy} onClick={() => exportFiles(false)}>{busy === "parts" ? "Exporting…" : "Download parts (.zip)"}</button>
        <button disabled={!p || !!busy} onClick={() => exportFiles(true)}>{busy === "whole" ? "Exporting…" : "One piece (.zip)"}</button>
      </div>
      {!house || !p ? <p className="loading">{bad ? status : "Loading…"}</p> : (
        <div className="ed">
          <aside className="ed-panel">
            <Structure p={p} patch={patch} chosen={chosen} setChosen={setChosen} />
            {SECTIONS.map(s => (
              <Fragment key={s.title}>
                <section>
                  <h3>{s.title}</h3>
                  {s.controls.map(c => <Field key={c.k} c={c} p={p} set={set} />)}
                </section>
                {s.title === "Roof" && <section><h3>Dormers</h3><Dormers p={p} set={list => set("dormers", list)} /></section>}
              </Fragment>
            ))}
            <section>
              <h3>Print</h3>
              <label className="field"><span>Scale</span>
                <select value={printer.scale} onChange={e => setScale(Number(e.target.value))}>
                  {SCALES.map(s => <option key={s.scale} value={s.scale}>{s.name}</option>)}
                </select>
              </label>
              <p className="hint">Build plate {printer.bed[0]} × {printer.bed[1]} mm. <Link href="/settings">Change</Link></p>
            </section>
          </aside>
          <div className="ed-stage">
            <Preview ref={preview} meshes={meshes} boxes={boxes} chosen={chosen} onPick={view === "house" ? setChosen : undefined} />
            <div className="ed-overlay">
              <div className="seg" role="group" aria-label="View">
                <button type="button" aria-pressed={view === "house"} onClick={() => setView("house")}>House</button>
                <button type="button" aria-pressed={view === "parts"} onClick={() => setView("parts")}>Print parts</button>
              </div>
            </div>
            <div className="ed-size" data-testid="sizes">
              {building && <div className="building" role="status">Building…</div>}
              {sizes.map(s => <div key={s.name}>{s.name}: {s.size.map(x => x.toFixed(1)).join(" × ")} mm</div>)}
              {tooBig.map(s => <div key={s.name} className="warn">{s.name} is larger than the build plate</div>)}
              {warnings.map(w => <div key={w} className="warn">{w}</div>)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
