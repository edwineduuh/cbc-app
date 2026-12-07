"use client";
import { useCallback, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Hud, INK, chunky, comboMult, gradeT, pick, shuffle, useClock } from "../kit";

const ALL = [
  { n: "RED", c: "#E5283C" }, { n: "BLUE", c: "#2463EB" }, { n: "GREEN", c: "#10A14A" },
  { n: "YELLOW", c: "#F2B000" }, { n: "PURPLE", c: "#8B3DFF" }, { n: "ORANGE", c: "#FF6B00" },
];
const SECONDS = 45;

/* The word says one colour, the ink is another. The rule flips between
   "tap the INK" and "tap the WORD" - the brain has to keep up. */
export default function ColourClash({ grade, level, items, fx, onEnd }) {
  const t = gradeT(grade, level);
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
          className="inline-block rounded-full px-4 py-1.5 text-sm font-bold tracking-widest"
          style={{ ...chunky(card.rule === "ink" ? "#FFC83D" : "#FFFFFF", card.rule === "ink" ? "#C7901A" : "rgba(0,0,0,0.25)"), color: INK }}>
          TAP THE {card.rule === "ink" ? "INK COLOUR" : "WORD"}
        </motion.span>
      </div>
      <motion.div key={round} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 500, damping: 22 }}
        className="rounded-[28px] py-12 mb-6 text-center select-none" style={{ ...chunky("#FFFFFF", "rgba(0,0,0,0.25)") }}>
        <span className="text-6xl sm:text-8xl font-bold tracking-wide" style={{ color: card.ink.c }}>{card.word.n}</span>
      </motion.div>
      <div className={`grid gap-2.5 ${n > 4 ? "grid-cols-3" : "grid-cols-2"}`}>
        {card.buttons.map((c) => (
          <motion.button key={c.n} whileTap={{ y: 4, boxShadow: "0 2px 0 rgba(0,0,0,0.25)" }} onClick={() => answer(c)}
            className="rounded-[20px] py-5 text-xl font-semibold select-none"
            style={{ ...chunky(), color: INK }}>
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
