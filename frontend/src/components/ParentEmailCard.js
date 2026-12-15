"use client";

import { useEffect, useState } from "react";
import { fetchWithAuth } from "@/lib/api";

const API = process.env.NEXT_PUBLIC_API_URL || "https://cbc-backend-production-c82c8087.up.railway.app/api";
const HIDE = "parentEmailCardHidden";

/**
 * Where a learner gives their parent's email for the weekly progress report.
 * `nudge` (dashboard): shows only while there is no email, and can be closed.
 * Without it (profile): always there, so the address can be changed.
 */
export default function ParentEmailCard({ nudge = false }) {
  const [state, setState] = useState(null);
  const [value, setValue] = useState("");
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    try { if (nudge && localStorage.getItem(HIDE)) return; } catch {}
    fetchWithAuth(`${API}/auth/parent-email/`).then((r) => (r.ok ? r.json() : null)).then((d) => {
      setState(d);
      setValue(d?.parent_email || "");
    }).catch(() => {});
  }, [nudge]);

  if (!state?.show || (nudge && state.parent_email && !saved)) return null;

  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setNote(null);
    try {
      const r = await fetchWithAuth(`${API}/auth/parent-email/`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parent_email: value.trim() }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) {
        setState(d); setSaved(true);
        setNote({ ok: true, text: d.parent_email ? "Saved. Your parent will be asked to say yes before any report is sent." : "Removed." });
      } else setNote({ ok: false, text: d.error || "That didn't save. Try again." });
    } catch { setNote({ ok: false, text: "That didn't save. Check your connection and try again." }); }
    setBusy(false);
  };

  const hide = () => {
    try { localStorage.setItem(HIDE, "1"); } catch {}
    setState(null);
  };

  return (
    <form onSubmit={save} style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: 16, padding: 18, marginBottom: 20 }}>
      <label htmlFor="parent-email" style={{ display: "block", fontSize: 15, fontWeight: 700, color: "var(--text)" }}>
        Parent or guardian&apos;s email
      </label>
      <p style={{ fontSize: 13, color: "var(--text-muted)", margin: "4px 0 12px" }}>
        {state.parent_email && state.confirmed
          ? "Your parent said yes to a short progress report every week."
          : "They can get a short report of your progress every week."}
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <input id="parent-email" type="email" value={value} onChange={(e) => setValue(e.target.value)}
          placeholder="parent@example.com" autoComplete="off"
          style={{ flex: "1 1 220px", minWidth: 0, background: "var(--bg-secondary)", border: "1px solid var(--border)",
                   borderRadius: 10, padding: "10px 12px", fontSize: 14, color: "var(--text)" }} />
        <button type="submit" disabled={busy || value.trim() === (state.parent_email || "")}
          className="rounded-xl px-5 py-2.5 text-sm font-bold disabled:opacity-50"
          style={{ background: "#20B8A6", color: "#04201C" }}>
          {busy ? "Saving" : "Save"}
        </button>
        {nudge && !saved && (
          <button type="button" onClick={hide} className="px-3 py-2.5 text-sm" style={{ color: "var(--text-muted)" }}>
            Not now
          </button>
        )}
      </div>
      {note && <p role="status" style={{ fontSize: 13, marginTop: 10, color: note.ok ? "#20B8A6" : "#E5686B" }}>{note.text}</p>}
    </form>
  );
}
