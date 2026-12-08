"use client";
/* StadiPlay Draughts: learn the jumps with Kibo, beat the computer level by
   level, or play friends online. Street or classic rules - your choice. */
import { useSyncExternalStore } from "react";
import { motion } from "framer-motion";
import BoardGamePage from "@/components/board/BoardGamePage";
import { draughtsAdapter } from "@/components/board/adapters";
import { DRAUGHTS_LESSONS, RULES, draughtsLesson } from "@/components/board/draughts";
import { DiscArt, INK } from "@/components/board/pieces";

const KEY = "draughts-rules";
const subs = new Set();
const readRules = () => (typeof window !== "undefined" && RULES[localStorage.getItem(KEY)] ? localStorage.getItem(KEY) : "street");
function useRules() {
  const rules = useSyncExternalStore((fn) => { subs.add(fn); return () => subs.delete(fn); }, readRules, () => "street");
  const set = (k) => { localStorage.setItem(KEY, k); subs.forEach((fn) => fn()); };
  return [rules, set];
}

/** A white piece double-jumps two black ones, again and again. */
function Hero() {
  return (
    <div className="relative aspect-square rounded-2xl overflow-hidden" style={{ border: `3px solid ${INK}`, boxShadow: `0 5px 0 ${INK}` }}>
      <div className="grid grid-cols-4 grid-rows-4 w-full h-full">
        {Array.from({ length: 16 }, (_, i) => <span key={i} style={{ background: ((i >> 2) + (i & 3)) % 2 ? "#3E6B4E" : "#F1E3C6" }} />)}
      </div>
      {[[2, 1], [1, 2]].map(([r, c], k) => (
        <motion.div key={k} className="absolute w-1/4 h-1/4 p-[3%]" style={{ left: `${c * 25}%`, top: `${r * 25}%` }}
          animate={{ scale: [1, 1, 0, 0, 1], opacity: [1, 1, 0, 0, 1] }} transition={{ duration: 4, repeat: Infinity, times: [0, 0.2 + k * 0.2, 0.28 + k * 0.2, 0.9, 1] }}>
          <DiscArt code="b" />
        </motion.div>
      ))}
      <motion.div className="absolute w-1/4 h-1/4 p-[3%]" animate={{ left: ["0%", "0%", "50%", "75%", "75%", "0%"], top: ["75%", "75%", "25%", "0%", "0%", "75%"] }}
        transition={{ duration: 4, repeat: Infinity, times: [0, 0.15, 0.35, 0.55, 0.9, 1], ease: "easeInOut" }}>
        <DiscArt code="w" />
      </motion.div>
    </div>
  );
}

export default function DraughtsPage() {
  const [rules, setRules] = useRules();
  const picker = (
    <div className="grid grid-cols-2 gap-3">
      {Object.values(RULES).map((r) => {
        const on = rules === r.key;
        return (
          <motion.button key={r.key} whileTap={{ scale: 0.97, y: 2 }} onClick={() => setRules(r.key)} className="rounded-2xl p-3.5 text-left"
            style={on ? { background: "#FFF8EC", color: INK, border: `3px solid ${INK}`, boxShadow: `0 4px 0 ${INK}` } : { background: "rgba(255,255,255,0.07)", border: "2px solid rgba(255,255,255,0.12)" }}>
            <p className="font-black">{r.name}</p><p className="text-xs font-semibold opacity-75 mt-0.5">{r.note}</p>
          </motion.button>
        );
      })}
    </div>
  );
  return <BoardGamePage adapter={draughtsAdapter} lessons={DRAUGHTS_LESSONS} makeLesson={draughtsLesson} hero={<Hero />} accent="#8FD3A6" rules={rules} extra={picker} />;
}
