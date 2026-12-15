"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { Zap } from "lucide-react";
import { triviaApi } from "@/components/trivia/shared";

/**
 * The learner's XP - one total for quizzes, flash cards and StadiPlay games -
 * always in the top bar. celebrateXp() floats "+20 XP" (green) or "-5 XP"
 * (red) out of it and counts the number up. preview: true only floats the
 * pill (e.g. a hint halves what a question can earn; nothing is taken yet).
 */
export function celebrateXp(delta, { label = "", preview = false } = {}) {
  if (typeof window === "undefined" || !delta) return;
  window.dispatchEvent(new CustomEvent("ss-xp", { detail: { delta, label, preview } }));
}

export default function XpChip() {
  const [level, setLevel] = useState(null);
  const [shown, setShown] = useState(null);
  const [pops, setPops] = useState([]);
  const anim = useRef(null);

  const load = () => triviaApi("arcade/").then((h) => h?.level && setLevel(h.level)).catch(() => {});

  useEffect(() => { load(); }, []);

  useEffect(() => {
    const countTo = (from, to) => {
      cancelAnimationFrame(anim.current);
      const start = performance.now();
      const step = (t) => {
        const k = Math.min(1, (t - start) / 900);
        setShown(Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))));
        if (k < 1) anim.current = requestAnimationFrame(step);
      };
      anim.current = requestAnimationFrame(step);
    };
    const onXp = (e) => {
      const { delta, label, preview } = e.detail || {};
      const id = Date.now() + Math.random();
      setPops((p) => [...p, { id, delta, label }]);
      setTimeout(() => setPops((p) => p.filter((x) => x.id !== id)), 2200);
      if (preview) return;
      // The server already paid it: fetch the real total, count up into it.
      triviaApi("arcade/").then((h) => {
        if (!h?.level) return;
        setLevel(h.level);
        const to = h.level.xp || 0;
        countTo(Math.max(0, to - Math.max(delta, 0)), to);
      }).catch(() => {});
    };
    window.addEventListener("ss-xp", onXp);
    return () => { window.removeEventListener("ss-xp", onXp); cancelAnimationFrame(anim.current); };
  }, []);

  if (!level) return null;
  return (
    <Link href="/play" title={`Level ${level.level} ${level.name || ""} - XP from quizzes, flash cards and games`}
          className="relative flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold"
          style={{ background: "rgba(232,182,91,0.12)", color: "#E8B65B", border: "1px solid rgba(232,182,91,0.3)" }}>
      <Zap size={13} strokeWidth={2.5} />
      <span>{(shown ?? level.xp ?? 0).toLocaleString()} XP</span>
      <span style={{ color: "#A9B9CC", fontWeight: 600 }}>· L{level.level}</span>
      <AnimatePresence>
        {pops.map((p) => (
          <motion.span key={p.id}
            initial={{ opacity: 0, y: 4, scale: 0.8 }} animate={{ opacity: 1, y: 26, scale: 1 }}
            exit={{ opacity: 0, y: 40 }} transition={{ duration: 0.5, ease: "easeOut" }}
            className="absolute left-1/2 top-full -translate-x-1/2 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-extrabold pointer-events-none"
            style={{ background: p.delta > 0 ? "#1d8f57" : "#B8434B", color: "#fff", zIndex: 60 }}>
            {p.delta > 0 ? "+" : "−"}{Math.abs(p.delta)} XP{p.label ? ` · ${p.label}` : ""}
          </motion.span>
        ))}
      </AnimatePresence>
    </Link>
  );
}
