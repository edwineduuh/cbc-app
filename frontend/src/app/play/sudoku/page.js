"use client";
/* StadiPlay Sudoku: four levels, each graded by the solving tricks it needs.
   Tap a card to play; progress is saved as you go. */
import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { triviaApi } from "@/components/trivia/shared";
import { BackLink } from "@/components/board/ui";
import { INK } from "@/components/board/pieces";
import { CW } from "@/components/crossword/CrosswordPlayer";
import PuzzleCard, { LevelTabs, MiniGrid } from "@/components/crossword/PuzzleCard";
import SudokuPlayer from "@/components/sudoku/SudokuPlayer";
import { showPaywall } from "@/components/ui/Paywall";

const LEVELS = [["easy", "Easy", "#5CCB8A"], ["medium", "Medium", "#F2C14E"], ["hard", "Hard", "#FF8A5B"], ["expert", "Expert", "#B794F6"]];
const ABOUT = {
  easy: "Plenty of numbers to start. Look for the square that can only be one number.",
  medium: "Fewer numbers. Hunt for the only place a number fits in a row, column or box.",
  hard: "Needs pairs and pointing. A hint shows you the trick.",
  expert: "Needs triples, X-Wing, Swordfish and XY-Wing.",
};

export default function SudokuPage() {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [level, setLevel] = useState("easy");
  const [open, setOpen] = useState(null);
  const load = useCallback(() => triviaApi("sudoku/").then(setD).catch((e) => setErr(e.message)), []);
  useEffect(() => { load(); }, [load]);

  const list = d?.levels?.[level] || [];
  const [, name, color] = LEVELS.find((l) => l[0] === level);
  const paid = d && !d.premium && !(d.free_levels || []).includes(level);
  const openCard = (pid) => (paid ? showPaywall(`${name} sudoku is part of the full package.`) : setOpen(pid));
  const resume = list.find((p) => p.started && !p.solved) || list.find((p) => !p.solved);
  return (
    <div className="min-h-screen text-white" style={{ background: CW.bg }}>
      <div className="max-w-5xl mx-auto px-4 py-5">
        <BackLink />
        <div className="flex items-end gap-4 mt-3 mb-5">
          <div className="flex-1">
            <h1 className="text-3xl sm:text-4xl font-black">Sudoku</h1>
            <p className="font-semibold opacity-70 text-sm sm:text-base">Fill every row, column and box with 1 to 9.</p>
          </div>
          {d && <p className="text-sm font-black opacity-80 shrink-0">{d.solved} solved</p>}
        </div>
        <LevelTabs levels={LEVELS} value={level} onChange={setLevel}
          counts={(k) => { const it = d?.levels?.[k] || []; return [it.filter((p) => p.solved).length, it.length]; }} />
        <div className="flex items-center gap-3 mb-4">
          <p className="flex-1 text-sm font-semibold opacity-70">{ABOUT[level]} <span className="opacity-80">+{d?.solve_xp?.[level] ?? ""} XP each.</span></p>
          {resume && <button onClick={() => openCard(resume.id)} className="rounded-xl px-4 py-2 font-black text-sm shrink-0" style={{ background: color, color: INK }}>
            {paid ? "Full package" : `${resume.started ? "Continue" : "Play"} #${resume.number}`}</button>}
        </div>
        {err && <p className="font-bold" style={{ color: "#FFB4B4" }}>{err}</p>}
        {!d && !err && <Loader2 className="w-7 h-7 animate-spin mx-auto mt-10" />}
        <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 sm:gap-3 pb-10">
          {list.map((p, i) => (
            <PuzzleCard key={p.id} i={i} number={p.number} title={p.solved ? "Solved" : p.started ? "Started" : "New"}
              done={p.filled} total={p.open} solved={p.solved} color={color} onClick={() => openCard(p.id)}>
              <MiniGrid w={9} h={9} cell={(k) => ({ background: p.givens[k] !== "0" ? "#E9DDBF" : p.solved ? color : "rgba(233,221,191,0.18)" })} />
            </PuzzleCard>
          ))}
        </div>
      </div>
      {open && <SudokuPlayer key={open} id={open} levelName={name} onOpen={setOpen} onBack={() => { setOpen(null); load(); }} />}
    </div>
  );
}
