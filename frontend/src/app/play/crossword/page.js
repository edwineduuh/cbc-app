"use client";
/* StadiPlay Crosswords: packs from easy to hard, every puzzle written by the
   StadiSpace team. Tap a card to play; progress is saved as you go. */
import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Check, Loader2 } from "lucide-react";
import { triviaApi } from "@/components/trivia/shared";
import { BackLink } from "@/components/board/ui";
import { INK } from "@/components/board/pieces";
import CrosswordPlayer, { CW } from "@/components/crossword/CrosswordPlayer";

const PACKS = [["easy", "Easy", "#5CCB8A"], ["medium", "Medium", "#F2C14E"], ["hard", "Hard", "#FF8A5B"]];

function Mini({ p }) {
  return (
    <div className="grid mx-auto" style={{ gridTemplateColumns: `repeat(${p.width}, 1fr)`, gridTemplateRows: `repeat(${p.height}, 1fr)`, width: `${Math.min(100, (p.width / Math.max(p.width, p.height)) * 100)}%`, aspectRatio: `${p.width} / ${p.height}`, gap: 1 }}>
      {[...p.mask].map((m, i) => <span key={i} style={{ background: m === "1" ? (p.solved ? CW.gold : "#E9DDBF") : "transparent", borderRadius: 1 }} />)}
    </div>
  );
}

export default function CrosswordPage() {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [pack, setPack] = useState("easy");
  const [open, setOpen] = useState(null);
  const load = useCallback(() => triviaApi("crosswords/").then(setD).catch((e) => setErr(e.message)), []);
  useEffect(() => { load(); }, [load]);

  const list = d?.packs?.[pack] || [];
  const name = PACKS.find((p) => p[0] === pack)?.[1];
  return (
    <div className="min-h-screen text-white" style={{ background: CW.bg }}>
      <div className="max-w-5xl mx-auto px-4 py-5">
        <BackLink />
        <div className="flex items-end gap-4 mt-3 mb-5">
          <div className="flex-1">
            <h1 className="text-4xl font-black">Crosswords</h1>
            <p className="font-bold opacity-70">Fill the grid from the clues. Every right word turns gold.</p>
          </div>
          {d && <p className="text-sm font-black rounded-2xl px-3 py-2 shrink-0" style={{ background: CW.tile, color: INK, border: `2px solid ${INK}` }}>{d.solved} solved</p>}
        </div>
        <div className="flex gap-2 mb-5">
          {PACKS.map(([k, label, color]) => {
            const items = d?.packs?.[k] || [];
            const solved = items.filter((p) => p.solved).length;
            return (
              <button key={k} onClick={() => setPack(k)} className="flex-1 rounded-2xl py-2.5 font-black"
                style={pack === k ? { background: color, color: INK, border: `3px solid ${INK}`, boxShadow: `0 4px 0 ${INK}` } : { background: "rgba(255,255,255,0.08)", border: "3px solid transparent" }}>
                {label} <span className="text-sm opacity-70">{solved}/{items.length}</span>
              </button>
            );
          })}
        </div>
        {err && <p className="font-bold" style={{ color: "#FFB4B4" }}>{err}</p>}
        {!d && !err && <Loader2 className="w-7 h-7 animate-spin mx-auto mt-10" />}
        {d && !list.length && <p className="opacity-70 font-bold text-center mt-10">No {name?.toLowerCase()} crosswords yet. New ones are on the way.</p>}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 pb-10">
          {list.map((p, i) => (
            <motion.button key={p.id} onClick={() => setOpen(p.id)} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}
              whileHover={{ y: -3 }} whileTap={{ scale: 0.97 }} className="relative rounded-3xl overflow-hidden text-left"
              style={{ background: "#1B3142", border: `3px solid ${INK}`, boxShadow: `0 5px 0 ${INK}` }}>
              {p.solved && <span className="absolute top-2.5 left-2.5 w-8 h-8 rounded-full flex items-center justify-center z-10" style={{ background: "#5CCB8A", border: `2px solid ${INK}` }}><Check className="w-5 h-5" color={INK} strokeWidth={3.5} /></span>}
              <div className="p-5 h-36 flex items-center"><Mini p={p} /></div>
              <div className="px-3 py-2 flex items-center gap-2" style={{ background: p.solved ? "#5CCB8A" : "#26407A", color: p.solved ? INK : "#fff" }}>
                <span className="font-black">{p.number}</span>
                <span className="flex-1 truncate text-sm font-bold">{p.title}</span>
                <span className="text-sm font-black">{p.done_words}/{p.words}</span>
              </div>
            </motion.button>
          ))}
        </div>
      </div>
      {open && <CrosswordPlayer key={open} id={open} packName={name} onOpen={setOpen} onBack={() => { setOpen(null); load(); }} />}
    </div>
  );
}
