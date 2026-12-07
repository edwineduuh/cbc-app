"use client";
/* Admin: StadiSpace Code. Tracks (who's learning, where they stop) and every
   lesson - edit, reorder, switch off, add new ones from a template. */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Eye, Loader2, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { codeAdminApi } from "@/components/code/api";
import { C, ErrorLine, Field, Modal, input } from "../play/ui";

const KINDS = { maze: "Maze (blocks)", python: "Python", web: "Web page" };
const TEMPLATES = {
  maze: {
    story: "Help Bolt reach the flag.", dir: "E", blocks: ["move", "left", "right"],
    grid: ["#######", "#S...G#", "#######"], solution: [{ op: "move" }, { op: "move" }, { op: "move" }, { op: "move" }],
    hints: ["Count the squares between Bolt and the flag."],
  },
  python: {
    intro: "Explain the idea in 2-3 short lines. Use `backticks` for code.", example: "print(\"Hello\")",
    task: "Write a program that prints Hello, Kenya!", starter: "",
    tests: [{ type: "output", input: "", expect: "Hello, Kenya!" }],
    solution: "print(\"Hello, Kenya!\")", hints: ["print(\"...\") shows text on the screen."],
  },
  web: {
    intro: "Explain the idea in 2-3 short lines.", task: "Add a heading that says Welcome.",
    html: "", css: "", js: "",
    checks: [{ type: "text", selector: "h1", contains: "Welcome", msg: "Add an <h1> that says Welcome." }],
    hints: ["<h1>Welcome</h1>"],
  },
};
const HELP = {
  maze: "grid rows: # wall, . path, S start, G goal, * gem. dir: N/E/S/W. blocks: move, left, right, repeat, while, if. solution must solve it (we check); par = blocks for 3 stars (defaults to the solution's size).",
  python: "tests: {type: \"output\"|\"contains\", input: \"lines\\nfor input()\", expect: \"...\"}. solution is never shown to students.",
  web: "checks run in order: exists / text (contains) / count (min) / attr / style (prop, not) / fill (value) / click. Each needs a msg the student sees.",
};

function Stat({ label, value, tone }) {
  return (
    <div className="rounded-2xl p-3" style={C.card}>
      <p className="text-[11px] uppercase tracking-wide font-semibold" style={C.muted}>{label}</p>
      <p className="text-2xl font-bold mt-0.5" style={tone ? { color: tone } : undefined}>{value}</p>
    </div>
  );
}

function TrackForm({ t, onSaved }) {
  const [f, setF] = useState(t);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const save = async () => {
    setBusy(true); setErr(""); setOk(false);
    try {
      const d = await codeAdminApi(`tracks/${t.id}/`, { method: "PATCH", body: {
        title: f.title, tagline: f.tagline, description: f.description, emoji: f.emoji, color: f.color,
        grade_min: f.grade_min, grade_max: f.grade_max, free_lessons: f.free_lessons, is_active: f.is_active } });
      setOk(true); onSaved(d);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="rounded-2xl p-4" style={C.card}>
      <p className="font-semibold mb-3">Track settings</p>
      <div className="grid sm:grid-cols-[80px_1fr_120px] gap-3">
        <Field label="Emoji"><input className={input} style={C.field} value={f.emoji} onChange={set("emoji")} /></Field>
        <Field label="Title"><input className={input} style={C.field} value={f.title} onChange={set("title")} /></Field>
        <Field label="Colour"><input type="color" className="w-full h-[42px] rounded-xl" style={C.field} value={f.color} onChange={set("color")} /></Field>
      </div>
      <Field label="Tagline" className="mt-3"><input className={input} style={C.field} value={f.tagline} onChange={set("tagline")} /></Field>
      <Field label="Description" className="mt-3"><textarea rows={2} className={input} style={C.field} value={f.description} onChange={set("description")} /></Field>
      <div className="grid grid-cols-3 gap-3 mt-3">
        <Field label="From grade"><input type="number" className={input} style={C.field} value={f.grade_min} onChange={set("grade_min")} /></Field>
        <Field label="To grade"><input type="number" className={input} style={C.field} value={f.grade_max} onChange={set("grade_max")} /></Field>
        <Field label="Free lessons" hint="Premium unlocks the rest"><input type="number" className={input} style={C.field} value={f.free_lessons} onChange={set("free_lessons")} /></Field>
      </div>
      <label className="flex items-center gap-2 mt-3 text-sm"><input type="checkbox" checked={f.is_active} onChange={set("is_active")} /> Students can see this track</label>
      <ErrorLine text={err} />
      <button onClick={save} disabled={busy} className="mt-3 rounded-xl px-4 py-2.5 font-semibold flex items-center gap-2 disabled:opacity-60" style={{ background: "#20B8A6", color: "#04201C" }}>
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} {ok ? "Saved" : "Save track"}
      </button>
    </div>
  );
}

function LessonEditor({ lesson, trackId, onClose, onSaved }) {
  const isNew = !lesson.id;
  const [f, setF] = useState({ title: lesson.title || "", unit: lesson.unit || "", xp: lesson.xp ?? 30, kind: lesson.kind || "python", is_active: lesson.is_active ?? false });
  const [json, setJson] = useState(JSON.stringify(lesson.payload || TEMPLATES[lesson.kind || "python"], null, 2));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const pickKind = (k) => { setF({ ...f, kind: k, xp: k === "maze" ? 20 : 30 }); if (isNew) setJson(JSON.stringify(TEMPLATES[k], null, 2)); };
  const save = async () => {
    let payload;
    try { payload = JSON.parse(json); } catch (e) { setErr(`The lesson content isn't valid JSON: ${e.message}`); return; }
    setBusy(true); setErr("");
    try {
      const body = { ...f, payload, track: trackId };
      const d = isNew ? await codeAdminApi("lessons/", { method: "POST", body }) : await codeAdminApi(`lessons/${lesson.id}/`, { method: "PATCH", body });
      onSaved(d);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal title={isNew ? "New lesson" : `Edit: ${lesson.title}`} onClose={onClose} wide>
      <div className="grid md:grid-cols-[300px_1fr] gap-5">
        <div className="space-y-3">
          <Field label="Type">
            <select className={input} style={C.field} value={f.kind} onChange={(e) => pickKind(e.target.value)} disabled={!isNew}>
              {Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
          <Field label="Title"><input className={input} style={C.field} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
          <Field label="Unit" hint="Lessons with the same unit are grouped on the path"><input className={input} style={C.field} value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} /></Field>
          <Field label="XP for passing" hint="Plus 5 per star"><input type="number" className={input} style={C.field} value={f.xp} onChange={(e) => setF({ ...f, xp: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} /> Live for students</label>
          <p className="text-xs rounded-xl p-3" style={{ ...C.card, ...C.muted }}>{HELP[f.kind]}</p>
        </div>
        <div>
          <Field label="Lesson content (JSON)">
            <textarea spellCheck={false} value={json} onChange={(e) => setJson(e.target.value)} rows={22}
              className="w-full rounded-xl px-3 py-2.5 text-[13px] leading-relaxed" style={{ ...C.field, fontFamily: "ui-monospace, SFMono-Regular, Consolas, monospace" }} />
          </Field>
          <ErrorLine text={err} />
          <div className="flex justify-end gap-2 mt-2">
            <button onClick={onClose} className="rounded-xl px-4 py-2.5 font-semibold" style={C.card}>Cancel</button>
            <button onClick={save} disabled={busy} className="rounded-xl px-4 py-2.5 font-semibold flex items-center gap-2 disabled:opacity-60" style={{ background: "#20B8A6", color: "#04201C" }}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} {isNew ? "Create lesson" : "Save changes"}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

function Lessons({ track }) {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState("");
  const [edit, setEdit] = useState(null);
  const load = useCallback(() => codeAdminApi(`lessons/?track=${track.id}`).then(setRows).catch((e) => setErr(e.message)), [track.id]);
  useEffect(() => { load(); }, [load]);

  const move = async (i, d) => {
    const next = [...rows]; const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    setRows(next.map((r, k) => ({ ...r, order: k + 1 })));
    try { await codeAdminApi("lessons/reorder/", { method: "POST", body: { track: track.id, ids: next.map((r) => r.id) } }); } catch (e) { setErr(e.message); load(); }
  };
  const toggle = async (r) => {
    try { const d = await codeAdminApi(`lessons/${r.id}/`, { method: "PATCH", body: { is_active: !r.is_active } }); setRows(rows.map((x) => (x.id === r.id ? { ...x, ...d } : x))); } catch (e) { setErr(e.message); }
  };
  const del = async (r) => {
    if (!window.confirm(`Delete "${r.title}"? This can't be undone.`)) return;
    try { await codeAdminApi(`lessons/${r.id}/`, { method: "DELETE" }); setRows(rows.filter((x) => x.id !== r.id)); } catch (e) { setErr(e.message); }
  };
  const fresh = async (id) => { setEdit({ ...(await codeAdminApi(`lessons/${id}/`)) }); };

  if (!rows) return err ? <ErrorLine text={err} /> : <Loader2 className="w-6 h-6 animate-spin" />;
  // Where do players give up? The lesson with the lowest pass rate (enough starters) is worth a look.
  const hardest = rows.filter((r) => r.started >= 5 && r.pass_rate != null).sort((a, b) => a.pass_rate - b.pass_rate)[0];

  return (
    <div className="rounded-2xl p-4" style={C.card}>
      <div className="flex items-center justify-between gap-3 mb-3">
        <div>
          <p className="font-semibold">Lessons ({rows.length})</p>
          <p className="text-xs" style={C.muted}>The first {track.free_lessons} are free. Switched-off lessons are hidden and don&apos;t count towards the certificate.</p>
        </div>
        <button onClick={() => setEdit({ kind: track.key === "quest" ? "maze" : track.key === "build" ? "web" : "python" })}
          className="rounded-xl px-3 py-2 text-sm font-semibold flex items-center gap-1.5 shrink-0" style={{ background: "#20B8A6", color: "#04201C" }}><Plus className="w-4 h-4" /> New lesson</button>
      </div>
      {hardest && <p className="text-sm rounded-xl px-3 py-2 mb-3" style={{ background: "rgba(232,182,91,0.12)", color: "#E8B65B" }}>Hardest right now: “{hardest.title}” - {hardest.pass_rate}% pass, {hardest.avg_hints} hints on average. Consider an easier step before it.</p>}
      <ErrorLine text={err} />
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs uppercase tracking-wide" style={C.muted}>
            <th className="py-2 pr-2">#</th><th className="py-2 pr-2">Lesson</th><th className="py-2 pr-2">Type</th><th className="py-2 pr-2 text-right">Started</th>
            <th className="py-2 pr-2 text-right">Pass rate</th><th className="py-2 pr-2 text-right">Avg tries</th><th className="py-2 pr-2 text-right">Avg hints</th><th className="py-2 pr-2">Live</th><th />
          </tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id} className="border-t" style={{ borderColor: "#1F3350", opacity: r.is_active ? 1 : 0.55 }}>
                <td className="py-2 pr-2 tabular-nums">{r.order}{r.order <= track.free_lessons && <span className="ml-1 text-[10px] rounded px-1" style={{ background: "#173A33", color: "#3CCB8B" }}>free</span>}</td>
                <td className="py-2 pr-2"><p className="font-semibold">{r.title}</p><p className="text-xs" style={C.muted}>{r.unit}</p></td>
                <td className="py-2 pr-2">{KINDS[r.kind]}</td>
                <td className="py-2 pr-2 text-right tabular-nums">{r.started}</td>
                <td className="py-2 pr-2 text-right tabular-nums" style={{ color: r.pass_rate == null ? undefined : r.pass_rate < 50 ? "#F07178" : r.pass_rate < 75 ? "#E8B65B" : "#3CCB8B" }}>{r.pass_rate == null ? "-" : `${r.pass_rate}%`}</td>
                <td className="py-2 pr-2 text-right tabular-nums">{r.avg_attempts || "-"}</td>
                <td className="py-2 pr-2 text-right tabular-nums">{r.avg_hints || "-"}</td>
                <td className="py-2 pr-2"><input type="checkbox" checked={r.is_active} onChange={() => toggle(r)} aria-label={`${r.title} live`} /></td>
                <td className="py-2">
                  <div className="flex gap-1 justify-end">
                    <button onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up" className="p-1.5 rounded-lg disabled:opacity-30" style={C.field}><ArrowUp className="w-3.5 h-3.5" /></button>
                    <button onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label="Move down" className="p-1.5 rounded-lg disabled:opacity-30" style={C.field}><ArrowDown className="w-3.5 h-3.5" /></button>
                    <Link href={`/code/lesson?id=${r.id}`} target="_blank" aria-label="Preview as a student" className="p-1.5 rounded-lg" style={C.field}><Eye className="w-3.5 h-3.5" /></Link>
                    <button onClick={() => fresh(r.id)} aria-label="Edit" className="p-1.5 rounded-lg" style={C.field}><Pencil className="w-3.5 h-3.5" /></button>
                    <button onClick={() => del(r)} aria-label="Delete" className="p-1.5 rounded-lg" style={C.field}><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit && <LessonEditor lesson={edit} trackId={track.id} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
    </div>
  );
}

export default function AdminCoding() {
  const [tracks, setTracks] = useState(null);
  const [err, setErr] = useState("");
  const [sel, setSel] = useState(null);
  useEffect(() => { codeAdminApi("tracks/").then((d) => { setTracks(d); setSel(d[0]?.id ?? null); }).catch((e) => setErr(e.message)); }, []);

  if (err) return <div className="max-w-6xl mx-auto px-4 py-8"><ErrorLine text={err} /></div>;
  if (!tracks) return <div className="flex justify-center py-20"><Loader2 className="w-7 h-7 animate-spin" /></div>;
  const t = tracks.find((x) => x.id === sel);
  const totals = tracks.reduce((a, x) => ({ learners: a.learners + x.learners, passes: a.passes + x.passes_7d, certs: a.certs + x.certificates, wall: a.wall + x.at_paywall }), { learners: 0, passes: 0, certs: 0, wall: 0 });

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 text-[#F5F7FA]">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
        <div>
          <h1 className="text-2xl font-bold">StadiSpace Code</h1>
          <p className="text-sm" style={C.muted}>Tracks, lessons and where learners get stuck.</p>
        </div>
        <Link href="/code" target="_blank" className="rounded-xl px-3 py-2 text-sm font-semibold flex items-center gap-1.5" style={C.card}><Eye className="w-4 h-4" /> Open student view</Link>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <Stat label="Learners (all time)" value={totals.learners} />
        <Stat label="Lessons passed (7 days)" value={totals.passes} tone="#3CCB8B" />
        <Stat label="Certificates" value={totals.certs} tone="#E8B65B" />
        <Stat label="Reached the paywall" value={totals.wall} tone="#A371F7" />
      </div>
      <div className="grid lg:grid-cols-[260px_1fr] gap-5">
        <nav className="space-y-2">
          {tracks.map((x) => (
            <button key={x.id} onClick={() => setSel(x.id)} className="w-full text-left rounded-2xl p-3"
              style={{ ...C.card, borderColor: x.id === sel ? x.color : "#1F3350", boxShadow: x.id === sel ? `inset 4px 0 0 ${x.color}` : "none" }}>
              <p className="font-semibold">{x.emoji} {x.title}{!x.is_active && <span className="ml-2 text-xs" style={C.muted}>(hidden)</span>}</p>
              <p className="text-xs mt-0.5" style={C.muted}>Grades {x.grade_min}–{x.grade_max} · {x.live}/{x.lessons} live · {x.learners} learners</p>
            </button>
          ))}
        </nav>
        {t && (
          <div className="space-y-4 min-w-0">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Stat label="Learners" value={t.learners} />
              <Stat label="Active (7 days)" value={t.learners_7d} />
              <Stat label="Passes (7 days)" value={t.passes_7d} tone="#3CCB8B" />
              <Stat label={`Finished free ${t.free_lessons}`} value={t.at_paywall} tone="#A371F7" />
            </div>
            <Lessons key={t.id} track={t} />
            <TrackForm key={`f${t.id}`} t={t} onSaved={(d) => setTracks(tracks.map((x) => (x.id === d.id ? { ...x, ...d } : x)))} />
          </div>
        )}
      </div>
    </div>
  );
}
