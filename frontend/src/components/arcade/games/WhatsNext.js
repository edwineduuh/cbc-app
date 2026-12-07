"use client";
import { useRef, useState } from "react";
import { motion } from "framer-motion";
import { Choice, Hud, comboMult, gradeT, pick, rand, shuffle, useRoundTimer, PANEL, pace } from "../kit";

const ROUNDS = 12;
const PER = 15;
const SHAPES = ["🔴", "🔵", "🟢", "🟡", "🟣", "🟠", "⭐", "🔺", "⬛", "💠"];

/** One pattern puzzle. Harder patterns unlock with grade and as the run goes on. */
function makePuzzle(t, n) {
  const lvl = t + n * 0.06;
  const kinds = ["add", "shapes"];
  if (lvl > 0.2) kinds.push("sub", "double", "letters");
  if (lvl > 0.45) kinds.push("squares", "grow", "alt");
  if (lvl > 0.7) kinds.push("fib", "triangle", "mulAdd");
  const kind = pick(kinds);
  let seq, ans;
  const a = rand(1, 12), d = rand(2, 9);
  switch (kind) {
    case "add": seq = [0, 1, 2, 3].map((i) => a + i * d); ans = a + 4 * d; break;
    case "sub": { const s = rand(40, 99); seq = [0, 1, 2, 3].map((i) => s - i * d); ans = s - 4 * d; break; }
    case "double": { const s = rand(1, 6), r = pick([2, 3]); seq = [0, 1, 2, 3].map((i) => s * r ** i); ans = s * r ** 4; break; }
    case "squares": { const s = rand(1, 6); seq = [0, 1, 2, 3].map((i) => (s + i) ** 2); ans = (s + 4) ** 2; break; }
    case "grow": { let v = rand(1, 10); seq = [v]; for (let i = 1; i < 4; i++) { v += i * d; seq.push(v); } ans = v + 4 * d; break; }
    case "alt": { const x = rand(2, 9), y = rand(2, 9); seq = [a, a + x, a + x - y, a + 2 * x - y]; ans = a + 2 * x - 2 * y; break; }
    case "fib": { const p = rand(1, 5), q = rand(1, 5); seq = [p, q, p + q, p + 2 * q]; ans = 2 * p + 3 * q; break; }
    case "triangle": seq = [1, 3, 6, 10].map((v) => v * (a % 3 + 1)); ans = 15 * (a % 3 + 1); break;
    case "mulAdd": { let v = rand(1, 4); seq = [v]; for (let i = 0; i < 3; i++) { v = v * 2 + 1; seq.push(v); } ans = v * 2 + 1; break; }
    case "letters": {
      const s = rand(0, 10), step = rand(1, 3);
      seq = [0, 1, 2, 3].map((i) => String.fromCharCode(65 + s + i * step));
      ans = String.fromCharCode(65 + s + 4 * step);
      const opts = new Set([ans]);
      while (opts.size < 4) opts.add(String.fromCharCode(65 + Math.max(0, Math.min(25, s + 4 * step + rand(-3, 3)))));
      return { seq, ans, options: shuffle([...opts]) };
    }
    default: {                                       // shapes: repeating unit
      const unit = shuffle(SHAPES).slice(0, rand(2, lvl > 0.5 ? 4 : 3));
      const full = Array.from({ length: unit.length * 3 }, (_, i) => unit[i % unit.length]);
      const cut = rand(4, Math.min(7, full.length - 1));
      seq = full.slice(0, cut); ans = full[cut];
      const opts = new Set([ans]);
      while (opts.size < 4) opts.add(pick(SHAPES));
      return { seq, ans, options: shuffle([...opts]) };
    }
  }
  const opts = new Set([ans]);
  while (opts.size < 4) opts.add(ans + pick([-d, d, -1, 1, 2 * d, -2, 3]));
  return { seq, ans, options: shuffle([...opts]) };
}

export default function WhatsNext({ grade, level, items, fx, onEnd }) {
  const t = gradeT(grade, level);
  const per = Math.round(PER * pace(level));
  const [i, setI] = useState(0);
  const [puz, setPuz] = useState(() => makePuzzle(t, 0));
  const [chosen, setChosen] = useState(null);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const ended = useRef(false);
  const stats = useRef({ correct: 0 });

  const advance = (sc) => {
    if (i + 1 >= ROUNDS) {
      if (!ended.current) { ended.current = true; onEnd({ score: sc, level: ROUNDS, stats: stats.current }); }
      return;
    }
    setI(i + 1); setPuz(makePuzzle(t, i + 1)); setChosen(null);
  };
  const time = useRoundTimer(per, i, chosen == null, () => { setChosen("__late"); setCombo(0); fx.wrong("Time!"); setTimeout(() => advance(score), 1200); });

  const choose = (o) => {
    if (chosen != null) return;
    setChosen(o);
    let sc = score;
    if (o === puz.ans) {
      const nc = combo + 1;
      const pts = Math.round((150 + Math.round(time * 30) + i * 15) * comboMult(nc));
      sc += pts; stats.current.correct++; setScore(sc); setCombo(nc); fx.right(pts, nc);
    } else { setCombo(0); fx.wrong(); }
    setTimeout(() => advance(sc), o === puz.ans ? 600 : 1300);
  };

  return (
    <div>
      <Hud score={score} combo={combo} time={time} total={per} label={`${i + 1}/${ROUNDS}`} />
      <p className="text-center text-xs font-bold tracking-widest mb-3" style={{ color: "#FFE07A" }}>WHAT COMES NEXT?</p>
      <div className="flex flex-wrap justify-center gap-2 mb-6">
        {puz.seq.map((v, k) => (
          <motion.div key={`${i}-${k}`} initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: k * 0.07 }}
            className="min-w-[58px] h-16 px-2 rounded-2xl flex items-center justify-center text-2xl font-bold"
            style={{ background: PANEL }}>{v}</motion.div>
        ))}
        <motion.div animate={{ scale: [1, 1.08, 1] }} transition={{ repeat: Infinity, duration: 1 }}
          className="min-w-[58px] h-16 px-2 rounded-2xl flex items-center justify-center text-2xl font-bold"
          style={{ background: "rgba(232,182,91,0.15)", border: "2px dashed #E8B65B", color: "#FFE07A" }}>
          {chosen != null ? puz.ans : "?"}
        </motion.div>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        {puz.options.map((o) => (
          <Choice key={String(o)} onClick={() => choose(o)} disabled={chosen != null} className="text-2xl"
            state={chosen != null && o === puz.ans ? "right" : chosen === o ? "wrong" : null}>{o}</Choice>
        ))}
      </div>
    </div>
  );
}
