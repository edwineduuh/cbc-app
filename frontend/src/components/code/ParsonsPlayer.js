"use client";
/* "Put the code in order": tap pieces to build the program. Works with a
   thumb on a phone - no dragging needed. Some pieces are decoys. */
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowDown, ArrowUp, CheckCircle2, Loader2, RotateCcw } from "lucide-react";
import { Rich } from "./PythonPlayer";
import { T, cardStyle } from "./ui";

const mono = { fontFamily: "var(--font-code), monospace" };

function initial(pieces, saved) {
  try {
    const order = saved ? JSON.parse(saved) : null;
    if (!Array.isArray(order)) return [];
    const used = new Set();
    return order.map((line) => pieces.findIndex((p, k) => p === line && !used.has(k) && used.add(k))).filter((k) => k >= 0);
  } catch { return []; }
}

export default function ParsonsPlayer({ lesson, color, onSubmit, saved }) {
  const p = lesson.payload;
  const pieces = p.pieces || [];
  const [placed, setPlaced] = useState(() => initial(pieces, saved));
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  const bank = pieces.map((_, k) => k).filter((k) => !placed.includes(k));

  const change = (next) => { setPlaced(next); setRes(null); };
  const move = (j, d) => { const next = [...placed]; [next[j], next[j + d]] = [next[j + d], next[j]]; change(next); };
  const check = async () => {
    setBusy(true);
    const r = await onSubmit({ order: placed.map((k) => pieces[k]) });
    setBusy(false);
    if (r) setRes(r);
  };

  return (
    <div className="grid lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] gap-4">
      <div className="space-y-3">
        <div className="rounded-3xl p-5" style={cardStyle}><div className="text-[15px]" style={{ color: T.text }}><Rich text={p.intro} /></div></div>
        <div className="rounded-3xl p-5" style={{ ...cardStyle, borderColor: color }}>
          <p className="text-xs font-bold tracking-widest mb-2" style={{ color }}>PUZZLE</p>
          <p className="font-semibold" style={{ color: T.text }}>{p.task}</p>
          <p className="text-xs mt-2" style={{ color: T.muted }}>Careful: some pieces might be decoys you don&apos;t need. The indents matter.</p>
        </div>
        {p.hints?.length > 0 && res && !res.passed && <p className="rounded-2xl p-3 text-sm" style={{ background: "rgba(163,113,247,0.08)", color: "#D2A8FF" }}>💡 {p.hints[Math.min((res.right || 0) > 0 ? 1 : 0, p.hints.length - 1)]}</p>}
      </div>

      <div className="space-y-3">
        <div className="rounded-3xl p-3 min-h-[180px]" style={{ background: "#0D1117", border: `1px solid ${T.line}` }}>
          <p className="text-[11px] font-bold tracking-widest px-1 mb-2" style={{ color: T.muted }}>YOUR PROGRAM</p>
          {placed.length === 0 && <p className="text-sm px-1 py-6 text-center" style={{ color: "#5B6B8C" }}>Tap a piece below to start building.</p>}
          <AnimatePresence initial={false}>
            {placed.map((k, j) => {
              const good = res && j < (res.right || 0);
              return (
                <motion.div key={k} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 30 }}
                  className="flex items-center gap-1 mb-1 rounded-xl" style={{ background: good ? "rgba(63,185,80,0.12)" : "#161B22", border: `1px solid ${good ? "#2EA04366" : "#21262D"}` }}>
                  <span className="w-7 text-right text-xs tabular-nums pl-1" style={{ ...mono, color: "#484F58" }}>{j + 1}</span>
                  <button onClick={() => change(placed.filter((x) => x !== k))} className="flex-1 text-left px-2 py-2 text-[14px] whitespace-pre overflow-x-auto" style={{ ...mono, color: "#E6EDF3" }} title="Tap to remove">{pieces[k]}</button>
                  <button aria-label="Move up" disabled={j === 0} onClick={() => move(j, -1)} className="p-1.5 disabled:opacity-20"><ArrowUp className="w-4 h-4" /></button>
                  <button aria-label="Move down" disabled={j === placed.length - 1} onClick={() => move(j, 1)} className="p-1.5 pr-2 disabled:opacity-20"><ArrowDown className="w-4 h-4" /></button>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
        <div>
          <p className="text-[11px] font-bold tracking-widest px-1 mb-2" style={{ color: T.muted }}>PIECES</p>
          <div className="flex flex-col gap-1.5">
            {bank.map((k) => (
              <motion.button key={k} layout whileTap={{ scale: 0.98 }} onClick={() => change([...placed, k])}
                className="text-left rounded-xl px-3 py-2.5 text-[14px] whitespace-pre overflow-x-auto" style={{ ...mono, background: T.card, border: `1px solid ${T.line}`, color: "#C9D1D9" }}>
                {pieces[k]}
              </motion.button>
            ))}
            {bank.length === 0 && <p className="text-xs px-1" style={{ color: "#5B6B8C" }}>All pieces used.</p>}
          </div>
        </div>
        {res && !res.passed && <p className="rounded-xl px-3 py-2 text-sm font-semibold" style={{ background: "rgba(248,81,73,0.10)", color: "#FFA198" }}>{res.reason}</p>}
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <motion.button whileTap={{ scale: 0.97 }} onClick={check} disabled={busy || placed.length < 2}
            className="rounded-2xl py-3 text-lg font-bold flex items-center justify-center gap-2 text-white disabled:opacity-40" style={{ background: color, boxShadow: "0 4px 0 rgba(0,0,0,0.35)" }}>
            {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <CheckCircle2 className="w-5 h-5" />} Check order
          </motion.button>
          <button aria-label="Start again" title="Start again" onClick={() => change([])} className="rounded-2xl px-4" style={{ background: "#1E2A45" }}><RotateCcw className="w-5 h-5" /></button>
        </div>
      </div>
    </div>
  );
}
