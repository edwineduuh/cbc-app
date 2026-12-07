"use client";
import { useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { HL } from "../data";
import { Hud, comboMult, pick, shuffle, PANEL } from "../kit";

const LIVES = 3;
const fmt = (v) => (v >= 1000 ? Math.round(v).toLocaleString() : String(v));

/** Next item from the same set, never too close to call. */
function nextFrom(set, current) {
  const options = shuffle(set.items.filter(([n, v]) => n !== current[0] && Math.max(v, current[1]) / Math.min(v, current[1]) >= 1.12));
  return options[0] || pick(set.items.filter(([n]) => n !== current[0]));
}

/* Is the next one higher or lower? Keep the chain going. The topic changes
   every few cards so you can't settle in. */
export default function HigherLower({ items, fx, onEnd }) {
  const [sets] = useState(() => (Array.isArray(items) && items.length >= 2 ? items : HL));
  const [set, setSet] = useState(() => sets[0] || pick(HL));
  const [a, setA] = useState(() => pick(set.items));
  const [b, setB] = useState(() => nextFrom(set, a));
  const [revealed, setRevealed] = useState(false);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [lives, setLives] = useState(LIVES);
  const [n, setN] = useState(0);
  const ended = useRef(false);
  const stats = useRef({ correct: 0, best_streak: 0 });

  const call = (higher) => {
    if (revealed || ended.current) return;
    setRevealed(true);
    const ok = higher ? b[1] > a[1] : b[1] < a[1];
    let nl = lives;
    if (ok) {
      const ns = streak + 1;
      const pts = Math.round((100 + n * 10) * comboMult(ns));
      stats.current.correct++; stats.current.best_streak = Math.max(stats.current.best_streak, ns);
      setScore((s) => s + pts); setStreak(ns); fx.right(pts, ns);
    } else {
      nl = lives - 1; setLives(nl); setStreak(0); fx.wrong();
    }
    setTimeout(() => {
      if (nl <= 0) {
        if (!ended.current) { ended.current = true; onEnd({ score: score + (ok ? 0 : 0), level: n, stats: stats.current }); }
        return;
      }
      const nn = n + 1;
      setN(nn); setRevealed(false);
      if (nn % 5 === 0) {                              // switch topic
        const ns = pick(sets.filter((s) => s !== set));
        const na = pick(ns.items);
        setSet(ns); setA(na); setB(nextFrom(ns, na));
        fx.shout(ns.m.toUpperCase(), "#4D8DDA");
      } else { setA(b); setB(nextFrom(set, b)); }
    }, 1200);
  };

  return (
    <div>
      <Hud score={score} combo={streak} lives={lives} maxLives={LIVES} />
      <p className="text-center text-xs font-bold tracking-widest mb-3" style={{ color: "#FFE07A" }}>{set.m.toUpperCase()}</p>
      <div className="grid grid-cols-2 gap-3 mb-5">
        <div className="rounded-3xl p-4 text-center min-h-[170px] flex flex-col justify-center" style={{ background: PANEL }}>
          <p className="font-semibold text-lg leading-tight">{a[0]}</p>
          <p className="text-3xl font-bold mt-2" style={{ color: "#20B8A6" }}>{fmt(a[1])}</p>
          <p className="text-xs" style={{ color: "rgba(255,255,255,0.78)" }}>{set.u}</p>
        </div>
        <motion.div key={b[0] + n} initial={{ rotateY: 90 }} animate={{ rotateY: 0 }}
          className="rounded-3xl p-4 text-center min-h-[170px] flex flex-col justify-center" style={{ background: PANEL, border: "2px solid #E8B65B55" }}>
          <p className="font-semibold text-lg leading-tight">{b[0]}</p>
          <AnimatePresence mode="wait">
            {revealed ? (
              <motion.p key="v" initial={{ scale: 0.4 }} animate={{ scale: 1 }} className="text-3xl font-bold mt-2"
                style={{ color: (b[1] > a[1]) ? "#3CCB8B" : "#F07178" }}>{fmt(b[1])}</motion.p>
            ) : <motion.p key="q" className="text-3xl font-bold mt-2" style={{ color: "#FFE07A" }}>?</motion.p>}
          </AnimatePresence>
          <p className="text-xs" style={{ color: "rgba(255,255,255,0.78)" }}>{set.u}</p>
        </motion.div>
      </div>
      <p className="text-center text-sm mb-3" style={{ color: "rgba(255,255,255,0.78)" }}>Is <b style={{ color: "#F5F7FA" }}>{b[0]}</b> higher or lower?</p>
      <div className="grid grid-cols-2 gap-3">
        <motion.button whileTap={{ scale: 0.92 }} onClick={() => call(true)} disabled={revealed}
          className="rounded-2xl py-5 text-xl font-bold" style={{ background: "#1d8f57", boxShadow: "0 5px 0 #136a3f" }}>▲ HIGHER</motion.button>
        <motion.button whileTap={{ scale: 0.92 }} onClick={() => call(false)} disabled={revealed}
          className="rounded-2xl py-5 text-xl font-bold" style={{ background: "#b3404a", boxShadow: "0 5px 0 #852b33" }}>▼ LOWER</motion.button>
      </div>
    </div>
  );
}
