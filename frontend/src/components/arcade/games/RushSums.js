"use client";
import { useCallback, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Hud, NumPad, comboMult, gradeT, pick, rand, useClock, PANEL } from "../kit";

const SECONDS = 60;

function makeSum(t, n) {
  const lvl = Math.min(1.3, t + n * 0.035);
  const ops = lvl < 0.3 ? ["+", "-"] : lvl < 0.6 ? ["+", "-", "×"] : ["+", "-", "×", "÷", "×"];
  const op = pick(ops);
  const big = Math.round(9 + lvl * 80);
  let a, b, ans;
  if (op === "+") { a = rand(2, big); b = rand(2, big); ans = a + b; }
  else if (op === "-") { a = rand(3, big); b = rand(1, a); ans = a - b; }
  else if (op === "×") { a = rand(2, lvl > 0.9 ? 15 : 10); b = rand(2, lvl > 0.9 ? 12 : 10); ans = a * b; }
  else { b = rand(2, 12); ans = rand(2, 12); a = b * ans; }
  if (lvl > 1 && Math.random() < 0.3) {                 // two-step for the best
    const c = rand(2, 9);
    return { text: `${a} ${op} ${b} + ${c}`, ans: ans + c };
  }
  return { text: `${a} ${op} ${b}`, ans };
}

/* As many sums as you can in 60 seconds. Right answers add time and build
   the multiplier; one slip breaks it. */
export default function RushSums({ grade, level, items, fx, onEnd }) {
  const t = gradeT(grade, level);
  const [n, setN] = useState(0);
  const [sum, setSum] = useState(() => makeSum(t, 0));
  const [val, setVal] = useState("");
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const ended = useRef(false);
  const stats = useRef({ correct: 0, best_combo: 0 });
  const finish = useCallback(() => {
    if (ended.current) return;
    ended.current = true;
    onEnd({ score, level: n, stats: stats.current });
  }, [onEnd, score, n]);
  const [time, addTime] = useClock(SECONDS, true, finish);

  const submit = useCallback(() => {
    if (ended.current || val === "" || val === "-") return;
    if (Number(val) === sum.ans) {
      const nc = combo + 1;
      const pts = Math.round((100 + n * 8) * comboMult(nc));
      stats.current.correct++; stats.current.best_combo = Math.max(stats.current.best_combo, nc);
      setScore((s) => s + pts); setCombo(nc); addTime(1); fx.right(pts, nc);
    } else {
      setCombo(0); fx.wrong(`= ${sum.ans}`);
    }
    setN((x) => x + 1); setSum(makeSum(t, n + 1)); setVal("");
  }, [val, sum, combo, n, t, addTime, fx]);

  return (
    <div>
      <Hud score={score} combo={combo} time={time} total={SECONDS} />
      <motion.div key={n} initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }}
        className="text-center text-5xl font-bold py-6 mb-2 rounded-3xl tabular-nums" style={{ background: PANEL }}>
        {sum.text}
      </motion.div>
      <NumPad value={val} onChange={setVal} onSubmit={submit} />
    </div>
  );
}
