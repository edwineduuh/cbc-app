"use client";

/* Shared pieces for every Arcade game: sound, haptics, juice (floating
   points, combo banners, shake), the HUD and small helpers.

   Contract for a game component:
     <Game grade={7} fx={fx} onEnd={({ score, level, stats }) => ...} />
   The game owns its own state and calls onEnd exactly once. */

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { soundOn } from "@/components/trivia/shared";

/* ── random helpers ── */
export const rand = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a;
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export const sample = (arr, n) => shuffle(arr).slice(0, n);
/** 0 (Grade 4 and below) .. 1 (Grade 10+): scales difficulty by level of study. */
export const gradeT = (grade) => Math.min(1, Math.max(0, ((Number(grade) || 7) - 4) / 6));

/* ── sound: synthesised tones, no files ── */
let ctx = null;
function ac() {
  if (!soundOn()) return null;
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  } catch { return null; }
}
function tone(freq, start = 0, dur = 0.12, type = "triangle", gain = 0.07) {
  const c = ac();
  if (!c) return;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, c.currentTime + start);
  g.gain.setValueAtTime(0, c.currentTime + start);
  g.gain.linearRampToValueAtTime(gain, c.currentTime + start + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur);
  o.connect(g).connect(c.destination);
  o.start(c.currentTime + start);
  o.stop(c.currentTime + start + dur + 0.03);
}
function sweep(f1, f2, dur, type = "sine", gain = 0.06) {
  const c = ac();
  if (!c) return;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f1, c.currentTime);
  o.frequency.exponentialRampToValueAtTime(f2, c.currentTime + dur);
  g.gain.setValueAtTime(gain, c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
  o.connect(g).connect(c.destination);
  o.start();
  o.stop(c.currentTime + dur + 0.03);
}
const NOTES = [523, 587, 659, 698, 784, 880, 988, 1047, 1175, 1319, 1397, 1568];
export const sfx = {
  /** Rising pitch with the combo: the core "one more" feeling. */
  hit: (combo = 0) => { const f = NOTES[Math.min(combo, NOTES.length - 1)]; tone(f, 0, 0.09); tone(f * 1.5, 0.05, 0.12, "sine", 0.04); },
  miss: () => { sweep(260, 110, 0.28, "sawtooth", 0.05); },
  pop: () => sweep(900, 1800, 0.07, "sine", 0.06),
  tick: () => tone(1500, 0, 0.03, "square", 0.02),
  go: () => { tone(523, 0, 0.1); tone(784, 0.1, 0.1); tone(1047, 0.2, 0.22); },
  count: () => tone(660, 0, 0.09, "square", 0.04),
  combo: () => [784, 988, 1175].forEach((f, i) => tone(f, i * 0.05, 0.12, "triangle", 0.06)),
  level: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.06, 0.16, "triangle", 0.06)),
  end: () => [784, 659, 523, 392].forEach((f, i) => tone(f, i * 0.09, 0.2, "triangle", 0.05)),
  best: () => [523, 659, 784, 1047, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, i * 0.075, 0.2, "triangle", 0.07)),
  flip: () => tone(420, 0, 0.05, "sine", 0.05),
  tap: () => tone(880, 0, 0.04, "sine", 0.04),
};
export const buzz = (ms = 30) => { try { navigator.vibrate?.(ms); } catch {} };

/* ── juice layer: floating text, banners, shake ── */
export function useFx() {
  const [pops, setPops] = useState([]);
  const [banner, setBanner] = useState(null);
  const [shakeKey, setShakeKey] = useState(0);
  const [flash, setFlash] = useState(null);
  const id = useRef(0);
  const pop = useCallback((text, color = "#3CCB8B", x = 50, y = 40) => {
    const k = ++id.current;
    setPops((p) => [...p.slice(-6), { k, text, color, x, y }]);
    setTimeout(() => setPops((p) => p.filter((q) => q.k !== k)), 900);
  }, []);
  const shout = useCallback((text, color = "#E8B65B") => {
    const k = ++id.current;
    setBanner({ k, text, color });
    setTimeout(() => setBanner((b) => (b && b.k === k ? null : b)), 900);
  }, []);
  const shake = useCallback(() => { setShakeKey((n) => n + 1); buzz(60); }, []);
  const glow = useCallback((color) => {
    const k = ++id.current;
    setFlash({ k, color });
    setTimeout(() => setFlash((f) => (f && f.k === k ? null : f)), 220);
  }, []);
  /** Standard right/wrong feedback in one call. */
  const right = useCallback((points, combo = 0) => {
    sfx.hit(combo); buzz(12); glow("rgba(60,203,139,0.18)");
    if (points) pop(`+${points}`, "#3CCB8B", 44 + Math.random() * 12, 38 + Math.random() * 8);
    if (combo > 0 && combo % 5 === 0) { sfx.combo(); shout(combo >= 15 ? `UNSTOPPABLE ×${combo}` : combo >= 10 ? `ON FIRE ×${combo}` : `COMBO ×${combo}`); }
  }, [glow, pop, shout]);
  const wrong = useCallback((text) => {
    sfx.miss(); shake(); glow("rgba(240,113,120,0.22)");
    if (text) pop(text, "#F07178");
  }, [glow, pop, shake]);
  return { pop, shout, shake, glow, right, wrong, pops, banner, shakeKey, flash };
}

export function FxLayer({ fx, children }) {
  return (
    <motion.div key={fx.shakeKey} className="relative"
      animate={fx.shakeKey ? { x: [0, -10, 9, -6, 4, 0] } : {}} transition={{ duration: 0.32 }}>
      {children}
      <AnimatePresence>
        {fx.flash && (
          <motion.div key={fx.flash.k} className="pointer-events-none absolute inset-0 rounded-3xl"
            style={{ background: fx.flash.color }} initial={{ opacity: 1 }} animate={{ opacity: 0 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }} />
        )}
      </AnimatePresence>
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <AnimatePresence>
          {fx.pops.map((p) => (
            <motion.div key={p.k} className="absolute font-extrabold text-2xl"
              style={{ left: `${p.x}%`, top: `${p.y}%`, color: p.color, textShadow: "0 2px 12px rgba(0,0,0,0.5)" }}
              initial={{ opacity: 0, y: 10, scale: 0.6 }} animate={{ opacity: 1, y: -50, scale: 1.15 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.8, ease: "easeOut" }}>
              {p.text}
            </motion.div>
          ))}
        </AnimatePresence>
        <AnimatePresence>
          {fx.banner && (
            <motion.div key={fx.banner.k} className="absolute inset-x-0 top-1/3 text-center"
              initial={{ opacity: 0, scale: 0.4, rotate: -6 }} animate={{ opacity: 1, scale: 1, rotate: 0 }}
              exit={{ opacity: 0, scale: 1.5 }} transition={{ type: "spring", stiffness: 400, damping: 18 }}>
              <span className="inline-block rounded-2xl px-5 py-2 text-3xl sm:text-4xl font-black tracking-wide"
                style={{ color: "#080F1D", background: fx.banner.color, boxShadow: `0 0 40px ${fx.banner.color}` }}>
                {fx.banner.text}
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

/* ── HUD ── */
export function Hud({ score, combo = 0, time, total, lives, maxLives, label }) {
  const pct = total ? Math.max(0, Math.min(1, time / total)) : null;
  const low = pct != null && pct < 0.25;
  return (
    <div className="mb-4">
      <div className="flex items-center justify-between gap-3">
        <motion.div key={score} initial={{ scale: 1.25 }} animate={{ scale: 1 }}
          className="text-3xl font-black tabular-nums" style={{ color: "#F5F7FA" }}>
          {Number(score || 0).toLocaleString()}
        </motion.div>
        <div className="flex items-center gap-2">
          {label && <span className="text-sm font-bold rounded-full px-3 py-1" style={{ background: "#14243A", color: "#A9B9CC" }}>{label}</span>}
          {combo >= 2 && (
            <motion.span key={combo} initial={{ scale: 1.6 }} animate={{ scale: 1 }}
              className="text-sm font-black rounded-full px-3 py-1"
              style={{ background: combo >= 10 ? "#F07178" : combo >= 5 ? "#E8B65B" : "#20B8A6", color: "#080F1D" }}>
              ×{comboMult(combo)} 🔥{combo}
            </motion.span>
          )}
          {maxLives > 0 && (
            <span className="text-lg tracking-tight" aria-label={`${lives} lives`}>
              {Array.from({ length: maxLives }, (_, i) => (i < lives ? "❤️" : "🖤")).join("")}
            </span>
          )}
          {pct != null && (
            <motion.span animate={low ? { scale: [1, 1.15, 1] } : {}} transition={{ repeat: Infinity, duration: 0.6 }}
              className="text-lg font-black tabular-nums w-12 text-right" style={{ color: low ? "#F07178" : "#F5F7FA" }}>
              {Math.ceil(time)}s
            </motion.span>
          )}
        </div>
      </div>
      {pct != null && (
        <div className="h-2 rounded-full mt-2 overflow-hidden" style={{ background: "rgba(255,255,255,0.08)" }}>
          <div className="h-full rounded-full transition-[width] duration-200 ease-linear"
            style={{ width: `${pct * 100}%`, background: low ? "#F07178" : pct < 0.5 ? "#E8B65B" : "linear-gradient(90deg,#20B8A6,#3CCB8B)" }} />
        </div>
      )}
    </div>
  );
}

/** Combo multiplier: 1, then ×2 at 5, ×3 at 10, ×4 at 15+. */
export const comboMult = (combo) => 1 + Math.min(3, Math.floor(combo / 5));

/** A countdown that can gain/lose time. Calls onDone once when it hits 0. */
export function useClock(seconds, running, onDone) {
  const [time, setTime] = useState(seconds);
  const done = useRef(false);
  const last = useRef(null);
  const cb = useRef(onDone);
  useEffect(() => { cb.current = onDone; }, [onDone]);
  useEffect(() => {
    if (!running) { last.current = null; return; }
    const t = setInterval(() => {
      const now = performance.now();
      const dt = last.current == null ? 0 : (now - last.current) / 1000;
      last.current = now;
      setTime((s) => {
        const n = Math.max(0, s - dt);
        if (n <= 0 && !done.current) { done.current = true; setTimeout(() => cb.current?.(), 0); }
        if (n > 0 && n <= 5 && Math.ceil(n) !== Math.ceil(s)) sfx.tick();
        return n;
      });
    }, 100);
    return () => clearInterval(t);
  }, [running]);
  const add = useCallback((s) => setTime((t) => Math.max(0, Math.min(seconds * 2, t + s))), [seconds]);
  return [time, add];
}

/** Big tappable answer button used by several games. */
export function Choice({ children, onClick, state, color = "#14243A", disabled, className = "" }) {
  const bg = state === "right" ? "#1d8f57" : state === "wrong" ? "#b3404a" : color;
  return (
    <motion.button whileTap={{ scale: 0.94 }} disabled={disabled} onClick={onClick}
      animate={state === "wrong" ? { x: [0, -6, 6, -3, 0] } : state === "right" ? { scale: [1, 1.06, 1] } : {}}
      className={`rounded-2xl px-4 py-4 text-lg font-extrabold text-center select-none ${className}`}
      style={{ background: bg, color: "#F5F7FA", border: "2px solid rgba(255,255,255,0.08)", boxShadow: "0 4px 0 rgba(0,0,0,0.35)" }}>
      {children}
    </motion.button>
  );
}

/** Large on-screen number pad (keyboard works too). */
export function NumPad({ value, onChange, onSubmit, allowMinus = false, allowDot = false }) {
  useEffect(() => {
    const h = (e) => {
      if (/^[0-9]$/.test(e.key)) onChange((v) => (v + e.key).slice(0, 9));
      else if (e.key === "Backspace") onChange((v) => v.slice(0, -1));
      else if (e.key === "Enter") onSubmit();
      else if (e.key === "-" && allowMinus) onChange((v) => (v.startsWith("-") ? v.slice(1) : "-" + v));
      else if (e.key === "." && allowDot) onChange((v) => (v.includes(".") ? v : v + "."));
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onChange, onSubmit, allowMinus, allowDot]);
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", allowMinus ? "±" : allowDot ? "." : "", "0", "⌫"];
  return (
    <div>
      <div className="text-center text-4xl font-black h-14 mb-3 tabular-nums tracking-wider" style={{ color: "#F5F7FA" }}>
        {value || <span style={{ color: "#3B5068" }}>?</span>}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {keys.map((k, i) => (
          <motion.button key={i} whileTap={{ scale: 0.9 }} disabled={!k}
            onClick={() => {
              sfx.tap();
              if (k === "⌫") onChange((v) => v.slice(0, -1));
              else if (k === "±") onChange((v) => (v.startsWith("-") ? v.slice(1) : "-" + v));
              else if (k === ".") onChange((v) => (v.includes(".") ? v : v + "."));
              else onChange((v) => (v + k).slice(0, 9));
            }}
            className="rounded-2xl py-3.5 text-2xl font-extrabold disabled:opacity-0"
            style={{ background: "#14243A", color: "#F5F7FA", boxShadow: "0 3px 0 rgba(0,0,0,0.35)" }}>
            {k}
          </motion.button>
        ))}
      </div>
      <motion.button whileTap={{ scale: 0.96 }} onClick={onSubmit}
        className="w-full mt-2 rounded-2xl py-3.5 text-xl font-black"
        style={{ background: "linear-gradient(90deg,#20B8A6,#3CCB8B)", color: "#080F1D" }}>
        GO
      </motion.button>
    </div>
  );
}

/** A per-question countdown that restarts whenever `roundKey` changes.
    Calls onDone once per round if it reaches 0 while running. */
export function useRoundTimer(seconds, roundKey, running, onDone) {
  const [state, setState] = useState({ key: roundKey, time: seconds });
  const cb = useRef(onDone);
  useEffect(() => { cb.current = onDone; }, [onDone]);
  const time = state.key === roundKey ? state.time : seconds;
  useEffect(() => {
    if (!running) return;
    let fired = false;
    let last = performance.now();
    const t = setInterval(() => {
      const now = performance.now();
      const dt = (now - last) / 1000;
      last = now;
      setState((s) => {
        const cur = s.key === roundKey ? s.time : seconds;
        const n = Math.max(0, cur - dt);
        if (n <= 0 && !fired) { fired = true; setTimeout(() => cb.current?.(), 0); }
        if (n > 0 && n <= 3 && Math.ceil(n) !== Math.ceil(cur)) sfx.tick();
        return { key: roundKey, time: n };
      });
    }, 100);
    return () => clearInterval(t);
  }, [roundKey, running, seconds]);
  return time;
}
