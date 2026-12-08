"use client";
/* Shared look and motion for StadiPlay board games: the animated board, the
   full-screen game layout, player bars, the game menu and the result screen. */
import { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Check, Lock, Star, Volume2, VolumeX } from "lucide-react";
import { triviaApi } from "@/components/trivia/shared";
import { Coach, Kibo } from "./Coach";
import { INK } from "./pieces";
import { toggleMute, useMuted } from "./sound";

export const boardApi = (game, path = "", body) => triviaApi(`board/${game}/${path}`, body ? { method: "POST", body } : undefined);
export const matchApi = (code, path = "", body) => triviaApi(`board/match/${code}/${path}`, body !== undefined ? { method: "POST", body } : undefined);
export const LEVEL_NAMES = ["Rookie", "Club", "Expert", "Master"];
const pct = (n) => `${n * 12.5}%`;

/* ───────── The board ───────── */
const BURST = ["#FFC23D", "#FF6B57", "#FFFFFF", "#4CC38A", "#FFC23D", "#FF6B57", "#FFFFFF", "#5B8CFF"];

function Burst({ at }) {
  return (
    <span className="absolute pointer-events-none" style={{ left: pct((at & 7) + 0.5), top: pct((at >> 3) + 0.5) }}>
      <motion.span className="absolute rounded-full" style={{ border: `4px solid #FFC23D`, left: 0, top: 0 }}
        initial={{ width: 0, height: 0, x: 0, y: 0, opacity: 0 }} animate={{ width: 90, height: 90, x: -45, y: -45, opacity: [1, 0] }} transition={{ duration: 0.9, ease: "easeOut", delay: 0.55 }} />
      {BURST.map((c, k) => {
        const a = (k / BURST.length) * Math.PI * 2 + 0.3;
        return (
          <motion.span key={k} className="absolute w-2.5 h-2.5" style={{ background: c, border: `2px solid ${INK}`, left: -5, top: -5 }}
            initial={{ x: 0, y: 0, rotate: 0, opacity: 0, scale: 1 }}
            animate={{ x: Math.cos(a) * 52, y: Math.sin(a) * 52, rotate: 200, opacity: [1, 1, 0], scale: 0.4 }}
            transition={{ duration: 1, ease: "easeOut", delay: 0.55 }} />
        );
      })}
    </span>
  );
}

/**
 * pieces: [{id, sq, code}]   render(code) -> piece art
 * marks(sq) -> { mark: "sel"|"move"|"capture"|"must"|"last"|"check"|"target"|"hint", delay, danger } (danger = red tint: a guarded square)
 * Squares are 0..63, row 0 at the top. flipped shows the board from black's side.
 */
export function Board({ pieces, render, marks, onTap, flipped = false, colors, coords, fx = [], lifted, intro = true, slow = false }) {
  const glide = { type: "tween", ease: [0.4, 0, 0.2, 1], duration: slow ? 1.4 : 0.8 };
  const view = (sq) => (flipped ? 63 - sq : sq);
  // The staggered drop-in is for the board's first appearance only; later pieces
  // (a new exercise, a promotion) and lifts respond at once.
  const [entering, setEntering] = useState(intro);
  useEffect(() => { if (!entering) return undefined; const t = setTimeout(() => setEntering(false), 2600); return () => clearTimeout(t); }, [entering]);
  return (
    <div className="relative w-full h-full rounded-[14px] p-[2.2%]" style={{ background: colors.frame, boxShadow: `0 8px 0 ${colors.frameShadow}, 0 0 0 3px ${INK}` }}>
      <div className="relative w-full h-full rounded-md overflow-hidden select-none touch-manipulation" style={{ boxShadow: `0 0 0 3px ${INK}` }}>
        <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
          {Array.from({ length: 64 }, (_, k) => {
            const sq = view(k), r = k >> 3, c = k & 7, dark = (r + c) % 2 === 1;
            const { mark, delay = 0, danger } = marks(sq) || {};
            return (
              <motion.button key={k} onClick={() => onTap?.(sq)} aria-label={coords ? coords(sq) : `square ${sq}`}
                initial={intro ? { opacity: 0, scale: 0.5 } : false} animate={{ opacity: 1, scale: 1 }} transition={{ delay: (r + c) * 0.045, duration: 0.7, ease: [0.25, 0.8, 0.3, 1] }}
                className="relative flex items-center justify-center outline-none" style={{ background: dark ? colors.dark : colors.light }}>
                {danger && <span className="absolute inset-0" style={{ background: "rgba(230,57,70,0.28)", boxShadow: "inset 0 0 0 2px rgba(230,57,70,0.55)" }} />}
                {mark === "last" && <span className="absolute inset-0" style={{ background: colors.last }} />}
                {mark === "sel" && <motion.span layoutId="sel" className="absolute inset-0" style={{ background: colors.sel }} />}
                {mark === "check" && (
                  <motion.span className="absolute inset-0" style={{ background: "#FF3B30" }} animate={{ opacity: [0.35, 0.8, 0.35] }} transition={{ duration: 0.9, repeat: Infinity }} />
                )}
                {mark === "hint" && (
                  <motion.span className="absolute inset-[12%] rounded-lg" style={{ background: colors.hint, border: `3px solid ${INK}` }}
                    initial={{ scale: 0, opacity: 0 }} animate={{ scale: [0, 1.15, 1], opacity: 1 }} transition={{ delay, duration: 0.35 }} />
                )}
                {mark === "target" && (
                  <motion.span className="absolute inset-[18%] rounded-full" style={{ border: `4px dashed ${INK}`, background: "rgba(255,194,61,0.55)" }}
                    animate={{ rotate: 360, scale: [1, 1.1, 1] }} transition={{ rotate: { duration: 6, repeat: Infinity, ease: "linear" }, scale: { duration: 1.2, repeat: Infinity } }} />
                )}
                {mark === "move" && (
                  <motion.span className="absolute w-[28%] h-[28%] rounded-full z-20" style={{ background: "rgba(27,21,48,0.32)" }}
                    initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: delay * 1.6, duration: 0.35, ease: "easeOut" }} />
                )}
                {mark === "must" && (
                  <motion.span className="absolute inset-[3%] rounded-full z-20 pointer-events-none" style={{ border: "4px solid #FFC23D", boxShadow: "0 0 14px rgba(255,194,61,0.9)" }}
                    animate={{ scale: [1, 1.08, 1], opacity: [0.75, 1, 0.75] }} transition={{ duration: 1.1, repeat: Infinity }} />
                )}
                {mark === "capture" && (
                  <motion.span className="absolute inset-[5%] rounded-full z-20" style={{ border: "5px solid rgba(255,59,48,0.75)" }}
                    initial={{ scale: 1.3, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: delay * 1.6, duration: 0.4, ease: "easeOut" }} />
                )}
                {coords && c === 0 && <span className="absolute left-[4%] top-[2%] text-[clamp(7px,1.4cqw,11px)] font-black opacity-70" style={{ color: dark ? colors.light : colors.dark }}>{coords(sq).slice(1)}</span>}
                {coords && r === 7 && <span className="absolute right-[5%] bottom-0 text-[clamp(7px,1.4cqw,11px)] font-black opacity-70" style={{ color: dark ? colors.light : colors.dark }}>{coords(sq)[0]}</span>}
              </motion.button>
            );
          })}
        </div>
        {/* pieces float above the squares and slide between them */}
        <div className="absolute inset-0 pointer-events-none z-10">
          <AnimatePresence>
            {pieces.map((p, n) => {
              const v = view(p.sq), up = p.id === lifted;
              return (
                <motion.div key={p.id} className="absolute p-[0.9%]" style={{ width: "12.5%", height: "12.5%", zIndex: up ? 30 : 10 }}
                  initial={entering ? { left: pct(v & 7), top: pct(v >> 3), y: "-70%", opacity: 0, scale: 0.6 } : { left: pct(v & 7), top: pct(v >> 3), scale: 0, opacity: 0 }}
                  animate={{ left: pct(v & 7), top: pct(v >> 3), y: up ? "-8%" : "0%", opacity: 1, scale: up ? 1.1 : 1 }}
                  exit={{ scale: 1.4, opacity: 0, rotate: 20, transition: { duration: 0.6, ease: "easeOut", delay: 0.45 } }}
                  transition={{ left: glide, top: glide,
                    default: { type: "tween", ease: [0.25, 0.8, 0.3, 1], duration: 0.6, delay: entering ? 1 + n * 0.035 : 0 } }}>
                  {render(p.code)}
                </motion.div>
              );
            })}
          </AnimatePresence>
          {fx.map((f) => <Burst key={f.key} at={view(f.sq)} />)}
        </div>
      </div>
    </div>
  );
}

/* ───────── Full-screen game layout ───────── */
export function IconButton({ onClick, label, children, disabled }) {
  return (
    <motion.button whileTap={{ scale: 0.9 }} onClick={onClick} aria-label={label} title={label} disabled={disabled}
      className="w-11 h-11 rounded-2xl flex items-center justify-center disabled:opacity-35" style={{ background: "rgba(255,255,255,0.1)", border: "2px solid rgba(255,255,255,0.14)" }}>
      {children}
    </motion.button>
  );
}

export function SoundButton() {
  const muted = useMuted();
  return <IconButton onClick={toggleMute} label={muted ? "Sound on" : "Sound off"}>{muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}</IconButton>;
}

/**
 * Covers the whole screen (above the app's navigation) and fits the board to
 * any screen: on laptops the board fills the height with a side panel; on
 * phones everything stacks and the board takes the space that is left.
 */
export function GameShell({ bg, title, sub, onBack, actions, top, bottom, board, coach, side, controls }) {
  return (
    <motion.div className="fixed inset-0 z-[90] flex flex-col text-white overflow-hidden" style={{ background: bg }} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <header className="flex items-center gap-2 px-3 sm:px-5 pt-3 pb-2 shrink-0">
        <IconButton onClick={onBack} label="Back"><ArrowLeft className="w-5 h-5" /></IconButton>
        <div className="flex-1 min-w-0 px-1">
          <h1 className="text-lg sm:text-xl font-black truncate leading-tight">{title}</h1>
          {sub && <p className="text-xs font-bold opacity-60 truncate">{sub}</p>}
        </div>
        <SoundButton />
        {actions}
      </header>
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row lg:gap-6 lg:px-6 lg:pb-6">
        <div className="flex-1 min-h-0 w-full flex items-center justify-center px-2 sm:px-4 lg:px-0 py-1" style={{ containerType: "size" }}>
          {/* the bars hug the board; the board is the largest square that fits */}
          <div className="flex flex-col" style={{ width: `min(100cqw, calc(100cqh - ${(top ? 48 : 0) + (bottom ? 48 : 0) + 14}px))` }}>
            {top && <div className="h-12 flex items-center">{top}</div>}
            <div className="aspect-square w-full">{board}</div>
            {bottom && <div className="h-12 flex items-center mt-[14px]">{bottom}</div>}
          </div>
        </div>
        <aside className="shrink-0 lg:w-[380px] flex flex-col gap-3 px-3 sm:px-4 lg:px-0 pb-3 pt-1 lg:pt-0 lg:justify-center">
          {coach && <div className="min-h-[76px] lg:min-h-[150px] flex items-end">{coach}</div>}
          {side && <div className="hidden lg:block">{side}</div>}
          {controls && <div className="flex gap-2">{controls}</div>}
        </aside>
      </div>
    </motion.div>
  );
}

export function PlayerBar({ name, color, active, right, thinking }) {
  return (
    <div className="flex items-center gap-2.5 w-full min-w-0">
      <span className="relative w-8 h-8 rounded-xl flex items-center justify-center shrink-0" style={{ background: color === "w" ? "#FFF8EC" : "#2B2440", border: `3px solid ${color === "w" ? INK : "rgba(255,255,255,0.55)"}` }}>
        {active && <motion.span className="absolute -inset-1.5 rounded-[14px]" style={{ border: "3px solid #FFC23D" }} animate={{ opacity: [1, 0.3, 1] }} transition={{ duration: 1.2, repeat: Infinity }} />}
      </span>
      <span className="font-black truncate">{name}</span>
      {thinking && (
        <span className="flex gap-1 items-center ml-1">
          {[0, 1, 2].map((i) => <motion.span key={i} className="w-1.5 h-1.5 rounded-full bg-white" animate={{ y: [0, -5, 0] }} transition={{ duration: 0.6, repeat: Infinity, delay: i * 0.12 }} />)}
        </span>
      )}
      <span className="ml-auto text-sm font-bold opacity-80 flex items-center gap-1">{right}</span>
    </div>
  );
}

export function ActionButton({ onClick, children, disabled, primary }) {
  return (
    <motion.button whileTap={{ scale: 0.95, y: 3 }} onClick={onClick} disabled={disabled}
      className="flex-1 rounded-2xl py-3 px-3 font-black flex items-center justify-center gap-2 disabled:opacity-35"
      style={primary ? { background: "#FFC23D", color: INK, border: `3px solid ${INK}`, boxShadow: `0 4px 0 ${INK}` } : { background: "rgba(255,255,255,0.1)", border: "2px solid rgba(255,255,255,0.16)" }}>
      {children}
    </motion.button>
  );
}

/* ───────── Results ───────── */
const CONFETTI = ["#FFC23D", "#FF6B57", "#4CC38A", "#5B8CFF", "#FFFFFF", "#C084FC"];
function Confetti() {
  return (
    <div className="fixed inset-0 pointer-events-none overflow-hidden z-[1]">
      {Array.from({ length: 46 }, (_, i) => {
        const x = (i * 37) % 100, d = 1.6 + ((i * 13) % 10) / 8, w = 8 + (i % 3) * 4;
        return (
          <motion.span key={i} className="absolute top-0" style={{ left: `${x}%`, width: w, height: w * 0.55, background: CONFETTI[i % CONFETTI.length], border: `2px solid ${INK}` }}
            initial={{ y: -40, rotate: 0, opacity: 1 }} animate={{ y: "105vh", rotate: 540 + i * 20, x: ((i % 7) - 3) * 30 }}
            transition={{ duration: d, delay: (i % 12) * 0.06, ease: "easeIn" }} />
        );
      })}
    </div>
  );
}

export function Stars({ n, size = 44 }) {
  return (
    <div className="flex justify-center gap-2">
      {[1, 2, 3].map((k) => (
        <motion.span key={k} initial={{ scale: 0, rotate: -60 }} animate={{ scale: [0, 1.35, 1], rotate: 0 }} transition={{ delay: 0.25 + k * 0.22, duration: 0.45 }}>
          <Star style={{ width: size, height: size }} strokeWidth={2.5} color={INK} fill={k <= n ? "#FFC23D" : "#E5E0F0"} />
        </motion.span>
      ))}
    </div>
  );
}

/** kind: win | loss | draw */
export function ResultModal({ kind, title, sub, xp, unlocked, stars, say, onAgain, onMenu, onNext, nextLabel = "Next level", againLabel = "Play again" }) {
  const mood = kind === "win" ? "cheer" : kind === "loss" ? "sad" : "happy";
  return (
    <motion.div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-0 sm:p-6" style={{ background: "rgba(14,11,24,0.72)" }} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      {kind === "win" && <Confetti />}
      <motion.div initial={{ y: 80, scale: 0.9 }} animate={{ y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 22 }}
        className="relative z-[2] w-full sm:max-w-sm rounded-t-[28px] sm:rounded-[28px] px-6 pb-6 pt-14 text-center" style={{ background: "#FFF8EC", color: INK, border: `3px solid ${INK}`, boxShadow: `0 8px 0 ${INK}` }}>
        <div className="absolute left-1/2 -top-12 -translate-x-1/2"><Kibo mood={mood} size={96} /></div>
        <h2 className="text-2xl font-black">{title}</h2>
        {sub && <p className="mt-1 font-semibold opacity-70">{sub}</p>}
        {stars ? <div className="mt-3"><Stars n={stars} /></div> : null}
        {say && <p className="mt-3 rounded-2xl px-3 py-2 font-bold text-sm" style={{ background: "#FFFFFF", border: `2px solid ${INK}` }}>{say}</p>}
        {xp > 0 && (
          <motion.p initial={{ scale: 0 }} animate={{ scale: [0, 1.3, 1] }} transition={{ delay: 0.9 }} className="mt-3 text-2xl font-black" style={{ color: "#C7841A" }}>+{xp} XP</motion.p>
        )}
        {unlocked && (
          <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.1 }} className="mt-2 rounded-xl py-2 font-black" style={{ background: "#FFC23D", border: `2px solid ${INK}` }}>
            {unlocked === true ? "New level unlocked" : unlocked}
          </motion.p>
        )}
        <div className="mt-5 space-y-2">
          {onNext && (
            <motion.button whileTap={{ y: 3 }} onClick={onNext} className="w-full rounded-2xl py-3.5 font-black text-white" style={{ background: "#3D2C8D", border: `3px solid ${INK}`, boxShadow: `0 4px 0 ${INK}` }}>{nextLabel}</motion.button>
          )}
          {onAgain && (
            <motion.button whileTap={{ y: 3 }} onClick={onAgain} className="w-full rounded-2xl py-3.5 font-black" style={onNext ? { background: "#FFFFFF", border: `3px solid ${INK}` } : { background: "#3D2C8D", color: "#fff", border: `3px solid ${INK}`, boxShadow: `0 4px 0 ${INK}` }}>{againLabel}</motion.button>
          )}
          <button onClick={onMenu} className="w-full py-2.5 font-bold opacity-70">Back to menu</button>
        </div>
      </motion.div>
    </motion.div>
  );
}

/* ───────── Menu ───────── */
export function Section({ title, note, children }) {
  return (
    <section>
      <div className="flex flex-wrap items-baseline gap-x-2 mb-3"><h3 className="text-xl font-black">{title}</h3>{note && <span className="text-sm font-bold opacity-60">{note}</span>}</div>
      {children}
    </section>
  );
}

/** A winding lesson path: done lessons are ticked, the next one pulses. */
function LessonPath({ lessons, done, onLesson, accent }) {
  const next = lessons.findIndex((l) => !done.includes(l.key));
  // Lessons open in order: pass one to open the next.
  const isOpen = (i) => done.includes(lessons[i].key) || i === next;
  return (
    <div className="grid grid-cols-5 gap-y-4 gap-x-2 justify-items-center">
      {lessons.map((l, i) => {
        const isDone = done.includes(l.key), isNext = i === next;
        return (
          <motion.button key={l.key} onClick={() => isOpen(i) && onLesson(i)} disabled={!isOpen(i)} whileTap={isOpen(i) ? { scale: 0.92 } : undefined} whileHover={isOpen(i) ? { y: -3 } : undefined}
            aria-label={isOpen(i) ? l.title : `${l.title} (locked: finish lesson ${next + 1} first)`}
            initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}
            className="flex flex-col items-center gap-1.5 w-full" style={{ marginTop: i % 2 ? 18 : 0 }}>
            <span className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-full flex items-center justify-center font-black text-lg"
              style={{ background: isDone ? accent : isNext ? "#FFC23D" : "rgba(255,255,255,0.12)", color: isDone || isNext ? INK : "#fff", border: `3px solid ${isDone || isNext ? INK : "rgba(255,255,255,0.2)"}`, boxShadow: isDone || isNext ? `0 4px 0 ${INK}` : "none" }}>
              {isNext && <motion.span className="absolute -inset-2 rounded-full" style={{ border: "3px solid #FFC23D" }} animate={{ scale: [1, 1.18, 1], opacity: [1, 0, 1] }} transition={{ duration: 1.6, repeat: Infinity }} />}
              {isDone ? <Check className="w-7 h-7" strokeWidth={3.5} /> : isOpen(i) ? i + 1 : <Lock className="w-5 h-5 opacity-60" />}
            </span>
            <span className="text-[11px] sm:text-xs font-bold text-center leading-tight opacity-90">{l.title}</span>
          </motion.button>
        );
      })}
    </div>
  );
}

export function Menu({ name, hero, accent, stats, lessons, onLesson, onLevel, online, extra }) {
  const unlocked = stats?.unlocked || 1;
  const done = stats?.tutorial || [];
  const allDone = lessons.every((l) => done.includes(l.key));
  const nextLesson = lessons.find((l) => !done.includes(l.key));
  const say = !stats ? "Loading your progress..." : allDone
    ? (stats.level_beaten >= 4 ? "You beat Master. Now challenge your friends online." : `Ready? Beat ${LEVEL_NAMES[unlocked - 1]} to unlock the next level.`)
    : done.length ? `Next up: ${nextLesson.title}. Short and fun.` : `New to ${name.toLowerCase()}? Start with lesson 1. I'll show you every move.`;
  return (
    <div className="space-y-8">
      <div className="rounded-[28px] p-5 sm:p-7 relative overflow-hidden flex flex-col sm:flex-row gap-5 sm:items-center" style={{ background: accent, color: INK, border: `3px solid ${INK}`, boxShadow: `0 6px 0 ${INK}` }}>
        <div className="flex-1 min-w-0 relative z-[1]">
          <p className="text-xs font-black tracking-[0.18em] opacity-70">STADIPLAY BOARD GAMES</p>
          <h2 className="text-4xl sm:text-5xl font-black mt-1">{name}</h2>
          <div className="mt-4"><Coach say={say} mood={allDone ? "happy" : "idle"} size={60} dark={false} /></div>
        </div>
        <div className="w-40 sm:w-48 shrink-0 self-center">{hero}</div>
      </div>

      {stats && (
        <div className="grid grid-cols-2 gap-3">
          {[["vs computer", stats], ["vs friends", stats.friend || {}]].map(([label, s]) => (
            <div key={label} className="rounded-2xl p-3.5" style={{ background: "rgba(255,255,255,0.07)", border: "2px solid rgba(255,255,255,0.1)" }}>
              <p className="text-xs font-black opacity-60 uppercase tracking-wider">{label}</p>
              <p className="mt-1 font-black text-lg">{s.wins || 0}W <span className="opacity-60">{s.draws || 0}D</span> <span className="opacity-60">{s.losses || 0}L</span></p>
            </div>
          ))}
        </div>
      )}

      {extra}

      <Section title="Learn" note={stats?.hearts && !stats.hearts.unlimited
        ? `${done.length} of ${lessons.length} done · ${"♥".repeat(stats.hearts.hearts)}${"♡".repeat(Math.max(0, stats.hearts.max - stats.hearts.hearts))} hearts`
        : `${done.length} of ${lessons.length} done · +10 XP each`}>
        <LessonPath lessons={lessons} done={done} onLesson={onLesson} accent={accent} />
      </Section>

      {online}

      <Section title="Beat the computer" note="Win a level to open the next">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {LEVEL_NAMES.map((n, i) => {
            const lv = i + 1, beaten = lv <= (stats?.level_beaten || 0);
            const paid = stats && !stats.premium && lv > (stats.free_levels || 2);
            const open = lv <= unlocked || paid;
            return (
              <motion.button key={n} whileTap={open ? { scale: 0.95, y: 3 } : undefined} whileHover={open ? { y: -3 } : undefined} disabled={!open} onClick={() => onLevel(lv)}
                className="rounded-2xl p-4 text-left relative" style={open ? { background: "#FFF8EC", color: INK, border: `3px solid ${INK}`, boxShadow: `0 5px 0 ${INK}` } : { background: "rgba(255,255,255,0.06)", border: "2px dashed rgba(255,255,255,0.2)", color: "rgba(255,255,255,0.55)" }}>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black tracking-wider">LEVEL {lv}</span>
                  {paid ? <span className="text-[10px] font-black rounded px-1.5 py-0.5" style={{ background: "#FFC23D", color: INK }}>FULL PACKAGE</span>
                    : !open ? <Lock className="w-4 h-4" /> : beaten ? <Check className="w-5 h-5" strokeWidth={3.5} color="#2F9E6B" /> : null}
                </div>
                <p className="text-xl font-black mt-1">{n}</p>
                <div className="flex gap-1 mt-2">{[1, 2, 3, 4].map((b) => <span key={b} className="h-2 flex-1 rounded-full" style={{ background: b <= lv ? (open ? "#FF6B57" : "rgba(255,255,255,0.3)") : open ? "#E5DCCB" : "rgba(255,255,255,0.1)" }} />)}</div>
                <p className="text-xs font-bold mt-2 opacity-70">Win +{stats?.win_xp?.[lv] ?? 10 + 10 * lv} XP</p>
              </motion.button>
            );
          })}
        </div>
      </Section>
    </div>
  );
}

export function BackLink() {
  return (
    <Link href="/play" aria-label="Back to StadiPlay" className="w-11 h-11 rounded-2xl flex items-center justify-center" style={{ background: "rgba(255,255,255,0.1)", border: "2px solid rgba(255,255,255,0.14)" }}>
      <ArrowLeft className="w-5 h-5" />
    </Link>
  );
}
