"use client";
import { useCallback, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Choice, Hud, INK, PANEL, chunky, comboMult, pace, sample, sfx, shuffle, useRoundTimer } from "../kit";

const PER = 30;
const LABEL = { classic: "RIDDLE", kitendawili: "KITENDAWILI", brain: "BRAIN TEASER" };

/** Riddles come from the admin's bank (unseen first). Each has its own wrong
    options; any missing are borrowed from other answers of the same kind. */
function makeRounds(items) {
  const list = Array.isArray(items) ? items : [];
  const rounds = list.slice(0, 8);
  return rounds.map((r) => {
    const own = (r.w || []).filter((w) => w && w !== r.a);
    const pool = [...new Set(list.filter((x) => x.k === r.k && x.a !== r.a && !own.includes(x.a)).map((x) => x.a))];
    const wrong = [...own, ...sample(pool, Math.max(0, 3 - own.length))].slice(0, 3);
    return { ...r, options: shuffle([r.a, ...wrong]) };
  });
}

/* Read the riddle, pick the answer. Kiswahili riddles open the traditional
   way: "Kitendawili!" - you answer "Tega!" - then the riddle is set. */
export default function Riddles({ level, items, fx, onEnd }) {
  const [rounds] = useState(() => makeRounds(items));
  const total = rounds.length;
  const per = Math.round(PER * pace(level));
  const [i, setI] = useState(0);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [chosen, setChosen] = useState(null);
  const [hint, setHint] = useState(false);
  const [tega, setTega] = useState(false);
  const ended = useRef(false);
  const stats = useRef({ correct: 0, hints: 0 });
  const r = rounds[i];
  const asking = r?.k === "kitendawili" && !tega;

  const next = useCallback((sc) => {
    if (i + 1 >= total) {
      if (!ended.current) { ended.current = true; onEnd({ score: sc, level: total, stats: stats.current }); }
      return;
    }
    setI(i + 1); setChosen(null); setHint(false); setTega(false);
  }, [i, total, onEnd]);

  const time = useRoundTimer(per, i, chosen == null && !asking && !!r, () => { setChosen("__late"); fx.wrong("Time!"); setCombo(0); });

  if (!r) return <p className="text-center font-bold py-16">No riddles yet. Check back soon.</p>;

  const pickIt = (opt) => {
    if (chosen != null) return;
    setChosen(opt);
    let sc = score;
    if (opt === r.a) {
      const nc = combo + 1;
      const base = 200 + Math.round(time * 20);
      const pts = Math.round((hint ? base / 2 : base) * comboMult(nc));
      sc += pts; stats.current.correct++;
      setScore(sc); setCombo(nc); fx.right(pts, nc);
    } else { setCombo(0); fx.wrong(); }
  };
  const right = chosen === r.a;
  const swahili = r.k === "kitendawili";

  return (
    <div>
      <Hud score={score} combo={combo} time={asking ? per : time} total={per} label={`${i + 1}/${total}`} />
      <p className="text-center text-xs font-bold tracking-widest mb-2" style={{ color: "#FFE07A" }}>{LABEL[r.k] || "RIDDLE"}</p>
      <AnimatePresence mode="wait">
        {asking ? (
          <motion.div key={`ask${i}`} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }}
            className="text-center rounded-3xl py-10 px-5 mb-5" style={{ background: PANEL }}>
            <motion.p className="text-4xl sm:text-5xl font-black mb-2" initial={{ y: 10 }} animate={{ y: [10, -4, 0] }} transition={{ duration: 0.6 }}>Kitendawili!</motion.p>
            <p className="text-sm font-semibold opacity-80 mb-6">Answer the way it&apos;s done: say <b>Tega!</b> (&quot;set it!&quot;)</p>
            <motion.button whileTap={{ y: 4 }} onClick={() => { setTega(true); sfx.tap(); }} className="rounded-[22px] px-10 py-4 text-3xl font-black"
              style={{ ...chunky("#FFC83D", "#C7901A"), color: INK }} animate={{ scale: [1, 1.05, 1] }} transition={{ repeat: Infinity, duration: 1.4 }}>Tega!</motion.button>
          </motion.div>
        ) : (
          <motion.div key={`q${i}`} initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 260, damping: 22 }}
            className="rounded-3xl px-5 py-6 sm:py-8 mb-4" style={{ background: PANEL }}>
            <p className="text-xl sm:text-2xl font-bold leading-snug text-center">{r.q}</p>
            {r.h && chosen == null && (
              <div className="text-center mt-4">
                {hint ? <p className="text-sm font-semibold" style={{ color: "#FFE07A" }}>Hint: {r.h}</p>
                  : <button onClick={() => { setHint(true); stats.current.hints++; }} className="text-sm font-bold rounded-full px-4 py-1.5" style={{ background: "rgba(255,255,255,0.14)" }}>Hint (half points)</button>}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {!asking && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {r.options.map((o) => (
            <Choice key={o} onClick={() => pickIt(o)} disabled={chosen != null}
              state={chosen != null && o === r.a ? "right" : chosen === o ? "wrong" : null}>{o}</Choice>
          ))}
        </div>
      )}

      <AnimatePresence>
        {chosen != null && (
          <motion.div initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="mt-4 rounded-3xl p-4 text-center" style={{ background: "#FFFFFF", color: INK }}>
            <p className="font-black text-lg">{right ? (swahili ? "Sawa kabisa!" : "You got it!") : <>The answer: {r.a}</>}</p>
            {!right && swahili && <p className="text-xs font-semibold opacity-70">Tradition says that when you can&apos;t solve it, you &quot;give a town&quot; (nakupa mji) to hear the answer.</p>}
            {r.x && <p className="text-sm font-semibold mt-1 opacity-80">{r.x}</p>}
            <motion.button whileTap={{ y: 3 }} onClick={() => next(score)} className="mt-3 rounded-2xl px-8 py-3 font-black text-lg" style={{ ...chunky("#FFC83D", "#C7901A"), color: INK }}>
              {i + 1 >= total ? "See my score" : "Next riddle"}
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
