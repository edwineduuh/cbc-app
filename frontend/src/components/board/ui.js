"use client";
/* Shared look for StadiPlay board games: the board, piece art, level picker,
   tutorial list and result screen. */
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowLeft, Check, Crown, Lock, Trophy, Users } from "lucide-react";
import { triviaApi } from "@/components/trivia/shared";

export const boardApi = (game, path = "", body) => triviaApi(`board/${game}/${path}`, body ? { method: "POST", body } : undefined);
export const LEVEL_NAMES = ["Rookie", "Club", "Expert", "Master"];
export const WOOD = { light: "#F0D9B5", dark: "#B58863", frame: "#5B3A1E" };

/** cells(i) -> { piece, mark: "sel" | "move" | "capture" | "last" | "target" | "check" } ; i = row * 8 + col, row 0 at the top */
export function Board({ cells, onTap, flipped = false, colors = WOOD, coords }) {
  const idx = Array.from({ length: 64 }, (_, k) => (flipped ? 63 - k : k));
  return (
    <div className="relative w-full max-w-[min(92vw,560px)] mx-auto aspect-square rounded-2xl p-2 sm:p-3"
      style={{ background: colors.frame, boxShadow: "0 10px 0 rgba(0,0,0,0.3), inset 0 0 0 2px rgba(255,255,255,0.08)" }}>
      <div className="grid grid-cols-8 grid-rows-8 w-full h-full rounded-lg overflow-hidden select-none">
        {idx.map((i) => {
          const r = Math.floor(i / 8), c = i % 8, dark = (r + c) % 2 === 1;
          const cell = cells(i) || {};
          const m = cell.mark;
          return (
            <button key={i} onClick={() => onTap?.(i)} aria-label={coords ? coords(i) : `square ${i}`}
              className="relative flex items-center justify-center" style={{ background: dark ? colors.dark : colors.light }}>
              {m === "last" && <span className="absolute inset-0" style={{ background: "rgba(255,213,0,0.35)" }} />}
              {m === "sel" && <span className="absolute inset-0" style={{ background: "rgba(80,200,120,0.55)" }} />}
              {m === "check" && <span className="absolute inset-0" style={{ background: "radial-gradient(circle, rgba(255,40,40,0.85) 0%, rgba(255,40,40,0) 70%)" }} />}
              {m === "target" && <span className="absolute text-[min(5vw,26px)]">⭐</span>}
              {cell.piece}
              {m === "move" && <span className="absolute w-[30%] h-[30%] rounded-full" style={{ background: "rgba(20,20,20,0.28)" }} />}
              {m === "capture" && <span className="absolute inset-[6%] rounded-full" style={{ border: "4px solid rgba(20,20,20,0.3)" }} />}
              {coords && c === (flipped ? 7 : 0) && <span className="absolute left-0.5 top-0 text-[9px] font-bold opacity-60" style={{ color: dark ? colors.light : colors.dark }}>{coords(i).slice(1)}</span>}
              {coords && r === (flipped ? 0 : 7) && <span className="absolute right-1 bottom-0 text-[9px] font-bold opacity-60" style={{ color: dark ? colors.light : colors.dark }}>{coords(i)[0]}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const GLYPH = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟︎" };
export function ChessPiece({ type, color }) {
  return (
    <motion.span layout initial={{ scale: 0.6 }} animate={{ scale: 1 }} className="relative leading-none text-[min(10vw,54px)]"
      style={{ color: color === "w" ? "#FFFDF5" : "#1B1B1F", fontFamily: "'Segoe UI Symbol','Noto Sans Symbols 2','DejaVu Sans',serif",
        textShadow: color === "w" ? "0 0 1px #000, 0 0 1px #000, 0 2px 2px rgba(0,0,0,0.45)" : "0 0 1px #fff8, 0 2px 2px rgba(0,0,0,0.35)" }}>
      {GLYPH[type]}
    </motion.span>
  );
}

export function Disc({ color, king }) {
  const w = color === "w";
  return (
    <motion.span layout initial={{ scale: 0.5 }} animate={{ scale: 1 }} className="relative w-[78%] h-[78%] rounded-full flex items-center justify-center"
      style={{ background: w ? "#F3ECDF" : "#2A201C",
        boxShadow: `0 4px 0 ${w ? "#9C8D74" : "#000"}, inset 0 0 0 4px ${w ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.06)"}` }}>
      <span className="absolute inset-[18%] rounded-full" style={{ border: `2px solid ${w ? "rgba(0,0,0,0.12)" : "rgba(255,255,255,0.12)"}` }} />
      {king && <Crown className="relative w-[46%] h-[46%]" strokeWidth={2.5} color={w ? "#B07A1E" : "#E8B54A"} />}
    </motion.span>
  );
}

export function TopBar({ title, onBack, right }) {
  return (
    <div className="flex items-center gap-3 mb-4">
      {onBack ? <button onClick={onBack} aria-label="Back" className="w-10 h-10 rounded-2xl flex items-center justify-center" style={{ background: "rgba(255,255,255,0.12)" }}><ArrowLeft className="w-5 h-5" /></button>
        : <Link href="/play" aria-label="Back to StadiPlay" className="w-10 h-10 rounded-2xl flex items-center justify-center" style={{ background: "rgba(255,255,255,0.12)" }}><ArrowLeft className="w-5 h-5" /></Link>}
      <h1 className="text-2xl font-bold flex-1">{title}</h1>
      {right}
    </div>
  );
}

export function Menu({ emoji, name, blurb, stats, lessons, onLesson, onLevel, onFriend, extra, tint }) {
  const unlocked = stats?.unlocked || 1;
  const tut = stats?.tutorial || [];
  return (
    <div className="space-y-5">
      <div className="rounded-[28px] p-5 sm:p-6 relative overflow-hidden" style={{ background: tint, boxShadow: "0 6px 0 rgba(0,0,0,0.25)" }}>
        <span className="absolute -right-4 -bottom-8 text-[140px] opacity-20 select-none">{emoji}</span>
        <p className="text-sm font-bold opacity-80">STADIPLAY · BOARD GAME</p>
        <h2 className="text-4xl font-bold">{emoji} {name}</h2>
        <p className="mt-1 max-w-md opacity-90">{blurb}</p>
        {stats && <p className="mt-3 text-sm font-bold opacity-90">{stats.wins} wins · {stats.draws} draws · {stats.losses} losses</p>}
      </div>
      {extra}
      <section>
        <h3 className="text-lg font-bold mb-2">Learn to play <span className="text-sm font-semibold opacity-70">({tut.length}/{lessons.length} done · +10 XP each)</span></h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {lessons.map((l, i) => {
            const done = tut.includes(l.key);
            return (
              <motion.button key={l.key} whileTap={{ scale: 0.97 }} onClick={() => onLesson(i)} className="text-left rounded-2xl p-3"
                style={{ background: done ? "rgba(60,203,139,0.22)" : "rgba(255,255,255,0.10)", border: `2px solid ${done ? "#3CCB8B" : "transparent"}` }}>
                <p className="text-xs font-bold opacity-70">LESSON {i + 1}</p>
                <p className="font-bold flex items-center gap-1">{done && <Check className="w-4 h-4" color="#3CCB8B" />}{l.title}</p>
              </motion.button>
            );
          })}
        </div>
      </section>
      <section>
        <h3 className="text-lg font-bold mb-2">Beat the computer <span className="text-sm font-semibold opacity-70">(beat a level to unlock the next)</span></h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {LEVEL_NAMES.map((n, i) => {
            const lv = i + 1, open = lv <= unlocked, beaten = lv <= (stats?.level_beaten || 0);
            return (
              <motion.button key={n} whileTap={open ? { scale: 0.97 } : undefined} disabled={!open} onClick={() => onLevel(lv)}
                className="rounded-2xl p-4 text-left disabled:opacity-45" style={{ background: open ? "#FFFFFF" : "rgba(255,255,255,0.1)", color: open ? "#1B1340" : "#fff", boxShadow: open ? "0 5px 0 rgba(0,0,0,0.25)" : "none" }}>
                <p className="text-xs font-bold opacity-60 flex items-center gap-1">LEVEL {lv} {!open && <Lock className="w-3 h-3" />}{beaten && <Trophy className="w-3.5 h-3.5" color="#E8A317" />}</p>
                <p className="text-lg font-bold">{n}</p>
                <p className="text-xs font-semibold opacity-60">Win: +{stats?.win_xp?.[lv] ?? 10 + 10 * lv} XP</p>
              </motion.button>
            );
          })}
        </div>
      </section>
      <motion.button whileTap={{ scale: 0.98 }} onClick={onFriend} className="w-full rounded-2xl p-4 flex items-center gap-3 text-left" style={{ background: "rgba(255,255,255,0.12)" }}>
        <span className="w-12 h-12 rounded-2xl flex items-center justify-center" style={{ background: "rgba(255,255,255,0.15)" }}><Users className="w-6 h-6" /></span>
        <span><span className="block font-bold text-lg">Play a friend</span><span className="block text-sm opacity-75">Two players, one phone. Take turns.</span></span>
      </motion.button>
    </div>
  );
}

export function ResultModal({ title, sub, xp, unlocked, onAgain, onMenu, onNext }) {
  return (
    <motion.div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-6" style={{ background: "rgba(10,8,30,0.7)" }} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <motion.div initial={{ y: 60 }} animate={{ y: 0 }} className="w-full sm:max-w-sm rounded-t-[28px] sm:rounded-[28px] p-6 text-center" style={{ background: "#FFFFFF", color: "#1B1340" }}>
        <p className="text-5xl mb-2">{title.emoji}</p>
        <h2 className="text-2xl font-bold">{title.text}</h2>
        {sub && <p className="mt-1 opacity-70">{sub}</p>}
        {xp > 0 && <p className="mt-3 text-xl font-bold" style={{ color: "#C7901A" }}>+{xp} XP</p>}
        {unlocked && <p className="mt-2 rounded-xl py-2 font-bold flex items-center justify-center gap-1.5" style={{ background: "#FFF3C4" }}><Lock className="w-4 h-4" /> New level unlocked</p>}
        <div className="mt-5 space-y-2">
          {onNext && <button onClick={onNext} className="w-full rounded-2xl py-3.5 font-bold text-white" style={{ background: "#6D28D9", boxShadow: "0 4px 0 #4C1D95" }}>Next level →</button>}
          <button onClick={onAgain} className="w-full rounded-2xl py-3.5 font-bold" style={{ background: onNext ? "#EEEAF8" : "#6D28D9", color: onNext ? "#1B1340" : "#fff" }}>Play again</button>
          <button onClick={onMenu} className="w-full py-2.5 font-semibold opacity-70">Menu</button>
        </div>
      </motion.div>
    </motion.div>
  );
}
