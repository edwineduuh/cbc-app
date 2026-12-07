"use client";
import { useCallback, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { WORDS3, WORDS4 } from "../data";
import { Hud, gradeT, pick, sfx, useClock, PANEL } from "../kit";

const PUZZLES = 3;

function neighbours(w, dict) {
  const out = [];
  for (let i = 0; i < w.length; i++)
    for (let c = 97; c <= 122; c++) {
      const n = w.slice(0, i) + String.fromCharCode(c) + w.slice(i + 1);
      if (n !== w && dict.has(n)) out.push(n);
    }
  return out;
}
/** Shortest path by breadth-first search. */
function path(a, b, dict) {
  const prev = new Map([[a, null]]);
  const q = [a];
  while (q.length) {
    const w = q.shift();
    if (w === b) break;
    for (const n of neighbours(w, dict)) if (!prev.has(n)) { prev.set(n, w); q.push(n); }
  }
  if (!prev.has(b)) return null;
  const p = [];
  for (let w = b; w; w = prev.get(w)) p.unshift(w);
  return p;
}
function makePuzzle(dict, minLen, maxLen) {
  const list = [...dict];
  for (let tries = 0; tries < 300; tries++) {
    const a = pick(list), b = pick(list);
    const p = path(a, b, dict);
    if (p && p.length - 1 >= minLen && p.length - 1 <= maxLen) return { a, b, par: p.length - 1, solution: p };
  }
  return { a: "cat", b: "dog", par: 3, solution: ["cat", "cot", "cog", "dog"] };
}

/* Turn the top word into the bottom word, one letter at a time. Every step
   must be a real word. Beat the par for a bonus. */
export default function WordLadder({ grade, level, items, fx, onEnd }) {
  const t = gradeT(grade, level);
  const dict = useMemo(() => new Set(t < 0.34 ? WORDS3 : WORDS4), [t]);
  const SECONDS = 150;
  const [puzzle, setPuzzle] = useState(() => makePuzzle(dict, 3, t < 0.5 ? 4 : 5));
  const [chain, setChain] = useState(() => [puzzle.a]);
  const [slot, setSlot] = useState(null);
  const [score, setScore] = useState(0);
  const [solved, setSolved] = useState(0);
  const [hints, setHints] = useState(0);
  const ended = useRef(false);
  const finish = useCallback((final) => {
    if (ended.current) return;
    ended.current = true;
    onEnd({ score: final ?? score, level: solved, stats: { solved, hints } });
  }, [onEnd, score, solved, hints]);
  const [time, addTime] = useClock(SECONDS, true, () => finish());

  const word = chain[chain.length - 1];

  const tryLetter = (ch) => {
    if (slot == null || ended.current) return;
    const next = word.slice(0, slot) + ch + word.slice(slot + 1);
    if (next === word) return;
    if (!dict.has(next)) { fx.wrong(`${next.toUpperCase()}?`); return; }
    sfx.hit(chain.length);
    const nc = [...chain, next];
    setChain(nc); setSlot(null);
    if (next === puzzle.b) {
      const steps = nc.length - 1;
      const pts = Math.max(200, 1000 - Math.max(0, steps - puzzle.par) * 150) + (steps <= puzzle.par ? 500 : 0);
      const total = score + pts;
      setScore(total); fx.right(pts, solved + 1);
      fx.shout(steps <= puzzle.par ? "PAR! PERFECT" : "SOLVED!", "#3CCB8B");
      const ns = solved + 1;
      setSolved(ns); addTime(20);
      if (ns >= PUZZLES) setTimeout(() => finish(total + Math.round(time) * 10), 1100);
      else setTimeout(() => { const p = makePuzzle(dict, 3, t < 0.5 ? 4 : 5 + (ns > 1 ? 1 : 0)); setPuzzle(p); setChain([p.a]); }, 1100);
    }
  };

  const hint = () => {
    const p = path(word, puzzle.b, dict);
    if (!p || p.length < 2) return;
    setHints((h) => h + 1); addTime(-10); fx.pop("-10s", "#FFE07A");
    const nxt = p[1];
    const i = [...nxt].findIndex((c, k) => c !== word[k]);
    setSlot(i);
    fx.shout(`Change letter ${i + 1} → ${nxt[i].toUpperCase()}`, "#FFE07A");
  };

  return (
    <div>
      <Hud score={score} time={time} total={SECONDS} label={`Puzzle ${Math.min(solved + 1, PUZZLES)}/${PUZZLES} · par ${puzzle.par}`} />
      <div className="text-center mb-2 text-xs font-bold tracking-widest" style={{ color: "rgba(255,255,255,0.78)" }}>TARGET</div>
      <div className="flex justify-center gap-1.5 mb-4">
        {puzzle.b.split("").map((c, i) => (
          <div key={i} className="w-12 h-12 rounded-xl flex items-center justify-center text-2xl font-bold"
            style={{ background: "rgba(232,182,91,0.15)", border: "2px solid #E8B65B", color: "#FFE07A" }}>{c.toUpperCase()}</div>
        ))}
      </div>
      <div className="space-y-1 mb-3 max-h-40 overflow-y-auto">
        {chain.slice(0, -1).map((w, i) => (
          <p key={i} className="text-center text-sm font-bold tracking-[0.4em]" style={{ color: "rgba(255,255,255,0.55)" }}>{w.toUpperCase()}</p>
        ))}
      </div>
      <p className="text-center text-xs mb-2" style={{ color: "rgba(255,255,255,0.78)" }}>Tap a letter to change it</p>
      <div className="flex justify-center gap-1.5 mb-4">
        {word.split("").map((c, i) => (
          <motion.button key={`${chain.length}-${i}`} initial={{ scale: 0.6 }} animate={{ scale: 1 }} onClick={() => { sfx.tap(); setSlot(i); }}
            className="w-14 h-14 rounded-xl text-3xl font-bold"
            style={{ background: slot === i ? "#4D8DDA" : PANEL, border: `2px solid ${c === puzzle.b[i] ? "#3CCB8B" : "#1F3350"}`, color: "#F5F7FA" }}>
            {c.toUpperCase()}
          </motion.button>
        ))}
      </div>
      <div className="grid grid-cols-9 gap-1 mb-3" style={{ opacity: slot == null ? 0.35 : 1 }}>
        {"abcdefghijklmnopqrstuvwxyz".split("").map((ch) => (
          <motion.button key={ch} whileTap={{ scale: 0.88 }} disabled={slot == null} onClick={() => tryLetter(ch)}
            className="rounded-lg py-2.5 font-semibold text-sm" style={{ background: "rgba(255,255,255,0.22)" }}>{ch.toUpperCase()}</motion.button>
        ))}
      </div>
      <div className="flex gap-2">
        <button onClick={() => chain.length > 1 && (setChain(chain.slice(0, -1)), setSlot(null))}
          className="flex-1 rounded-xl py-2.5 text-sm font-bold" style={{ background: PANEL }}>↩ Undo</button>
        <button onClick={hint} className="flex-1 rounded-xl py-2.5 text-sm font-bold" style={{ background: PANEL, color: "#FFE07A" }}>💡 Hint (-10s)</button>
      </div>
    </div>
  );
}
