"use client";
import { useRef, useState } from "react";
import { motion } from "framer-motion";
import { ESTIMATES } from "../data";
import { Hud, pace, sample, sfx, useRoundTimer, PANEL } from "../kit";

const ROUNDS = 8;
const PER = 15;

/* Slide to your best guess. The closer you are, the bigger the score.
   Dead-on earns a jackpot. */
export default function ClosestWins({ level, items, fx, onEnd }) {
  const [rounds] = useState(() => (Array.isArray(items) && items.length >= ROUNDS ? items.slice(0, ROUNDS) : sample(ESTIMATES, ROUNDS)));
  const per = Math.round(PER * pace(level));
  const [i, setI] = useState(0);
  const r = rounds[i];
  const [guess, setGuess] = useState(() => Math.round((r.min + r.max) / 2));
  const [locked, setLocked] = useState(null);
  const [score, setScore] = useState(0);
  const ended = useRef(false);
  const stats = useRef({ bullseyes: 0 });

  const lock = (left = 0) => {
    if (locked) return;
    const off = Math.abs(guess - r.a) / (r.max - r.min);
    let pts = Math.round(Math.max(0, 1 - off * 4) ** 2 * 1000);
    let tag = off <= 0.01 ? "BULLSEYE!" : off <= 0.04 ? "SO CLOSE!" : off <= 0.12 ? "NICE!" : off <= 0.25 ? "NOT BAD" : "WAY OFF";
    if (off <= 0.01) { pts += 1000; stats.current.bullseyes++; }
    pts += Math.round(left * 10);
    setLocked({ pts, tag });
    const sc = score + pts;
    setScore(sc);
    if (pts > 600) { fx.right(pts, 0); fx.shout(tag, off <= 0.01 ? "#FFE07A" : "#3CCB8B"); } else if (pts > 0) { sfx.hit(0); fx.pop(`+${pts}`); } else fx.wrong(tag);
    setTimeout(() => {
      if (i + 1 >= ROUNDS) {
        if (!ended.current) { ended.current = true; onEnd({ score: sc, level: ROUNDS, stats: stats.current }); }
        return;
      }
      const nr = rounds[i + 1];
      setI(i + 1); setGuess(Math.round((nr.min + nr.max) / 2)); setLocked(null);
    }, 2000);
  };
  const time = useRoundTimer(per, i, !locked, () => lock(0));

  const step = Math.max(1, Math.round((r.max - r.min) / 200));
  const nudge = (d) => { sfx.tap(); setGuess((g) => Math.min(r.max, Math.max(r.min, g + d))); };
  const pct = ((locked ? r.a : guess) - r.min) / (r.max - r.min);

  return (
    <div>
      <Hud score={score} time={time} total={per} label={`${i + 1}/${ROUNDS}`} />
      <motion.p key={i} initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
        className="text-center text-xl sm:text-2xl font-semibold min-h-[84px] flex items-center justify-center px-2 mb-4">{r.q}</motion.p>
      <div className="text-center mb-4">
        <motion.span key={guess} initial={{ scale: 1.15 }} animate={{ scale: 1 }} className="text-6xl font-bold tabular-nums" style={{ color: "#20B8A6" }}>
          {guess.toLocaleString()}
        </motion.span>
        {locked && (
          <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-1 text-lg font-bold" style={{ color: "#FFE07A" }}>
            Answer: {r.a.toLocaleString()} · {locked.tag} +{locked.pts}
          </motion.p>
        )}
      </div>
      <div className="relative mb-2">
        <input type="range" min={r.min} max={r.max} step={step} value={guess} disabled={!!locked}
          onChange={(e) => setGuess(Number(e.target.value))} className="w-full accent-teal-400" aria-label="Your guess" />
        {locked && <div className="absolute -top-3 w-1 h-8 rounded" style={{ left: `calc(${pct * 100}% - 2px)`, background: "#FFE07A" }} />}
      </div>
      <div className="flex justify-between text-xs mb-4" style={{ color: "rgba(255,255,255,0.78)" }}><span>{r.min.toLocaleString()}</span><span>{r.max.toLocaleString()}</span></div>
      <div className="grid grid-cols-4 gap-2 mb-3">
        {[-10 * step, -step, step, 10 * step].map((d) => (
          <button key={d} disabled={!!locked} onClick={() => nudge(d)} className="rounded-xl py-3 font-bold" style={{ background: PANEL }}>
            {d > 0 ? "+" : "−"}{Math.abs(d).toLocaleString()}
          </button>
        ))}
      </div>
      <motion.button whileTap={{ scale: 0.96 }} disabled={!!locked} onClick={() => lock(time)}
        className="w-full rounded-2xl py-4 text-xl font-bold disabled:opacity-50" style={{ background: "linear-gradient(90deg,#20B8A6,#3CCB8B)", color: "#080F1D" }}>
        LOCK IT IN
      </motion.button>
    </div>
  );
}
