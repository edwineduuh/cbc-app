"use client";
/* Code Quest: build a program from blocks (tap to add - no fiddly dragging on
   phones), run it, watch Bolt follow it. The server re-checks every win. */
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Play, RotateCcw, Trash2, Undo2, X } from "lucide-react";
import { BLOCKS, CONDS, clean, countBlocks, newBlock, runMaze } from "./maze";
import { T, cardStyle } from "./ui";

const ROT = { N: 0, E: 90, S: 180, W: 270 };

function Grid({ level, frame, highlightGoal }) {
  const g = level.grid, h = g.length, w = Math.max(...g.map((r) => r.length));
  const got = new Set(frame?.got || []);
  return (
    <div className="relative w-full mx-auto select-none" style={{ maxWidth: Math.min(520, w * 64), aspectRatio: `${w} / ${h}` }}>
      <div className="absolute inset-0 grid" style={{ gridTemplateColumns: `repeat(${w}, 1fr)`, gridTemplateRows: `repeat(${h}, 1fr)` }}>
        {g.flatMap((row, y) => [...row.padEnd(w, "#")].map((c, x) => {
          const wall = c === "#";
          return (
            <div key={`${x}-${y}`} className="relative flex items-center justify-center" style={{
              background: wall ? "#0B1222" : (x + y) % 2 ? "#1B2A4A" : "#203258",
              boxShadow: wall ? "inset 0 0 0 1px #0E172B" : "inset 0 0 0 1px rgba(255,255,255,0.03)",
              borderRadius: wall ? 0 : 6, margin: wall ? 0 : 1.5,
            }}>
              {c === "G" && <motion.span animate={highlightGoal ? { scale: [1, 1.3, 1] } : {}} transition={{ repeat: Infinity, duration: 0.8 }} className="text-[min(5vw,28px)]">🏁</motion.span>}
              {c === "*" && !got.has(`${x},${y}`) && <motion.span animate={{ y: [0, -3, 0] }} transition={{ repeat: Infinity, duration: 1.4 }} className="text-[min(4.5vw,24px)]">💎</motion.span>}
            </div>
          );
        }))}
      </div>
      {frame && (
        <motion.div className="absolute flex items-center justify-center" style={{ width: `${100 / w}%`, height: `${100 / h}%` }}
          animate={{ left: `${(frame.x / w) * 100}%`, top: `${(frame.y / h) * 100}%`, x: frame.bump ? [0, 6, -6, 0] : 0 }}
          transition={{ type: "spring", stiffness: 300, damping: 26 }}>
          <motion.div animate={{ rotate: ROT[frame.d] }} transition={{ type: "spring", stiffness: 260, damping: 20 }}
            className="w-[78%] h-[78%] rounded-xl flex items-center justify-center relative" style={{ background: "linear-gradient(160deg,#FFB547,#F97316)", boxShadow: "0 4px 0 #9A3412" }}>
            <span className="absolute -top-1 w-0 h-0" style={{ borderLeft: "7px solid transparent", borderRight: "7px solid transparent", borderBottom: "9px solid #fff" }} />
            <span style={{ transform: `rotate(${-ROT[frame.d]}deg)` }} className="text-[min(4.5vw,22px)]">🤖</span>
          </motion.div>
        </motion.div>
      )}
    </div>
  );
}

function update(prog, id, fn) {
  return prog.map((b) => (b.id === id ? fn(b) : { ...b, ...(b.body ? { body: update(b.body, id, fn) } : {}), ...(b.else ? { else: update(b.else, id, fn) } : {}) }));
}
function remove(prog, id) {
  return prog.filter((b) => b.id !== id).map((b) => ({ ...b, ...(b.body ? { body: remove(b.body, id) } : {}), ...(b.else ? { else: remove(b.else, id) } : {}) }));
}
function insert(prog, target, block) {
  if (!target.id) return [...prog, block];
  return update(prog, target.id, (b) => ({ ...b, [target.slot]: [...(b[target.slot] || []), block] }));
}
function exists(prog, id) {
  return prog.some((b) => b.id === id || exists(b.body || [], id) || exists(b.else || [], id));
}

function Slot({ items, parent, slot, target, setTarget, ctx }) {
  const active = target.id === parent && target.slot === slot;
  return (
    <div className="ml-4 pl-3 py-1 space-y-1.5" style={{ borderLeft: `3px solid ${active ? T.gold : "#2A3A5E"}` }}>
      {items.map((b) => <BlockRow key={b.id} b={b} target={target} setTarget={setTarget} ctx={ctx} />)}
      <button onClick={() => setTarget({ id: parent, slot })} className="text-xs font-semibold rounded-lg px-2.5 py-1.5"
        style={active ? { background: T.gold, color: "#1A1300" } : { background: "#16223D", color: T.muted }}>
        {active ? "▸ new blocks go here" : "+ add blocks here"}
      </button>
    </div>
  );
}

function BlockRow({ b, target, setTarget, ctx }) {
  const meta = BLOCKS[b.op];
  const on = ctx.active === b.id;
  return (
    <div>
      <motion.div layout initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: on ? 1.04 : 1, opacity: 1 }}
        className="inline-flex items-center gap-2 rounded-xl pl-2.5 pr-1 py-1.5 text-sm font-semibold text-white"
        style={{ background: meta.color, boxShadow: on ? `0 0 0 3px ${T.gold}` : "0 3px 0 rgba(0,0,0,0.35)" }}>
        <span>{meta.icon}</span><span>{meta.label}</span>
        {b.op === "repeat" && (
          <span className="inline-flex items-center rounded-lg overflow-hidden" style={{ background: "rgba(0,0,0,0.25)" }}>
            <button aria-label="Fewer" className="px-2" onClick={() => ctx.set(b.id, { n: Math.max(1, b.n - 1) })}>−</button>
            <span className="w-6 text-center tabular-nums">{b.n}</span>
            <button aria-label="More" className="px-2" onClick={() => ctx.set(b.id, { n: Math.min(20, b.n + 1) })}>+</button>
            <span className="pr-2 text-xs">times</span>
          </span>
        )}
        {b.op === "if" && (
          <select value={b.cond} onChange={(e) => ctx.set(b.id, { cond: e.target.value })} className="rounded-lg px-1 py-0.5 text-xs text-white" style={{ background: "rgba(0,0,0,0.25)" }}>
            {["path_ahead", "path_left", "path_right"].map((c) => <option key={c} value={c} style={{ color: "#000" }}>{CONDS[c]}</option>)}
          </select>
        )}
        <button aria-label="Remove block" onClick={() => ctx.del(b.id)} className="ml-1 p-1 rounded-lg" style={{ background: "rgba(0,0,0,0.2)" }}><X className="w-3.5 h-3.5" /></button>
      </motion.div>
      {meta.container && <Slot items={b.body} parent={b.id} slot="body" target={target} setTarget={setTarget} ctx={ctx} />}
      {meta.hasElse && (
        <>
          <p className="ml-4 my-1 text-xs font-bold" style={{ color: "#F778BA" }}>otherwise</p>
          <Slot items={b.else} parent={b.id} slot="else" target={target} setTarget={setTarget} ctx={ctx} />
        </>
      )}
    </div>
  );
}

export default function MazePlayer({ lesson, color, onSubmit, saved }) {
  const level = lesson.payload;
  const [prog, setProg] = useState(() => {
    try {
      const p = saved ? JSON.parse(saved) : [];
      let k = 0;
      const ids = (xs) => xs.map((b) => ({ ...b, id: `s${++k}`, ...(b.body ? { body: ids(b.body) } : {}), ...(b.else ? { else: ids(b.else) } : {}) }));
      return Array.isArray(p) ? ids(p) : [];
    } catch { return []; }
  });
  const [history, setHistory] = useState([]);
  const [target, setTarget] = useState({ id: null, slot: "body" });
  const [run, setRun] = useState(null);           // {frames, ok, reason}
  const [i, setI] = useState(0);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const start = useMemo(() => runMaze(level, []).frames[0], [level]);

  const change = (next) => { setHistory((h) => [...h.slice(-30), prog]); setProg(next); setRun(null); setMsg(""); };
  const ctx = {
    active: run ? run.frames[i]?.block : null,
    set: (id, patch) => change(update(prog, id, (b) => ({ ...b, ...patch }))),
    del: (id) => { change(remove(prog, id)); if (target.id === id) setTarget({ id: null, slot: "body" }); },
  };
  const add = (op) => {
    const t = target.id && !exists(prog, target.id) ? { id: null, slot: "body" } : target;
    const blk = newBlock(op);
    change(insert(prog, t, blk));
    if (BLOCKS[op].container) setTarget({ id: blk.id, slot: "body" });
  };

  // Play the frames.
  useEffect(() => {
    if (!run) return;
    if (i >= run.frames.length - 1) {
      const t = setTimeout(async () => {
        if (!run.ok) { setMsg(run.reason); return; }
        setBusy(true);
        try { await onSubmit({ program: clean(prog) }); } finally { setBusy(false); }
      }, 350);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setI((x) => x + 1), 330);
    return () => clearTimeout(t);
  }, [run, i]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = () => { if (!prog.length) { setMsg("Add some blocks first."); return; } setMsg(""); setI(0); setRun(runMaze(level, prog)); };
  const reset = () => { setRun(null); setI(0); setMsg(""); };
  const frame = run ? run.frames[i] : start;
  const n = countBlocks(prog);

  return (
    <div className="grid lg:grid-cols-[1fr_420px] gap-4">
      <div className="space-y-3">
        <div className="rounded-3xl p-4" style={cardStyle}>
          <p className="text-sm mb-3" style={{ color: T.text }}>{level.story}</p>
          <Grid level={level} frame={frame} highlightGoal={run?.ok && i >= run.frames.length - 1} />
          <AnimatePresence>
            {msg && (
              <motion.p initial={{ y: 8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }}
                className="mt-3 rounded-xl px-4 py-2.5 text-sm font-semibold text-center" style={{ background: "rgba(248,81,73,0.12)", color: "#FFA198" }}>
                {msg}
              </motion.p>
            )}
          </AnimatePresence>
        </div>
      </div>

      <div className="rounded-3xl p-4 flex flex-col" style={cardStyle}>
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-bold tracking-widest" style={{ color: T.muted }}>BLOCKS</p>
          <p className="text-xs font-semibold" style={{ color: n <= level.par ? T.ok : T.muted }}>{n} used · ⭐⭐⭐ at {level.par}</p>
        </div>
        <div className="flex flex-wrap gap-2 mb-4">
          {(level.blocks || Object.keys(BLOCKS)).map((op) => (
            <motion.button key={op} whileTap={{ scale: 0.9 }} onClick={() => add(op)} disabled={!!run && !msg}
              className="rounded-xl px-3 py-2 text-sm font-semibold text-white disabled:opacity-50" style={{ background: BLOCKS[op].color, boxShadow: "0 3px 0 rgba(0,0,0,0.35)" }}>
              {BLOCKS[op].icon} {BLOCKS[op].label}
            </motion.button>
          ))}
        </div>
        <p className="text-xs font-bold tracking-widest mb-2" style={{ color: T.muted }}>YOUR PROGRAM</p>
        <div className="flex-1 min-h-[180px] rounded-2xl p-3 mb-3 overflow-auto" style={{ background: "#0B1325" }}>
          <p className="text-xs font-bold mb-2" style={{ color: "#3FB950" }}>▶ when Run is pressed</p>
          <Slot items={prog} parent={null} slot="body" target={target} setTarget={setTarget} ctx={ctx} />
        </div>
        <div className="grid grid-cols-[1fr_auto_auto] gap-2">
          {run && !msg && !busy ? (
            <button onClick={reset} className="rounded-2xl py-3.5 font-bold flex items-center justify-center gap-2" style={{ background: "#1E2A45" }}>
              <RotateCcw className="w-5 h-5" /> Stop
            </button>
          ) : (
            <motion.button whileTap={{ scale: 0.96 }} onClick={msg ? () => { reset(); setTimeout(go, 0); } : go} disabled={busy}
              className="rounded-2xl py-3.5 text-lg font-bold flex items-center justify-center gap-2 text-white disabled:opacity-60" style={{ background: color, boxShadow: "0 4px 0 rgba(0,0,0,0.35)" }}>
              <Play className="w-5 h-5" fill="currentColor" /> {msg ? "Try again" : "Run"}
            </motion.button>
          )}
          <button aria-label="Undo" onClick={() => { if (history.length) { setProg(history[history.length - 1]); setHistory(history.slice(0, -1)); reset(); } }}
            className="rounded-2xl px-4" style={{ background: "#1E2A45" }}><Undo2 className="w-5 h-5" /></button>
          <button aria-label="Clear" onClick={() => { change([]); setTarget({ id: null, slot: "body" }); }} className="rounded-2xl px-4" style={{ background: "#1E2A45" }}><Trash2 className="w-5 h-5" /></button>
        </div>
      </div>
    </div>
  );
}
