"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Plus, Upload, Pencil, Trash2, Check, X } from "lucide-react";
import { fetchWithAuth } from "@/lib/api";

const API = process.env.NEXT_PUBLIC_API_URL || "https://cbc-backend-production-c82c8087.up.railway.app/api";
const BASE = `${API}/admin/learning-areas/`;
const GRADES = [4, 5, 6, 7, 8, 9, 10, 11, 12];

const C = {
  text: "#F5F7FA", muted: "#A9B9CC", faint: "#7F93AB", line: "1px solid #1F3350",
  card: { background: "#14243A", border: "1px solid #1F3350" },
  field: { background: "#0F1D30", border: "1px solid #24384F", color: "#F5F7FA" },
};
const chip = (on) => ({
  background: on ? "#20B8A6" : "#0F1D30", color: on ? "#080F1D" : "#A9B9CC",
  border: `1px solid ${on ? "#20B8A6" : "#24384F"}`,
});
const primary = { background: "#20B8A6", color: "#080F1D" };

async function call(url, opts) {
  const r = await fetchWithAuth(url, opts);
  if (r.status === 204) return {};
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Something went wrong. Try again.");
  return d;
}
const json = (method, body) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export default function LearningAreasPage() {
  const [data, setData] = useState(null);
  const [uploads, setUploads] = useState([]);
  const [note, setNote] = useState(null);
  const [tick, setTick] = useState(0);
  const poll = useRef(null);

  useEffect(() => {
    let live = true;
    Promise.all([call(BASE), call(`${BASE}uploads/`)]).then(([d, u]) => {
      if (!live) return;
      setData(d);
      setUploads(u.results || []);
      if ((u.results || []).some((x) => x.status === "running")) poll.current = setTimeout(() => setTick((t) => t + 1), 4000);
    }).catch((e) => setNote({ ok: false, text: e.message }));
    return () => { live = false; clearTimeout(poll.current); };
  }, [tick]);
  const reload = () => setTick((t) => t + 1);
  const done = (d, text) => { if (d?.results) setData(d); setNote(text ? { ok: true, text } : null); reload(); };
  const fail = (e) => setNote({ ok: false, text: e.message });

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8" style={{ color: C.text }}>
      <h1 className="font-display text-4xl mb-1">Learning areas</h1>
      <p className="text-sm mb-6" style={{ color: C.muted }}>
        Every subject on StadiSpace. Add one, say which grades it is taught in, and upload its KICD design:
        the strands, sub-strands and outcomes are read from the design and used by lessons, quizzes, the tutor
        and the teacher tools.
      </p>
      {note && (
        <p role="status" className="text-sm rounded-xl px-4 py-3 mb-4"
          style={note.ok ? { color: "#5EE6C1", background: "rgba(32,184,166,0.10)" } : { color: "#F7A1A7", background: "rgba(240,113,120,0.10)" }}>
          {note.text}
        </p>
      )}
      {!data ? <Loader2 className="w-5 h-5 animate-spin" style={{ color: C.muted }} /> : (
        <>
          <AddArea onDone={done} onFail={fail} />
          {data.waiting.length > 0 && <Waiting rows={data.waiting} onDone={done} onFail={fail} />}
          {uploads.length > 0 && <Uploads rows={uploads} onDone={done} onFail={fail} />}
          <h2 className="font-semibold mb-3">All learning areas ({data.results.length})</h2>
          <div className="rounded-2xl overflow-hidden mb-8" style={C.card}>
            {data.results.map((r, i) => (
              <AreaRow key={r.id} row={r} first={!i} onDone={done} onFail={fail} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function GradeChips({ value, onChange }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {GRADES.map((g) => {
        const on = value.includes(g);
        return (
          <button key={g} type="button" onClick={() => onChange(on ? value.filter((x) => x !== g) : [...value, g].sort((a, b) => a - b))}
            className="rounded-lg px-2.5 py-1 text-sm font-semibold" style={chip(on)} aria-pressed={on}>
            {g}
          </button>
        );
      })}
    </div>
  );
}

function AddArea({ onDone, onFail }) {
  const [name, setName] = useState("");
  const [grades, setGrades] = useState([]);
  const [busy, setBusy] = useState(false);
  const add = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const d = await call(BASE, json("POST", { name, grades }));
      onDone(d, `${name} added.${grades.length ? ` It now shows in Grade ${grades.join(", ")}.` : ""} Upload its design below when you have it.`);
      setName(""); setGrades([]);
    } catch (err) { onFail(err); }
    setBusy(false);
  };
  return (
    <form onSubmit={add} className="rounded-2xl p-4 sm:p-5 mb-6" style={C.card}>
      <h2 className="font-semibold mb-3">Add a learning area</h2>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name, e.g. Theatre and Film" maxLength={100}
        className="w-full rounded-xl px-3 py-2.5 text-sm outline-none mb-3" style={C.field} />
      <p className="text-xs mb-2" style={{ color: C.faint }}>Taught in grades</p>
      <GradeChips value={grades} onChange={setGrades} />
      <button type="submit" disabled={!name.trim() || busy}
        className="mt-4 flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-40" style={primary}>
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Add
      </button>
    </form>
  );
}

function Waiting({ rows, onDone, onFail }) {
  return (
    <section className="mb-6">
      <h2 className="font-semibold mb-1">Designs read, waiting for their learning area ({rows.length})</h2>
      <p className="text-sm mb-3" style={{ color: C.muted }}>
        These designs have already been read. Add the learning area and its strands, sub-strands and outcomes load straight in.
      </p>
      <div className="rounded-2xl overflow-hidden" style={C.card}>
        {rows.map((w, i) => <WaitingRow key={w.slug} w={w} first={!i} onDone={onDone} onFail={onFail} />)}
      </div>
    </section>
  );
}

function WaitingRow({ w, first, onDone, onFail }) {
  const [name, setName] = useState(w.name);
  const [busy, setBusy] = useState(false);
  const add = async () => {
    setBusy(true);
    try {
      const d = await call(BASE, json("POST", { name, slug: w.slug, grades: w.grades }));
      onDone(d, `${name} added. Its designs are loading; strands appear in a minute.`);
    } catch (e) { onFail(e); setBusy(false); }
  };
  return (
    <div className="flex flex-wrap items-center gap-3 px-4 sm:px-5 py-3" style={{ borderTop: first ? "none" : C.line }}>
      <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Name"
        className="flex-1 min-w-[180px] rounded-lg px-3 py-2 text-sm outline-none" style={C.field} />
      <span className="text-xs" style={{ color: C.faint }}>Grade {w.grades.join(", ")}</span>
      <button type="button" onClick={add} disabled={busy || !name.trim()}
        className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-40" style={primary}>
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Add and load
      </button>
    </div>
  );
}

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const STATUS = {
  done: ["Loaded", "#5EE6C1", "rgba(32,184,166,0.12)"],
  failed: ["Not loaded", "#F7A1A7", "rgba(240,113,120,0.12)"],
  undone: ["Undone", "#A9B9CC", "rgba(169,185,204,0.12)"],
  running: ["Reading…", "#F5C76B", "rgba(245,199,107,0.12)"],
};

function Uploads({ rows, onDone, onFail }) {
  return (
    <section className="mb-6">
      <h2 className="font-semibold mb-1">Designs you uploaded</h2>
      <p className="text-sm mb-3" style={{ color: C.muted }}>
        A new design replaces the old one for that grade. Questions are never deleted.
      </p>
      <div className="rounded-2xl overflow-hidden" style={C.card}>
        {rows.map((u, i) => <UploadRow key={u.id} u={u} first={!i} onDone={onDone} onFail={onFail} />)}
      </div>
    </section>
  );
}

function UploadRow({ u, first, onDone, onFail }) {
  const [busy, setBusy] = useState("");
  const [open, setOpen] = useState(false);
  const [word, color, background] = STATUS[u.status] || STATUS.running;
  const others = Object.entries(u.other || {});
  const act = async (body, text) => {
    setBusy(body.action + (body.id || ""));
    try { await call(`${BASE}uploads/${u.id}/`, json("POST", body)); onDone(null, text); }
    catch (e) { onFail(e); }
    setBusy("");
  };
  const undo = () => {
    if (window.confirm(`Undo this upload? ${u.subject} Grade ${u.grade} goes back to how it was before it.`))
      act({ action: "undo" }, `Undone. ${u.subject} Grade ${u.grade} is back to how it was.`);
  };
  const replace = () => {
    if (window.confirm("Only do this if the old design is an earlier edition of the one you just uploaded. Its sub-strands with no questions are removed. Continue?"))
      act({ action: "replace" }, "The old design has been replaced.");
  };
  return (
    <div className="px-4 sm:px-5 py-3" style={{ borderTop: first ? "none" : C.line }}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">{u.subject} · Grade {u.grade}</span>
        <span className="text-[11px] font-semibold uppercase tracking-wide rounded-full px-2 py-0.5" style={{ color, background }}>{word}</span>
        <span className="text-xs break-all" style={{ color: C.faint }}>{u.filename}</span>
        {u.can_undo && (
          <button type="button" onClick={undo} disabled={!!busy} className="ml-auto rounded-lg px-3 py-1.5 text-xs font-semibold" style={chip(false)}>
            {busy === "undo" ? "Undoing…" : "Undo"}
          </button>
        )}
      </div>
      {u.status === "done" && (
        <p className="text-xs mt-1" style={{ color: C.muted }}>
          {plural(u.strands, "strand")}, {plural(u.substrands, "sub-strand")} read.
          {u.moved.length > 0 && ` ${u.moved.length} old ${u.moved.length === 1 ? "one" : "ones"} joined to the new.`}
          {u.removed.length > 0 && ` ${u.removed.length} old ${u.removed.length === 1 ? "one" : "ones"} removed.`}
          {u.moved.length + u.removed.length > 0 && (
            <button type="button" onClick={() => setOpen(!open)} className="ml-2 underline">{open ? "Hide" : "See which"}</button>
          )}
        </p>
      )}
      {open && (
        <ul className="text-xs mt-2 space-y-0.5" style={{ color: C.faint }}>
          {u.moved.map((m, k) => <li key={`m${k}`}>{m.name} → {m.to}{m.questions ? ` (${plural(m.questions, "question")})` : ""}</li>)}
          {u.removed.map((m, k) => <li key={`r${k}`}>Removed: {m}</li>)}
        </ul>
      )}
      {u.problems?.length > 0 && (
        <ul className="text-xs mt-1 space-y-0.5" style={{ color: u.status === "failed" ? "#F7A1A7" : C.faint }}>
          {u.problems.slice(0, 4).map((p, k) => <li key={k}>{p}</li>)}
          {u.problems.length > 4 && <li>and {plural(u.problems.length - 4, "more page")}</li>}
        </ul>
      )}
      {u.partly && (
        <p className="text-sm mt-2" style={{ color: "#F5C76B" }}>
          This design has far fewer sub-strands than the old one, so nothing old was removed. Check that the PDF is complete.
        </p>
      )}
      {others.map(([name, n]) => (
        <div key={name} className="mt-3 rounded-xl p-3 text-sm" style={{ background: "#0F1D30", border: "1px solid #24384F" }}>
          <p>{plural(n, "sub-strand")} from {name} {n === 1 ? "was" : "were"} kept, because it looks like a different design (for example Lugha and Fasihi).</p>
        </div>
      ))}
      {others.length > 0 && (
        <button type="button" onClick={replace} disabled={!!busy} className="mt-2 rounded-lg px-3 py-2 text-xs font-semibold" style={chip(false)}>
          {busy === "replace" ? "Replacing…" : "No, it was the old edition. Replace it"}
        </button>
      )}
      {u.review.length > 0 && (
        <div className="mt-3 rounded-xl p-3" style={{ background: "#0F1D30", border: "1px solid #24384F" }}>
          <p className="text-sm font-semibold">Not in the new design ({u.review.length})</p>
          <p className="text-xs mt-0.5 mb-2" style={{ color: C.muted }}>Choose where their questions go, or keep them as they are.</p>
          {u.review.map((x) => (
            <ReviewRow key={x.kind + x.id} x={x} targets={u.targets[x.kind] || []} busy={busy} act={act} />
          ))}
          {u.review.some((x) => !x.filed) && (
            <button type="button" onClick={() => act({ action: "remove_empty" }, "Removed the empty ones.")} disabled={!!busy}
              className="mt-3 rounded-lg px-3 py-2 text-xs font-semibold" style={chip(false)}>
              Remove the empty ones ({u.review.filter((x) => !x.filed).length})
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function ReviewRow({ x, targets, busy, act }) {
  const [to, setTo] = useState(x.guess ? String(x.guess) : "");
  const groups = [...new Set(targets.map((t) => t.strand))];
  const option = (t) => <option key={t.id} value={t.id}>{t.name}</option>;
  return (
    <div className="flex flex-wrap items-center gap-2 py-2" style={{ borderTop: "1px solid #1F3350" }}>
      <div className="flex-1 min-w-[180px]">
        <p className="text-sm">{x.name}</p>
        <p className="text-xs" style={{ color: C.faint }}>
          {x.strand ? `${x.strand} · ` : "Strand · "}{x.questions ? plural(x.questions, "question") : x.filed ? "no questions, but notes or papers" : "empty"}
        </p>
      </div>
      <select value={to} onChange={(e) => setTo(e.target.value)} aria-label={`Where ${x.name} goes`}
        className="w-full sm:w-64 rounded-lg px-2 py-2 text-sm" style={C.field}>
        <option value="">Choose the new one</option>
        {groups.map((g) => (g ? <optgroup key={g} label={g}>{targets.filter((t) => t.strand === g).map(option)}</optgroup>
          : targets.filter((t) => t.strand === g).map(option)))}
      </select>
      <button type="button" disabled={!to || !!busy} style={primary} className="rounded-lg px-3 py-2 text-xs font-semibold disabled:opacity-40"
        onClick={() => act({ action: "move", kind: x.kind, id: x.id, to: Number(to) }, `${x.name} moved.`)}>Move</button>
      <button type="button" disabled={!!busy} style={chip(false)} className="rounded-lg px-3 py-2 text-xs font-semibold"
        onClick={() => act({ action: "keep", kind: x.kind, id: x.id }, `${x.name} kept.`)}>Keep</button>
    </div>
  );
}

function AreaRow({ row, first, onDone, onFail }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(row.name);
  const [grades, setGrades] = useState(row.grades);
  const [upGrade, setUpGrade] = useState(null);
  const [busy, setBusy] = useState("");
  const file = useRef(null);

  const save = async () => {
    setBusy("save");
    try { onDone(await call(`${BASE}${row.id}/`, json("PATCH", { name, grades })), `${name} saved.`); setEditing(false); }
    catch (e) { onFail(e); }
    setBusy("");
  };
  const remove = async () => {
    if (!window.confirm(`Delete ${row.name}? Its strands go too.`)) return;
    setBusy("del");
    try { await call(`${BASE}${row.id}/`, { method: "DELETE" }); onDone(null, `${row.name} deleted.`); }
    catch (e) { onFail(e); setBusy(""); }
  };
  const upload = async (f) => {
    if (!f || !upGrade) return;
    setBusy("up");
    const fd = new FormData();
    fd.append("file", f);
    fd.append("grade", String(upGrade));
    try {
      await call(`${BASE}${row.id}/design/`, { method: "POST", body: fd });
      onDone(null, `Reading the ${row.name} Grade ${upGrade} design. It shows under "Designs you uploaded" when it's done (a few minutes for a long design).`);
      setUpGrade(null);
    } catch (e) { onFail(e); }
    setBusy("");
    if (file.current) file.current.value = "";
  };

  return (
    <div className="px-4 sm:px-5 py-3.5" style={{ borderTop: first ? "none" : C.line }}>
      {editing ? (
        <div className="space-y-3">
          <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Name"
            className="w-full rounded-lg px-3 py-2 text-sm outline-none" style={C.field} />
          <GradeChips value={grades} onChange={setGrades} />
          <div className="flex gap-2">
            <button type="button" onClick={save} disabled={busy === "save"} className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold" style={primary}>
              {busy === "save" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Save
            </button>
            <button type="button" onClick={() => { setEditing(false); setName(row.name); setGrades(row.grades); }}
              className="rounded-lg px-3 py-2 text-sm font-semibold" style={chip(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-start gap-3">
          <div className="flex-1 min-w-[200px]">
            <p className="text-sm font-semibold">{row.name}</p>
            <p className="text-xs mt-0.5" style={{ color: C.faint }}>
              {row.offered.length ? `Grade ${row.offered.join(", ")}` : "No grade yet"}
              {row.questions ? ` · ${row.questions} questions` : ""}
            </p>
            <div className="flex flex-wrap gap-1.5 mt-2">
              {row.offered.map((g) => {
                const pg = row.per_grade[String(g)];
                return (
                  <span key={g} className="text-[11px] rounded-md px-2 py-0.5"
                    style={pg?.substrands ? { color: "#5EE6C1", background: "rgba(32,184,166,0.10)" } : { color: "#F5C76B", background: "rgba(245,199,107,0.10)" }}>
                    G{g}: {pg?.substrands ? `${pg.strands} strands, ${pg.substrands} sub-strands` : "no design yet"}
                  </span>
                );
              })}
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setUpGrade(upGrade ? null : (row.offered.find((g) => !row.per_grade[String(g)]?.substrands) || row.offered[0] || 10))}
              className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold" style={chip(!!upGrade)}>
              <Upload className="w-3.5 h-3.5" /> Upload design
            </button>
            <button type="button" onClick={() => setEditing(true)} className="p-2 rounded-lg hover:bg-white/5" aria-label={`Edit ${row.name}`}>
              <Pencil className="w-4 h-4" style={{ color: C.muted }} />
            </button>
            <button type="button" onClick={remove} disabled={busy === "del"} className="p-2 rounded-lg hover:bg-white/5" aria-label={`Delete ${row.name}`}>
              <Trash2 className="w-4 h-4" style={{ color: C.muted }} />
            </button>
          </div>
        </div>
      )}
      {upGrade && !editing && (
        <div className="mt-3 rounded-xl p-3" style={{ background: "#0F1D30", border: "1px solid #24384F" }}>
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs" style={{ color: C.muted }}>Which grade is this {row.name} design for?</p>
            <button type="button" onClick={() => setUpGrade(null)} aria-label="Close"><X className="w-4 h-4" style={{ color: C.muted }} /></button>
          </div>
          <div className="flex flex-wrap gap-1.5 mb-3">
            {GRADES.map((g) => (
              <button key={g} type="button" onClick={() => setUpGrade(g)} className="rounded-lg px-2.5 py-1 text-sm font-semibold" style={chip(upGrade === g)}>{g}</button>
            ))}
          </div>
          <label className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold cursor-pointer" style={primary}>
            {busy === "up" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            Choose the PDF
            <input ref={file} type="file" accept="application/pdf,.pdf" className="hidden" disabled={busy === "up"}
              onChange={(e) => upload(e.target.files?.[0])} />
          </label>
        </div>
      )}
    </div>
  );
}
