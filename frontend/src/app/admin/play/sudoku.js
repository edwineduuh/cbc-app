"use client";
/* Admin: sudoku. Type in your own puzzles (the app checks there is exactly one
   answer and tells you how hard it really is), publish or hide any puzzle,
   change its level, delete it, or generate more. */
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Eye, EyeOff, Loader2, Plus, Trash2, Wand2 } from "lucide-react";
import { C, ErrorLine, Field, Modal, api, input } from "./ui";

const LEVELS = ["easy", "medium", "hard", "expert"];
const SOURCES = [["", "All"], ["admin", "Mine"], ["builtin", "Built-in"], ["generated", "Generated"]];
const TRICK = { 1: "Singles only", 2: "Pairs and pointing", 3: "Triples or X-Wing", 4: "Swordfish or XY-Wing", 9: "Beyond the hint tricks" };
const btn = "rounded-xl px-4 py-2.5 text-sm font-bold inline-flex items-center gap-2 disabled:opacity-50";
const primary = { background: "#20B8A6", color: "#080F1D" };
const EMPTY = "0".repeat(81);

function Mini({ givens, size = 72 }) {
  return (
    <div className="grid grid-cols-9 shrink-0" style={{ width: size, height: size, gap: 1 }}>
      {[...givens].map((c, i) => <span key={i} style={{ background: c !== "0" ? "#E9DDBF" : "rgba(233,221,191,0.15)", borderRadius: 1 }} />)}
    </div>
  );
}

function GridInput({ value, onChange, solution, show }) {
  const refs = useRef([]);
  const set = (i, v) => onChange(value.slice(0, i) + v + value.slice(i + 1));
  const move = (i) => refs.current[(i + 81) % 81]?.focus();
  return (
    <div className="grid grid-cols-9 mx-auto rounded-xl overflow-hidden" style={{ width: "min(100%, 432px)", aspectRatio: "1", border: "3px solid #6F829A" }}>
      {[...value].map((c, i) => {
        const r = Math.floor(i / 9), col = i % 9;
        const shown = c !== "0" ? c : show && solution ? solution[i] : "";
        return (
          <input key={i} ref={(el) => { refs.current[i] = el; }} value={shown} inputMode="numeric" aria-label={`row ${r + 1} column ${col + 1}`}
            onChange={(e) => { const d = e.target.value.replace(/[^1-9]/g, "").slice(-1); set(i, d || "0"); if (d) move(i + 1); }}
            onKeyDown={(e) => {
              const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 9, ArrowUp: -9 }[e.key];
              if (step) { e.preventDefault(); move(i + step); }
              else if (e.key === "Backspace" && c === "0") { e.preventDefault(); move(i - 1); }
            }}
            className="w-full h-full text-center font-black text-lg sm:text-xl outline-none focus:ring-2 focus:ring-[#20B8A6] focus:z-10"
            style={{ background: c !== "0" ? "#1B3150" : "#0F1F3D", color: c !== "0" ? "#F5F7FA" : "#20B8A6", opacity: c === "0" && shown ? 0.7 : 1,
              borderRight: col === 2 || col === 5 ? "3px solid #6F829A" : "1px solid #26384F", borderBottom: r === 2 || r === 5 ? "3px solid #6F829A" : "1px solid #26384F", borderRadius: 0 }} />
        );
      })}
    </div>
  );
}

function Editor({ item, onClose, onSaved }) {
  const [givens, setGivens] = useState(item?.givens || EMPTY);
  const [f, setF] = useState({ level: item?.level || "", status: item?.status || "draft", setter: item?.setter || "", number: item?.number || "" });
  const [res, setRes] = useState(null);
  const [show, setShow] = useState(false);
  const [paste, setPaste] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");

  useEffect(() => {
    if (givens === EMPTY) return undefined;
    const t = setTimeout(() => {
      api("sudoku/check/", { method: "POST", body: { givens } }).then((r) => {
        setRes(r);
        if (r.ok) setF((x) => (x.level ? x : { ...x, level: r.suggested }));
      }).catch(() => {});
    }, 350);
    return () => clearTimeout(t);
  }, [givens]);

  const usePaste = () => {
    const s = paste.replace(/[.\-_*]/g, "0").replace(/[^0-9]/g, "");
    if (s.length !== 81) { setErr(`That has ${s.length} digits; a sudoku needs 81 (0 or . for empty squares).`); return; }
    setErr(""); setGivens(s); setPaste("");
  };
  const save = async () => {
    setBusy("save"); setErr("");
    try {
      const body = { givens, level: f.level || undefined, status: f.status, setter: f.setter, ...(item && f.number ? { number: Number(f.number) } : {}) };
      await (item ? api(`sudoku/${item.id}/`, { method: "PATCH", body }) : api("sudoku/", { method: "POST", body }));
      onSaved();
    } catch (e) { setErr(e.message); } finally { setBusy(""); }
  };
  const remove = async () => {
    if (!window.confirm("Delete this sudoku? Players lose their progress on it.")) return;
    setBusy("del");
    try { await api(`sudoku/${item.id}/`, { method: "DELETE" }); onSaved(); } catch (e) { setErr(e.message); setBusy(""); }
  };
  const blank = givens === EMPTY;
  const clues = 81 - (givens.match(/0/g) || []).length;
  const mismatch = res?.ok && f.level && f.level !== res.suggested;

  return (
    <Modal title={item ? `Edit: ${item.level} #${item.number}` : "New sudoku"} onClose={onClose} wide>
      <div className="grid lg:grid-cols-[1fr_320px] gap-6">
        <div>
          <GridInput value={givens} onChange={setGivens} solution={res?.solution} show={show} />
          <div className="flex flex-wrap gap-2 justify-center mt-3">
            <button onClick={() => setGivens(EMPTY)} className={btn} style={C.card}>Clear</button>
            <button onClick={() => setShow(!show)} disabled={!res?.ok} className={btn} style={C.card}>{show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />} {show ? "Hide answer" : "Show answer"}</button>
          </div>
          <details className="mt-3">
            <summary className="text-sm cursor-pointer" style={C.muted}>Paste a puzzle as 81 digits</summary>
            <textarea rows={3} value={paste} onChange={(e) => setPaste(e.target.value)} className={`${input} mt-2 font-mono`} style={C.field}
              placeholder="Row by row, 0 or . for an empty square" />
            <button onClick={usePaste} disabled={!paste.trim()} className={`${btn} mt-2`} style={C.card}>Use this</button>
          </details>
        </div>
        <div className="space-y-4">
          <div className="rounded-2xl p-4" style={C.card}>
            <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={C.muted}>Check</p>
            {blank ? <p className="text-sm" style={C.muted}>Type numbers into the grid. Leave empty squares blank.</p>
              : !res ? <Loader2 className="w-5 h-5 animate-spin" />
              : res.ok ? (
                <div className="text-sm space-y-1">
                  <p className="font-bold flex items-center gap-1.5" style={{ color: "#3CCB8B" }}><Check className="w-4 h-4" /> One answer only. Good to go.</p>
                  <p>{res.clues} numbers given</p>
                  <p>Needs: <b>{TRICK[res.grade]}</b></p>
                  <p>Plays like: <b className="capitalize">{res.suggested}</b></p>
                  {res.note && <p className="text-xs" style={{ color: "#E8B65B" }}>{res.note}</p>}
                </div>
              ) : <p className="text-sm" style={{ color: "#F7A1A7" }}>{res.problem} <span style={C.muted}>({clues} numbers given)</span></p>}
          </div>
          <Field label="Level" hint={mismatch ? `The checker says this plays like ${res.suggested}. You can still put it in ${f.level}.` : null}>
            <select value={f.level} onChange={(e) => setF({ ...f, level: e.target.value })} className={`${input} capitalize`} style={C.field}>
              <option value="">{res?.ok ? `Suggested (${res.suggested})` : "Pick after checking"}</option>
              {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </Field>
          {item && <Field label="Number in level"><input type="number" min={1} value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} className={input} style={C.field} /></Field>}
          <Field label="Set by (optional)"><input value={f.setter} onChange={(e) => setF({ ...f, setter: e.target.value })} className={input} style={C.field} maxLength={60} /></Field>
          <Field label="Status">
            <select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} className={input} style={C.field}>
              <option value="draft">Draft (hidden)</option><option value="live">Live</option>
            </select>
          </Field>
          <ErrorLine text={err} />
          <div className="flex flex-wrap gap-2">
            <button onClick={save} disabled={!!busy || !res?.ok} className={btn} style={primary}>{busy === "save" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Save</button>
            {item && <button onClick={remove} disabled={!!busy} className={btn} style={{ background: "rgba(240,113,120,0.15)", color: "#F7A1A7" }}><Trash2 className="w-4 h-4" /> Delete</button>}
          </div>
        </div>
      </div>
    </Modal>
  );
}

export default function SudokuAdmin() {
  const [d, setD] = useState(null);
  const [level, setLevel] = useState("");
  const [source, setSource] = useState("");
  const [edit, setEdit] = useState(undefined);
  const [gen, setGen] = useState({ level: "easy", count: 5 });
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(60);
  const [err, setErr] = useState("");
  const load = useCallback(() => {
    const q = new URLSearchParams({ ...(level && { level }), ...(source && { source }) }).toString();
    return api(`sudoku/${q ? `?${q}` : ""}`).then((r) => setD({ items: [], counts: {}, solve_xp: {}, ...r })).catch((e) => setErr(e.message));
  }, [level, source]);
  useEffect(() => { load(); }, [load]);

  const generate = async () => {
    setBusy(true); setErr("");
    try { await api("sudoku/generate/", { method: "POST", body: gen }); await load(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const toggle = async (p) => {
    await api(`sudoku/${p.id}/`, { method: "PATCH", body: { status: p.status === "live" ? "draft" : "live" } }).catch((e) => setErr(e.message));
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {["", ...LEVELS].map((l) => (
          <button key={l || "all"} onClick={() => { setLevel(l); setMore(60); }} className="rounded-xl px-4 py-2 text-sm font-semibold capitalize" style={level === l ? primary : C.card}>
            {l || "All levels"}{l && d?.counts[l] ? <span className="opacity-70 font-normal"> {d.counts[l].live}</span> : null}
          </button>
        ))}
        <div className="flex-1" />
        <button onClick={() => setEdit(null)} className={btn} style={primary}><Plus className="w-4 h-4" /> New sudoku</button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {SOURCES.map(([k, l]) => (
          <button key={k || "all"} onClick={() => { setSource(k); setMore(60); }} className="rounded-lg px-3 py-1.5 text-xs font-semibold" style={source === k ? { background: "#26384F" } : { color: "#A9B9CC" }}>{l}</button>
        ))}
        <div className="flex-1" />
        <div className="flex items-center gap-2 rounded-xl p-1.5" style={C.card}>
          <span className="text-xs px-1" style={C.muted}>Generate</span>
          <select value={gen.count} onChange={(e) => setGen({ ...gen, count: Number(e.target.value) })} className="rounded-lg px-2 py-1.5 text-sm" style={C.field}>
            {[1, 5, 10].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
          <select value={gen.level} onChange={(e) => setGen({ ...gen, level: e.target.value })} className="rounded-lg px-2 py-1.5 text-sm capitalize" style={C.field}>
            {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
          <button onClick={generate} disabled={busy} className="rounded-lg px-3 py-1.5 text-sm font-bold inline-flex items-center gap-1.5 disabled:opacity-50" style={primary}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />} Go
          </button>
        </div>
      </div>
      <p className="text-xs" style={C.muted}>
        Type in your own puzzle and the checker makes sure it has exactly one answer, then tells you how hard it plays. Players get XP the first time they solve one
        {d ? ` (easy ${d.solve_xp.easy}, medium ${d.solve_xp.medium}, hard ${d.solve_xp.hard}, expert ${d.solve_xp.expert})` : ""}; a hint costs them {d?.hint_xp ?? 5} XP.
        Expert puzzles take a few seconds each to generate.
      </p>
      <ErrorLine text={err} />
      {!d ? <Loader2 className="w-6 h-6 animate-spin" /> : (
        <>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {d.items.slice(0, more).map((p) => (
              <div key={p.id} className="rounded-2xl p-3 flex gap-3 items-center" style={C.card}>
                <button onClick={() => setEdit(p)} className="flex gap-3 items-center flex-1 min-w-0 text-left">
                  <Mini givens={p.givens} />
                  <div className="min-w-0">
                    <p className="font-bold capitalize">{p.level} #{p.number}</p>
                    <p className="text-xs" style={C.muted}>{p.clues} given · {TRICK[p.grade]}</p>
                    <p className="text-xs" style={C.muted}>{p.solvers} solved · {p.source === "admin" ? (p.setter ? `by ${p.setter}` : "yours") : p.source}</p>
                  </div>
                </button>
                <button onClick={() => toggle(p)} className="shrink-0 rounded px-2 py-1 text-[10px] font-bold uppercase"
                  title={p.status === "live" ? "Hide from players" : "Publish"}
                  style={p.status === "live" ? { background: "#3CCB8B", color: "#06281A" } : { background: "#E8B65B", color: "#080F1D" }}>{p.status}</button>
              </div>
            ))}
            {!d.items.length && <p className="text-sm" style={C.muted}>No puzzles here yet.</p>}
          </div>
          {d.items.length > more && <button onClick={() => setMore(more + 60)} className={btn} style={C.card}>Show more ({d.items.length - more} left)</button>}
        </>
      )}
      {edit !== undefined && <Editor key={edit?.id || "new"} item={edit} onClose={() => setEdit(undefined)} onSaved={() => { setEdit(undefined); load(); }} />}
    </div>
  );
}
