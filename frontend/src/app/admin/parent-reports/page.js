"use client";

import { useEffect, useState } from "react";
import { fetchWithAuth } from "@/lib/api";

const API = process.env.NEXT_PUBLIC_API_URL || "https://cbc-backend-production-c82c8087.up.railway.app/api";
const card = { background: "#14243A", border: "1px solid #1F3350" };
const MUTED = "#A9B9CC";

async function api(path = "", body) {
  const r = await fetchWithAuth(`${API}/auth/admin/parent-reports/${path}`, body ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  } : undefined);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || "Something went wrong. Try again.");
  return data;
}

export default function ParentReportsAdmin() {
  const [d, setD] = useState(null);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api().then(setD).catch((e) => setNote({ ok: false, text: e.message })); }, []);

  const run = async (fn) => {
    setBusy(true); setNote(null);
    try { await fn(); } catch (e) { setNote({ ok: false, text: e.message }); }
    setBusy(false);
  };
  const flip = (key) => run(async () => setD(await api("", { [key]: !d[key] })));
  const sample = () => run(async () => {
    const r = await api("sample/", {});
    setNote({ ok: true, text: `Sample sent to ${r.sent_to}. Check your inbox (and spam).` });
  });

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8" style={{ color: "#F5F7FA" }}>
      <h1 className="text-2xl font-bold">Parent reports</h1>
      <p className="text-sm mt-1 mb-6" style={{ color: MUTED }}>These go out by themselves once switched on.</p>
      {note && <p role="status" className="text-sm mb-4" style={{ color: note.ok ? "#5EE6C1" : "#F08A8A" }}>{note.text}</p>}
      {d && (
        <>
          <div className="rounded-2xl mb-6" style={card}>
            <Switch on={d.weekly_email} busy={busy} flip={() => flip("weekly_email")} title="Weekly progress email"
              text="Sunday evening, only to parents who said yes. Switching it on also asks new parent emails for their yes." />
            <Switch on={d.trial_sms} busy={busy} flip={() => flip("trial_sms")} title="Trial ended SMS" line
              text="One SMS per child, for trials that end after you switch it on. Each SMS uses your Africa's Talking credit." />
          </div>

          <button type="button" onClick={sample} disabled={busy} className="rounded-xl px-5 py-2.5 text-sm font-bold mb-8 disabled:opacity-60"
            style={{ background: "#20B8A6", color: "#080F1D" }}>Send me a sample</button>

          <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-8">
            {[["Parents who said yes", d.confirmed], ["Email given, no yes yet", d.waiting], ["Phone only", d.phone_only],
              ["Asked to stop", d.stopped], ["Subscribed after a message", d.subscribed_after],
              ["Trial SMS sent", `${d.trial_sent}${d.trial_failed ? ` (${d.trial_failed} failed)` : ""}`]].map(([k, v]) => (
              <div key={k} className="rounded-xl p-4" style={card}>
                <dt className="text-xs" style={{ color: MUTED }}>{k}</dt>
                <dd className="text-xl font-bold mt-1">{v}</dd>
              </div>
            ))}
          </dl>

          <h2 className="font-semibold mb-3">Weekly emails</h2>
          <div className="rounded-2xl overflow-hidden" style={card}>
            {!d.weeks.length ? <p className="p-5 text-sm" style={{ color: MUTED }}>None sent yet.</p> : d.weeks.map((w, i) => (
              <p key={w.date} className="px-5 py-3 text-sm flex justify-between gap-4" style={{ borderTop: i ? "1px solid #1F3350" : "none" }}>
                <span>{new Date(w.date).toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" })}</span>
                <span style={{ color: MUTED }}>{w.sent} sent{w.failed ? `, ${w.failed} failed` : ""}</span>
              </p>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function Switch({ on, flip, busy, title, text, line }) {
  return (
    <div className="flex items-center justify-between gap-5 p-5" style={{ borderTop: line ? "1px solid #1F3350" : "none" }}>
      <div>
        <p className="font-semibold">{title}</p>
        <p className="text-sm mt-1" style={{ color: MUTED }}>{text}</p>
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label={title} onClick={flip} disabled={busy}
        className="rounded-full px-4 py-2 text-sm font-bold flex-shrink-0"
        style={on ? { background: "#20B8A6", color: "#080F1D" } : { background: "#0F1D30", border: "1px solid #24384F", color: MUTED }}>
        {on ? "On" : "Off"}
      </button>
    </div>
  );
}
