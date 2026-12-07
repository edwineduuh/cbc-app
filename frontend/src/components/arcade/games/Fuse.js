"use client";
import { useCallback, useRef, useState } from "react";
import { motion } from "framer-motion";
import { FACTS } from "../data";
import { comboMult, gradeT, pick, rand, useClock } from "../kit";

const START = 12;

/** A quick true/false call: a fact, a sum, or "which is bigger". */
function makeCall(t, n) {
  const kind = n < 3 ? "sum" : pick(["fact", "fact", "sum", "bigger"]);
  if (kind === "fact") {
    const [s, v] = pick(FACTS);
    return { text: s, truth: v };
  }
  if (kind === "bigger") {
    const big = t > 0.5;
    const a = big ? `${rand(1, 9)}/${rand(2, 9)}` : null;
    if (big && a) {
      const [p, q] = a.split("/").map(Number);
      const b = (p / q + (Math.random() < 0.5 ? 0.15 : -0.15)).toFixed(2);
      return { text: `${p}/${q} is bigger than ${b}`, truth: p / q > Number(b) };
    }
    const x = rand(10, 99), y = x + (Math.random() < 0.5 ? rand(1, 9) : -rand(1, 9));
    return { text: `${x} is bigger than ${y}`, truth: x > y };
  }
  const hard = t + n * 0.02 > 0.5;
  const a = rand(2, hard ? 15 : 9), b = rand(2, hard ? 12 : 9);
  const op = pick(hard ? ["+", "×", "×", "-"] : ["+", "+", "×", "-"]);
  const real = op === "+" ? a + b : op === "-" ? a - b : a * b;
  const lie = Math.random() < 0.5;
  const shown = lie ? real + pick([-2, -1, 1, 2, 10, -10]) : real;
  return { text: `${a} ${op} ${b} = ${shown}`, truth: shown === real };
}

/* The bomb is ticking. Right answers add time, wrong ones burn the fuse. */
export default function Fuse({ grade, fx, onEnd }) {
  const t = gradeT(grade);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [n, setN] = useState(0);
  const [call, setCall] = useState(() => makeCall(t, 0));
  const [boom, setBoom] = useState(false);
  const ended = useRef(false);
  const stats = useRef({ correct: 0, best_combo: 0 });
  const finish = useCallback(() => {
    if (ended.current) return;
    ended.current = true;
    setBoom(true);
    fx.shake();
    setTimeout(() => onEnd({ score, level: n, stats: stats.current }), 900);
  }, [fx, onEnd, score, n]);
  const [time, addTime] = useClock(START, !boom, finish);

  const answer = (v) => {
    if (ended.current) return;
    if (v === call.truth) {
      const nc = combo + 1;
      const pts = Math.round((80 + n * 6) * comboMult(nc));
      stats.current.correct++; stats.current.best_combo = Math.max(stats.current.best_combo, nc);
      setScore((s) => s + pts); setCombo(nc);
      addTime(Math.max(0.8, 2.2 - n * 0.03));         // the reward shrinks as you go
      fx.right(pts, nc);
    } else {
      setCombo(0); addTime(-3); fx.wrong("-3s");
    }
    setN((x) => x + 1);
    setCall(makeCall(t, n + 1));
  };

  const danger = time < 4;
  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <motion.div key={score} initial={{ scale: 1.25 }} animate={{ scale: 1 }} className="text-3xl font-black tabular-nums">
          {score.toLocaleString()}
        </motion.div>
        {combo >= 2 && <span className="text-sm font-black rounded-full px-3 py-1" style={{ background: "#E8B65B", color: "#080F1D" }}>×{comboMult(combo)} 🔥{combo}</span>}
      </div>
      <div className="flex flex-col items-center mb-5">
        <motion.div animate={boom ? { scale: [1, 2.4], opacity: [1, 0] } : danger ? { scale: [1, 1.12, 1], rotate: [0, -4, 4, 0] } : { scale: 1 }}
          transition={boom ? { duration: 0.6 } : { repeat: Infinity, duration: danger ? 0.35 : 1 }}
          className="text-8xl select-none">{boom ? "💥" : "💣"}</motion.div>
        <div className="w-full h-3 rounded-full mt-3 overflow-hidden" style={{ background: "rgba(255,255,255,0.08)" }}>
          <div className="h-full rounded-full transition-[width] duration-100"
            style={{ width: `${Math.min(100, (time / START) * 100)}%`, background: danger ? "#F07178" : "linear-gradient(90deg,#FF9F5A,#E8B65B)" }} />
        </div>
        <p className="text-sm font-black mt-1 tabular-nums" style={{ color: danger ? "#F07178" : "#A9B9CC" }}>{time.toFixed(1)}s</p>
      </div>
      <motion.div key={n} initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
        className="rounded-3xl px-5 py-8 mb-5 text-center text-2xl sm:text-3xl font-extrabold min-h-[140px] flex items-center justify-center"
        style={{ background: "#0B1729", border: "1px solid #1F3350" }}>
        {call.text}
      </motion.div>
      <div className="grid grid-cols-2 gap-3">
        <motion.button whileTap={{ scale: 0.92 }} onClick={() => answer(true)} className="rounded-2xl py-6 text-2xl font-black"
          style={{ background: "#1d8f57", boxShadow: "0 5px 0 #136a3f" }}>TRUE</motion.button>
        <motion.button whileTap={{ scale: 0.92 }} onClick={() => answer(false)} className="rounded-2xl py-6 text-2xl font-black"
          style={{ background: "#b3404a", boxShadow: "0 5px 0 #852b33" }}>FALSE</motion.button>
      </div>
    </div>
  );
}
