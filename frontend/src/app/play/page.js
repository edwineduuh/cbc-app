"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { Check, Crown, Play, Trophy, X } from "lucide-react";
import { LevelRing, XPBar, triviaApi } from "@/components/trivia/shared";
import { GAMES, GAME_BY_KEY, GROUPS } from "@/components/arcade/games";
import { INK, PANEL, chunky } from "@/components/arcade/kit";
import { SeasonBar, Stars, TierBadge } from "@/components/arcade/levels";

const WORLD = {
  backgroundColor: "#24145C",
  backgroundImage: "radial-gradient(rgba(255,255,255,0.08) 1.2px, transparent 1.2px), radial-gradient(130% 80% at 50% 0%, #4B2BB0 0%, #24145C 70%)",
  backgroundSize: "22px 22px, 100% 100%",
};
const poster = (g) => ({
  backgroundColor: g[1],
  backgroundImage: `radial-gradient(rgba(255,255,255,0.12) 1px, transparent 1px), linear-gradient(160deg, ${g[0]} 0%, ${g[1]} 100%)`,
  backgroundSize: "16px 16px, 100% 100%",
  boxShadow: `0 6px 0 rgba(0,0,0,0.28)`,
});

function Board({ game, onClose }) {
  const [scope, setScope] = useState("week");
  const [data, setData] = useState(null);
  useEffect(() => {
    let live = true;
    triviaApi(`arcade/board/?game=${game.key}&scope=${scope}`).then((d) => live && setData(d)).catch(() => live && setData({ rows: [] }));
    return () => { live = false; };
  }, [game.key, scope]);
  const pickScope = (s) => { if (s !== scope) { setData(null); setScope(s); } };
  return (
    <motion.div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-6"
      style={{ background: "rgba(10,8,30,0.6)" }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div initial={{ y: 60 }} animate={{ y: 0 }} onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md rounded-t-[28px] sm:rounded-[28px] p-5 max-h-[82vh] overflow-y-auto" style={{ ...chunky(), color: INK }}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xl font-bold">{game.emoji} {game.name}</h2>
          <button onClick={onClose} className="w-9 h-9 rounded-full flex items-center justify-center" style={{ background: "#EEEAF8" }} aria-label="Close"><X className="w-4 h-4" /></button>
        </div>
        <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl mb-3" style={{ background: "#EEEAF8" }}>
          {[["week", "Top scores · week"], ["season", "Furthest · season"]].map(([k, l]) => (
            <button key={k} onClick={() => pickScope(k)} className="rounded-xl py-2 text-sm font-bold"
              style={scope === k ? { background: "#FFFFFF", boxShadow: "0 2px 0 #D9D2F0" } : { color: "rgba(27,19,64,0.55)" }}>{l}</button>
          ))}
        </div>
        {!data ? <div className="h-40 rounded-2xl animate-pulse" style={{ background: "#EEEAF8" }} /> :
          data.rows.length === 0 ? <p className="text-sm py-8 text-center" style={{ color: "rgba(27,19,64,0.6)" }}>Nobody on the board yet. Be the first!</p> : (
            <div className="space-y-1.5">
              {data.rows.map((r) => (
                <div key={r.rank} className="flex items-center gap-3 rounded-2xl px-3 py-2.5"
                  style={{ background: r.you ? "#FFF3C4" : "#F6F4FC", border: r.you ? "2px solid #FFC83D" : "2px solid transparent" }}>
                  <span className="w-7 font-bold text-center">{r.rank <= 3 ? ["🥇", "🥈", "🥉"][r.rank - 1] : r.rank}</span>
                  <span className="flex-1 font-semibold truncate">{r.name}{r.grade ? <span className="text-xs ml-1" style={{ color: "rgba(27,19,64,0.5)" }}>G{r.grade}</span> : null}</span>
                  {scope === "season"
                    ? <span className="font-bold tabular-nums text-sm">Lv {r.level} <span style={{ color: "#C7901A" }}>★{r.stars}</span></span>
                    : <span className="font-bold tabular-nums">{r.value.toLocaleString()}</span>}
                </div>
              ))}
              {data.you && data.you.rank > 50 && <p className="text-sm text-center pt-2" style={{ color: "rgba(27,19,64,0.6)" }}>You: #{data.you.rank}</p>}
            </div>
          )}
      </motion.div>
    </motion.div>
  );
}

function Pill({ children, style }) {
  return <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold" style={{ background: PANEL, ...style }}>{children}</span>;
}

function GameTile({ g, s, premium, onPlay, onBoard, i }) {
  const lv = s.levels;
  return (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.025 * i }}
      whileHover={{ y: -4 }} whileTap={{ scale: 0.97 }} className="relative rounded-[26px] overflow-hidden" style={poster(g.grad)}>
      <button onClick={onPlay} className="w-full text-left p-4 pb-3.5">
        <div className="flex items-start justify-between mb-2">
          <span className="text-5xl drop-shadow-[0_4px_0_rgba(0,0,0,0.2)]">{g.emoji}</span>
          {s.crowns > 0 && <span className="rounded-full px-2 py-0.5 text-xs font-bold flex items-center gap-0.5" style={{ ...chunky("#FFD84D", "#C7901A"), color: "#5A3B00" }}><Crown className="w-3 h-3" />{s.crowns}</span>}
        </div>
        <p className="text-lg font-bold leading-tight">{g.name}</p>
        <div className="flex items-center gap-2 mt-2 mb-2">
          {lv.mastered ? <span className="text-xs font-bold" style={{ color: "#FFE07A" }}>👑 Mastered</span> : <TierBadge level={lv.next} max={lv.max} small />}
          {lv.locked && !premium && <span className="text-[11px] font-bold" style={{ color: "#FFE07A" }}>🔒 Premium</span>}
        </div>
        <SeasonBar cleared={lv.cleared} max={lv.max} />
        <div className="flex items-center justify-between mt-2 text-[11px] font-semibold" style={{ color: "rgba(255,255,255,0.85)" }}>
          <span className="inline-flex items-center gap-1"><Stars n={3} size={9} gap={0} /> {lv.stars}/{lv.stars_max}</span>
          <span>{g.key === "trivia" ? (s.daily_done ? "✓ Daily done" : "Daily Challenge ready") : s.left ? `${s.left} left today` : "✓ back at midnight"}</span>
        </div>
      </button>
      {s.plays > 0 && (
        <button onClick={onBoard} className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full flex items-center justify-center" style={{ background: PANEL }}
          aria-label={`${g.name} leaderboard`}>
          <Trophy className="w-4 h-4" style={{ color: "#FFE07A" }} />
        </button>
      )}
    </motion.div>
  );
}

export default function ArcadeHome() {
  const router = useRouter();
  const [hub, setHub] = useState(null);
  const [error, setError] = useState("");
  const [board, setBoard] = useState(null);
  const [group, setGroup] = useState("All");
  useEffect(() => { triviaApi("arcade/").then(setHub).catch((e) => setError(e.message)); }, []);

  if (error) return <div className="min-h-screen px-4 py-16 text-center text-white" style={WORLD}><p className="text-5xl mb-3">🕹️</p><p>{error}</p></div>;
  if (!hub) {
    return (
      <div className="min-h-screen" style={WORLD}>
        <div className="max-w-5xl mx-auto px-4 py-8 space-y-4">
          <div className="h-44 rounded-[28px] animate-pulse" style={{ background: PANEL }} />
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <div key={i} className="h-48 rounded-[26px] animate-pulse" style={{ background: PANEL }} />)}</div>
        </div>
      </div>
    );
  }
  const stats = Object.fromEntries(hub.games.map((g) => [g.key, g]));
  const available = GAMES.filter((g) => stats[g.key]);
  const go = (k) => router.push(GAME_BY_KEY[k]?.href || `/play/game?g=${k}`);
  const mixDone = hub.mix.done.length;
  const maxStars = hub.games.reduce((a, g) => a + g.levels.stars_max, 0);
  // "Continue": the game you've climbed furthest in that still has rounds today.
  const cont = [...hub.games].filter((g) => g.left && g.levels.cleared && !g.levels.mastered)
    .sort((a, b) => b.levels.cleared - a.levels.cleared)[0];
  const featured = GAME_BY_KEY[hub.featured];
  const shown = group === "All" ? available : available.filter((g) => g.group === group);

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen text-white" style={WORLD}>
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5">
          <div className="flex items-center justify-between mb-4">
            <p className="text-2xl font-bold tracking-tight">Stadi<span style={{ color: "#FFC83D" }}>Play</span></p>
            <div className="flex items-center gap-2">
              <motion.span animate={hub.streak ? { scale: [1, 1.08, 1] } : {}} transition={{ repeat: Infinity, duration: 1.4 }}>
                <Pill style={hub.streak ? { ...chunky("#FFB36B", "#C4621B"), color: "#4A1D00" } : {}}>🔥 {hub.streak}</Pill>
              </motion.span>
              <Pill>🎮 {hub.rounds_left}</Pill>
            </div>
          </div>

          {/* Season */}
          <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}
            className="relative overflow-hidden rounded-[28px] p-5 sm:p-6 mb-4" style={{ ...chunky(), color: INK }}>
            <div aria-hidden className="absolute -right-4 -top-6 text-[130px] opacity-[0.07] select-none">🏆</div>
            <div className="relative grid sm:grid-cols-[1fr_auto] gap-4 items-center">
              <div>
                <p className="text-xs font-bold tracking-[0.25em] mb-1" style={{ color: "#7C3AED" }}>{hub.season.name.toUpperCase()} SEASON</p>
                <h1 className="text-3xl sm:text-4xl font-bold leading-tight mb-2">Climb every game.</h1>
                <p className="text-sm mb-3" style={{ color: "rgba(27,19,64,0.65)" }}>
                  {hub.games.length} games × {hub.games[0]?.levels.max || 30} levels. Score the target to pass, more for stars.
                  Ends in <b>{hub.season.days_left} day{hub.season.days_left === 1 ? "" : "s"}</b>, then everyone starts again.
                </p>
                <div className="flex items-center gap-3">
                  <div className="flex-1"><SeasonBar cleared={hub.season_stars} max={Math.max(1, maxStars)} color="#7C3AED" /></div>
                  <span className="text-sm font-bold whitespace-nowrap"><span style={{ color: "#C7901A" }}>★</span> {hub.season_stars}/{maxStars}</span>
                </div>
              </div>
              <div className="flex sm:flex-col gap-2 items-stretch">
                <div className="rounded-2xl p-3 flex items-center gap-3 flex-1" style={{ background: "#F3F0FB" }}>
                  <LevelRing level={hub.level} size={52} />
                  <div className="min-w-0 w-32"><p className="font-bold text-sm truncate mb-1">{hub.level.name}</p><XPBar level={hub.level} /></div>
                </div>
                {hub.premium ? (
                  <span className="rounded-2xl px-3 py-2 text-xs font-bold text-center" style={{ ...chunky("#FFD84D", "#C7901A"), color: "#5A3B00" }}>
                    <Crown className="inline w-3.5 h-3.5 -mt-0.5" /> Premium · all levels
                  </span>
                ) : (
                  <Link href="/subscribe" className="rounded-2xl px-3 py-2 text-xs font-bold text-center" style={{ ...chunky("#FFC83D", "#C7901A"), color: INK }}>
                    <Crown className="inline w-3.5 h-3.5 -mt-0.5" /> Unlock all {hub.games[0]?.levels.max || 30} levels
                  </Link>
                )}
              </div>
            </div>
          </motion.section>

          {/* Continue + featured */}
          {(cont || featured) && (
            <div className={`grid gap-3 mb-4 ${cont && featured ? "sm:grid-cols-2" : ""}`}>
              {[cont && { g: GAME_BY_KEY[cont.key], s: cont, label: "CONTINUE" }, featured && { g: featured, s: stats[featured.key], label: "⭐ FEATURED TODAY" }]
                .filter((x) => x && x.g && x.s).map(({ g, s, label }) => (
                  <motion.button key={label} whileHover={{ y: -3 }} whileTap={{ scale: 0.97 }} onClick={() => go(g.key)}
                    className="rounded-[26px] p-4 flex items-center gap-4 text-left" style={poster(g.grad)}>
                    <span className="text-5xl">{g.emoji}</span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-[11px] font-bold tracking-widest" style={{ color: "#FFE07A" }}>{label}</span>
                      <span className="block text-xl font-bold">{g.name}</span>
                      <span className="block text-sm" style={{ color: "rgba(255,255,255,0.85)" }}>Level {s.levels.next} · {s.levels.tier}</span>
                    </span>
                    <span className="w-12 h-12 rounded-full flex items-center justify-center" style={{ ...chunky("#FFC83D", "#C7901A"), color: INK }}>
                      <Play className="w-5 h-5" fill="currentColor" />
                    </span>
                  </motion.button>
                ))}
            </div>
          )}

          {/* Daily Mix */}
          <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}
            className="rounded-[28px] p-4 mb-6" style={{ background: PANEL }}>
            <div className="flex items-center justify-between mb-3 px-1">
              <div>
                <p className="text-xs font-bold tracking-widest" style={{ color: "#FFE07A" }}>TODAY&apos;S DAILY MIX</p>
                <p className="text-sm" style={{ color: "rgba(255,255,255,0.8)" }}>
                  {mixDone === hub.mix.games.length ? "All done! New mix at midnight." : `Play all 3 for +${hub.mix.bonus} bonus XP`}
                </p>
              </div>
              <div className="flex gap-1.5">
                {hub.mix.games.map((g) => <span key={g} className="w-3.5 h-3.5 rounded-full" style={{ background: hub.mix.done.includes(g) ? "#3CCB8B" : "rgba(255,255,255,0.25)" }} />)}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {hub.mix.games.map((k) => {
                const g = GAME_BY_KEY[k];
                if (!g) return null;
                const done = hub.mix.done.includes(k);
                return (
                  <motion.button key={k} whileHover={{ y: -3 }} whileTap={{ scale: 0.95 }} onClick={() => go(k)}
                    className="relative rounded-[22px] p-3 text-center" style={poster(g.grad)}>
                    {done && <span className="absolute top-2 right-2 rounded-full p-1" style={{ background: "#3CCB8B" }}><Check className="w-3 h-3" color="#06281A" strokeWidth={3} /></span>}
                    <p className="text-4xl mb-1">{g.emoji}</p>
                    <p className="text-sm font-bold leading-tight">{g.name}</p>
                  </motion.button>
                );
              })}
            </div>
          </motion.section>

          {/* Board games */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
            {[{ href: "/play/crossword", emoji: "▦", name: "Crosswords", tag: "Packs from easy to hard. Every right word turns gold.", grad: ["#2F7D5B", "#11202B"], label: "WORD PUZZLE · NEW" },
              { href: "/play/sudoku", emoji: "⊞", name: "Sudoku", tag: "Easy to expert, with hints that teach you the trick.", grad: ["#2B5F9E", "#11202B"], label: "NUMBER PUZZLE · NEW" },
              { href: "/play/chess", emoji: "♞", name: "Chess", tag: "Learn every piece, then beat the computer from Rookie to Master.", grad: ["#8B5CF6", "#4C1D95"] },
              { href: "/play/draughts", emoji: "⛀", name: "Draughts", tag: "Street or classic rules. Jumps, kings and a tough computer.", grad: ["#F59E0B", "#7C2D12"] }].map((g, i) => (
              <motion.div key={g.href} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 * i }} whileHover={{ y: -4 }} whileTap={{ scale: 0.97 }}
                className="rounded-[26px] overflow-hidden" style={poster(g.grad)}>
                <Link href={g.href} className="block p-4 sm:p-5">
                  <p className="text-[11px] font-bold tracking-widest opacity-80">{g.label || "BOARD GAME"}</p>
                  <p className="text-4xl sm:text-5xl my-1">{g.emoji}</p>
                  <p className="text-xl font-bold">{g.name}</p>
                  <p className="text-xs sm:text-sm opacity-85 leading-snug">{g.tag}</p>
                </Link>
              </motion.div>
            ))}
          </div>

          {/* All games */}
          <div className="flex gap-2 overflow-x-auto pb-1 mb-3" style={{ scrollbarWidth: "none" }}>
            {["All", ...GROUPS].map((grp) => (
              <button key={grp} onClick={() => setGroup(grp)} className="shrink-0 rounded-full px-4 py-2 text-sm font-bold"
                style={group === grp ? { ...chunky(), color: INK } : { background: PANEL }}>{grp}</button>
            ))}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 pb-8">
            {shown.map((g, i) => (
              <GameTile key={g.key} g={g} s={stats[g.key]} premium={hub.premium} i={i} onPlay={() => go(g.key)} onBoard={() => setBoard(g)} />
            ))}
          </div>
        </div>
      </div>
      <AnimatePresence>{board && <Board game={board} onClose={() => setBoard(null)} />}</AnimatePresence>
    </MotionConfig>
  );
}
