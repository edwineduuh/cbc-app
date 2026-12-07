"use client";
import { useCallback, useRef, useState } from "react";
import { motion } from "framer-motion";
import { FLIP_SET } from "../data";
import { Hud, INK, chunky, comboMult, gradeT, sample, sfx, shuffle, useClock } from "../kit";

const LEVELS = [[4, 3], [4, 4], [5, 4], [6, 4], [6, 5]];

function deal(level) {
  const [c, r] = LEVELS[Math.min(level, LEVELS.length - 1)];
  const pics = sample(FLIP_SET, (c * r) / 2);
  return { cols: c, cards: shuffle([...pics, ...pics]).map((p, i) => ({ id: i, p, open: false, gone: false })) };
}

/* Match the pairs before the clock runs out. Clearing a board adds time and
   deals a bigger one. Back-to-back matches build the combo. */
export default function FlipFrenzy({ grade, level: stage, fx, onEnd }) {
  const t = gradeT(grade, stage);
  const SECONDS = Math.round(70 - t * 15);
  const [level, setLevel] = useState(0);
  const [board, setBoard] = useState(() => deal(0));
  const [picked, setPicked] = useState([]);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [lock, setLock] = useState(false);
  const ended = useRef(false);
  const finish = useCallback(() => {
    if (ended.current) return;
    ended.current = true;
    onEnd({ score, level: level + 1, stats: { boards: level } });
  }, [onEnd, score, level]);
  const [time, addTime] = useClock(SECONDS, true, finish);

  const clearBoard = () => {
    const bonus = 300 * (level + 1) + Math.round(time) * 10;
    setScore((s) => s + bonus);
    sfx.level(); fx.shout(`BOARD CLEAR +${bonus}`, "#3CCB8B");
    addTime(15);
    const nl = level + 1;
    setTimeout(() => { setLevel(nl); setBoard(deal(nl)); }, 600);
  };

  const flip = (card) => {
    if (lock || card.open || card.gone || ended.current) return;
    sfx.flip();
    const cards = board.cards.map((c) => (c.id === card.id ? { ...c, open: true } : c));
    const now = [...picked, card];
    setBoard({ ...board, cards });
    if (now.length < 2) { setPicked(now); return; }
    setPicked([]);
    const [a, b] = now;
    if (a.p === b.p) {
      const nc = combo + 1;
      const pts = Math.round(100 * comboMult(nc));
      setCombo(nc); setScore((s) => s + pts); fx.right(pts, nc);
      const allGone = cards.every((c) => c.gone || c.p === a.p);
      setTimeout(() => setBoard((bd) => ({ ...bd, cards: bd.cards.map((c) => (c.p === a.p ? { ...c, gone: true } : c)) })), 250);
      if (allGone) setTimeout(clearBoard, 300);
    } else {
      setCombo(0); setLock(true); sfx.miss();
      setTimeout(() => {
        setBoard((bd) => ({ ...bd, cards: bd.cards.map((c) => (c.id === a.id || c.id === b.id ? { ...c, open: false } : c)) }));
        setLock(false);
      }, 650);
    }
  };

  return (
    <div>
      <Hud score={score} combo={combo} time={time} total={SECONDS} label={`Board ${level + 1}`} />
      <div className="grid gap-2 mx-auto" style={{ gridTemplateColumns: `repeat(${board.cols}, 1fr)`, maxWidth: 460 }}>
        {board.cards.map((c) => (
          <motion.button key={`${level}-${c.id}`} onClick={() => flip(c)}
            initial={{ rotateY: 180, opacity: 0 }} animate={{ rotateY: c.open || c.gone ? 0 : 180, opacity: c.gone ? 0.15 : 1, scale: c.gone ? 0.85 : 1 }}
            transition={{ duration: 0.25 }}
            className="aspect-square rounded-xl flex items-center justify-center text-3xl sm:text-4xl select-none"
            style={{ ...chunky(c.open || c.gone ? "#FFFFFF" : "#FFC83D", c.open || c.gone ? "rgba(0,0,0,0.25)" : "#C7901A"), color: INK }}>
            {c.open || c.gone ? c.p : <span className="text-2xl font-bold opacity-60">?</span>}
          </motion.button>
        ))}
      </div>
    </div>
  );
}
