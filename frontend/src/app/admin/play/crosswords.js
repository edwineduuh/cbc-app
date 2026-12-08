"use client";
/* Admin: crosswords. You write every answer and clue; "Arrange grid" fits them
   together and "Shuffle" tries another layout until you like it. AI only
   suggests a clue when you press the sparkle next to one answer. */
import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, Plus, Shuffle, Sparkles, Trash2, Wand2 } from "lucide-react";
import { C, ErrorLine, Field, Modal, api, input } from "./ui";

const PACKS = ["easy", "medium", "hard"];
const btn = "rounded-xl px-4 py-2.5 text-sm font-bold inline-flex items-center gap-2 disabled:opacity-50";
const primary = { background: "#20B8A6", color: "#080F1D" };
const norm = (a) => String(a || "").toUpperCase().replace(/[^A-Z]/g, "");
const cellsOf = (w) => Array.from({ length: w.a.length }, (_, i) => (w.d === "a" ? [w.r, w.col + i] : [w.r + i, w.col]));

function numbered(words) {
  const starts = [...new Set(words.map((w) => `${w.r},${w.col}`))].sort((x, y) => { const [a, b] = x.split(",").map(Number), [c, d] = y.split(",").map(Number); return a - c || b - d; });
  return words.map((w) => ({ ...w, n: starts.indexOf(`${w.r},${w.col}`) + 1 }));
}

function Mini({ mask, width, height }) {
  return (
    <div className="grid" style={{ gridTemplateColumns: `repeat(${width}, 1fr)`, gridTemplateRows: `repeat(${height}, 1fr)`, width: 72, aspectRatio: `${width} / ${height}`, gap: 1 }}>
      {[...mask].map((m, i) => <span key={i} style={{ background: m === "1" ? "#E9DDBF" : "transparent" }} />)}
    </div>
  );
}

function Grid({ layout }) {
  const g = {}, nums = {};
  numbered(layout.words).forEach((w) => { cellsOf(w).forEach(([r, c], i) => { g[`${r},${c}`] = w.a[i]; }); nums[`${w.r},${w.col}`] = w.n; });
  return (
    <div className="grid mx-auto" style={{ gridTemplateColumns: `repeat(${layout.width}, 1fr)`, width: `min(100%, ${layout.width * 34}px)`, gap: 2 }}>
      {Array.from({ length: layout.width * layout.height }, (_, n) => {
        const k = `${Math.floor(n / layout.width)},${n % layout.width}`;
        return g[k] ? (
          <span key={k} className="relative aspect-square rounded flex items-center justify-center font-black text-sm" style={{ background: "#F7EDD6", color: "#1B1530" }}>
            {nums[k] && <span className="absolute left-0.5 top-0 text-[8px] leading-none">{nums[k]}</span>}{g[k]}
          </span>
        ) : <span key={k} className="aspect-square" />;
      })}
    </div>
  );
}

function Editor({ item, onClose, onSaved }) {
  const [f, setF] = useState(() => ({
    title: item?.title || "", pack: item?.pack || "easy", number: item?.number || "", theme: item?.theme || "", setter: item?.setter || "",
    min_grade: item?.min_grade ?? "", max_grade: item?.max_grade ?? "", status: item?.status || "draft",
  }));
  const [rows, setRows] = useState(() => (item?.words?.length ? [...item.words].sort((a, b) => (a.d === b.d ? a.n - b.n : a.d === "a" ? -1 : 1)).map((w) => ({ a: w.a, c: w.c })) : [{ a: "", c: "" }, { a: "", c: "" }, { a: "", c: "" }]));
  const [layout, setLayout] = useState(() => (item ? { width: item.width, height: item.height, words: item.words, left: [] } : null));
  const [stale, setStale] = useState(false);
  const [paste, setPaste] = useState(null);
  const [ideas, setIdeas] = useState({});
  const [seed, setSeed] = useState(1);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");

  const setRow = (i, k, v) => { setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r))); if (k === "a") setStale(true); };
  const arrange = async (s = seed) => {
    setErr(""); setBusy("arrange");
    try {
      const l = await api("crosswords/arrange/", { method: "POST", body: { words: rows.filter((r) => norm(r.a)), seed: s } });
      setLayout(l); setStale(false); setSeed(s);
    } catch (e) { setErr(e.message); } finally { setBusy(""); }
  };
  const suggest = async (i) => {
    setBusy(`clue${i}`); setErr("");
    try { const r = await api("crosswords/clue/", { method: "POST", body: { answer: rows[i].a, theme: f.theme || f.title, grade: f.min_grade } }); setIdeas({ ...ideas, [i]: r.clues }); }
    catch (e) { setErr(e.message); } finally { setBusy(""); }
  };
  const addPasted = () => {
    const more = paste.split("\n").map((l) => l.split(/\s*(?:=|\t|\s-\s|:)\s*/)).filter((p) => p[0]?.trim()).map(([a, ...c]) => ({ a: a.trim(), c: c.join(" ").trim() }));
    setRows([...rows.filter((r) => r.a.trim()), ...more]); setPaste(null); setStale(true);
  };
  const save = async () => {
    setErr("");
    if (!layout || stale) { setErr("Arrange the grid first (the answers changed since the last layout)."); return; }
    const clue = Object.fromEntries(rows.map((r) => [norm(r.a), r.c]));
    const words = layout.words.map((w) => ({ ...w, c: clue[w.a] ?? w.c }));
    setBusy("save");
    try {
      const body = { ...f, words };
      if (item) await api(`crosswords/${item.id}/`, { method: "PATCH", body }); else await api("crosswords/", { method: "POST", body });
      onSaved();
    } catch (e) { setErr(e.message); } finally { setBusy(""); }
  };
  const remove = async () => {
    if (!window.confirm("Delete this crossword? Players lose their progress on it.")) return;
    try { await api(`crosswords/${item.id}/`, { method: "DELETE" }); onSaved(); } catch (e) { setErr(e.message); }
  };

  const placed = new Set((layout?.words || []).map((w) => w.a));
  return (
    <Modal title={item ? `Edit: ${item.title}` : "New crossword"} onClose={onClose} wide>
      <div className="grid sm:grid-cols-6 gap-3 mb-4">
        <Field label="Title" className="sm:col-span-3"><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} className={input} style={C.field} placeholder="e.g. Form 2 Biology: the cell" /></Field>
        <Field label="Pack"><select value={f.pack} onChange={(e) => setF({ ...f, pack: e.target.value })} className={input} style={C.field}>{PACKS.map((p) => <option key={p} value={p}>{p}</option>)}</select></Field>
        <Field label="Number in pack"><input type="number" min={1} value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} className={input} style={C.field} placeholder="Next" /></Field>
        <Field label="Status"><select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} className={input} style={C.field}><option value="draft">Draft (hidden)</option><option value="live">Live</option></select></Field>
        <Field label="Theme" className="sm:col-span-2"><input value={f.theme} onChange={(e) => setF({ ...f, theme: e.target.value })} className={input} style={C.field} placeholder="Biology" /></Field>
        <Field label="Set by (shown to players)" className="sm:col-span-2"><input value={f.setter} onChange={(e) => setF({ ...f, setter: e.target.value })} className={input} style={C.field} /></Field>
        <Field label="From grade"><input type="number" min={1} max={12} value={f.min_grade} onChange={(e) => setF({ ...f, min_grade: e.target.value })} className={input} style={C.field} placeholder="Any" /></Field>
        <Field label="To grade"><input type="number" min={1} max={12} value={f.max_grade} onChange={(e) => setF({ ...f, max_grade: e.target.value })} className={input} style={C.field} placeholder="Any" /></Field>
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <p className="font-semibold flex-1">Answers and clues <span className="text-xs" style={C.muted}>({rows.filter((r) => r.a.trim()).length})</span></p>
            <button onClick={() => setPaste("")} className="text-sm font-semibold" style={{ color: "#20B8A6" }}>Paste a list</button>
          </div>
          {paste != null && (
            <div className="mb-3">
              <textarea rows={6} value={paste} onChange={(e) => setPaste(e.target.value)} className={input} style={C.field} placeholder={"One per line:\nNAIROBI = Kenya's capital city\nMOUNT KENYA = Africa's second-highest mountain"} />
              <div className="flex gap-2 mt-2"><button onClick={addPasted} className={btn} style={primary}>Add these</button><button onClick={() => setPaste(null)} className={btn} style={C.field}>Cancel</button></div>
            </div>
          )}
          <div className="space-y-2 max-h-[52vh] overflow-y-auto pr-1">
            {rows.map((r, i) => (
              <div key={i} className="rounded-xl p-2" style={{ ...C.card, borderColor: layout && !stale && norm(r.a) && !placed.has(norm(r.a)) ? "#F07178" : undefined }}>
                <div className="flex gap-2">
                  <input value={r.a} onChange={(e) => setRow(i, "a", e.target.value)} placeholder="ANSWER" className="w-32 sm:w-40 shrink-0 rounded-xl px-3 py-2.5 text-sm uppercase font-bold" style={C.field} />
                  <input value={r.c} onChange={(e) => setRow(i, "c", e.target.value)} placeholder="Your clue" className="min-w-0 flex-1 rounded-xl px-3 py-2.5 text-sm" style={C.field} />
                  <button onClick={() => suggest(i)} disabled={!norm(r.a) || !!busy} title="Suggest clues (AI)" className="p-2 rounded-lg" style={C.field}>{busy === `clue${i}` ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" style={{ color: "#B48EF5" }} />}</button>
                  <button onClick={() => { setRows(rows.filter((_, j) => j !== i)); setStale(true); }} className="p-2 rounded-lg" style={C.field} aria-label="Remove"><Trash2 className="w-4 h-4" style={{ color: "#F07178" }} /></button>
                </div>
                {ideas[i]?.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {ideas[i].map((c) => <button key={c} onClick={() => { setRow(i, "c", c); setIdeas({ ...ideas, [i]: [] }); }} className="text-xs rounded-lg px-2 py-1 text-left" style={{ background: "rgba(180,142,245,0.15)", color: "#D9C7FB" }}>{c}</button>)}
                  </div>
                )}
              </div>
            ))}
          </div>
          <button onClick={() => setRows([...rows, { a: "", c: "" }])} className={`${btn} mt-2`} style={C.field}><Plus className="w-4 h-4" /> Add word</button>
        </div>

        <div>
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <button onClick={() => arrange(seed)} disabled={!!busy} className={btn} style={primary}>{busy === "arrange" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />} Arrange grid</button>
            <button onClick={() => arrange(seed + 1)} disabled={!!busy || !layout} className={btn} style={C.field}><Shuffle className="w-4 h-4" /> Shuffle layout</button>
            {layout && <span className="text-xs" style={C.muted}>{layout.width} × {layout.height}</span>}
          </div>
          {stale && layout && <p className="text-sm mb-2" style={{ color: "#E8B65B" }}>Answers changed: arrange again before saving.</p>}
          {layout?.left?.length > 0 && <p className="text-sm mb-2" style={{ color: "#F07178" }}>Didn&apos;t fit: {layout.left.join(", ")}. Shuffle, or swap them for words that share more letters.</p>}
          {layout ? <div className="rounded-2xl p-3" style={{ background: "#11202B" }}><Grid layout={layout} /></div>
            : <p className="text-sm rounded-2xl p-6 text-center" style={{ ...C.card, ...C.muted }}>Write your answers and clues, then press Arrange grid.</p>}
        </div>
      </div>

      <ErrorLine text={err} />
      <div className="flex items-center gap-2 mt-4">
        <button onClick={save} disabled={!!busy} className={btn} style={primary}>{busy === "save" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Save</button>
        <div className="flex-1" />
        {item && <button onClick={remove} className={btn} style={{ background: "rgba(240,113,120,0.15)", color: "#F7A1A7" }}><Trash2 className="w-4 h-4" /> Delete</button>}
      </div>
    </Modal>
  );
}

export default function Crosswords() {
  const [d, setD] = useState(null);
  const [pack, setPack] = useState("");
  const [edit, setEdit] = useState(undefined);       // undefined closed, null new, object editing
  const [err, setErr] = useState("");
  const load = useCallback(() => api(`crosswords/${pack ? `?pack=${pack}` : ""}`).then(setD).catch((e) => setErr(e.message)), [pack]);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {["", ...PACKS].map((p) => (
          <button key={p || "all"} onClick={() => setPack(p)} className="rounded-xl px-4 py-2 text-sm font-semibold capitalize" style={pack === p ? primary : C.card}>{p || "All packs"}</button>
        ))}
        <div className="flex-1" />
        <button onClick={() => setEdit(null)} className={btn} style={primary}><Plus className="w-4 h-4" /> New crossword</button>
      </div>
      <p className="text-xs" style={C.muted}>You write every answer and clue. Players get XP the first time they solve a puzzle (easy 20, medium 35, hard 50); revealing a letter costs them 3 XP.</p>
      <ErrorLine text={err} />
      {!d ? <Loader2 className="w-6 h-6 animate-spin" /> : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {d.items.map((p) => (
            <button key={p.id} onClick={() => setEdit(p)} className="rounded-2xl p-4 flex gap-4 text-left" style={C.card}>
              <Mini mask={p.mask} width={p.width} height={p.height} />
              <div className="min-w-0 flex-1">
                <p className="font-bold truncate">{p.title}</p>
                <p className="text-xs capitalize" style={C.muted}>{p.pack} · #{p.number} · {p.words.length} words</p>
                <p className="text-xs mt-1" style={C.muted}>{p.solvers} solved{p.setter ? ` · by ${p.setter}` : ""}</p>
                <span className="inline-block mt-2 rounded px-1.5 text-[10px] font-bold uppercase" style={p.status === "live" ? { background: "#3CCB8B", color: "#06281A" } : { background: "#E8B65B", color: "#080F1D" }}>{p.status}</span>
              </div>
            </button>
          ))}
          {!d.items.length && <p className="text-sm" style={C.muted}>No crosswords yet.</p>}
        </div>
      )}
      {edit !== undefined && <Editor item={edit} onClose={() => setEdit(undefined)} onSaved={() => { setEdit(undefined); load(); }} />}
    </div>
  );
}
