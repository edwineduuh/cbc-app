"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Search, Send, FlaskConical, X, Loader2 } from "lucide-react";
import { fetchWithAuth } from "@/lib/api";

const API = process.env.NEXT_PUBLIC_API_URL || "https://cbc-backend-production-c82c8087.up.railway.app/api";

const KINDS = [
  ["all", "Everyone"],
  ["students", "All students"],
  ["teachers", "All teachers"],
  ["grade", "One grade"],
  ["inactive", "Never did a quiz"],
  ["selected", "People I pick"],
];
const GRADES = [4, 5, 6, 7, 8, 9, 10, 11, 12];

const C = {
  text: "#F5F7FA", muted: "#A9B9CC", faint: "#7F93AB",
  card: { background: "#14243A", border: "1px solid #1F3350" },
  field: { background: "#0F1D30", border: "1px solid #24384F", color: "#F5F7FA" },
};
const chip = (active) => ({
  background: active ? "#20B8A6" : "#14243A",
  color: active ? "#080F1D" : "#A9B9CC",
  border: `1px solid ${active ? "#20B8A6" : "#24384F"}`,
});

async function api(path, body) {
  const r = await fetchWithAuth(`${API}/auth/admin/email/${path}`, body ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  } : undefined);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || "Something went wrong. Try again.");
  return data;
}

export default function AdminEmailPage() {
  const [kind, setKind] = useState("");
  const [grade, setGrade] = useState(7);
  const [picked, setPicked] = useState([]);          // [{id, name, email}]
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("Hi {name},\n\n");
  const [reach, setReach] = useState(null);           // {count, label, sample}
  const [history, setHistory] = useState([]);
  const [from, setFrom] = useState("");
  const [note, setNote] = useState(null);             // {ok, text}
  const [busy, setBusy] = useState("");
  const [confirming, setConfirming] = useState(false);
  const poll = useRef(null);

  const [tick, setTick] = useState(0);              // bump to reload the history
  const loadHistory = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => {
    let live = true;
    api("").then((d) => {
      if (!live) return;
      setHistory(d.results || []);
      setFrom(d.from || "");
      if ((d.results || []).some((b) => b.status === "sending")) poll.current = setTimeout(() => setTick((t) => t + 1), 2500);
    }).catch(() => {});
    return () => { live = false; clearTimeout(poll.current); };
  }, [tick]);

  const audience = { kind, grade, ids: picked.map((p) => p.id) };
  const audKey = `${kind}|${grade}|${picked.map((p) => p.id).join(",")}`;
  useEffect(() => {
    if (!kind) return undefined;
    const [k, g, ids] = audKey.split("|");
    const t = setTimeout(() => {
      api(`audience/?kind=${k}&grade=${g}&ids=${ids}`).then(setReach).catch(() => setReach(null));
    }, 250);
    return () => clearTimeout(t);
  }, [audKey, kind]);

  const ready = subject.trim() && body.trim();

  const sendTest = async () => {
    setBusy("test"); setNote(null);
    try {
      const d = await api("test/", { subject, body });
      setNote({ ok: true, text: `Test sent to ${d.sent_to}. Check your inbox (and spam).` });
    } catch (e) { setNote({ ok: false, text: e.message }); }
    setBusy("");
  };

  const sendAll = async () => {
    setConfirming(false); setBusy("send"); setNote(null);
    try {
      const d = await api("send/", { subject, body, audience });
      setNote({ ok: true, text: `Sending to ${d.recipients} ${d.recipients === 1 ? "person" : "people"}. Progress shows below.` });
      loadHistory();
    } catch (e) { setNote({ ok: false, text: e.message }); }
    setBusy("");
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8" style={{ color: C.text }}>
      <h1 className="font-display text-4xl mb-1">Email</h1>
      <p className="text-sm mb-6" style={{ color: C.muted }}>
        Write to students, parents and teachers. It goes from {from || "StadiSpace"}.
      </p>

      {/* 1 · who */}
      <section className="rounded-2xl p-4 sm:p-5 mb-4" style={C.card}>
        <h2 className="font-semibold mb-3">1. Who gets it</h2>
        <div className="flex flex-wrap gap-2">
          {KINDS.map(([v, l]) => (
            <button key={v} type="button" onClick={() => setKind(v)} className="rounded-full px-3.5 py-1.5 text-sm font-medium" style={chip(kind === v)}>{l}</button>
          ))}
        </div>
        {kind === "grade" && (
          <div className="flex flex-wrap gap-1.5 mt-3">
            {GRADES.map((g) => (
              <button key={g} type="button" onClick={() => setGrade(g)} className="rounded-lg px-3 py-1 text-sm font-semibold" style={chip(grade === g)}>Grade {g}</button>
            ))}
          </div>
        )}
        {kind === "selected" && <Picker picked={picked} setPicked={setPicked} />}
        {kind && reach && (
          <p className="text-sm mt-3" style={{ color: C.muted }}>
            <b style={{ color: C.text }}>{reach.count}</b> {reach.count === 1 ? "person" : "people"}
            {reach.sample?.length ? ` · ${reach.sample.slice(0, 5).join(", ")}${reach.count > 5 ? "…" : ""}` : ""}
          </p>
        )}
      </section>

      {/* 2 · what */}
      <section className="rounded-2xl p-4 sm:p-5 mb-4" style={C.card}>
        <h2 className="font-semibold mb-3">2. The message</h2>
        <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" maxLength={200}
          className="w-full rounded-xl px-3 py-2.5 text-sm outline-none mb-3" style={C.field} />
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={10}
          className="w-full rounded-xl px-3 py-2.5 text-sm outline-none leading-relaxed" style={C.field} />
        <p className="text-xs mt-2" style={{ color: C.faint }}>
          {"{name}"} becomes each person&apos;s first name. Links (like https://wa.me/…) work as they are.
        </p>
      </section>

      {/* 3 · send */}
      <section className="rounded-2xl p-4 sm:p-5 mb-8" style={C.card}>
        <h2 className="font-semibold mb-3">3. Check, then send</h2>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={sendTest} disabled={!ready || !!busy}
            className="flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-40" style={chip(false)}>
            {busy === "test" ? <Loader2 className="w-4 h-4 animate-spin" /> : <FlaskConical className="w-4 h-4" />} Send a test to me
          </button>
          <button type="button" onClick={() => setConfirming(true)} disabled={!ready || !kind || !reach?.count || !!busy}
            className="flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-40" style={chip(true)}>
            {busy === "send" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            Send{reach?.count ? ` to ${reach.count}` : ""}
          </button>
        </div>
        {note && (
          <p role="status" className="text-sm rounded-xl px-4 py-3 mt-3"
            style={note.ok ? { color: "#5EE6C1", background: "rgba(32,184,166,0.10)" } : { color: "#F7A1A7", background: "rgba(240,113,120,0.10)" }}>
            {note.text}
          </p>
        )}
        {confirming && (
          <div className="rounded-xl p-4 mt-3" style={{ background: "#0F1D30", border: "1px solid #F5C76B" }}>
            <p className="text-sm mb-3">
              Send <b>&ldquo;{subject}&rdquo;</b> to <b>{reach?.count}</b> {reach?.count === 1 ? "person" : "people"} ({reach?.label})?
              This can&apos;t be undone.
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={sendAll} className="rounded-lg px-4 py-2 text-sm font-semibold" style={chip(true)}>Yes, send it</button>
              <button type="button" onClick={() => setConfirming(false)} className="rounded-lg px-4 py-2 text-sm font-semibold" style={chip(false)}>Cancel</button>
            </div>
          </div>
        )}
      </section>

      {/* history */}
      <h2 className="font-semibold mb-3">Sent before</h2>
      <div className="rounded-2xl overflow-hidden" style={C.card}>
        {!history.length ? (
          <p className="p-5 text-sm" style={{ color: C.muted }}>Nothing sent yet.</p>
        ) : (
          <ul>
            {history.map((b, i) => (
              <li key={b.id} className="px-4 sm:px-5 py-4" style={{ borderTop: i ? "1px solid #1F3350" : "none" }}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{b.subject}</span>
                  <span className="text-[11px] font-semibold uppercase tracking-wide rounded-full px-2 py-0.5"
                    style={b.status === "done" ? { color: "#5EE6C1", background: "rgba(32,184,166,0.12)" } : { color: "#F5C76B", background: "rgba(245,199,107,0.12)" }}>
                    {b.status === "done" ? "Sent" : "Sending"}
                  </span>
                </div>
                <p className="text-sm mt-1" style={{ color: C.muted }}>
                  {b.audience} · {b.sent} of {b.recipients} sent{b.failed ? ` · ${b.failed} failed` : ""}
                  {" · "}{new Date(b.created_at).toLocaleString()}{b.sent_by ? ` · by ${b.sent_by}` : ""}
                </p>
                <details className="mt-1">
                  <summary className="text-xs cursor-pointer" style={{ color: C.faint }}>Show message</summary>
                  <pre className="whitespace-pre-wrap text-sm mt-2 font-sans" style={{ color: C.muted }}>{b.body}</pre>
                </details>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function Picker({ picked, setPicked }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState([]);
  useEffect(() => {
    const t = setTimeout(() => {
      api(`people/?q=${encodeURIComponent(q.trim())}`).then((d) => setFound(d.results || [])).catch(() => setFound([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);
  const has = new Set(picked.map((p) => p.id));
  return (
    <div className="mt-3">
      {picked.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2">
          {picked.map((p) => (
            <span key={p.id} className="flex items-center gap-1 rounded-full pl-3 pr-1.5 py-1 text-xs font-semibold" style={chip(true)}>
              {p.name}
              <button type="button" aria-label={`Remove ${p.name}`} onClick={() => setPicked(picked.filter((x) => x.id !== p.id))}><X className="w-3.5 h-3.5" /></button>
            </span>
          ))}
        </div>
      )}
      <label className="flex items-center gap-2 rounded-xl px-3 py-2" style={C.field}>
        <Search className="w-4 h-4" style={{ color: C.muted }} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or email"
          className="bg-transparent outline-none text-sm flex-1" style={{ color: C.text }} />
      </label>
      <ul className="mt-2 max-h-64 overflow-y-auto rounded-xl" style={{ border: "1px solid #1F3350" }}>
        {found.filter((p) => !has.has(p.id)).map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => setPicked([...picked, p])} className="w-full text-left px-3 py-2 text-sm hover:bg-white/5">
              <span className="font-medium">{p.name}</span>
              <span style={{ color: C.faint }}> · {p.email} · {p.role === "teacher" ? "Teacher" : `Student${p.grade ? `, Grade ${p.grade}` : ""}`}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
