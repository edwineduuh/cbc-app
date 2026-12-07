"use client";
import { useCallback, useRef, useState } from "react";
import { motion } from "framer-motion";
import { EMOJI } from "../data";
import { Choice, Hud, comboMult, pace, sample, shuffle, useRoundTimer, PANEL } from "../kit";

const ROUNDS = 12;
const PER = 10;
const LABEL = { word: "GUESS THE WORD", movie: "GUESS THE MOVIE", job: "GUESS THE JOB" };

/** Served items come in order (unseen first); extra items and the built-in
    set are only there to make wrong options of the same kind. */
function makeRounds(items) {
  const served = Array.isArray(items) && items.length >= ROUNDS;
  const picks = served ? items.slice(0, ROUNDS) : sample(EMOJI, ROUNDS);
  const all = served ? [...items, ...EMOJI] : EMOJI;
  return picks.map((r) => {
    const others = sample([...new Set(all.filter((x) => x.k === r.k && x.a !== r.a).map((x) => x.a))], 3);
    return { ...r, options: shuffle([r.a, ...others]) };
  });
}

/* Read the emojis, find the answer. Faster = more points. */
export default function EmojiRiddle({ level, items, fx, onEnd }) {
  const [rounds] = useState(() => makeRounds(items));
  const per = Math.round(PER * pace(level));
  const [i, setI] = useState(0);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [chosen, setChosen] = useState(null);
  const ended = useRef(false);
  const stats = useRef({ correct: 0 });
  const r = rounds[i];

  const next = useCallback((sc) => {
    if (i + 1 >= ROUNDS) {
      if (!ended.current) { ended.current = true; onEnd({ score: sc, level: ROUNDS, stats: stats.current }); }
      return;
    }
    setI(i + 1); setChosen(null);
  }, [i, onEnd]);

  const time = useRoundTimer(per, i, chosen == null, () => { setChosen("__late"); fx.wrong("Time!"); setCombo(0); setTimeout(() => next(score), 1100); });

  const pickIt = (opt) => {
    if (chosen != null) return;
    setChosen(opt);
    let sc = score;
    if (opt === r.a) {
      const nc = combo + 1;
      const pts = Math.round((100 + Math.round(time * 40)) * comboMult(nc));
      sc += pts; stats.current.correct++;
      setScore(sc); setCombo(nc); fx.right(pts, nc);
    } else { setCombo(0); fx.wrong(); }
    setTimeout(() => next(sc), opt === r.a ? 650 : 1200);
  };

  return (
    <div>
      <Hud score={score} combo={combo} time={time} total={per} label={`${i + 1}/${ROUNDS}`} />
      <p className="text-center text-xs font-bold tracking-widest mb-2" style={{ color: "#FFE07A" }}>{LABEL[r.k]}</p>
      <motion.div key={i} initial={{ scale: 0.3, rotate: -10, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }}
        transition={{ type: "spring", stiffness: 300, damping: 15 }}
        className="text-center text-7xl sm:text-8xl py-8 mb-5 rounded-3xl select-none" style={{ background: PANEL }}>
        {r.e}
      </motion.div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {r.options.map((o) => (
          <Choice key={o} onClick={() => pickIt(o)} disabled={chosen != null}
            state={chosen != null && o === r.a ? "right" : chosen === o ? "wrong" : null}>{o}</Choice>
        ))}
      </div>
    </div>
  );
}
