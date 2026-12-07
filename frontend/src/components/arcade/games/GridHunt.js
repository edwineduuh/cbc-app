"use client";
import { useCallback, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { GRID_THEMES } from "../data";
import { Hud, comboMult, gradeT, pick, rand, sample, sfx, useClock, PANEL } from "../kit";

const HUES = ["#20B8A6", "#4D8DDA", "#B48EF5", "#FF9F5A", "#F07178", "#FFE07A", "#3CCB8B", "#5AC8FA"];

function build(words, size, count, hard) {
  const dirs = hard ? [[0, 1], [1, 0], [1, 1], [-1, 1], [0, -1], [-1, 0]] : [[0, 1], [1, 0]];
  const grid = Array.from({ length: size }, () => Array(size).fill(""));
  const placed = [];
  for (const w of sample(words.filter((x) => x.length <= size), count + 4)) {
    if (placed.length >= count) break;
    for (let tries = 0; tries < 80; tries++) {
      const [dr, dc] = pick(dirs);
      const r0 = rand(0, size - 1), c0 = rand(0, size - 1);
      const cells = [...w].map((_, i) => [r0 + dr * i, c0 + dc * i]);
      if (cells.some(([r, c]) => r < 0 || c < 0 || r >= size || c >= size)) continue;
      if (cells.some(([r, c], i) => grid[r][c] && grid[r][c] !== w[i])) continue;
      cells.forEach(([r, c], i) => { grid[r][c] = w[i]; });
      placed.push({ w, cells });
      break;
    }
  }
  const A = "ABCDEFGHIJKLMNOPRSTUWY";
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (!grid[r][c]) grid[r][c] = A[rand(0, A.length - 1)];
  return { grid, words: placed };
}

/* Drag across the letters to find the hidden words before time runs out. */
export default function GridHunt({ grade, level, items, fx, onEnd }) {
  const t = gradeT(grade, level);
  const size = t < 0.34 ? 8 : t < 0.7 ? 9 : 10;
  const SECONDS = 120;
  const [round, setRound] = useState(0);
  const [themes] = useState(() => (Array.isArray(items) && items.length
    ? Object.fromEntries(items.map((x) => [x.theme, x.words])) : GRID_THEMES));
  const [theme, setTheme] = useState(() => Object.keys(themes)[0]);
  const puzzle = useMemo(() => build(themes[theme], size, t < 0.34 ? 6 : 8, t >= 0.34), [theme, size, t, round]); // eslint-disable-line react-hooks/exhaustive-deps
  const [found, setFound] = useState([]);
  const [sel, setSel] = useState([]);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const lastFind = useRef(0);
  const gridRef = useRef(null);
  const dragging = useRef(false);
  const ended = useRef(false);
  const finish = useCallback(() => {
    if (ended.current) return;
    ended.current = true;
    onEnd({ score, level: round + 1, stats: { words: found.length } });
  }, [onEnd, score, round, found.length]);
  const [time, addTime] = useClock(SECONDS, true, finish);

  const cellAt = (e) => {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const k = el?.getAttribute?.("data-cell");
    return k ? k.split(",").map(Number) : null;
  };
  const line = (a, b) => {
    const dr = Math.sign(b[0] - a[0]), dc = Math.sign(b[1] - a[1]);
    const len = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
    if (dr && dc && Math.abs(b[0] - a[0]) !== Math.abs(b[1] - a[1])) return [a];
    return Array.from({ length: len + 1 }, (_, i) => [a[0] + dr * i, a[1] + dc * i]);
  };
  const down = (e) => { const c = cellAt(e); if (!c) return; dragging.current = true; setSel([c]); e.currentTarget.setPointerCapture?.(e.pointerId); };
  const move = (e) => { if (!dragging.current) return; const c = cellAt(e); if (c && sel.length) setSel(line(sel[0], c)); };
  const up = () => {
    if (!dragging.current) return;
    dragging.current = false;
    const key = (cs) => cs.map((c) => c.join(",")).join("|");
    const hit = puzzle.words.find((w) => !found.includes(w.w) && (key(w.cells) === key(sel) || key([...w.cells].reverse()) === key(sel)));
    setSel([]);
    if (!hit) { if (sel.length > 1) sfx.miss(); return; }
    const now = Date.now();
    const nc = now - lastFind.current < 8000 ? combo + 1 : 1;
    lastFind.current = now;
    const pts = Math.round(hit.w.length * 60 * comboMult(nc));
    setCombo(nc); setScore((s) => s + pts); fx.right(pts, nc);
    const nf = [...found, hit.w];
    setFound(nf);
    if (nf.length === puzzle.words.length) {
      const bonus = 500 + Math.round(time) * 5;
      setScore((s) => s + bonus); fx.shout(`ALL FOUND +${bonus}`, "#3CCB8B"); sfx.level(); addTime(30);
      setTimeout(() => { setFound([]); setRound((r) => r + 1); setTheme(pick(Object.keys(themes).filter((k) => k !== theme)) || theme); }, 900);
    }
  };

  const colourOf = (r, c) => {
    const i = puzzle.words.findIndex((w) => found.includes(w.w) && w.cells.some(([a, b]) => a === r && b === c));
    return i >= 0 ? HUES[i % HUES.length] : null;
  };
  const inSel = (r, c) => sel.some(([a, b]) => a === r && b === c);

  return (
    <div>
      <Hud score={score} combo={combo} time={time} total={SECONDS} label={theme} />
      <div className="flex flex-wrap gap-1.5 justify-center mb-3">
        {puzzle.words.map((w, i) => (
          <span key={w.w} className="text-xs font-bold rounded-full px-2.5 py-1"
            style={{ background: found.includes(w.w) ? HUES[i % HUES.length] : PANEL, color: found.includes(w.w) ? "#080F1D" : "rgba(255,255,255,0.78)",
              textDecoration: found.includes(w.w) ? "line-through" : "none" }}>{w.w}</span>
        ))}
      </div>
      <div ref={gridRef} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        className="grid gap-[3px] mx-auto select-none touch-none" style={{ gridTemplateColumns: `repeat(${size}, 1fr)`, maxWidth: 440 }}>
        {puzzle.grid.map((row, r) => row.map((ch, c) => {
          const col = colourOf(r, c);
          return (
            <motion.div key={`${round}-${r}-${c}`} data-cell={`${r},${c}`}
              animate={{ scale: inSel(r, c) ? 1.12 : 1 }}
              className="aspect-square rounded-md flex items-center justify-center font-bold text-sm sm:text-lg"
              style={{ background: inSel(r, c) ? "#4D8DDA" : col ? `${col}CC` : PANEL, color: col || inSel(r, c) ? "#080F1D" : "#F5F7FA" }}>
              {ch}
            </motion.div>
          );
        }))}
      </div>
    </div>
  );
}
