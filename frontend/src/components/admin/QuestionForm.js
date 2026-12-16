"use client";
/* The one question form: new, edit and copy, from the question bank, the admin
   home page and inside a quiz. */
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Eye, Image as ImageIcon, Loader2, Pencil, Upload, X } from "lucide-react";
import { fetchWithAuth } from "@/lib/api";
import { renderMathHtml } from "@/lib/math";
import PhysicsFormulaBar from "@/components/PhysicsFormulaBar";
import FinancialStatementEditor from "@/components/FinancialStatementEditor";
import KicdDesignPanel from "@/components/KicdDesignPanel";
import TableBuilder, { makeDefaultTable } from "./TableBuilder";
import PartsBuilder, { makeDefaultPart, missingIn, STATEMENT_TYPES } from "./PartsBuilder";
import { GRADES, strandLabel, subLabel, useKicdStrands, useList, useSubstrands } from "./kicd";
import { splitPastedMcq } from "./pastedMcq";
import { joinPictures } from "./joinPictures";

const API = process.env.NEXT_PUBLIC_API_URL || "https://cbc-backend-production-c82c8087.up.railway.app/api";

const TYPES = [
  ["mcq", "Multiple choice"], ["structured", "Structured"], ["multipart", "Multipart (a, b, c)"],
  ["fill_blank", "Fill in the blank"], ["math", "Math"], ["essay", "Essay"], ["table", "Table"],
  ["financial_statement", "Financial statement"],
];
const MATH_FORMATS = [["open", "Open answer"], ["mcq", "Multiple choice"], ["table", "Table"], ["multipart", "Multipart"]];
const LETTERS = ["a", "b", "c", "d"];
const DRAFT = "ss-question-draft";
const PLACE = "ss-question-place";
const PLACE_KEYS = ["subject", "grade", "topic", "substrand", "difficulty", "question_type", "math_format", "hint_on"];

const EMPTY = {
  subject: "", grade: "", topic: "", substrand: "", passage_id: "", question_text: "", question_type: "mcq",
  math_format: "open", option_a: "", option_b: "", option_c: "", option_d: "", correct_answer: "", explanation: "", hint: "", hint_on: true,
  difficulty: "medium", max_marks: 1, table_data: null, parts: [], statement_subtype: "", marking_scheme: null,
};

const read = (key) => { try { return JSON.parse(localStorage.getItem(key)) || null; } catch { return null; } };
const write = (key, v) => { try { if (v) localStorage.setItem(key, JSON.stringify(v)); else localStorage.removeItem(key); } catch {} };
const str = (v) => (v == null ? "" : String(v));
const has = (v) => !!str(v).trim();

/** What kind of answer the form has to collect. */
const formatOf = (q) => (q.question_type === "math" ? q.math_format : q.question_type);

/** The chosen type always has something to fill in. */
function ready(q) {
  const f = formatOf(q);
  return {
    ...q,
    hint_on: q.hint_on !== false,
    parts: f === "multipart" && !q.parts.length ? [makeDefaultPart(0)] : q.parts,
    table_data: f === "table" && !q.table_data ? makeDefaultTable() : q.table_data,
  };
}

/** A blank question in the place last written for, or where the quiz says. */
function blank(defaults) {
  const start = { ...EMPTY, ...(read(PLACE) || {}) };
  if (defaults) Object.assign(start, { topic: "", substrand: "" }, defaults);
  return ready(start);
}

function fromServer(d) {
  const q = { ...EMPTY };
  Object.keys(EMPTY).forEach((k) => { if (d[k] != null) q[k] = d[k]; });
  ["subject", "grade", "topic", "substrand"].forEach((k) => { q[k] = str(d[k]); });
  q.passage_id = str(d.passage?.id);
  q.math_format = d.question_type !== "math" ? "open"
    : d.option_a ? "mcq" : d.table_data ? "table" : d.parts?.length ? "multipart" : "open";
  return ready(q);
}

/** Things that must be there before it can be saved. */
function needed(q, images) {
  const out = [];
  const f = formatOf(q);
  if (!q.subject) out.push("learning area");
  if (!q.grade) out.push("grade");
  if (!q.topic) out.push("strand");
  if (!has(q.question_text)) out.push(f === "multipart" ? "introduction" : "question");
  if (f === "mcq") {
    const filled = LETTERS.filter((l) => has(q[`option_${l}`]) || images[`option_${l}_image`]?.url);
    if (filled.length < 2) out.push("at least two options");
    if (!has(q.correct_answer)) out.push("the correct option");
  }
  if (["open", "fill_blank"].includes(f) && !has(q.correct_answer)) out.push("correct answer");
  if (f === "multipart" && q.parts.some((p) => !has(p.question_text))) out.push("the question in every part");
  if (f === "financial_statement" && !q.statement_subtype) out.push("statement type");
  return out;
}

const box = "w-full text-sm border border-gray-300 rounded-lg px-3 py-2.5 bg-white";
const caption = "block text-xs font-semibold text-gray-600 mb-1";
const chosen = (on) => (on
  ? { background: "#0F766E", borderColor: "#0F766E", color: "#fff" }
  : { borderColor: "var(--border)", color: "var(--text-muted)" });
const red = { background: "#B91C1C", color: "#fff" };

function Select({ label, value, onChange, options, empty, disabled }) {
  return (
    <label className="block min-w-0">
      <span className={caption}>{label}</span>
      <select className={box} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
        {empty != null && <option value="">{empty}</option>}
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
}

function FilePick({ label, onPick, children, className, many }) {
  return (
    <label className={className} title={label}>
      {children}
      <input type="file" accept="image/*" multiple={!!many} className="hidden" aria-label={label}
        onChange={(e) => { onPick(many ? [...e.target.files] : e.target.files?.[0]); e.target.value = ""; }} />
    </label>
  );
}

function Picture({ url, label, onClear, className }) {
  return (
    <div className="relative inline-block">
      <img src={url} alt={label} className={`rounded-lg border border-gray-200 ${className}`} />
      <button type="button" onClick={onClear} aria-label={`Remove: ${label}`} style={red} className="absolute -right-2 -top-2 rounded-full p-1.5">
        <X className="h-3 w-3" />
      </button>
    </div>
  );
}

function PictureBox({ label, hint, picture, onPick, onClear, busy }) {
  const shown = picture?.list?.map((x) => x.url) || (picture?.url ? [picture.url] : []);
  return (
    <div className="min-w-0">
      <span className={caption}>{label}s</span>
      {shown.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-4 pt-2">
          {shown.map((url, i) => <Picture key={url} url={url} label={`${label} ${i + 1}`} onClear={() => onClear(i)} className="max-h-28" />)}
        </div>
      )}
      <FilePick many label={label} onPick={onPick}
        className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-dashed border-gray-300 px-3 py-3 text-sm text-gray-500">
        {busy ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : <Upload className="h-4 w-4 shrink-0" />}
        {shown.length ? "Add another picture" : hint}
      </FilePick>
      {shown.length > 1 && <span className="mt-1 block text-xs text-gray-500">Learners see them one under the other, in this order.</span>}
    </div>
  );
}

function Preview({ q, images }) {
  const html = (t) => ({ __html: renderMathHtml(str(t)) });
  const f = formatOf(q);
  const options = (src, pics) => LETTERS.filter((l) => has(src[`option_${l}`]) || pics?.[`option_${l}_image`]?.url).map((l) => {
    const right = str(src.correct_answer).trim().toUpperCase() === l.toUpperCase();
    return (
      <li key={l} className="rounded-lg border px-3 py-2 text-sm" style={{ borderColor: right ? "#3CCB8B" : "var(--border)" }}>
        <b>{l.toUpperCase()}.</b> <span dangerouslySetInnerHTML={html(src[`option_${l}`])} />
        {pics?.[`option_${l}_image`]?.url && <img src={pics[`option_${l}_image`].url} alt="" className="mt-1 max-h-24 rounded" />}
      </li>
    );
  });
  const answer = /[\\^]/.test(q.correct_answer) && !q.correct_answer.includes("$") ? `$${q.correct_answer}$` : q.correct_answer;
  return (
    <div className="space-y-4 text-gray-900">
      <div className="whitespace-pre-line text-base" dangerouslySetInnerHTML={html(q.question_text || "No question yet")} />
      {images.question_image?.url && <img src={images.question_image.url} alt="" className="max-h-64 rounded-lg" />}
      {f === "mcq" && <ul className="space-y-2">{options(q, images)}</ul>}
      {f === "multipart" && q.parts.map((p, i) => (
        <div key={i} className="rounded-lg border border-gray-200 p-3">
          <p className="text-sm">
            <b>({str(p.part_label).replace(/[).]+$/, "")})</b> <span dangerouslySetInnerHTML={html(p.question_text)} />{" "}
            <span className="text-xs text-gray-500">[{p.max_marks || 1}]</span>
          </p>
          {p.question_type === "mcq" ? <ul className="mt-2 space-y-2">{options(p)}</ul>
            : has(p.correct_answer) && <p className="mt-2 text-sm"><b>Answer:</b> <span dangerouslySetInnerHTML={html(p.correct_answer)} /></p>}
          {has(p.explanation) && <p className="mt-2 whitespace-pre-line text-sm text-gray-600" dangerouslySetInnerHTML={html(p.explanation)} />}
        </div>
      ))}
      {f !== "mcq" && f !== "multipart" && has(q.correct_answer) && (
        <p className="text-sm"><b>Answer:</b> <span dangerouslySetInnerHTML={html(answer)} /></p>
      )}
      {has(q.explanation) && (
        <div className="rounded-lg border border-gray-200 p-3">
          <p className={caption}>Marking scheme / explanation</p>
          <div className="whitespace-pre-line text-sm" dangerouslySetInnerHTML={html(q.explanation)} />
        </div>
      )}
      {images.explanation_image?.url && <img src={images.explanation_image.url} alt="" className="max-h-48 rounded-lg" />}
    </div>
  );
}

/**
 * question  - edit this one (the full question is loaded by its id)
 * copyOf    - start a new one from this one
 * defaults  - {subject, grade, topic, substrand} for a new one
 * onSaved(question, { isNew, another }) - the form stays open when `another`
 */
export default function QuestionForm({ question, copyOf, defaults, onClose, onSaved }) {
  const source = question || copyOf;
  const isNew = !question;
  const [draft] = useState(() => (source ? null : read(DRAFT)));
  const [q, setQ] = useState(() => (source ? fromServer(source) : ready({ ...blank(defaults), ...(draft || {}), ...(defaults || {}) })));
  const [restored, setRestored] = useState(!!draft);
  const [images, setImages] = useState({});        // field -> { url, file }, or { gone: true } to delete it
  const [loading, setLoading] = useState(!!source);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [asking, setAsking] = useState(false);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState(null);          // { text, undo }
  const [preview, setPreview] = useState(false);
  const [field, setField] = useState("question_text");
  const [round, setRound] = useState(0);           // a new question gets a fresh parts editor
  const boxRef = useRef(null);
  const topRef = useRef(null);

  const subjects = useList(`${API}/subjects/`);
  const official = useKicdStrands(q.subject, q.grade);
  const others = useList(q.subject && q.grade ? `${API}/topics/?subject=${q.subject}&grade=${q.grade}` : null);
  const strands = official.length ? official : others;
  const subs = useSubstrands(q.topic);
  const [passages, setPassages] = useState([]);

  useEffect(() => {
    fetchWithAuth(`${API}/admin/passages/`).then((r) => (r.ok ? r.json() : []))
      .then((d) => setPassages(Array.isArray(d) ? d : d.results || [])).catch(() => {});
  }, []);

  const sourceId = source?.id;
  useEffect(() => {
    if (!sourceId) return undefined;
    let live = true;
    fetchWithAuth(`${API}/admin/questions/${sourceId}/`)
      .then((r) => { if (!r.ok) throw new Error(); return r.json(); })
      .then((d) => {
        if (!live) return;
        setQ(fromServer(d));
        if (isNew) {
          setDirty(true);
          setNote({ text: "A copy. Change what you need, then save. Pictures are not copied." });
        } else {
          const pics = {};
          ["question_image", "explanation_image", ...LETTERS.map((l) => `option_${l}_image`)]
            .forEach((k) => { if (d[`${k}_url`]) pics[k] = { url: d[`${k}_url`] }; });
          setImages(pics);
        }
        setLoading(false);
      })
      .catch(() => { if (live) setError("This question could not be loaded. Close and try again."); });
    return () => { live = false; };
  }, [sourceId, isNew]);

  // An unfinished new question survives a closed tab or a lost network.
  useEffect(() => {
    if (!isNew || !dirty) return undefined;
    const t = setTimeout(() => {
      const started = ["question_text", "explanation", "option_a"].some((k) => has(q[k])) || q.parts.some((p) => has(p.question_text));
      write(DRAFT, started ? q : null);
    }, 400);
    return () => clearTimeout(t);
  }, [q, isNew, dirty]);

  // The page behind must not scroll.
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = before; };
  }, []);

  const set = (patch) => { setQ((p) => ({ ...p, ...patch })); setDirty(true); setError(""); };
  // Nothing typed is thrown away when the type changes; only what the chosen
  // type uses is saved.
  const changeFormat = (patch) => { setQ((p) => ready({ ...p, ...patch })); setDirty(true); };
  const typing = (name) => ({
    value: q[name] ?? "",
    onChange: (e) => set({ [name]: e.target.value }),
    onFocus: (e) => { boxRef.current = e.target; setField(name); },
  });

  // Question and explanation pictures: any number, joined into one.
  const [joining, setJoining] = useState("");
  const setPictures = async (name, list) => {
    setDirty(true);
    setError("");
    if (!list.length) { unpick(name); return; }
    if (list.length === 1) {
      setImages((p) => ({ ...p, [name]: { url: list[0].url, ...(list[0].file ? { file: list[0].file } : {}) } }));
      return;
    }
    setJoining(name);
    try {
      const file = await joinPictures(list.map((x) => x.file || x.url));
      setImages((p) => ({ ...p, [name]: { file, url: URL.createObjectURL(file), list } }));
    } catch (e) { setError(e.message); } finally { setJoining(""); }
  };
  const listOf = (name) => images[name]?.list || (images[name]?.url ? [{ url: images[name].url, file: images[name].file }] : []);
  const addPictures = (name, files) => {
    if (joining || !files.length) return;
    if (files.some((f) => !f.type.startsWith("image/"))) { setError("That file is not a picture."); return; }
    if (files.some((f) => f.size > 5 * 1024 * 1024)) { setError("A picture is over 5 MB. Use a smaller one."); return; }
    const list = [...listOf(name), ...files.map((file) => ({ file, url: URL.createObjectURL(file) }))];
    if (list.length > 6) { setError("Up to 6 pictures."); return; }
    setPictures(name, list);
  };
  const dropPicture = (name, i) => { if (!joining) setPictures(name, listOf(name).filter((_, n) => n !== i)); };

  const pick = (name, file) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) { setError("That file is not a picture."); return; }
    if (file.size > 5 * 1024 * 1024) { setError("That picture is over 5 MB. Use a smaller one."); return; }
    setImages((p) => ({ ...p, [name]: { file, url: URL.createObjectURL(file) } }));
    setDirty(true);
    setError("");
  };
  const unpick = (name) => { setImages((p) => ({ ...p, [name]: { gone: true } })); setDirty(true); };

  const pastePicture = (e) => {
    const file = [...(e.clipboardData?.files || [])].find((f) => f.type.startsWith("image/"));
    if (!file || preview || loading) return;
    e.preventDefault();
    addPictures(field === "explanation" ? "explanation_image" : "question_image", [file]);
  };
  const pasteQuestion = (e) => {
    if (LETTERS.some((l) => has(q[`option_${l}`])) || formatOf(q) === "multipart") return;
    const got = splitPastedMcq(e.clipboardData?.getData("text/plain"));
    if (!got) return;
    e.preventDefault();
    const before = q;
    set({
      ...got,
      question_text: has(q.question_text) ? `${q.question_text}\n${got.question_text}` : got.question_text,
      explanation: has(q.explanation) ? q.explanation : got.explanation,
      hint: has(q.hint) ? q.hint : got.hint,
      ...(q.question_type === "math" ? { math_format: "mcq" } : { question_type: "mcq" }),
    });
    setNote({
      text: `Question and options filled in from your paste.${got.correct_answer ? "" : " Now tap the correct letter."}`,
      undo: () => { setQ(before); setNote(null); },
    });
  };

  const format = formatOf(q);
  const missing = needed(q, images);
  const right = format === "mcq" ? str(q[`option_${str(q.correct_answer).trim().toLowerCase()}`]) : format === "multipart" ? "" : str(q.correct_answer);
  const tellsAnswer = q.hint_on && right.trim().length > 2 && str(q.hint).toLowerCase().includes(right.trim().toLowerCase());
  const partsTotal = q.parts.reduce((s, p) => s + (Number(p.max_marks) || 1), 0);
  const unfinished = format === "multipart" ? q.parts.filter((p) => missingIn(p).length).length : 0;
  const shownPassages = useMemo(
    () => passages.filter((p) => str(p.id) === q.passage_id || (str(p.subject) === q.subject && str(p.grade) === q.grade)),
    [passages, q.subject, q.grade, q.passage_id]);
  // Older written questions may hold a short answer beside the marking scheme.
  const showAnswer = ["open", "fill_blank"].includes(format)
    || (["structured", "essay"].includes(format) && has(source?.correct_answer));

  const startAgain = (next, message) => {
    setQ(next);
    setImages({});
    setTried(false);
    setRestored(false);
    setPreview(false);
    setDirty(false);
    setRound((n) => n + 1);
    setNote(message ? { text: message } : null);
    topRef.current?.scrollTo({ top: 0 });
  };

  const save = async (another) => {
    if (saving || loading || joining) return;
    setTried(true);
    setAsking(false);
    if (missing.length) { setPreview(false); return; }
    setSaving(true);
    setError("");
    const fd = new FormData();
    const put = (k, v) => fd.append(k, v ?? "");
    put("topic", q.topic);
    if (q.substrand || !isNew) put("substrand", q.substrand);
    put("question_text", q.question_text.trim());
    put("question_type", q.question_type);
    put("difficulty", q.difficulty);
    put("explanation", str(q.explanation).trim());
    put("hint", str(q.hint).trim());
    put("hint_on", q.hint_on ? "true" : "false");
    put("max_marks", format === "multipart" ? partsTotal : Math.max(1, parseInt(q.max_marks, 10) || 1));
    LETTERS.forEach((l) => put(`option_${l}`, format === "mcq" ? str(q[`option_${l}`]).trim() : ""));
    if (format === "mcq") put("correct_answer", str(q.correct_answer).trim().toUpperCase());
    else if (showAnswer) put("correct_answer", str(q.correct_answer).trim());
    if (format === "table") put("table_data", JSON.stringify(q.table_data));
    // A maths question with a table is read as a table question: drop the old one.
    else if (q.question_type === "math" && !isNew && q.table_data) put("table_data", "null");
    if (format === "financial_statement") {
      put("statement_subtype", q.statement_subtype);
      if (q.marking_scheme) put("marking_scheme", JSON.stringify(q.marking_scheme));
    }
    if (format === "multipart") put("parts", JSON.stringify(q.parts));
    if (q.passage_id || !isNew) put("passage_id", q.passage_id);
    Object.entries(images).forEach(([k, v]) => {
      if (v.file) fd.append(k, v.file);
      else if (v.gone && !isNew) fd.append(k === "question_image" ? "delete_image" : `delete_${k}`, "true");
    });
    try {
      const res = await fetchWithAuth(`${API}/admin/questions/${isNew ? "create" : question.id}/`, { method: isNew ? "POST" : "PUT", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.detail || Object.values(data).flat().filter((x) => typeof x === "string").join(" ")
          || `The question was not saved (error ${res.status}).`);
        return;
      }
      if (isNew) {
        write(DRAFT, null);
        write(PLACE, Object.fromEntries(PLACE_KEYS.map((k) => [k, q[k]])));
      }
      onSaved?.(data, { isNew, another });
      if (!another) { onClose(); return; }
      const keep = Object.fromEntries([...PLACE_KEYS, "passage_id", "max_marks"].map((k) => [k, q[k]]));
      startAgain(ready({ ...EMPTY, ...keep }), "Saved. Write the next one.");
    } catch {
      setError(isNew ? "No network. Your question is kept on this device, so try again." : "No network. Try again.");
    } finally {
      setSaving(false);
    }
  };

  // A new question is kept as a draft, so closing it loses nothing typed.
  const close = () => { if (dirty && !isNew) setAsking(true); else onClose(); };

  return (
    <div className="fixed inset-0 z-[205] flex items-stretch justify-center bg-black/60 sm:items-center sm:p-4" role="dialog" aria-modal="true"
      aria-label={isNew ? "New question" : "Edit question"} onPaste={pastePicture}
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); save(false); }
        if (e.key === "Escape") close();
      }}>
      <div className="flex w-full max-w-3xl flex-col overflow-hidden bg-white sm:max-h-[92vh] sm:rounded-2xl">
        <div className="flex items-center gap-2 border-b border-gray-200 px-4 py-3">
          <h2 className="mr-auto text-lg font-bold text-gray-900">{question ? "Edit question" : copyOf ? "Copy of a question" : "New question"}</h2>
          <button type="button" onClick={() => setPreview(!preview)}
            className="flex items-center gap-1.5 rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700">
            {preview ? <><Pencil className="h-4 w-4" /> Write</> : <><Eye className="h-4 w-4" /> Preview</>}
          </button>
          <button type="button" onClick={close} aria-label="Close" className="rounded-lg p-2 text-gray-500"><X className="h-5 w-5" /></button>
        </div>

        <div ref={topRef} className="flex-1 space-y-4 overflow-y-auto p-4">
          {note && (
            <p className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-700">
              <span className="mr-auto">{note.text}</span>
              {note.undo && <button type="button" onClick={note.undo} className="font-semibold text-indigo-700">Undo</button>}
              <button type="button" onClick={() => setNote(null)} aria-label="Hide message"><X className="h-4 w-4" /></button>
            </p>
          )}
          {restored && (
            <p className="flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-700">
              <span className="mr-auto">You had not finished this question. Add its pictures again if it had any.</span>
              <button type="button" className="shrink-0 font-semibold text-indigo-700"
                onClick={() => { write(DRAFT, null); startAgain(blank(defaults)); }}>Start a new one</button>
            </p>
          )}

          {loading ? (
            <div className="flex justify-center py-20">{!error && <Loader2 className="h-8 w-8 animate-spin text-gray-400" />}</div>
          ) : preview ? <Preview q={q} images={images} /> : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Select label="Learning area" value={q.subject} empty="Choose" options={subjects.map((s) => [s.id, s.name])}
                  onChange={(v) => set({ subject: v, topic: "", substrand: "", passage_id: "" })} />
                <Select label="Grade" value={q.grade} empty="Choose" options={GRADES.map((g) => [g, `Grade ${g}`])}
                  onChange={(v) => set({ grade: v, topic: "", substrand: "", passage_id: "" })} />
                <Select label="Strand" value={q.topic} disabled={!q.subject || !q.grade}
                  empty={q.subject && q.grade ? "Choose" : "Learning area and grade first"}
                  options={[
                    ...(q.topic && !strands.some((t) => str(t.id) === q.topic) ? [[q.topic, source?.topic_name || "Current strand"]] : []),
                    ...strands.map((t) => [t.id, strandLabel(t)]),
                  ]}
                  onChange={(v) => set({ topic: v, substrand: "" })} />
                <Select label="Sub-strand" value={q.substrand} disabled={!subs.length} empty={q.topic && !subs.length ? "None" : "Choose"}
                  options={subs.map((s) => [s.id, subLabel(s)])} onChange={(v) => set({ substrand: v })} />
              </div>
              <KicdDesignPanel key={q.substrand} defaultOpen={false}
                substrand={subs.find((s) => str(s.id) === q.substrand && (s.learning_outcomes?.length || s.inquiry_questions?.length))} />

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="col-span-2 sm:col-span-1">
                  <Select label="Type" value={q.question_type} options={TYPES} onChange={(v) => changeFormat({ question_type: v })} />
                </div>
                <Select label="Difficulty" value={q.difficulty} options={[["easy", "Easy"], ["medium", "Medium"], ["hard", "Hard"]]}
                  onChange={(v) => set({ difficulty: v })} />
                {format === "multipart" ? (
                  <div>
                    <span className={caption}>Marks</span>
                    <p className="px-1 py-2.5 text-sm text-gray-700">{partsTotal} (from the parts)</p>
                  </div>
                ) : (
                  <label className="block">
                    <span className={caption}>Marks</span>
                    <input type="number" min={1} inputMode="numeric" className={box} value={q.max_marks} onChange={(e) => set({ max_marks: e.target.value })} />
                  </label>
                )}
              </div>
              {q.question_type === "math" && (
                <div className="flex flex-wrap gap-2" role="group" aria-label="How it is answered">
                  {MATH_FORMATS.map(([v, l]) => (
                    <button key={v} type="button" aria-pressed={q.math_format === v} onClick={() => changeFormat({ math_format: v })}
                      className="rounded-lg border px-3 py-2 text-sm font-semibold" style={chosen(q.math_format === v)}>{l}</button>
                  ))}
                </div>
              )}
              {shownPassages.length > 0 && (
                <Select label="Reading passage (optional)" value={q.passage_id} empty="No passage"
                  options={shownPassages.map((p) => [p.id, p.title])} onChange={(v) => set({ passage_id: v })} />
              )}

              <div>
                <PhysicsFormulaBar value={q[field] || ""} onChange={(v) => set({ [field]: v })} textareaRef={boxRef} />
                <label className="block">
                  <span className={caption}>{format === "multipart" ? "Introduction (shown above all the parts)" : "Question"}</span>
                  <textarea rows={4} className={box} {...typing("question_text")} onPaste={pasteQuestion} />
                </label>
                <p className="mt-1 text-xs text-gray-500">
                  Maths goes between $ signs.
                  {format !== "multipart" && " Paste a question together with its A, B, C, D and the options fill in by themselves."}
                </p>
              </div>

              {format === "mcq" && (
                <div className="space-y-2">
                  <span className={caption}>Options (tap the letter of the correct one)</span>
                  {LETTERS.map((l) => {
                    const L = l.toUpperCase();
                    const name = `option_${l}_image`;
                    const right = str(q.correct_answer).trim().toUpperCase() === L;
                    return (
                      <div key={l} className="space-y-2">
                        <div className="flex items-center gap-2">
                          <button type="button" aria-pressed={right} aria-label={`Option ${L} is correct`} onClick={() => set({ correct_answer: L })}
                            className="h-10 w-10 shrink-0 rounded-lg border text-sm font-bold" style={chosen(right)}>{L}</button>
                          <input className={box} aria-label={`Option ${L}`} {...typing(`option_${l}`)} />
                          <FilePick label={`Picture for option ${L}`} onPick={(f) => pick(name, f)}
                            className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-gray-200 text-gray-500">
                            <ImageIcon className="h-4 w-4" />
                          </FilePick>
                        </div>
                        {images[name]?.url && (
                          <div className="ml-12"><Picture url={images[name].url} label={`Option ${L} picture`} onClear={() => unpick(name)} className="h-20" /></div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {format === "multipart" && <PartsBuilder key={round} parts={q.parts} onChange={(parts) => set({ parts })} />}
              {format === "table" && <TableBuilder value={q.table_data || makeDefaultTable()} onChange={(table_data) => set({ table_data })} />}
              {format === "financial_statement" && (
                <div className="space-y-3">
                  <Select label="Statement" value={q.statement_subtype} empty="Choose" options={STATEMENT_TYPES}
                    onChange={(v) => set({ statement_subtype: v, marking_scheme: null })} />
                  {q.statement_subtype && (
                    <FinancialStatementEditor subtype={q.statement_subtype} value={q.marking_scheme} onChange={(marking_scheme) => set({ marking_scheme })} />
                  )}
                </div>
              )}
              {showAnswer && (
                <label className="block">
                  <span className={caption}>Correct answer</span>
                  <textarea rows={2} className={box} {...typing("correct_answer")} />
                </label>
              )}

              <label className="block">
                <span className={caption}>{format === "multipart" ? "Explanation for the whole question (optional)" : "Marking scheme / explanation"}</span>
                <textarea rows={["structured", "essay"].includes(format) ? 8 : 5} className={box} {...typing("explanation")} />
                <span className="mt-1 block text-xs text-gray-500">For a video, paste the YouTube link on its own line at the end.</span>
              </label>

              <div className="rounded-lg border border-gray-200 p-3">
                <button type="button" role="switch" aria-checked={!!q.hint_on} onClick={() => set({ hint_on: !q.hint_on })}
                  className="flex min-h-[44px] w-full items-center justify-between gap-3 text-left">
                  <span>
                    <span className="block text-sm font-semibold text-gray-800">Hint for learners</span>
                    <span className="block text-xs text-gray-500">
                      {q.hint_on ? "On: learners see the Hint button on this question." : "Off: no Hint button on this question."}
                    </span>
                  </span>
                  <span aria-hidden="true" className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${q.hint_on ? "bg-indigo-600" : "bg-gray-400"}`}>
                    <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform ${q.hint_on ? "translate-x-5" : ""}`} />
                  </span>
                </button>
                {q.hint_on && (
                  <label className="mt-2 block">
                    <span className={caption}>Your hint (leave empty for an automatic one)</span>
                    <textarea rows={2} className={box} {...typing("hint")} placeholder="Point the way without giving the answer" />
                    {tellsAnswer && <span className="mt-1 block text-xs font-medium text-red-600">This hint contains the answer.</span>}
                  </label>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <PictureBox label="Question picture" hint="Choose or paste pictures" picture={images.question_image}
                  busy={joining === "question_image"} onPick={(f) => addPictures("question_image", f)} onClear={(i) => dropPicture("question_image", i)} />
                <PictureBox label="Explanation picture" hint="Shown with the feedback" picture={images.explanation_image}
                  busy={joining === "explanation_image"} onPick={(f) => addPictures("explanation_image", f)} onClear={(i) => dropPicture("explanation_image", i)} />
              </div>
            </>
          )}
        </div>

        <div className="space-y-2 border-t border-gray-200 p-3">
          {error && <p role="alert" className="text-sm font-medium text-red-600">{error}</p>}
          {tried && missing.length > 0 && (
            <p role="alert" className="flex items-start gap-1.5 text-sm font-medium text-amber-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> Still needed: {missing.join(", ")}.
            </p>
          )}
          {!missing.length && unfinished > 0 && (
            <p className="text-sm text-amber-700">{unfinished} {unfinished === 1 ? "part is" : "parts are"} not finished. You can still save.</p>
          )}
          {asking ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-auto text-sm font-medium text-gray-900">Close without saving your changes?</span>
              <button type="button" onClick={() => setAsking(false)} className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-700">Keep editing</button>
              <button type="button" onClick={onClose} style={red} className="rounded-lg px-4 py-2.5 text-sm font-semibold">Close</button>
            </div>
          ) : (
            <div className="flex gap-2">
              {isNew && (
                <button type="button" onClick={() => save(true)} disabled={saving || loading}
                  className="flex-1 rounded-lg border border-gray-300 px-3 py-3 text-sm font-semibold text-gray-700 disabled:opacity-50">Save and add another</button>
              )}
              <button type="button" onClick={() => save(false)} disabled={saving || loading} style={chosen(true)}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-3 text-sm font-semibold disabled:opacity-50">
                {saving && <Loader2 className="h-4 w-4 animate-spin" />} {saving ? "Saving" : "Save"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
