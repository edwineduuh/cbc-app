"use client";
/* The parts of a multipart question: one line per part, one part open at a
   time. The only parts editor - every admin question form uses it. */
import { useRef, useState } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, ChevronDown, ChevronRight, Copy, Plus, Trash2 } from "lucide-react";
import PhysicsFormulaBar from "@/components/PhysicsFormulaBar";
import FinancialStatementEditor from "@/components/FinancialStatementEditor";
import TableBuilder, { makeDefaultTable } from "@/components/admin/TableBuilder";

const PART_TYPES = [
  { value: "structured", label: "Structured" },
  { value: "mcq", label: "MCQ" },
  { value: "fill_blank", label: "Fill Blank" },
  { value: "math", label: "Math" },
  { value: "essay", label: "Essay" },
  { value: "table", label: "Table" },
  { value: "financial_statement", label: "Financial Statement" },
];

export const STATEMENT_TYPES = [
  ["balance_sheet", "Balance Sheet"], ["trading_account", "Trading / P&L Account"], ["t_account", "T-Account / Ledger"],
  ["income_statement", "Income Statement"], ["cash_flow", "Cash Flow Statement"], ["trial_balance", "Trial Balance"],
];

const letter = (i) => String.fromCharCode(97 + i);
const ROMAN = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii"];

export function makeDefaultPart(index) {
  return {
    part_label: letter(index),
    question_text: "",
    question_type: "structured",
    correct_answer: "",
    max_marks: 1,
    explanation: "",
    marking_scheme: null,
    table_data: null,
    statement_subtype: "",
  };
}

/** Labels put back in order after a part is added, moved or removed, in the
 *  style the question already uses: a, b / a), b) / 1, 2 / i, ii. `before` is
 *  the list as it was. Labels typed by hand, like "a(i)", are left alone. */
export function relabel(parts, before) {
  const was = before.map((p) => String(p.part_label || "").trim());
  const tail = was.length && /[).]$/.test(was[0]) ? was[0].slice(-1) : "";
  if (!was.every((l) => l.endsWith(tail))) return parts;
  const bare = was.map((l) => (tail ? l.slice(0, -1) : l));
  let name = null;
  if (bare[0] === "i" && bare.every((l) => ROMAN.includes(l))) name = (i) => ROMAN[i] || String(i + 1);
  else if (bare.length && bare.every((l) => /^\d+$/.test(l))) name = (i) => String(i + 1);
  else if (bare.every((l) => /^[a-z]$/.test(l))) name = letter;
  return name ? parts.map((p, i) => ({ ...p, part_label: name(i) + tail })) : parts;
}

const plain = (label) => String(label || "?").replace(/[).]+$/, "");

/** What a part still needs before a learner can answer it and be marked. */
export function missingIn(part) {
  const has = (v) => !!String(v || "").trim();
  const out = [];
  if (!has(part.question_text)) out.push("question");
  if (part.question_type === "mcq") {
    if (!has(part.option_a) || !has(part.option_b)) out.push("options");
    if (!has(part.correct_answer)) out.push("correct answer");
  } else if (part.question_type === "table") {
    if (!part.table_data) out.push("table");
  } else if (part.question_type === "financial_statement") {
    if (!part.statement_subtype || !part.marking_scheme) out.push("statement");
  } else if (!has(part.correct_answer) && !has(part.explanation)) out.push("answer");
  return out;
}

const box = "w-full text-sm border border-gray-300 rounded-lg px-3 py-2 bg-white";
const caption = "block text-xs font-semibold text-gray-600 mb-1";

function IconButton({ label, onClick, disabled, danger, children }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled}
      className={`w-9 h-9 flex items-center justify-center rounded-lg border border-gray-200 disabled:opacity-30 ${
        danger ? "text-red-500 hover:bg-red-50" : "text-gray-600 hover:bg-gray-100"}`}>
      {children}
    </button>
  );
}

function PartForm({ part, set }) {
  // One symbol bar: it writes into whichever box was typed in last.
  const [field, setField] = useState("question_text");
  const boxRef = useRef(null);
  const typing = (name) => ({
    value: part[name] || "",
    onChange: (e) => set({ [name]: e.target.value }),
    onFocus: (e) => { boxRef.current = e.target; setField(name); },
  });
  const type = part.question_type || "structured";
  const written = !["mcq", "table", "financial_statement"].includes(type);

  return (
    <div className="space-y-3 border-t border-gray-200 p-3">
      <div className="flex flex-wrap items-end gap-3">
        <label>
          <span className={caption}>Label</span>
          <input className={`${box} !w-16 text-center`} maxLength={10} value={part.part_label || ""}
            onChange={(e) => set({ part_label: e.target.value })} />
        </label>
        <label className="flex-1 min-w-[140px]">
          <span className={caption}>Type</span>
          <select className={box} value={type}
            onChange={(e) => set({
              question_type: e.target.value,
              ...(e.target.value === "table" && !part.table_data ? { table_data: makeDefaultTable() } : {}),
            })}>
            {PART_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </label>
        <label>
          <span className={caption}>Marks</span>
          <input type="number" min={1} className={`${box} !w-20 text-center`} value={part.max_marks ?? 1}
            onChange={(e) => set({ max_marks: e.target.value })}
            onBlur={(e) => { if (!(parseInt(e.target.value, 10) > 0)) set({ max_marks: 1 }); }} />
        </label>
      </div>

      <PhysicsFormulaBar value={part[field] || ""} onChange={(v) => set({ [field]: v })} textareaRef={boxRef} />

      <label className="block">
        <span className={caption}>Question</span>
        <textarea rows={3} className={box} {...typing("question_text")} />
      </label>

      {type === "mcq" && (
        <div className="space-y-2">
          <span className={caption}>Options (tap the letter of the correct one)</span>
          {["a", "b", "c", "d"].map((l) => {
            const right = String(part.correct_answer || "").trim().toUpperCase() === l.toUpperCase();
            return (
              <div key={l} className="flex items-center gap-2">
                <button type="button" aria-pressed={right} aria-label={`Option ${l.toUpperCase()} is correct`}
                  onClick={() => set({ correct_answer: l.toUpperCase() })}
                  className="w-9 h-9 shrink-0 rounded-lg border text-sm font-bold"
                  style={right
                    ? { background: "#0F766E", borderColor: "#0F766E", color: "#fff" }
                    : { borderColor: "var(--border)", color: "var(--text-muted)" }}>
                  {l.toUpperCase()}
                </button>
                <input className={box} aria-label={`Option ${l.toUpperCase()}`} {...typing(`option_${l}`)} />
              </div>
            );
          })}
        </div>
      )}

      {type === "table" && (
        <TableBuilder value={part.table_data || makeDefaultTable()} onChange={(table_data) => set({ table_data })} />
      )}

      {type === "financial_statement" && (
        <div className="space-y-2">
          <select className={box} aria-label="Statement type" value={part.statement_subtype || ""}
            onChange={(e) => set({ statement_subtype: e.target.value })}>
            <option value="">Select statement type…</option>
            {STATEMENT_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          {part.statement_subtype && (
            <FinancialStatementEditor subtype={part.statement_subtype} value={part.marking_scheme}
              onChange={(marking_scheme) => set({ marking_scheme })} />
          )}
        </div>
      )}

      {written && (
        <label className="block">
          <span className={caption}>Correct answer</span>
          <textarea rows={2} className={box} {...typing("correct_answer")} />
        </label>
      )}

      <label className="block">
        <span className={caption}>Marking scheme / explanation</span>
        <textarea rows={6} className={box} {...typing("explanation")} />
        <span className="block mt-1 text-xs text-gray-500">For a video, paste the YouTube link on its own line at the end.</span>
      </label>
    </div>
  );
}

export default function PartsBuilder({ parts, onChange }) {
  const [open, setOpen] = useState(parts.length === 1 ? 0 : -1);
  const [asking, setAsking] = useState(-1);

  const change = (next, opened) => {
    // The server sorts parts by `order`.
    onChange(relabel(next, parts).map((p, i) => ({ ...p, order: i })));
    setOpen(opened);
    setAsking(-1);
  };
  const set = (i, fields) => onChange(parts.map((p, n) => (n === i ? { ...p, ...fields } : p)));
  const add = () => {
    const used = parts.map((p) => p.part_label);
    const part = makeDefaultPart(parts.length);
    for (let i = 0; used.includes(part.part_label) && i < 26; i += 1) part.part_label = letter(i);
    change([...parts, part], parts.length);
  };
  const move = (i, to) => {
    const next = [...parts];
    next.splice(to, 0, next.splice(i, 1)[0]);
    change(next, open === i ? to : open === to ? i : open);
  };
  const copy = (i) => {
    const twin = JSON.parse(JSON.stringify(parts[i]));
    delete twin.id;
    change([...parts.slice(0, i + 1), twin, ...parts.slice(i + 1)], i + 1);
  };
  const remove = (i) => change(parts.filter((_, n) => n !== i), open === i ? -1 : open > i ? open - 1 : open);
  const askRemove = (i) => {
    const p = parts[i];
    const filled = ["question_text", "correct_answer", "explanation", "option_a"].some((k) => String(p[k] || "").trim())
      || p.marking_scheme || p.table_data;
    if (filled) setAsking(i); else remove(i);
  };

  const total = parts.reduce((s, p) => s + (Number(p.max_marks) || 1), 0);
  const unfinished = parts.filter((p) => missingIn(p).length).length;

  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold text-gray-700">
        {parts.length} {parts.length === 1 ? "part" : "parts"} · {total} {total === 1 ? "mark" : "marks"}
        {unfinished > 0 && <span className="font-medium text-amber-700"> · {unfinished} not finished</span>}
      </p>

      {parts.map((part, i) => {
        const isOpen = open === i;
        const missing = missingIn(part);
        const typeName = PART_TYPES.find((t) => t.value === part.question_type)?.label || "Structured";
        const marks = Number(part.max_marks) || 1;
        return (
          <div key={i} data-part={i} className="rounded-xl border border-gray-200 bg-gray-50">
            <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? -1 : i)}
              className="flex w-full items-center gap-3 p-3 text-left">
              <span className="shrink-0 text-sm font-bold text-indigo-700">({plain(part.part_label)})</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-gray-900">
                  {String(part.question_text || "").replace(/<[^>]*>/g, " ").trim() || "No question yet"}
                </span>
                <span className="block text-xs text-gray-500">{typeName} · {marks} {marks === 1 ? "mark" : "marks"}</span>
                {missing.length > 0 && (
                  <span className="mt-0.5 flex items-center gap-1 text-xs font-medium text-amber-700">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> Missing: {missing.join(", ")}
                  </span>
                )}
              </span>
              {isOpen ? <ChevronDown className="h-4 w-4 shrink-0 text-gray-500" /> : <ChevronRight className="h-4 w-4 shrink-0 text-gray-500" />}
            </button>

            {isOpen && (
              <>
                <PartForm part={part} set={(fields) => set(i, fields)} />
                {asking === i ? (
                  <div className="flex flex-wrap items-center gap-2 border-t border-gray-200 p-3">
                    <span className="mr-auto text-sm font-medium text-gray-900">Delete part ({plain(part.part_label)})?</span>
                    <button type="button" onClick={() => setAsking(-1)}
                      className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700">Keep it</button>
                    <button type="button" onClick={() => remove(i)} style={{ background: "#B91C1C", color: "#fff" }}
                      className="rounded-lg px-3 py-2 text-sm font-semibold">Delete</button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 border-t border-gray-200 p-3">
                    <IconButton label="Move up" disabled={i === 0} onClick={() => move(i, i - 1)}><ArrowUp className="h-4 w-4" /></IconButton>
                    <IconButton label="Move down" disabled={i === parts.length - 1} onClick={() => move(i, i + 1)}><ArrowDown className="h-4 w-4" /></IconButton>
                    <IconButton label="Duplicate part" onClick={() => copy(i)}><Copy className="h-4 w-4" /></IconButton>
                    <span className="flex-1" />
                    {/* A multipart question keeps at least one part. */}
                    <IconButton label="Delete part" danger disabled={parts.length === 1} onClick={() => askRemove(i)}><Trash2 className="h-4 w-4" /></IconButton>
                  </div>
                )}
              </>
            )}
          </div>
        );
      })}

      <button type="button" onClick={add}
        className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-gray-300 py-3 text-sm font-semibold text-indigo-700">
        <Plus className="h-4 w-4" /> Add part
      </button>
    </div>
  );
}
