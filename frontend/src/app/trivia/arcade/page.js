"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { ArrowLeft, Check, Crown, Trophy, X } from "lucide-react";
import { LevelRing, XPBar, triviaApi } from "@/components/trivia/shared";
import { GAMES, GAME_BY_KEY, GROUPS } from "@/components/arcade/games";

function Board({ game, onClose }) {
  const [data, setData] = useState(null);
  useEffect(() => { triviaApi(`arcade/board/?game=${game.key}`).then(setData).catch(() => setData({ rows: [] })); }, [game.key]);
  return (
    <motion.div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-6"
      style={{ background: "rgba(4,10,20,0.8)" }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div initial={{ y: 60 }} animate={{ y: 0 }} onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 max-h-[80vh] overflow-y-auto" style={{ background: "#0F1F3D", border: "1px solid #26384F" }}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-black">{game.emoji} {game.name} · this week</h2>
          <button onClick={onClose} className="p-2 rounded-full" style={{ background: "#14243A" }} aria-label="Close"><X className="w-4 h-4" /></button>
        </div>
        {!data ? <div className="h-40 rounded-2xl animate-pulse" style={{ background: "#14243A" }} /> :
          data.rows.length === 0 ? <p className="text-sm py-6 text-center" style={{ color: "#A9B9CC" }}>No scores yet this week. Be the first!</p> : (
            <div className="space-y-1.5">
              {data.rows.map((r) => (
                <div key={r.rank} className="flex items-center gap-3 rounded-xl px-3 py-2.5"
                  style={{ background: r.you ? "rgba(32,184,166,0.18)" : "#14243A", border: r.you ? "1px solid #20B8A6" : "none" }}>
                  <span className="w-7 font-black text-center">{r.rank <= 3 ? ["🥇", "🥈", "🥉"][r.rank - 1] : r.rank}</span>
                  <span className="flex-1 font-semibold truncate">{r.name}{r.grade ? <span className="text-xs ml-1" style={{ color: "#A9B9CC" }}>G{r.grade}</span> : null}</span>
                  <span className="font-black tabular-nums">{r.value.toLocaleString()}</span>
                </div>
              ))}
              {data.you && data.you.rank > 50 && <p className="text-sm text-center pt-2" style={{ color: "#A9B9CC" }}>You: #{data.you.rank}</p>}
            </div>
          )}
      </motion.div>
    </motion.div>
  );
}

export default function ArcadeHome() {
  const router = useRouter();
  const [hub, setHub] = useState(null);
  const [error, setError] = useState("");
  const [board, setBoard] = useState(null);
  useEffect(() => { triviaApi("arcade/").then(setHub).catch((e) => setError(e.message)); }, []);

  if (error) return <div className="max-w-md mx-auto px-4 py-16 text-center"><p className="text-5xl mb-3">🕹️</p><p>{error}</p></div>;
  if (!hub) {
    return <div className="max-w-5xl mx-auto px-4 py-8 space-y-4"><div className="h-48 rounded-3xl animate-pulse" style={{ background: "#14243A" }} />
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="h-40 rounded-3xl animate-pulse" style={{ background: "#14243A" }} />)}</div></div>;
  }
  const stats = Object.fromEntries(hub.games.map((g) => [g.key, g]));
  const available = GAMES.filter((g) => stats[g.key]);
  const go = (k) => router.push(`/trivia/arcade/play?g=${k}`);
  const mixDone = hub.mix.done.length;

  return (
    <MotionConfig reducedMotion="user">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6" style={{ color: "#F5F7FA" }}>
        <Link href="/trivia" className="inline-flex items-center gap-1.5 text-sm font-bold mb-4" style={{ color: "#20B8A6" }}>
          <ArrowLeft className="w-4 h-4" /> Trivia
        </Link>

        {/* Hero */}
        <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}
          className="relative overflow-hidden rounded-3xl p-5 sm:p-7 mb-5"
          style={{ background: "radial-gradient(120% 140% at 100% 0%, #3A1D5C 0%, #14243A 50%, #0E3A3A 100%)", border: "1px solid #26384F" }}>
          <div aria-hidden className="absolute -right-6 -bottom-8 text-[160px] opacity-10 select-none">🕹️</div>
          <div className="relative flex flex-col sm:flex-row sm:items-center gap-5">
            <div className="flex-1">
              <p className="text-xs font-black tracking-[0.3em] mb-1" style={{ color: "#B48EF5" }}>STADISPACE ARCADE</p>
              <h1 className="text-3xl sm:text-4xl font-black leading-tight">Quick games.<br />Sharper brain.</h1>
              <div className="flex flex-wrap items-center gap-2 mt-4">
                <motion.span animate={hub.streak ? { scale: [1, 1.08, 1] } : {}} transition={{ repeat: Infinity, duration: 1.4 }}
                  className="rounded-full px-3 py-1.5 text-sm font-black" style={{ background: hub.streak ? "#FF9F5A" : "#14243A", color: hub.streak ? "#080F1D" : "#A9B9CC" }}>
                  🔥 {hub.streak} day streak
                </motion.span>
                <span className="rounded-full px-3 py-1.5 text-sm font-black" style={{ background: "#14243A", color: hub.rounds_left ? "#F5F7FA" : "#F07178" }}>
                  🎮 {hub.rounds_left} round{hub.rounds_left === 1 ? "" : "s"} left today
                </span>
                {hub.premium ? (
                  <span className="rounded-full px-3 py-1.5 text-sm font-black" style={{ background: "#E8B65B", color: "#080F1D" }}><Crown className="inline w-4 h-4 -mt-0.5" /> Premium · {hub.plays_per_game} per game</span>
                ) : (
                  <Link href="/subscribe" className="rounded-full px-3 py-1.5 text-sm font-black" style={{ background: "linear-gradient(90deg,#E8B65B,#FF9F5A)", color: "#080F1D" }}>
                    <Crown className="inline w-4 h-4 -mt-0.5" /> {hub.premium_plays_per_game} rounds of every game with Premium
                  </Link>
                )}
              </div>
            </div>
            <div className="sm:w-72 rounded-2xl p-4 flex items-center gap-3" style={{ background: "rgba(8,19,33,0.55)" }}>
              <LevelRing level={hub.level} size={64} />
              <div className="flex-1 min-w-0"><p className="font-extrabold truncate mb-1">{hub.level.name}</p><XPBar level={hub.level} /></div>
            </div>
          </div>
        </motion.section>

        {/* Daily Mix */}
        <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}
          className="rounded-3xl p-5 mb-6" style={{ background: "linear-gradient(100deg, rgba(232,182,91,0.16), rgba(180,142,245,0.10))", border: "1px solid rgba(232,182,91,0.35)" }}>
          <div className="flex items-center justify-between mb-3">
            <div>
              <p className="text-xs font-black tracking-widest" style={{ color: "#E8B65B" }}>TODAY&apos;S DAILY MIX</p>
              <p className="text-sm" style={{ color: "#A9B9CC" }}>
                {mixDone === hub.mix.games.length ? "All done! New mix at midnight." : `Play all 3 for +${hub.mix.bonus} bonus XP`}
              </p>
            </div>
            <div className="flex gap-1">
              {hub.mix.games.map((g) => <span key={g} className="w-3 h-3 rounded-full" style={{ background: hub.mix.done.includes(g) ? "#3CCB8B" : "#26384F" }} />)}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            {hub.mix.games.map((k, i) => {
              const g = GAME_BY_KEY[k];
              if (!g) return null;
              const done = hub.mix.done.includes(k);
              return (
                <motion.button key={k} whileHover={{ y: -3 }} whileTap={{ scale: 0.95 }} onClick={() => go(k)}
                  className="relative rounded-2xl p-3 text-center" style={{ background: `linear-gradient(150deg, ${g.grad[0]}44, #14243A 70%)` }}>
                  {done && <span className="absolute top-2 right-2 rounded-full p-0.5" style={{ background: "#3CCB8B" }}><Check className="w-3 h-3" color="#080F1D" /></span>}
                  <p className="text-xs font-black mb-1" style={{ color: "#A9B9CC" }}>{i + 1}</p>
                  <p className="text-4xl mb-1">{g.emoji}</p>
                  <p className="text-sm font-black leading-tight">{g.name}</p>
                </motion.button>
              );
            })}
          </div>
        </motion.section>

        {/* All games */}
        {GROUPS.map((grp) => {
          const list = available.filter((g) => g.group === grp);
          if (!list.length) return null;
          return (
            <section key={grp} className="mb-6">
              <h2 className="text-lg font-black mb-3">{grp}</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {list.map((g, i) => {
                  const s = stats[g.key];
                  return (
                    <motion.div key={g.key} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.03 * i }}
                      whileHover={{ y: -4 }} className="relative rounded-3xl overflow-hidden" style={{ background: "#14243A", border: "1px solid #1F3350" }}>
                      <button onClick={() => go(g.key)} className="w-full text-left p-4">
                        <div className="w-14 h-14 rounded-2xl flex items-center justify-center text-3xl mb-3"
                          style={{ background: `linear-gradient(135deg, ${g.grad[0]}, ${g.grad[1]})`, boxShadow: `0 8px 24px ${g.grad[0]}44` }}>{g.emoji}</div>
                        <p className="font-black">{g.name}</p>
                        <p className="text-xs mt-0.5 line-clamp-2" style={{ color: "#A9B9CC" }}>{g.tag}</p>
                        <p className="text-xs font-black mt-2" style={{ color: s.best ? "#E8B65B" : "#3CCB8B" }}>
                          {s.best ? `🏆 ${s.best.toLocaleString()}` : "NEW · Play now"}
                        </p>
                        <p className="text-[11px] font-bold mt-1" style={{ color: s.left ? "#A9B9CC" : "#F07178" }}>
                          {s.left ? `${s.left} round${s.left === 1 ? "" : "s"} left today` : "✓ Done today · back at midnight"}
                        </p>
                      </button>
                      {s.plays > 0 && (
                        <button onClick={() => setBoard(g)} className="absolute top-3 right-3 p-1.5 rounded-full" style={{ background: "#0B1729" }} aria-label={`${g.name} leaderboard`}>
                          <Trophy className="w-4 h-4" style={{ color: "#E8B65B" }} />
                        </button>
                      )}
                    </motion.div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
      <AnimatePresence>{board && <Board game={board} onClose={() => setBoard(null)} />}</AnimatePresence>
    </MotionConfig>
  );
}
