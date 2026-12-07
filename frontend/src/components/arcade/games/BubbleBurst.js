"use client";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Hud, comboMult, gradeT, rand, sfx, shuffle, PANEL } from "../kit";

const LIVES = 3;
const COLORS = ["#4D8DDA", "#B48EF5", "#20B8A6", "#FF9F5A", "#F07178", "#FFE07A"];

/** A sum by level of study and how far into the run you are. */
function makeSum(t, n) {
  const step = Math.min(1, t * 0.7 + n * 0.03);
  const ops = step < 0.25 ? ["+", "-"] : step < 0.55 ? ["+", "-", "×"] : ["+", "-", "×", "÷"];
  const op = ops[rand(0, ops.length - 1)];
  const big = Math.round(10 + step * 90);
  let a, b, ans;
  if (op === "+") { a = rand(2, big); b = rand(2, big); ans = a + b; }
  else if (op === "-") { a = rand(5, big + 10); b = rand(1, a); ans = a - b; }
  else if (op === "×") { a = rand(2, step < 0.7 ? 9 : 12); b = rand(2, step < 0.7 ? 9 : 15); ans = a * b; }
  else { b = rand(2, 12); ans = rand(2, 12); a = b * ans; }
  return { text: `${a} ${op} ${b}`, ans };
}

function decoys(ans) {
  const set = new Set([ans]);
  while (set.size < 4) {
    const d = ans + [-10, -2, -1, 1, 2, 10, rand(-9, 9)][rand(0, 6)];
    if (d >= 0) set.add(d);
  }
  return shuffle([...set]);
}

/* Answers rise as bubbles. Pop the right one before it floats away. */
export default function BubbleBurst({ grade, level, items, fx, onEnd }) {
  const t = gradeT(grade, level);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [lives, setLives] = useState(LIVES);
  const [n, setN] = useState(0);
  const [wave, setWave] = useState(() => newWave(t, 0));
  const ended = useRef(false);
  const stats = useRef({ correct: 0, best_combo: 0 });
  const live = useRef({ score: 0, n: 0, lives: LIVES });
  live.current = { score, n, lives };

  function newWave(tt, nn) {
    const s = makeSum(tt, nn);
    const speed = Math.max(2.6, 7 - nn * 0.12 - tt * 1.2);           // seconds to cross the screen
    return { id: Math.random(), ...s, speed,
      bubbles: decoys(s.ans).map((v, i) => ({ v, x: 6 + i * 23 + rand(-3, 3), d: rand(0, 6) / 10, c: COLORS[rand(0, 5)] })) };
  }

  const end = () => {
    if (ended.current) return;
    ended.current = true;
    onEnd({ score: live.current.score, level: live.current.n, stats: stats.current });
  };

  // The right bubble escaping costs a life.
  useEffect(() => {
    const id = wave.id;
    const timer = setTimeout(() => {
      if (ended.current) return;
      fx.wrong("Escaped!");
      setCombo(0);
      const nl = live.current.lives - 1;
      setLives(nl);
      if (nl <= 0) { setTimeout(end, 300); return; }
      const nn = live.current.n + 1;
      setN(nn);
      setWave((w) => (w.id === id ? newWave(t, nn) : w));
    }, (wave.speed + 0.7) * 1000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wave.id]);

  const popIt = (b) => {
    if (ended.current) return;
    if (b.v === wave.ans) {
      const nc = combo + 1;
      const pts = Math.round((100 + n * 10) * comboMult(nc));
      stats.current.correct++; stats.current.best_combo = Math.max(stats.current.best_combo, nc);
      sfx.pop(); fx.right(pts, nc);
      setScore((s) => s + pts); setCombo(nc);
    } else {
      fx.wrong("Pop!");
      setCombo(0);
      const nl = lives - 1;
      setLives(nl);
      if (nl <= 0) { setTimeout(end, 300); return; }
    }
    setN((x) => x + 1);
    setWave(newWave(t, n + 1));
  };

  return (
    <div>
      <Hud score={score} combo={combo} lives={lives} maxLives={LIVES} label={`Wave ${n + 1}`} />
      <div className="text-center mb-2">
        <motion.span key={wave.id} initial={{ scale: 0.5 }} animate={{ scale: 1 }}
          className="inline-block text-4xl font-bold rounded-2xl px-6 py-3" style={{ background: PANEL, color: "#F5F7FA" }}>
          {wave.text} = ?
        </motion.span>
      </div>
      <div className="relative rounded-3xl overflow-hidden" style={{ height: 380, background: "linear-gradient(180deg,#0B1729,#0F2A3D)" }}>
        <AnimatePresence>
          {wave.bubbles.map((b, i) => (
            <motion.button key={`${wave.id}-${i}`} onClick={() => popIt(b)}
              initial={{ top: "100%" }} animate={{ top: "-25%" }} exit={{ scale: 1.8, opacity: 0, transition: { duration: 0.15 } }}
              transition={{ duration: wave.speed, delay: b.d, ease: "linear" }}
              className="absolute w-[72px] h-[72px] sm:w-20 sm:h-20 rounded-full flex items-center justify-center text-2xl font-bold select-none"
              style={{ left: `${b.x}%`, color: "#fff",
                background: `radial-gradient(circle at 30% 30%, rgba(255,255,255,0.55), ${b.c} 45%, ${b.c}AA)`,
                boxShadow: `0 0 18px ${b.c}88, inset 0 -6px 12px rgba(0,0,0,0.25)` }}>
              {b.v}
            </motion.button>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
