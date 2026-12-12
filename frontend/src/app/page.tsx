"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, type HouseSummary } from "@/lib/api";
import { useUser } from "@/lib/useUser";
import { TopBar } from "@/components/TopBar";
import { PRESETS } from "@/core/presets.mjs";

export default function HomePage() {
  const user = useUser(), router = useRouter();
  const [houses, setHouses] = useState<HouseSummary[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user) api.houses().then(setHouses).catch(e => setError(e.message));
  }, [user]);

  async function create(name: string, settings: Record<string, unknown>) {
    setBusy(true);
    try {
      const h = await api.createHouse({ name, data: settings });
      router.push(`/houses/${h.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create the house.");
      setBusy(false);
    }
  }

  async function duplicate(id: string) {
    try {
      const h = await api.duplicateHouse(id);
      setHouses(list => [h, ...(list ?? [])]);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not copy the house."); }
  }

  async function remove(h: HouseSummary) {
    if (!confirm(`Delete “${h.name}”? This can't be undone.`)) return;
    try {
      await api.deleteHouse(h.id);
      setHouses(list => (list ?? []).filter(x => x.id !== h.id));
    } catch (e) { setError(e instanceof Error ? e.message : "Could not delete the house."); }
  }

  if (!user) return null;
  return (
    <>
      <TopBar user={user} />
      <main className="page">
        <section className="presets">
          <div className="presets-head"><h3>New house</h3></div>
          <div className="grid">
            {PRESETS.map(p => (
              <button key={p.id} className="preset" disabled={busy} onClick={() => create(p.name, p.settings)}>
                <b>{p.name}</b>
                <span>{p.settings.width} × {p.settings.depth} m, {p.settings.roofType === "hip" ? "hip" : "gable"} roof {p.settings.roofPitch}°</span>
              </button>
            ))}
          </div>
        </section>
        <div className="page-head"><h2>My houses</h2></div>
        {error && <p className="error" role="alert">{error}</p>}
        {houses && houses.length === 0 && (
          <div className="empty"><h3>No houses yet</h3><p className="hint">Start from one of the houses above.</p></div>
        )}
        <div className="grid">
          {houses?.map(h => (
            <article key={h.id} className="house">
              <Link className="thumb" href={`/houses/${h.id}`}>
                {h.thumbnail ? <img src={h.thumbnail} alt="" /> : <span className="none">No picture yet</span>}
              </Link>
              <div className="info">
                <Link className="name" href={`/houses/${h.id}`}>{h.name}</Link>
                <small>Changed {new Date(h.updatedAt).toLocaleString()}</small>
                <div className="actions">
                  <button onClick={() => duplicate(h.id)}>Copy</button>
                  <button className="danger" onClick={() => remove(h)}>Delete</button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </main>
    </>
  );
}
