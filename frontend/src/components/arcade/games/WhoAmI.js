"use client";
import { useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { WHO } from "../data";
import { Choice, Hud, sample, sfx, shuffle, useRoundTimer } from "../kit";

const ROUNDS = 8;
const CLUE_SECONDS = 4;
const POINTS = [1000, 700, 450, 250];

function makeRounds() {
  return sample(WHO, ROUNDS).map((r) => ({
    ...r, options: shuffle([r.a, ...sample(WHO.filter((x) => x.k === r.k && x.a !== r.a), 3).map((x) => x.a)]),
  }));
}

/* Clues drop one at a time. Guess early for big points - but a wrong guess
   scores nothing for that round. */
export default function WhoAmI({ fx, onEnd }) {
  const [rounds] = useState(makeRounds);
  const [i, setI] = useState(0);
  const [shown, setShown] = useState(1);
  const [chosen, setChosen] = useState(null);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const ended = useRef(false);
  const stats = useRef({ correct: 0, early: 0 });
  const r = rounds[i];

  const advance = (sc) => {
    if (i + 1 >= ROUNDS) {
      if (!ended.current) { ended.current = true; onEnd({ score: sc, level: ROUNDS, stats: stats.current }); }
      return;
    }
    setI(i + 1); setShown(1); setChosen(null);
  };

  // Each clue has its own little timer; after the last one, time is up.
  const time = useRoundTimer(CLUE_SECONDS, `${i}-${shown}`, chosen == null, () => {
    if (shown < 4) { setShown(shown + 1); sfx.flip(); }
    else { setChosen("__late"); fx.wrong("Time!"); setStreak(0); setTimeout(() => advance(score), 1300); }
  });

  const guess = (o) => {
    if (chosen != null) return;
    setChosen(o);
    let sc = score;
    if (o === r.a) {
      const ns = streak + 1;
      const pts = POINTS[shown - 1] + Math.round(time * 25) + (ns >= 3 ? 150 : 0);
      sc += pts; stats.current.correct++; if (shown <= 2) stats.current.early++;
      setScore(sc); setStreak(ns); fx.right(pts, ns);
      if (shown === 1) fx.shout("MIND READER!", "#B48EF5");
    } else { setStreak(0); fx.wrong(); }
    setTimeout(() => advance(sc), o === r.a ? 900 : 1400);
  };

  return (
    <div>
      <Hud score={score} combo={streak} label={`${i + 1}/${ROUNDS}`} />
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-black tracking-widest" style={{ color: "#E8B65B" }}>WHO OR WHAT AM I?</p>
        <p className="text-xs font-black" style={{ color: "#3CCB8B" }}>Worth {POINTS[shown - 1]}</p>
      </div>
      <div className="rounded-3xl p-4 mb-4 space-y-2 min-h-[200px]" style={{ background: "#0B1729", border: "1px solid #1F3350" }}>
        <AnimatePresence>
          {r.c.slice(0, chosen ? 4 : shown).map((c, k) => (
            <motion.p key={`${i}-${k}`} initial={{ x: -30, opacity: 0 }} animate={{ x: 0, opacity: 1 }}
              className="rounded-xl px-3 py-2.5 font-semibold" style={{ background: "#14243A", opacity: k < shown ? 1 : 0.55 }}>
              <span className="font-black mr-2" style={{ color: "#20B8A6" }}>{k + 1}.</span>{c}
            </motion.p>
          ))}
        </AnimatePresence>
        {chosen == null && shown < 4 && (
          <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.08)" }}>
            <div className="h-full transition-[width] duration-100" style={{ width: `${(time / CLUE_SECONDS) * 100}%`, background: "#E8B65B" }} />
          </div>
        )}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {r.options.map((o) => (
          <Choice key={o} onClick={() => guess(o)} disabled={chosen != null}
            state={chosen != null && o === r.a ? "right" : chosen === o ? "wrong" : null}>{o}</Choice>
        ))}
      </div>
    </div>
  );
}
