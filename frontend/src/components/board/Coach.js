"use client";
/* Kibo, the StadiSpace coach: a small animated character who explains,
   demonstrates and reacts while you learn and play. Moods: idle, talk, happy,
   cheer, think, wow, oops, sad. Change `say` and Kibo speaks the new line. */
import { AnimatePresence, motion } from "framer-motion";
import { INK } from "./pieces";

export const COACH_NAME = "Kibo";
const BODY = "#FFC23D", BELLY = "#FFE29A", CHEEK = "#FF8A7A";

const MOUTHS = {
  idle: "M40 66 Q50 72 60 66",
  happy: "M37 63 Q50 78 63 63 Z",
  cheer: "M35 61 Q50 82 65 61 Z",
  think: "M46 68 Q52 66 58 68",
  wow: "M50 62 m-7 0 a7 8 0 1 0 14 0 a7 8 0 1 0 -14 0",
  oops: "M40 70 Q45 64 50 70 Q55 76 60 70",
  sad: "M40 71 Q50 63 60 71",
};

function Face({ mood, talking }) {
  const look = mood === "think" ? { x: 3, y: -4 } : mood === "sad" ? { x: 0, y: 3 } : { x: 0, y: 0 };
  const shut = mood === "cheer" || mood === "happy";
  return (
    <>
      {/* eyes */}
      {[38, 62].map((cx) => (
        <g key={cx}>
          {shut ? (
            <path d={`M${cx - 7} 47 Q${cx} 39 ${cx + 7} 47`} fill="none" stroke={INK} strokeWidth="4.5" strokeLinecap="round" />
          ) : (
            <motion.g animate={{ scaleY: [1, 1, 0.08, 1, 1] }} transition={{ duration: 4.2, times: [0, 0.9, 0.93, 0.96, 1], repeat: Infinity }}
              style={{ originX: `${cx}px`, originY: "46px" }}>
              <ellipse cx={cx} cy="46" rx="9" ry={mood === "wow" ? 11 : 10} fill="#fff" stroke={INK} strokeWidth="4" />
              <motion.circle cx={cx} cy="47" r="4.6" fill={INK} animate={look} transition={{ type: "spring", stiffness: 200, damping: 15 }} />
              <circle cx={cx + 2.5} cy="43.5" r="1.6" fill="#fff" />
            </motion.g>
          )}
        </g>
      ))}
      {/* brows */}
      {mood === "oops" || mood === "sad" ? (
        <>
          <path d="M30 33 L44 37" stroke={INK} strokeWidth="4" strokeLinecap="round" />
          <path d="M70 33 L56 37" stroke={INK} strokeWidth="4" strokeLinecap="round" />
        </>
      ) : mood === "think" ? (
        <path d="M54 31 Q62 26 70 31" fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" />
      ) : null}
      <circle cx="28" cy="60" r="5" fill={CHEEK} opacity="0.7" />
      <circle cx="72" cy="60" r="5" fill={CHEEK} opacity="0.7" />
      {/* mouth */}
      {talking ? (
        <motion.ellipse cx="50" cy="67" rx="7" ry="6" fill={INK} style={{ originX: "50px", originY: "67px" }} initial={{ scaleY: 0.25 }} animate={{ scaleY: [0.25, 0.9, 0.3, 1, 0.25] }} transition={{ duration: 0.5, repeat: Math.min(6, talking) }} />
      ) : (
        <path d={MOUTHS[mood] || MOUTHS.idle} fill={["happy", "cheer", "wow"].includes(mood) ? INK : "none"} stroke={INK} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </>
  );
}

/** Kibo on his own. size in px. */
export function Kibo({ mood = "idle", talking = 0, size = 72 }) {
  const body = {
    cheer: { y: [0, -18, 0, -10, 0], rotate: [0, -6, 6, 0, 0], transition: { duration: 0.9 } },
    happy: { y: [0, -8, 0], transition: { duration: 0.5 } },
    oops: { x: [0, -6, 6, -4, 4, 0], transition: { duration: 0.45 } },
    wow: { scale: [1, 1.12, 1], transition: { duration: 0.4 } },
    sad: { y: 4, scaleY: 0.96, transition: { duration: 0.4 } },
  }[mood] || { y: [0, -3, 0], transition: { duration: 2.4, repeat: Infinity, ease: "easeInOut" } };
  const swing = mood === "cheer" ? [0, -40, 0, -40, 0] : mood === "happy" ? [0, -25, 0] : [0];
  return (
    <motion.div key={mood} animate={body} style={{ width: size, height: size }} className="shrink-0">
      <svg viewBox="0 0 100 100" width={size} height={size} style={{ overflow: "visible" }} aria-hidden>
        {/* antenna */}
        <motion.g animate={{ rotate: [-8, 8, -8] }} transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }} style={{ originX: "50px", originY: "22px" }}>
          <path d="M50 22 L50 8" stroke={INK} strokeWidth="4" strokeLinecap="round" />
          <circle cx="50" cy="7" r="5.5" fill={mood === "think" ? "#7DD3FC" : CHEEK} stroke={INK} strokeWidth="3.5" />
        </motion.g>
        {/* arms */}
        <motion.path d="M14 66 Q4 58 8 48" fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round" animate={{ rotate: swing }} transition={{ duration: 0.8 }} style={{ originX: "14px", originY: "66px" }} />
        <motion.path d="M86 66 Q96 58 92 48" fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round" animate={{ rotate: swing.map((r) => -r) }} transition={{ duration: 0.8 }} style={{ originX: "86px", originY: "66px" }} />
        {/* body */}
        <path d="M50 20 C76 20 88 38 88 60 C88 80 72 92 50 92 C28 92 12 80 12 60 C12 38 24 20 50 20 Z" fill={BODY} stroke={INK} strokeWidth="4.5" />
        <path d="M50 70 C64 70 74 76 76 84 C70 89 60 92 50 92 C40 92 30 89 24 84 C26 76 36 70 50 70 Z" fill={BELLY} />
        <Face mood={mood} talking={talking} />
      </svg>
    </motion.div>
  );
}

/** Kibo with a speech bubble. The bubble pops each time `say` changes. */
export function Coach({ say, mood = "idle", size = 64, dark = true, className = "" }) {
  const words = (say || "").split(" ");
  return (
    <div className={`flex items-end gap-2 ${className}`}>
      <Kibo mood={mood} size={size} talking={say ? Math.ceil(words.length / 3) : 0} key={say + mood} />
      <AnimatePresence mode="wait">
        {say && (
          <motion.div key={say} initial={{ opacity: 0, scale: 0.7, x: -10 }} animate={{ opacity: 1, scale: 1, x: 0 }} exit={{ opacity: 0, scale: 0.85 }}
            transition={{ type: "spring", stiffness: 380, damping: 24 }} style={{ originX: 0, originY: 1, background: "#FFFFFF", color: INK, border: `3px solid ${INK}`, boxShadow: dark ? "0 4px 0 rgba(0,0,0,0.35)" : `0 4px 0 ${INK}` }}
            className="relative mb-3 rounded-2xl rounded-bl-md px-3.5 py-2.5 text-[15px] font-bold leading-snug max-w-[34ch]">
            <motion.span initial="h" animate="s" variants={{ s: { transition: { staggerChildren: 0.035 } } }}>
              {words.map((w, i) => (
                <motion.span key={i} variants={{ h: { opacity: 0, y: 4 }, s: { opacity: 1, y: 0 } }} className="inline-block mr-[0.28em]">{w}</motion.span>
              ))}
            </motion.span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
