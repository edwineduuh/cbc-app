"use client";
import { useCallback, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Hud, comboMult, gradeT, pick, shuffle, useClock } from "../kit";

const ALL = [
  { n: "RED", c: "#F0505A" }, { n: "BLUE", c: "#4D8DDA" }, { n: "GREEN", c: "#3CCB8B" },
  { n: "YELLOW", c: "#F5D33D" }, { n: "PURPLE", c: "#B48EF5" }, { n: "ORANGE", c: "#FF9F5A" },
];
const SECONDS = 45;

/* The word says one colour, the ink is another. The rule flips between
   "tap the INK" and "tap the WORD" - the brain has to keep up. */
export default function ColourClash({ grade, fx, onEnd }) {
  const t = gradeT(grade);
  const n = t < 0.34 ? 4 : t < 0.7 ? 5 : 6;
  const colours = ALL.slice(0, n);
  const ended = useRef(false);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [right, setRight] = useState(0);
  const [best, setBest] = useState(0);
  const [round, setRound] = useState(0);
  const [card, setCard] = useState(() => makeCard(colours, 0));
  const finish = useCallback(() => {
    if (ended.current) return;
    ended.current = true;
    onEnd({ score, level: round, stats: { correct: right, best_combo: best } });
  }, [onEnd, score, round, right, best]);
  const [time, addTime] = useClock(SECONDS, true, finish);

  const answer = (c) => {
    if (ended.current) return;
    const target = card.rule === "ink" ? card.ink : card.word;
    if (c.n === target.n) {
      const nc = combo + 1;
      const pts = Math.round((100 + Math.min(round, 40) * 5) * comboMult(nc));
      setScore((s) => s + pts); setCombo(nc); setBest((b) => Math.max(b, nc)); setRight((r) => r + 1);
      fx.right(pts, nc);
    } else {
      setCombo(0); addTime(-2); fx.wrong("-2s");
    }
    const nr = round + 1;
    setRound(nr);
    setCard(makeCard(colours, nr));
  };

  return (
    <div>
      <Hud score={score} combo={combo} time={time} total={SECONDS} />
      <div className="text-center mb-3">
        <motion.span key={card.rule + round} initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
          className="inline-block rounded-full px-4 py-1.5 text-sm font-black tracking-widest"
          style={{ background: card.rule === "ink" ? "#E8B65B" : "#20B8A6", color: "#080F1D" }}>
          TAP THE {card.rule === "ink" ? "INK COLOUR" : "WORD"}
        </motion.span>
      </div>
      <motion.div key={round} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 500, damping: 22 }}
        className="rounded-3xl py-12 mb-5 text-center select-none" style={{ background: "#0B1729", border: "1px solid #1F3350" }}>
        <span className="text-6xl sm:text-7xl font-black tracking-wide" style={{ color: card.ink.c }}>{card.word.n}</span>
      </motion.div>
      <div className={`grid gap-2.5 ${n > 4 ? "grid-cols-3" : "grid-cols-2"}`}>
        {card.buttons.map((c) => (
          <motion.button key={c.n} whileTap={{ scale: 0.92 }} onClick={() => answer(c)}
            className="rounded-2xl py-5 text-lg font-black select-none"
            style={{ background: "#14243A", color: "#F5F7FA", border: `3px solid ${c.c}`, boxShadow: "0 4px 0 rgba(0,0,0,0.35)" }}>
            {c.n}
          </motion.button>
        ))}
      </div>
    </div>
  );
}

function makeCard(colours, round) {
  const word = pick(colours);
  let ink = pick(colours);
  if (Math.random() < 0.8) while (ink.n === word.n) ink = pick(colours);      // mostly a clash
  // Rule: ink for the first rounds, then it starts switching more and more.
  const rule = round < 6 ? "ink" : Math.random() < (round < 15 ? 0.3 : 0.5) ? "word" : "ink";
  // After a while the buttons reshuffle every card, so muscle memory can't help.
  const buttons = round < 10 ? colours : shuffle(colours);
  return { word, ink, rule, buttons };
}
