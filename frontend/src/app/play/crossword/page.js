"use client";
/* StadiPlay Crosswords: packs from easy to hard, every puzzle set by the admin.
   Tap a card to play; progress is saved as you go. */
import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { triviaApi } from "@/components/trivia/shared";
import { BackLink } from "@/components/board/ui";
import CrosswordPlayer, { CW } from "@/components/crossword/CrosswordPlayer";
import PuzzleCard, { LevelTabs, MiniGrid } from "@/components/crossword/PuzzleCard";
import { showPaywall } from "@/components/ui/Paywall";

const PACKS = [["easy", "Easy", "#5CCB8A"], ["medium", "Medium", "#F2C14E"], ["hard", "Hard", "#FF8A5B"]];

export default function CrosswordPage() {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [pack, setPack] = useState("easy");
  const [open, setOpen] = useState(null);
  const load = useCallback(() => triviaApi("crosswords/").then(setD).catch((e) => setErr(e.message)), []);
  useEffect(() => { load(); }, [load]);

  const list = d?.packs?.[pack] || [];
  const [, name, color] = PACKS.find((p) => p[0] === pack);
  const paid = d && d.premium === false && pack !== "easy";
  const openCard = (pid) => (paid ? showPaywall(`${name} crosswords are part of the full package.`) : setOpen(pid));
  return (
    <div className="min-h-screen text-white" style={{ background: CW.bg }}>
      <div className="max-w-5xl mx-auto px-4 py-5">
        <BackLink />
        <div className="flex items-end gap-4 mt-3 mb-5">
          <div className="flex-1">
            <h1 className="text-3xl sm:text-4xl font-black">Crosswords</h1>
            <p className="font-semibold opacity-70 text-sm sm:text-base">Fill the grid from the clues. Every right word turns gold.</p>
          </div>
          {d && <p className="text-sm font-black opacity-80 shrink-0">{d.solved} solved</p>}
        </div>
        <LevelTabs levels={PACKS} value={pack} onChange={setPack}
          counts={(k) => { const it = d?.packs?.[k] || []; return [it.filter((p) => p.solved).length, it.length]; }} />
        {err && <p className="font-bold" style={{ color: "#FFB4B4" }}>{err}</p>}
        {!d && !err && <Loader2 className="w-7 h-7 animate-spin mx-auto mt-10" />}
        {d && !list.length && <p className="opacity-70 font-bold text-center mt-10">No {name?.toLowerCase()} crosswords yet.</p>}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 pb-10">
          {list.map((p, i) => (
            <PuzzleCard key={p.id} i={i} number={p.number} title={p.title} done={p.done_words} total={p.words}
              solved={p.solved} color={color} onClick={() => openCard(p.id)}>
              <MiniGrid w={p.width} h={p.height} cell={(k) => ({ background: p.mask[k] === "1" ? (p.solved ? CW.gold : "#E9DDBF") : "transparent" })} />
            </PuzzleCard>
          ))}
        </div>
      </div>
      {open && <CrosswordPlayer key={open} id={open} packName={name} onOpen={setOpen} onBack={() => { setOpen(null); load(); }} />}
    </div>
  );
}
