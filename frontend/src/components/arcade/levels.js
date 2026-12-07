"use client";
/* Level UI shared by the Arcade hub and play screen: stars, tier badges and
   the level road (every level of the season, with your stars on it). */
import { useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { Crown, Lock } from "lucide-react";
import { INK, chunky } from "./kit";

export const TIER = {
  Bronze: { face: "#FFB37A", lip: "#C46A2B", ink: "#5A2A08" },
  Silver: { face: "#E9EEF6", lip: "#9AA8BC", ink: "#2A3446" },
  Gold: { face: "#FFD84D", lip: "#C7901A", ink: "#5A3B00" },
};
export const tierOf = (level, max = 30) => ["Bronze", "Silver", "Gold"][Math.min(2, Math.floor(((Math.max(1, level) - 1) * 3) / max))];

export function Star({ on, size = 22, delay = 0, pop = false }) {
  return (
    <motion.svg width={size} height={size} viewBox="0 0 24 24" aria-hidden
      initial={pop ? { scale: 0, rotate: -40 } : false} animate={pop ? { scale: [0, 1.4, 1], rotate: 0 } : undefined}
      transition={{ delay, duration: 0.45 }}>
      <path d="M12 2.6l2.9 6 6.6.8-4.9 4.5 1.3 6.5L12 17.2l-5.9 3.2 1.3-6.5L2.5 9.4l6.6-.8z"
        fill={on ? "#FFC83D" : "rgba(255,255,255,0.22)"} stroke={on ? "#B9791A" : "rgba(0,0,0,0.12)"} strokeWidth="1.4" strokeLinejoin="round" />
    </motion.svg>
  );
}

export function Stars({ n = 0, size = 22, pop = false, gap = 2 }) {
  return (
    <span className="inline-flex items-end" style={{ gap }}>
      {[0, 1, 2].map((i) => <Star key={i} on={i < n} size={i === 1 ? size * 1.25 : size} pop={pop} delay={pop ? 0.35 + i * 0.3 : 0} />)}
    </span>
  );
}

export function TierBadge({ level, max = 30, small }) {
  const t = TIER[tierOf(level, max)];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full font-bold ${small ? "px-2 py-0.5 text-[11px]" : "px-3 py-1 text-sm"}`}
      style={{ ...chunky(t.face, t.lip), color: t.ink, boxShadow: `0 ${small ? 2 : 3}px 0 ${t.lip}` }}>
      Lv {level} · {tierOf(level, max)}
    </span>
  );
}

/** Every level of the season in a row. Cleared ones show their stars, the next
    one pulses, Premium-only ones show a lock. Scrolls to where you are. */
export function LevelRoad({ card }) {
  const box = useRef(null);
  const cur = useRef(null);
  const { max = 30, cleared = 0, next = 1, free_cap: cap = 5, level_stars: ls = {}, locked } = card || {};
  useEffect(() => {
    const b = box.current, c = cur.current;
    if (b && c) b.scrollTo({ left: c.offsetLeft - b.clientWidth / 2 + c.clientWidth / 2, behavior: "smooth" });
  }, [next]);
  const premiumOnly = (lv) => card?.premium === false && lv > cap;
  return (
    <div ref={box} className="overflow-x-auto -mx-4 px-4 py-3" style={{ scrollbarWidth: "none" }}>
      <div className="flex items-center w-max">
        {Array.from({ length: max }, (_, i) => i + 1).map((lv) => {
          const done = lv <= cleared;
          const here = lv === next && !(locked && done);
          const t = TIER[tierOf(lv, max)];
          const lockIt = premiumOnly(lv);
          return (
            <div key={lv} className="flex items-center">
              {lv > 1 && <span className="w-4 h-1.5 rounded-full" style={{ background: done || here ? "rgba(255,255,255,0.75)" : "rgba(255,255,255,0.2)" }} />}
              <div ref={here ? cur : null} className="flex flex-col items-center">
                <motion.div animate={here ? { scale: [1, 1.12, 1] } : {}} transition={{ repeat: Infinity, duration: 1.3 }}
                  className={`rounded-full flex items-center justify-center font-bold ${here ? "w-14 h-14 text-xl" : "w-10 h-10 text-sm"}`}
                  style={done || here ? { ...chunky(t.face, t.lip), color: t.ink } : { background: "rgba(255,255,255,0.14)", color: "rgba(255,255,255,0.6)" }}>
                  {lockIt ? <Lock className="w-4 h-4" /> : lv === max && done ? <Crown className="w-5 h-5" /> : lv}
                </motion.div>
                <div className="h-4 mt-0.5">{done && <Stars n={Number(ls[lv] || 0)} size={8} gap={0} />}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** A thin bar: levels cleared out of the season's total. */
export function SeasonBar({ cleared, max, color = "#FFC83D" }) {
  return (
    <div className="h-2 rounded-full overflow-hidden" style={{ background: "rgba(0,0,0,0.25)" }}>
      <motion.div className="h-full rounded-full" initial={{ width: 0 }} animate={{ width: `${(100 * cleared) / max}%` }}
        transition={{ duration: 0.8, ease: "easeOut" }} style={{ background: color }} />
    </div>
  );
}

export { INK };
