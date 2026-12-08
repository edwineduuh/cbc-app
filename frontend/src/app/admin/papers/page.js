"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Upload, RefreshCw, Archive, RotateCcw, Check, X, FileText, AlertTriangle, Sparkles, Image as ImageIcon } from "lucide-react";
import { fetchWithAuth } from "@/lib/api";

const API = process.env.NEXT_PUBLIC_API_URL || "https://cbc-backend-production-c82c8087.up.railway.app/api";
const C = {
  card: { background: "#14243A", border: "1px solid #1F3350" },
  field: { background: "#0F1F3D", color: "#F5F7FA", border: "1px solid #2B4058" },
  muted: { color: "#A9B9CC" },
  btn: { background: "#1B2C43", border: "1px solid #24384F" },
};
const STATUS_STYLE = {
  queued: { color: "#A9B9CC", background: "rgba(169,185,204,0.12)" },
  reading: { color: "#9DB8FF", background: "rgba(120,150,255,0.12)" },
  learned: { color: "#5EE6C1", background: "rgba(32,184,166,0.12)" },
  needs_text: { color: "#F5C76B", background: "rgba(245,199,107,0.12)" },
  failed: { color: "#F7A1A7", background: "rgba(240,113,120,0.12)" },
};
const TYPE_LABEL = {
  mcq: "MCQ", structured: "Structured", matching: "Matching", fill_in: "Fill-in", true_false: "True/false",
  table_data: "Table", diagram_based: "Diagram", map: "Map", drawing: "Drawing", practical: "Practical",
  comprehension: "Comprehension", composition: "Composition", other: "Other",
};
const input = "w-full rounded-xl px-3 py-2.5 text-sm outline-none";

function Field({ label, children, hint }) {
  return (
    <label className="block">
      <span className="block text-xs font-semibold uppercase tracking-wide mb-1.5" style={C.muted}>{label}</span>
      {children}
      {hint && <span className="block text-xs mt-1" style={{ color: "#7F93AB" }}>{hint}</span>}
    </label>
  );
}

function Pill({ style, children }) {
  return <span className="text-[11px] font-semibold rounded-full px-2 py-0.5 whitespace-nowrap" style={style}>{children}</span>;
}

export default function AdminPapersPage() {
  const [meta, setMeta] = useState(null);
  const [tab, setTab] = useState("papers");
  const [rows, setRows] = useState([]);
  const [coverage, setCoverage] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [form, setForm] = useState({ grade: "", subject: "", source_kind: "auto", doc_kind: "auto" });
  const [files, setFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [showRetired, setShowRetired] = useState(false);
  const fileRef = useRef(null);

  useEffect(() => {
    fetchWithAuth(`${API}/admin/papers/meta/`).then((r) => r.json()).then(setMeta).catch(() => setError("Couldn't load grades."));
  }, []);

  const load = useCallback(async (quiet) => {
    if (!quiet) setLoading(true);
    try {
      const r = await fetchWithAuth(`${API}/admin/papers/${showRetired ? "?retired=1" : ""}`);
      if (!r.ok) throw new Error();
      const d = await r.json();
      setRows(d.results || []);
      setCoverage(d.coverage || []);
      if (!quiet) setError("");
    } catch {
      if (!quiet) setError("Couldn't load papers.");
    } finally {
      setLoading(false);
    }
  }, [showRetired]);

  useEffect(() => { load(); }, [load]);

  // Poll while anything is still being read.
  const busy = rows.some((r) => r.status === "queued" || r.status === "reading");
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => load(true), 4000);
    return () => clearInterval(t);
  }, [busy, load]);

  const subjects = useMemo(() => (form.grade && meta?.subjects_by_grade?.[form.grade]) || [], [form.grade, meta]);

  const upload = async () => {
    if (!form.grade || !form.subject || !files.length) return;
    setUploading(true);
    setError("");
    setNotice("");
    try {
      const fd = new FormData();
      fd.append("grade", form.grade);
      fd.append("subject", form.subject);
      fd.append("source_kind", form.source_kind);
      fd.append("doc_kind", form.doc_kind);
      for (const f of files) fd.append("files", f);
      const r = await fetchWithAuth(`${API}/admin/papers/`, { method: "POST", body: fd });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Upload failed.");
      const res = d.results || [];
      const q = res.filter((x) => x.outcome === "queued").length;
      const other = res.filter((x) => x.outcome !== "queued").map((x) => `${x.file_name}: ${x.error}`);
      setNotice(`${q} file${q === 1 ? "" : "s"} queued for learning.${other.length ? " " + other.join(" · ") : ""}`);
      setFiles([]);
      if (fileRef.current) fileRef.current.value = "";
      load(true);
    } catch (e) {
      setError(e.message);
    } finally {
      setUploading(false);
    }
  };

  const act = async (r, action, body) => {
    const url = action === "kind" ? `${API}/admin/papers/${r.id}/` : `${API}/admin/papers/${r.id}/${action}/`;
    const res = await fetchWithAuth(url, { method: action === "kind" ? "PATCH" : "POST", body: JSON.stringify(body || {}) });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error || "That didn't work.");
    }
    load(true);
  };

  const chip = (active) => ({
    background: active ? "#20B8A6" : "#14243A", color: active ? "#080F1D" : "#A9B9CC",
    border: `1px solid ${active ? "#20B8A6" : "#24384F"}`,
  });
  const pendingTotal = rows.reduce((n, r) => n + (r.pending || 0), 0);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8" style={{ color: "#F5F7FA" }}>
      <div className="mb-6">
        <h1 className="font-display text-4xl mb-1">Sample papers</h1>
        <p className="text-sm" style={C.muted}>
          Upload past papers and notes. Together with the KICD designs and the question bank they are what every AI feature
          learns from: the tutor, flash cards, hints, marking feedback, quizzes and teacher tools. Papers also teach how papers at each grade are set.
          Reading the files uses rules only, with no AI and no cost. Students never see the files, only what is taught from them.
        </p>
      </div>

      <section className="rounded-2xl p-5 mb-6" style={C.card}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="Grade">
            <select className={input} style={C.field} value={form.grade}
              onChange={(e) => setForm((f) => ({ ...f, grade: e.target.value, subject: "" }))}>
              <option value="">Choose…</option>
              {(meta?.grades || []).map((g) => <option key={g} value={g}>Grade {g}</option>)}
            </select>
          </Field>
          <Field label="Learning area">
            <select className={input} style={C.field} value={form.subject} disabled={!form.grade}
              onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}>
              <option value="">{form.grade ? "Choose…" : "Pick a grade first"}</option>
              {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
          <Field label="Type" hint="Auto tells notes from papers by their questions and marks.">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {[["auto", "Auto"], ["paper", "Paper"], ["notes", "Notes"], ["plans", "Lesson plans"]].map(([v, l]) => (
                <button key={v} type="button" onClick={() => setForm((f) => ({ ...f, doc_kind: v }))}
                  className="rounded-xl py-2.5 text-sm font-semibold" style={chip(form.doc_kind === v)}>{l}</button>
              ))}
            </div>
          </Field>
          <Field label="Source" hint="Auto reads the paper header (KNEC, KJSEA, KPSEA, KCSE).">
            <div className="grid grid-cols-3 gap-1.5">
              {[["auto", "Auto"], ["knec", "KNEC"], ["own", "Own"]].map(([v, l]) => (
                <button key={v} type="button" onClick={() => setForm((f) => ({ ...f, source_kind: v }))}
                  className="rounded-xl py-2.5 text-sm font-semibold" style={chip(form.source_kind === v)}>{l}</button>
              ))}
            </div>
          </Field>
          <Field label="Files" hint={`PDF, Word or photos, up to ${meta?.max_file_mb || 30} MB each.`}>
            <input ref={fileRef} type="file" multiple accept=".pdf,.docx,.png,.jpg,.jpeg,.webp,.tif,.tiff"
              onChange={(e) => setFiles(Array.from(e.target.files || []))}
              className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:px-3 file:py-2 file:text-sm file:font-semibold"
              style={C.muted} />
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-3 mt-4">
          <button onClick={upload} disabled={uploading || !form.grade || !form.subject || !files.length}
            className="flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50"
            style={{ background: "#0E7490", color: "#fff" }}>
            <Upload className="w-4 h-4" /> {uploading ? "Uploading…" : `Upload ${files.length || ""} ${files.length === 1 ? "file" : "files"}`}
          </button>
          {meta && !meta.ocr_available && (
            <span className="flex items-center gap-1.5 text-xs" style={{ color: "#F5C76B" }}>
              <AlertTriangle className="w-3.5 h-3.5" /> Scanned pages can&apos;t be read on this server. Upload typed PDFs or Word files where you can.
            </span>
          )}
        </div>
      </section>

      {error && <p role="alert" className="text-sm rounded-xl px-4 py-3 mb-4" style={{ color: "#F7A1A7", background: "rgba(240,113,120,0.10)" }}>{error}</p>}
      {notice && <p className="text-sm rounded-xl px-4 py-3 mb-4" style={{ color: "#5EE6C1", background: "rgba(32,184,166,0.10)" }}>{notice}</p>}

      <div className="flex flex-wrap items-center gap-2 mb-4">
        {[["papers", "Papers"], ["coverage", "Coverage"], ["review", `Review queue${pendingTotal ? ` (${pendingTotal})` : ""}`]].map(([v, l]) => (
          <button key={v} onClick={() => setTab(v)} className="rounded-full px-3.5 py-1.5 text-sm" style={chip(tab === v)}>{l}</button>
        ))}
        {tab === "papers" && (
          <label className="ml-auto flex items-center gap-2 text-xs" style={C.muted}>
            <input type="checkbox" checked={showRetired} onChange={(e) => setShowRetired(e.target.checked)} /> Show retired
          </label>
        )}
      </div>

      {tab === "papers" && <PaperList rows={rows} loading={loading} act={act} />}
      {tab === "coverage" && <Coverage coverage={coverage} />}
      {tab === "review" && <ReviewQueue onChange={() => load(true)} />}
    </div>
  );
}

function PaperList({ rows, loading, act }) {
  if (loading) return <div className="rounded-2xl p-6 text-sm" style={{ ...C.card, ...C.muted }}>Loading…</div>;
  if (!rows.length) return <div className="rounded-2xl p-6 text-sm" style={{ ...C.card, ...C.muted }}>Nothing uploaded yet. Upload the first paper or notes above.</div>;
  return (
    <ul className="rounded-2xl overflow-hidden" style={C.card}>
      {rows.map((r, i) => (
        <li key={r.id} className="flex flex-col sm:flex-row sm:items-start gap-3 px-4 sm:px-5 py-4" style={{ borderTop: i ? "1px solid #1F3350" : "none", opacity: r.retired ? 0.55 : 1 }}>
          <FileText className="w-5 h-5 shrink-0 mt-0.5 hidden sm:block" style={C.muted} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold truncate max-w-full">{r.file_name}</span>
              <Pill style={STATUS_STYLE[r.status]}>{r.status_label}</Pill>
              <Pill style={r.doc_kind === "notes" ? { color: "#C4B5FD", background: "rgba(167,139,250,0.14)" } : r.doc_kind === "plans" ? { color: "#86EFAC", background: "rgba(134,239,172,0.12)" } : { color: "#A9B9CC", background: "rgba(169,185,204,0.12)" }}>
                {r.doc_kind === "notes" ? "Notes" : r.doc_kind === "plans" ? "Lesson plans" : "Paper"}{r.doc_kind_auto ? "" : " (set)"}
              </Pill>
              <Pill style={r.source_kind === "knec" ? { color: "#9DB8FF", background: "rgba(120,150,255,0.12)" } : { color: "#A9B9CC", background: "rgba(169,185,204,0.12)" }}>
                {r.source_kind === "knec" ? "KNEC" : "Own"}{r.kind_override ? " (set)" : ""}
              </Pill>
              {r.retired && <Pill style={{ color: "#A9B9CC", background: "rgba(169,185,204,0.12)" }}>Retired</Pill>}
              {r.pending > 0 && <Pill style={{ color: "#F5C76B", background: "rgba(245,199,107,0.12)" }}>{r.pending} to review</Pill>}
            </div>
            <p className="text-sm" style={C.muted}>
              Grade {r.grade ?? "?"} · {r.subject?.name || r.subject_name || "Unmapped"}
              {r.pages ? ` · ${r.pages} pp` : ""}{r.publisher ? ` · ${r.publisher}` : ""}
            </p>
            {r.status === "learned" && r.doc_kind === "notes" && (
              <p className="text-xs mt-1" style={{ color: "#7F93AB" }}>
                {r.knowledge?.notes ?? 0} passages in the knowledge bank
                {r.knowledge?.notes ? ` · ${r.knowledge.notes - (r.knowledge.unmatched || 0)} filed under a sub-strand` : ""}
                {r.figures ? ` · ${r.figures} diagrams pulled out` : ""}
              </p>
            )}
            {r.status === "learned" && r.doc_kind !== "notes" && r.doc_kind !== "plans" && (
              <p className="text-xs mt-1" style={{ color: "#7F93AB" }}>
                {r.knowledge?.questions ? `${r.knowledge.questions} questions in the knowledge bank · ` : ""}
                {r.figures ? `${r.figures} diagrams pulled out · ` : ""}
                {r.items ?? 0} items · {r.total_marks ?? "?"} marks · {r.time || "time not stated"}
                {r.sections?.length ? ` · ${r.sections.map((s) => `${s.name} (${s.count})`).join(", ")}` : ""}
                {Object.keys(r.item_types || {}).length ? ` · ${Object.entries(r.item_types).map(([k, v]) => `${TYPE_LABEL[k] || k} ${v}`).join(", ")}` : ""}
                {r.diagrams?.items ? ` · ${r.diagrams.items} diagram items` : ""}
              </p>
            )}
            {r.status === "learned" && r.knowledge?.garbled > 0 && (
              <p className="text-xs mt-1" style={{ color: "#F5C76B" }}>
                {r.knowledge.garbled} passage{r.knowledge.garbled === 1 ? "" : "s"} look garbled (a scan or maths symbols) and are left out. A typed copy fixes this.
              </p>
            )}
            {r.error && <p className="text-xs mt-1" style={{ color: r.status === "failed" ? "#F7A1A7" : "#F5C76B" }}>{r.error}</p>}
          </div>
          <div className="flex gap-2 flex-wrap">
            {r.status !== "queued" && r.status !== "reading" && (
              <select aria-label="Type" value={r.doc_kind_auto ? "auto" : r.doc_kind} onChange={(e) => act(r, "kind", { doc_kind: e.target.value })}
                className="rounded-lg px-2 py-1.5 text-xs" style={C.field}>
                <option value="auto">Auto ({r.doc_kind === "notes" ? "notes" : r.doc_kind === "plans" ? "lesson plans" : "paper"})</option>
                <option value="paper">Paper</option>
                <option value="notes">Notes</option>
                <option value="plans">Lesson plans</option>
              </select>
            )}
            {r.status !== "queued" && r.status !== "reading" && r.doc_kind !== "notes" && r.doc_kind !== "plans" && (
              <select aria-label="Source" value={r.kind_override ? r.source_kind : "auto"} onChange={(e) => act(r, "kind", { source_kind: e.target.value })}
                className="rounded-lg px-2 py-1.5 text-xs" style={C.field}>
                <option value="auto">Auto ({r.source_kind === "knec" ? "KNEC" : "own"})</option>
                <option value="knec">KNEC</option>
                <option value="own">Own</option>
              </select>
            )}
            {r.has_file && (r.status === "failed" || r.status === "needs_text") && (
              <button onClick={() => act(r, "relearn")} className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold" style={C.btn}>
                <RefreshCw className="w-3.5 h-3.5" /> Try again
              </button>
            )}
            <button onClick={() => act(r, "retire", { retired: !r.retired })} className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold" style={C.btn}>
              {r.retired ? <><RotateCcw className="w-3.5 h-3.5" /> Restore</> : <><Archive className="w-3.5 h-3.5" /> Retire</>}
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Coverage({ coverage }) {
  const grades = [...new Set(coverage.map((c) => c.grade))].sort((a, b) => (a ?? 99) - (b ?? 99));
  const areas = [...new Set(coverage.map((c) => c.subject))].sort();
  const cell = (g, a) => coverage.find((c) => c.grade === g && c.subject === a);
  if (!coverage.length) return <div className="rounded-2xl p-6 text-sm" style={{ ...C.card, ...C.muted }}>Nothing learned yet.</div>;
  return (
    <div className="rounded-2xl overflow-x-auto" style={C.card}>
      <table className="w-full text-sm">
        <thead>
          <tr style={C.muted}>
            <th className="text-left font-semibold px-4 py-3">Learning area</th>
            {grades.map((g) => <th key={g} className="font-semibold px-3 py-3 text-center">Grade {g ?? "?"}</th>)}
          </tr>
        </thead>
        <tbody>
          {areas.map((a) => (
            <tr key={a} style={{ borderTop: "1px solid #1F3350" }}>
              <td className="px-4 py-2.5">{a}</td>
              {grades.map((g) => {
                const c = cell(g, a);
                return (
                  <td key={g} className="px-3 py-2.5 text-center"
                    title={c ? `${c.learned} papers and ${c.notes} notes learned of ${c.total} uploaded. Knowledge bank: ${c.passages} note passages, ${c.questions} past questions (${c.with_scheme} with marking points), ${c.filed} filed under a sub-strand.` : ""}>
                    {c ? (
                      <span className="inline-flex flex-col items-center leading-tight">
                        <span style={{ color: c.learned || c.notes ? "#5EE6C1" : "#F5C76B" }}>{c.learned}<span style={C.muted}> · </span>{c.notes}</span>
                        <span className="text-[10px]" style={{ color: "#7F93AB" }}>{c.passages + c.questions} in bank</span>
                      </span>
                    ) : <span style={{ color: "#3A4E66" }}>{"\u2013"}</span>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs px-4 py-3" style={{ color: "#7F93AB" }}>Papers · notes learned per grade and learning area, and how many passages and past questions are in the knowledge bank. Hover a cell for details. Retired files are not counted. An empty cell means the AI features have only the KICD design and the question bank to go on there.</p>
    </div>
  );
}

const SCHEME_LABEL = {
  official: "Scheme: official", checked: "Scheme: teacher-checked", draft: "Scheme: AI draft", none: "No marking scheme",
};
const SCHEME_STYLE = {
  official: { color: "#5EE6C1", background: "rgba(32,184,166,0.12)" },
  checked: { color: "#5EE6C1", background: "rgba(32,184,166,0.12)" },
  draft: { color: "#C4B5FD", background: "rgba(167,139,250,0.14)" },
  none: { color: "#F5C76B", background: "rgba(245,199,107,0.12)" },
};

// Diagram thumbnails need the login token, so they are fetched and shown as blob URLs.
function FigureThumb({ id, selected, onClick }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let alive = true;
    let made = "";
    fetchWithAuth(`${API}/admin/papers/figures/${id}/image/`)
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => {
        if (b && alive) {
          made = URL.createObjectURL(b);
          setUrl(made);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id]);
  return (
    <button type="button" onClick={onClick} className="rounded-lg overflow-hidden flex items-center justify-center w-24 h-24 shrink-0"
      style={{ background: "#fff", border: selected ? "3px solid #20B8A6" : "1px solid #24384F" }}>
      {url ? <img src={url} alt="Diagram from the paper" className="max-w-full max-h-full object-contain" /> : <ImageIcon className="w-5 h-5" style={{ color: "#7F93AB" }} />}
    </button>
  );
}

function FigurePicker({ paperId, value, onChange }) {
  const [figs, setFigs] = useState(null);
  useEffect(() => {
    fetchWithAuth(`${API}/admin/papers/${paperId}/figures/`).then((r) => r.json())
      .then((d) => setFigs(d.results || [])).catch(() => setFigs([]));
  }, [paperId]);
  if (figs === null) return null;
  if (!figs.length) {
    return <p className="text-xs mt-2" style={{ color: "#7F93AB" }}>No diagrams could be pulled out of this file. Add the image to the question after approving.</p>;
  }
  return (
    <div className="mt-3">
      <span className="block text-xs font-semibold uppercase tracking-wide mb-1.5" style={C.muted}>Diagram for this question</span>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {figs.map((f) => (
          <div key={f.id} className="flex flex-col items-center gap-1">
            <FigureThumb id={f.id} selected={value === f.id} onClick={() => onChange(value === f.id ? null : f.id)} />
            <span className="text-[10px]" style={{ color: "#7F93AB" }}>{f.page ? `page ${f.page}` : "diagram"}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ReviewQueue({ onChange }) {
  const [items, setItems] = useState([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [subs, setSubs] = useState({});      // "grade:subject" -> sub-strands
  const [edits, setEdits] = useState({});    // candidate id -> {substrand_id, correct_answer, question_text}
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetchWithAuth(`${API}/admin/papers/candidates/`);
      const d = await r.json();
      setItems(d.results || []);
      setCount(d.count || 0);
    } catch {
      setErr("Couldn't load the review queue.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const keys = [...new Set(items.map((c) => `${c.paper.grade}:${c.paper.subject_id}`))].filter((k) => !subs[k]);
    keys.forEach((k) => {
      const [g, s] = k.split(":");
      fetchWithAuth(`${API}/admin/papers/substrands/?grade=${g}&subject=${s}`).then((r) => r.json())
        .then((d) => setSubs((m) => ({ ...m, [k]: d.results || [] }))).catch(() => {});
    });
  }, [items, subs]);

  const edit = (id, k, v) => setEdits((e) => ({ ...e, [id]: { ...e[id], [k]: v } }));
  const [drafting, setDrafting] = useState(null);

  const draftScheme = async (c) => {
    setErr("");
    setDrafting(c.id);
    try {
      const r = await fetchWithAuth(`${API}/admin/papers/candidates/${c.id}/draft-scheme/`, { method: "POST", body: "{}" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Couldn't draft a scheme.");
      setItems((xs) => xs.map((x) => (x.id === c.id ? d : x)));
      setEdits((m) => ({ ...m, [c.id]: { ...m[c.id], correct_answer: undefined } }));
    } catch (e) {
      setErr(`Q${c.number}: ${e.message}`);
    } finally {
      setDrafting(null);
    }
  };

  const decide = async (c, action) => {
    setErr("");
    const e = edits[c.id] || {};
    const body = action === "approve" ? {
      substrand_id: e.substrand_id ?? c.substrand?.id,
      question_text: e.question_text ?? c.question_text,
      correct_answer: e.correct_answer ?? (c.qtype === "mcq" ? c.correct_answer : c.scheme),
      ...(e.figure_id ? { figure_id: e.figure_id } : {}),
    } : {};
    const r = await fetchWithAuth(`${API}/admin/papers/candidates/${c.id}/${action}/`, { method: "POST", body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return setErr(`Q${c.number}: ${d.error || "That didn't work."}`);
    setItems((xs) => xs.filter((x) => x.id !== c.id));
    setCount((n) => n - 1);
    onChange?.();
  };

  if (loading) return <div className="rounded-2xl p-6 text-sm" style={{ ...C.card, ...C.muted }}>Loading…</div>;
  return (
    <div>
      <p className="text-sm mb-3" style={C.muted}>
        Questions split out of your own and partner schools&apos; papers. Nothing is published until you approve it here.
        Approving files it as a normal question under the sub-strand you choose. {count > items.length ? `Showing ${items.length} of ${count}.` : ""}
      </p>
      {err && <p role="alert" className="text-sm rounded-xl px-4 py-3 mb-3" style={{ color: "#F7A1A7", background: "rgba(240,113,120,0.10)" }}>{err}</p>}
      {!items.length && <div className="rounded-2xl p-6 text-sm" style={{ ...C.card, ...C.muted }}>Nothing to review.</div>}
      <ul className="space-y-3">
        {items.map((c) => {
          const e = edits[c.id] || {};
          const options = subs[`${c.paper.grade}:${c.paper.subject_id}`] || [];
          return (
            <li key={c.id} className="rounded-2xl p-4 sm:p-5" style={C.card}>
              <div className="flex items-center gap-2 flex-wrap mb-2 text-xs" style={C.muted}>
                <span className="font-semibold" style={{ color: "#F5F7FA" }}>Q{c.number}</span>
                <span>· {c.paper.file_name || c.paper.title} · Grade {c.paper.grade} {c.paper.subject}</span>
                <Pill style={{ color: "#A9B9CC", background: "rgba(169,185,204,0.12)" }}>{c.qtype === "mcq" ? "MCQ" : "Structured"} · {c.marks} mk</Pill>
                {c.needs_figure && <Pill style={{ color: "#F5C76B", background: "rgba(245,199,107,0.12)" }}>Needs its figure: pick it below</Pill>}
                {c.qtype !== "mcq" && <Pill style={SCHEME_STYLE[c.scheme_status] || SCHEME_STYLE.none}>{SCHEME_LABEL[c.scheme_status] || SCHEME_LABEL.none}</Pill>}
              </div>
              <textarea value={e.question_text ?? c.question_text} onChange={(ev) => edit(c.id, "question_text", ev.target.value)}
                rows={Math.min(8, Math.max(2, Math.ceil((c.question_text || "").length / 90)))} className={`${input} mb-2`} style={C.field} />
              {c.qtype === "mcq" && (
                <div className="grid sm:grid-cols-2 gap-1.5 mb-2 text-sm">
                  {["A", "B", "C", "D"].filter((k) => c.options[k]).map((k) => (
                    <button key={k} type="button" onClick={() => edit(c.id, "correct_answer", k)}
                      className="text-left rounded-lg px-3 py-1.5"
                      style={(e.correct_answer ?? c.correct_answer) === k ? { background: "rgba(32,184,166,0.15)", border: "1px solid #20B8A6" } : C.btn}>
                      <b>{k}.</b> {c.options[k]}
                    </button>
                  ))}
                </div>
              )}
              {c.qtype !== "mcq" && (
                <Field label="Answer / marking scheme"
                  hint={c.scheme_status === "draft" ? "AI draft from the KICD design and your notes. Read and correct it before approving; it then counts as teacher-checked." : ""}>
                  <textarea value={e.correct_answer ?? c.scheme} onChange={(ev) => edit(c.id, "correct_answer", ev.target.value)}
                    rows={3} className={input} style={C.field} placeholder="No scheme found in the paper. Type the expected answer, or draft one." />
                </Field>
              )}
              {c.qtype !== "mcq" && !(e.correct_answer ?? c.scheme) && (
                <button onClick={() => draftScheme(c)} disabled={drafting === c.id}
                  className="mt-2 flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50" style={C.btn}>
                  <Sparkles className="w-3.5 h-3.5" /> {drafting === c.id ? "Drafting…" : "Draft a marking scheme"}
                </button>
              )}
              {c.needs_figure && (
                <FigurePicker paperId={c.paper.id} value={e.figure_id} onChange={(id) => edit(c.id, "figure_id", id)} />
              )}
              <div className="flex flex-col sm:flex-row gap-2 mt-3">
                <select value={e.substrand_id ?? c.substrand?.id ?? ""} onChange={(ev) => edit(c.id, "substrand_id", ev.target.value ? Number(ev.target.value) : null)}
                  className={`${input} sm:flex-1`} style={C.field}>
                  <option value="">Choose the sub-strand…</option>
                  {options.map((s) => <option key={s.id} value={s.id}>{s.strand} › {s.name}</option>)}
                </select>
                <div className="flex gap-2">
                  <button onClick={() => decide(c, "approve")} className="flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold" style={{ background: "#0E7490", color: "#fff" }}>
                    <Check className="w-4 h-4" /> Approve
                  </button>
                  <button onClick={() => decide(c, "reject")} className="flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold" style={{ ...C.btn, color: "#F7A1A7" }}>
                    <X className="w-4 h-4" /> Reject
                  </button>
                </div>
              </div>
              {c.substrand && !e.substrand_id && <p className="text-xs mt-1.5" style={{ color: "#7F93AB" }}>Suggested from keyword overlap; check it.</p>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
