"use client";
/* StadiSpace Code look: deep-space IDE, one bright colour per track. */
import Link from "next/link";
import { motion } from "framer-motion";
import { Crown, ExternalLink, Flame, Lock, Share2, Sparkles, Star, Target } from "lucide-react";

export const T = {
  bg: "#0A0F1E", card: "#111A2E", line: "#1E2A45", text: "#E6EDF7", muted: "#8DA0BF", ok: "#3FB950", bad: "#F85149",
  gold: "#F5C044",
};
export const cardStyle = { background: T.card, border: `1px solid ${T.line}` };

export function Stars({ n = 0, size = 18, pop }) {
  return (
    <span className="inline-flex gap-0.5" aria-label={`${n} of 3 stars`}>
      {[0, 1, 2].map((i) => (
        <motion.span key={i} initial={pop ? { scale: 0, rotate: -45 } : false} animate={pop ? { scale: [0, 1.35, 1], rotate: 0 } : undefined}
          transition={{ delay: pop ? 0.3 + i * 0.25 : 0 }}>
          <Star width={size} height={size} fill={i < n ? T.gold : "transparent"} color={i < n ? T.gold : "#3A4A6B"} strokeWidth={2} />
        </motion.span>
      ))}
    </span>
  );
}

export function Ring({ value, max, size = 64, color = T.gold, children }) {
  const r = (size - 8) / 2, c = 2 * Math.PI * r, p = Math.min(1, max ? value / max : 0);
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="#22304F" strokeWidth="6" fill="none" />
        <motion.circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth="6" fill="none" strokeLinecap="round"
          strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - p) }} transition={{ duration: 0.9 }} />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">{children}</div>
    </div>
  );
}

export function Confetti() {
  const cols = ["#F5C044", "#3FB950", "#58A6FF", "#F778BA", "#A371F7", "#FF7B72"];
  return (
    <div className="pointer-events-none fixed inset-0 z-[120] overflow-hidden">
      {Array.from({ length: 70 }, (_, i) => (
        <motion.span key={i} className="absolute block rounded-sm"
          style={{ left: `${(i * 37) % 100}%`, top: -20, width: 7 + (i % 3) * 3, height: 11, background: cols[i % cols.length] }}
          initial={{ y: -20, rotate: 0 }} animate={{ y: "110vh", rotate: 540 * (i % 2 ? 1 : -1), x: ((i % 9) - 4) * 30 }}
          transition={{ duration: 2 + (i % 5) * 0.3, delay: (i % 12) * 0.04, ease: "easeIn" }} />
      ))}
    </div>
  );
}

/** The moment that matters: stars, XP, streak, goal, and the next lesson. */
export function Win({ res, color, onNext, onStay }) {
  const goalDone = res.today >= res.goal;
  return (
    <motion.div className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center p-0 sm:p-6" style={{ background: "rgba(3,6,15,0.78)" }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <Confetti />
      <motion.div initial={{ y: 80, scale: 0.95 }} animate={{ y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 22 }}
        className="w-full sm:max-w-md rounded-t-[28px] sm:rounded-[28px] p-6 text-center" style={{ ...cardStyle, borderColor: color }}>
        <p className="text-xs font-bold tracking-[0.3em] mb-2" style={{ color }}>{res.first_pass ? "LESSON COMPLETE" : "PASSED AGAIN"}</p>
        <div className="flex justify-center mb-2"><Stars n={res.stars} size={44} pop /></div>
        {res.par != null && <p className="text-sm mb-1" style={{ color: T.muted }}>{res.blocks} blocks · 3 stars at {res.par} or fewer</p>}
        <div className="grid grid-cols-3 gap-2 my-4">
          <div className="rounded-2xl p-3" style={{ background: "#0D1528" }}>
            <p className="text-2xl font-bold" style={{ color: T.gold }}>+{res.xp}</p><p className="text-[11px]" style={{ color: T.muted }}>XP</p>
          </div>
          <div className="rounded-2xl p-3" style={{ background: "#0D1528" }}>
            <p className="text-2xl font-bold flex items-center justify-center gap-1"><Flame className="w-5 h-5" color="#FF8A3D" />{res.streak}</p>
            <p className="text-[11px]" style={{ color: T.muted }}>day streak</p>
          </div>
          <div className="rounded-2xl p-3" style={{ background: "#0D1528" }}>
            <p className="text-2xl font-bold flex items-center justify-center gap-1"><Target className="w-5 h-5" color={goalDone ? T.ok : T.muted} />{Math.min(res.today, res.goal)}/{res.goal}</p>
            <p className="text-[11px]" style={{ color: T.muted }}>{goalDone ? "goal done!" : "today's goal"}</p>
          </div>
        </div>
        {res.review && (
          <div className="rounded-2xl p-3 mb-3 text-left max-h-56 overflow-y-auto" style={{ background: "#0D1528" }}>
            <p className="text-sm font-bold flex items-center gap-2 mb-1.5" style={{ color }}><Sparkles className="w-4 h-4" /> Teacher&apos;s review</p>
            {(res.review.works || []).slice(0, 2).map((x, i) => <p key={"w" + i} className="text-sm mb-1"><span style={{ color: "#56D364" }}>✓</span> {x}</p>)}
            {(res.review.better || []).slice(0, 2).map((x, i) => <p key={"b" + i} className="text-sm mb-1"><span style={{ color: "#E3B341" }}>→</span> {x}</p>)}
            {res.review.stretch && <p className="text-sm"><span style={{ color: "#D2A8FF" }}>★</span> {res.review.stretch}</p>}
          </div>
        )}
        {res.showcase && (
          <div className="grid grid-cols-2 gap-2 mb-3">
            <Link href={`/code/p?s=${res.showcase}`} target="_blank" className="rounded-2xl py-3 font-bold flex items-center justify-center gap-2" style={{ background: "#1E2A45" }}><ExternalLink className="w-4 h-4" /> Project page</Link>
            <button onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(`I built a project on StadiSpace Code: ${window.location.origin}/code/p?s=${res.showcase}`)}`, "_blank", "noopener")}
              className="rounded-2xl py-3 font-bold flex items-center justify-center gap-2" style={{ background: "#25D366", color: "#062B14" }}><Share2 className="w-4 h-4" /> Share</button>
          </div>
        )}
        {res.certificate && (
          <Link href={`/code/certificate?c=${res.certificate}`} className="block rounded-2xl py-3 mb-3 font-bold" style={{ background: T.gold, color: "#1A1300" }}>
            🎓 You finished the track! See your certificate
          </Link>
        )}
        {res.next ? (
          res.next.locked ? (
            <Link href="/subscribe" className="block rounded-2xl py-4 mb-2 text-lg font-bold" style={{ background: T.gold, color: "#1A1300" }}>
              <Crown className="inline w-5 h-5 -mt-1" /> Unlock “{res.next.title}” with Premium
            </Link>
          ) : (
            <motion.button whileTap={{ scale: 0.96 }} animate={{ scale: [1, 1.03, 1] }} transition={{ repeat: Infinity, duration: 1.4 }}
              onClick={onNext} className="w-full rounded-2xl py-4 mb-2 text-lg font-bold" style={{ background: color, color: "#fff" }}>
              Next: {res.next.title} →
            </motion.button>
          )
        ) : !res.certificate && <Link href="/code" className="block rounded-2xl py-4 mb-2 text-lg font-bold" style={{ background: color, color: "#fff" }}>Back to tracks</Link>}
        <button onClick={onStay} className="w-full py-2.5 text-sm font-semibold" style={{ color: T.muted }}>Stay here and improve it</button>
      </motion.div>
    </motion.div>
  );
}

export function LockedLesson({ lesson }) {
  return (
    <div className="max-w-md mx-auto px-4 py-16 text-center">
      <div className="mx-auto w-20 h-20 rounded-3xl flex items-center justify-center mb-4" style={cardStyle}><Lock className="w-9 h-9" color={T.gold} /></div>
      <h1 className="text-2xl font-bold mb-2">{lesson?.title || "Premium lesson"}</h1>
      <p className="mb-6" style={{ color: T.muted }}>
        The first {lesson?.track?.free_lessons ?? 5} lessons of {lesson?.track?.title || "each track"} are free. Premium unlocks every lesson,
        AI coding hints and your certificate - plus everything else on StadiSpace.
      </p>
      <Link href="/subscribe" className="block rounded-2xl py-4 text-lg font-bold mb-3" style={{ background: T.gold, color: "#1A1300" }}>
        <Crown className="inline w-5 h-5 -mt-1" /> Go Premium
      </Link>
      <Link href="/code" className="text-sm font-semibold" style={{ color: T.muted }}>Back to tracks</Link>
    </div>
  );
}
