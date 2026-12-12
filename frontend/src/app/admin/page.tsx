"use client";
import { useEffect, useState } from "react";
import { api, type Invite } from "@/lib/api";
import { useUser } from "@/lib/useUser";
import { TopBar } from "@/components/TopBar";

export default function AdminPage() {
  const user = useUser();
  const [invites, setInvites] = useState<Invite[]>([]);
  const [email, setEmail] = useState("");
  const [link, setLink] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (user?.isAdmin) api.invites().then(setInvites).catch(e => setError(e.message));
  }, [user]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const res = await api.createInvite(email);
      setLink(res.link);
      setEmail("");
      setInvites(await api.invites());
    } catch (err) { setError(err instanceof Error ? err.message : "Could not create the invite."); }
  }

  async function remove(id: number) {
    try {
      await api.deleteInvite(id);
      setInvites(list => list.filter(i => i.id !== id));
    } catch (err) { setError(err instanceof Error ? err.message : "Could not delete the invite."); }
  }

  if (!user) return null;
  if (!user.isAdmin) return <><TopBar user={user} /><main className="page"><p>Only the admin can invite people.</p></main></>;
  return (
    <>
      <TopBar user={user} />
      <main className="page">
        <div className="page-head"><h2>Invites</h2></div>
        <form className="row" onSubmit={create}>
          <label className="stack">Email of the person to invite
            <input type="email" required value={email} onChange={e => setEmail(e.target.value)} />
          </label>
          <button className="primary" type="submit">Create invite</button>
        </form>
        {link && (
          <div className="linkbox">
            Send this link. It works once, for that address, for 14 days:
            <code>{link}</code>
            <button onClick={() => navigator.clipboard.writeText(link)}>Copy link</button>
          </div>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="table-wrap" style={{ marginTop: 18 }}>
          <table className="list">
            <thead><tr><th>Email</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {invites.map(i => (
                <tr key={i.id}>
                  <td>{i.email}</td>
                  <td>{i.usedAt ? <span className="badge ok">Used</span> : new Date(i.expiresAt) < new Date() ? <span className="badge">Expired</span> : <span className="badge">Open</span>}</td>
                  <td>{!i.usedAt && <button className="danger" onClick={() => remove(i.id)}>Delete</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </main>
    </>
  );
}
