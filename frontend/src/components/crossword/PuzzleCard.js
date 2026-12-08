"use client";
/* One puzzle card for the crossword and sudoku lists: a picture of the grid
   that always fits inside the card, the number and title, and progress. */
import { motion } from "framer-motion";
import { Check } from "lucide-react";
import { INK } from "@/components/board/pieces";

export function MiniGrid({ w, h, cell }) {
  return (
    <div className="w-full h-full flex items-center justify-center" style={{ containerType: "size" }}>
      <div className="grid" style={{ width: `min(100cqw, calc(100cqh * ${w} / ${h}))`, aspectRatio: `${w} / ${h}`,
        gridTemplateColumns: `repeat(${w}, 1fr)`, gridTemplateRows: `repeat(${h}, 1fr)`, gap: w > 9 ? 2 : 3 }}>
        {Array.from({ length: w * h }, (_, i) => <span key={i} style={{ borderRadius: 2, ...cell(i) }} />)}
      </div>
    </div>
  );
}

export default function PuzzleCard({ i = 0, number, title, done, total, solved, color, onClick, children }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <motion.button onClick={onClick} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 20) * 0.025 }}
      whileHover={{ y: -3 }} whileTap={{ scale: 0.97 }}
      className="relative rounded-2xl text-left flex flex-col overflow-hidden"
      style={{ background: "#182B3A", border: `2px solid ${solved ? color : "rgba(255,255,255,0.08)"}` }}>
      <div className="aspect-square p-3 sm:p-5">{children}</div>
      <div className="px-3 pb-3 pt-1">
        <div className="flex items-center gap-2">
          <span className="text-sm font-black tabular-nums opacity-60">{number}</span>
          <span className="flex-1 truncate text-sm font-bold">{title}</span>
          {solved
            ? <span className="w-5 h-5 rounded-full flex items-center justify-center shrink-0" style={{ background: color }}><Check className="w-3.5 h-3.5" color={INK} strokeWidth={3.5} /></span>
            : <span className="text-xs font-bold opacity-60 tabular-nums shrink-0">{done}/{total}</span>}
        </div>
        <div className="mt-2 h-1.5 rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.08)" }}>
          <div className="h-full rounded-full" style={{ width: `${solved ? 100 : pct}%`, background: color }} />
        </div>
      </div>
    </motion.button>
  );
}

export function LevelTabs({ levels, value, onChange, counts }) {
  return (
    <div className="flex gap-1 p-1 rounded-2xl mb-5" style={{ background: "rgba(255,255,255,0.06)" }}>
      {levels.map(([k, label, color]) => {
        const on = value === k, c = counts(k);
        return (
          <button key={k} onClick={() => onChange(k)} className="flex-1 rounded-xl py-2.5 font-black text-sm sm:text-base transition-colors"
            style={on ? { background: color, color: INK } : { color: "rgba(255,255,255,0.75)" }}>
            {label} <span className="font-bold opacity-60 text-xs sm:text-sm">{c[0]}/{c[1]}</span>
          </button>
        );
      })}
    </div>
  );
}
