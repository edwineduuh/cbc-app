"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { ArrowLeft, Crown, Loader2, Play, RotateCcw, Trophy, Volume2, VolumeX, X } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { LevelRing, XPBar, setSound, soundOn, triviaApi } from "@/components/trivia/shared";
import { FxLayer, INK, PANEL, chunky, sfx, useFx } from "@/components/arcade/kit";
import { GAMES, GAME_BY_KEY } from "@/components/arcade/games";
import { LevelRoad, SeasonBar, Stars, TierBadge } from "@/components/arcade/levels";

/** The game's own playfield: its colour, deepened, with a soft dot texture. */
const playfield = (g) => ({
  backgroundColor: g[1],
  backgroundImage: `radial-gradient(rgba(255,255,255,0.10) 1.2px, transparent 1.2px), radial-gradient(120% 90% at 50% 0%, ${g[0]} 0%, ${g[1]} 75%)`,
  backgroundSize: "22px 22px, 100% 100%",
});

function Confetti() {
  const bits = Array.from({ length: 60 }, (_, i) => i);
  const cols = ["#20B8A6", "#E8B65B", "#F07178", "#B48EF5", "#4D8DDA", "#3CCB8B"];
  return (
    <div className="pointer-events-none fixed inset-0 z-[80] overflow-hidden">
      {bits.map((i) => (
        <motion.span key={i} className="absolute block rounded-sm"
          style={{ left: `${(i * 37) % 100}%`, top: -20, width: 8 + (i % 3) * 3, height: 12, background: cols[i % cols.length] }}
          initial={{ y: -20, rotate: 0, opacity: 1 }}
          animate={{ y: "110vh", rotate: 360 * (i % 2 ? 2 : -2), x: ((i % 7) - 3) * 40, opacity: [1, 1, 0.8] }}
          transition={{ duration: 2.2 + (i % 5) * 0.35, delay: (i % 10) * 0.05, ease: "easeIn" }} />
      ))}
    </div>
  );
}

function CountUp({ to, duration = 1100 }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    let raf;
    const start = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - start) / duration);
      setV(Math.round(to * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, duration]);
  return <>{v.toLocaleString()}</>;
}

function Countdown({ onDone }) {
  const [n, setN] = useState(3);
  useEffect(() => {
    if (n === 0) { sfx.go(); const t = setTimeout(onDone, 380); return () => clearTimeout(t); }
    sfx.count();
    const t = setTimeout(() => setN((x) => x - 1), 600);
    return () => clearTimeout(t);
  }, [n, onDone]);
  return (
    <div className="flex items-center justify-center h-[60vh]">
      <AnimatePresence mode="popLayout">
        <motion.span key={n} initial={{ scale: 2.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.3, opacity: 0 }}
          transition={{ type: "spring", stiffness: 400, damping: 20 }}
          className="text-[130px] font-bold" style={{ color: n ? "#FFFFFF" : "#FFC83D", textShadow: "0 8px 0 rgba(0,0,0,0.25)" }}>
          {n || "GO!"}
        </motion.span>
      </AnimatePresence>
    </div>
  );
}

function Paywall({ onClose, perGame = 5, name, cap }) {
  return (
    <motion.div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-6"
      style={{ background: "rgba(4,10,20,0.85)" }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div initial={{ y: 80 }} animate={{ y: 0 }} className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-6 text-center"
        style={{ ...chunky(), color: INK }}>
        <motion.div animate={{ rotate: [0, -8, 8, 0] }} transition={{ repeat: Infinity, duration: 2 }} className="text-6xl mb-2">👑</motion.div>
        <h2 className="text-2xl font-bold mb-1">You&apos;re on a roll!</h2>
        <p className="text-sm mb-5" style={{ color: "rgba(27,19,64,0.7)" }}>
          That was today&apos;s free round of {name}. Premium gets you <b>{perGame} rounds of every game a day</b>,{cap ? ` every level past ${cap},` : ""}
          plus every quiz, marking and revision tools that push your real marks up.
        </p>
        <Link href="/subscribe" className="block w-full rounded-[20px] py-4 text-lg font-bold mb-2"
          style={{ ...chunky("#FFC83D", "#C7901A"), color: INK }}>
          <Crown className="inline w-5 h-5 -mt-1 mr-1" /> Go Premium
        </Link>
        <button onClick={onClose} className="w-full rounded-2xl py-3 text-sm font-semibold" style={{ color: "rgba(27,19,64,0.6)" }}>Play another game</button>
      </motion.div>
    </motion.div>
  );
}

function LevelOutcome({ res }) {
  const lr = res.level_result, lv = res.levels;
  if (!lr || !lv) return null;
  const mastered = lr.mastered_now;
  return (
    <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.15 }}
      className="rounded-[26px] p-4 mb-4" style={{ ...chunky(), color: INK }}>
      <div className="flex justify-center mb-1"><Stars n={lr.stars} size={40} pop gap={6} /></div>
      <p className="text-2xl font-bold">
        {mastered ? "👑 GAME MASTERED!" : lr.passed ? (lr.up ? `Level ${lr.played} cleared!` : `${lr.stars} star${lr.stars === 1 ? "" : "s"} on level ${lr.played}`) : `Level ${lr.played}: not this time`}
      </p>
      <p className="text-sm mb-3" style={{ color: "rgba(27,19,64,0.65)" }}>
        {mastered ? `Every level of the ${res.season?.name} season. Legend.`
          : lr.passed ? (lv.locked ? `Level ${lv.free_cap + 1} and up are Premium.` : `Next up: level ${lv.next} · ${lv.tier}`)
          : `Score ${lv.target.toLocaleString()} to pass. You got ${res.score.toLocaleString()}.`}
      </p>
      <SeasonBar cleared={lv.cleared} max={lv.max} color="#7C3AED" />
      <p className="text-[11px] font-semibold mt-1.5" style={{ color: "rgba(27,19,64,0.55)" }}>
        {lv.cleared}/{lv.max} levels · ★ {lv.stars}/{lv.stars_max} · season ends in {res.season?.days_left} days
      </p>
    </motion.div>
  );
}

function Results({ meta, res, local, onAgain, onPick, perGame }) {
  const best = res?.new_best;
  const lr = res?.level_result;
  useEffect(() => { if (best) sfx.best(); else sfx.end(); }, [best]);
  useEffect(() => {
    const h = (e) => { if ((e.key === "Enter" || e.key === " ") && res?.plays_left !== 0) { e.preventDefault(); onAgain(); } };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onAgain, res]);
  const score = res?.score ?? local.score;
  const nextMix = res?.mix?.games?.find((g) => !res.mix.done.includes(g) && g !== meta.key);
  const others = GAMES.filter((g) => g.key !== meta.key && g.C && !g.retired);
  const suggestion = GAME_BY_KEY[nextMix] || others[Math.floor((score / 7) % others.length)];
  const gap = res && res.best > score ? res.best - score : 0;
  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="text-center">
      {(best || lr?.up) && <Confetti />}
      <p className="text-5xl mb-1">{meta.emoji}</p>
      {best ? (
        <motion.p initial={{ scale: 0 }} animate={{ scale: [0, 1.3, 1] }} transition={{ delay: 0.5 }}
          className="inline-block rounded-full px-4 py-1.5 text-sm font-bold tracking-widest mb-2 -rotate-2" style={{ ...chunky("#FFC83D", "#C7901A"), color: INK }}>
          🏆 NEW PERSONAL BEST
        </motion.p>
      ) : res?.first_play ? (
        <p className="text-sm font-bold tracking-widest mb-2" style={{ color: "#FFE07A" }}>FIRST SCORE ON THE BOARD</p>
      ) : (
        <p className="text-sm font-semibold mb-2" style={{ color: "rgba(255,255,255,0.8)" }}>Best {res?.best?.toLocaleString() ?? "-"} · {gap ? `${gap.toLocaleString()} to beat it` : ""}</p>
      )}
      <p className="text-8xl font-bold tabular-nums mb-0" style={{ textShadow: "0 6px 0 rgba(0,0,0,0.25)" }}><CountUp to={score} /></p>
      <p className="text-base font-semibold mb-5" style={{ color: "rgba(255,255,255,0.8)" }}>points</p>

      {res && <LevelOutcome res={res} />}
      {res && res.levels?.locked && !res.premium && lr?.passed && (
        <Link href="/subscribe" className="block rounded-[22px] py-4 px-4 mb-4 font-bold" style={{ ...chunky("#FFC83D", "#C7901A"), color: INK }}>
          👑 Unlock levels {res.levels.free_cap + 1}-{res.levels.max} with Premium
        </Link>
      )}
      {res ? (
        <div className="grid grid-cols-3 gap-2 mb-5">
          <div className="rounded-2xl p-3" style={{ ...chunky(), color: INK }}>
            <p className="text-2xl font-bold" style={{ color: "#D97706" }}>+{res.xp + (res.mix_bonus || 0)}</p>
            <p className="text-[11px] font-semibold" style={{ color: "rgba(27,19,64,0.6)" }}>XP{res.mix_bonus ? " (mix bonus!)" : ""}</p>
          </div>
          <div className="rounded-2xl p-3" style={{ ...chunky(), color: INK }}>
            <p className="text-2xl font-bold">🔥 {res.streak}</p>
            <p className="text-[11px] font-semibold" style={{ color: "rgba(27,19,64,0.6)" }}>day streak</p>
          </div>
          <div className="rounded-2xl p-3" style={{ ...chunky(), color: INK }}>
            <p className="text-2xl font-bold">#{res.week_rank ?? "-"}</p>
            <p className="text-[11px] font-semibold" style={{ color: "rgba(27,19,64,0.6)" }}>this week</p>
          </div>
        </div>
      ) : (
        <div className="flex justify-center mb-5"><Loader2 className="w-6 h-6 animate-spin" style={{ color: "#20B8A6" }} /></div>
      )}

      {res?.level && (
        <div className="rounded-2xl p-3 mb-5 flex items-center gap-3 text-left" style={{ background: PANEL }}>
          <LevelRing level={res.level} size={56} />
          <div className="flex-1 min-w-0"><p className="font-semibold text-sm mb-1">{res.level.name}</p><XPBar level={res.level} /></div>
        </div>
      )}

      {res?.mix && res.mix.games.includes(meta.key) && (
        <div className="rounded-2xl p-3 mb-5 text-sm font-semibold" style={{ background: PANEL }}>
          Daily Mix {res.mix.done.length}/{res.mix.games.length}
          {res.mix.done.length < res.mix.games.length ? " - finish all three for bonus XP" : " complete! 🎉"}
        </div>
      )}

      {res?.plays_left === 0 ? (
        <>
          {suggestion && (
            <motion.button whileTap={{ scale: 0.95 }} whileHover={{ scale: 1.02 }} onClick={() => onPick(suggestion.key)}
              animate={{ scale: [1, 1.03, 1] }} transition={{ repeat: Infinity, duration: 1.4 }}
              className="w-full rounded-[22px] py-5 text-xl font-bold mb-3 flex items-center justify-center gap-2"
              style={{ ...chunky("#FFC83D", "#C7901A"), color: INK }}>
              {nextMix ? "Next in Daily Mix:" : "Play"} {suggestion.emoji} {suggestion.name}
            </motion.button>
          )}
          {res.premium ? (
            <p className="text-sm font-semibold rounded-2xl py-3 mb-2" style={{ background: PANEL }}>
              That&apos;s all your {meta.name} rounds today · back at midnight
            </p>
          ) : (
            <Link href="/subscribe" className="block text-sm font-bold rounded-[20px] py-3.5 mb-2" style={{ ...chunky(), color: INK }}>
              👑 Want another go at {meta.name}? Premium gets {perGame} rounds of every game a day
            </Link>
          )}
        </>
      ) : (
        <>
          <motion.button whileTap={{ scale: 0.95 }} whileHover={{ scale: 1.02 }} onClick={onAgain}
            animate={{ scale: [1, 1.03, 1] }} transition={{ repeat: Infinity, duration: 1.4 }}
            className="w-full rounded-[22px] py-5 text-2xl font-bold mb-2 flex items-center justify-center gap-2"
            style={{ ...chunky("#FFC83D", "#C7901A"), color: INK }}>
            {lr?.up && !res?.levels?.locked && !res?.levels?.mastered
              ? <><Play className="w-6 h-6" fill="currentColor" /> Level {res.levels.next}</>
              : <><RotateCcw className="w-6 h-6" /> {lr && !lr.passed ? `Retry level ${lr.played}` : best ? "Go again" : gap ? "Beat your best" : "Play again"}</>}
          </motion.button>
          {res && <p className="text-xs font-semibold mb-3" style={{ color: "rgba(255,255,255,0.8)" }}>{res.plays_left} round{res.plays_left === 1 ? "" : "s"} of {meta.name} left today</p>}
          {suggestion && (
            <button onClick={() => onPick(suggestion.key)} className="w-full rounded-[20px] py-3.5 font-semibold mb-3 flex items-center justify-center gap-2"
              style={{ ...chunky(), color: INK }}>
              {nextMix ? "Next in Daily Mix:" : "Try"} {suggestion.emoji} {suggestion.name}
            </button>
          )}
        </>
      )}
      <Link href="/play" className="inline-flex items-center gap-1 text-sm font-semibold py-2" style={{ color: "rgba(255,255,255,0.85)" }}>
        <Trophy className="w-4 h-4" /> All games
      </Link>
    </motion.div>
  );
}

function Arcade() {
  const params = useSearchParams();
  const router = useRouter();
  const { user } = useAuth();
  const key = params.get("g");
  const meta = GAME_BY_KEY[key];
  const [phase, setPhase] = useState("intro");          // intro | count | play | done
  const [run, setRun] = useState(0);
  const [playId, setPlayId] = useState(null);
  const [local, setLocal] = useState(null);
  const [res, setRes] = useState(null);
  const [error, setError] = useState("");
  const [paywall, setPaywall] = useState(false);
  const [starting, setStarting] = useState(false);
  const [sound, setSnd] = useState(true);
  const [best, setBest] = useState(null);
  const [left, setLeft] = useState(null);
  const [perGame, setPerGame] = useState(5);
  const [premium, setPremium] = useState(false);
  const [card, setCard] = useState(null);          // this game's level card from the hub
  const [lvl, setLvl] = useState(null);            // the level being played (from /start)
  const [items, setItems] = useState(null);
  const fx = useFx();
  const endedRun = useRef(-1);
  const [quitAsk, setQuitAsk] = useState(false);

  useEffect(() => {
    triviaApi("arcade/").then((h) => {
      const g = h.games.find((x) => x.key === key);
      setSnd(soundOn()); setBest(g?.best ?? 0); setLeft(g?.left ?? null);
      setPerGame(h.premium_plays_per_game || 5); setPremium(!!h.premium); setCard(g?.levels || null);
    }).catch(() => {});
  }, [key]);

  useEffect(() => { if (meta?.href) router.replace(meta.href); }, [meta, router]);

  const begin = useCallback(async () => {
    if (starting) return;
    setStarting(true); setError("");
    try {
      const r = await triviaApi("arcade/start/", { method: "POST", body: { game: key } });
      setPlayId(r.play_id); setRes(null); setLocal(null); setLeft(r.plays_left);
      setLvl({ level: r.level, target: r.target, thresholds: r.thresholds, tier: r.tier, max: r.max }); setItems(r.items || null);
      setRun((n) => n + 1); setPhase("count");
    } catch (e) {
      if (e.status === 402) setPaywall(true); else { setError(e.message); setLeft(0); }
    } finally { setStarting(false); }
  }, [key, starting]);

  const onEnd = useCallback((out) => {
    if (endedRun.current === run) return;
    endedRun.current = run;
    setLocal(out); setPhase("done");
    triviaApi("arcade/finish/", { method: "POST", body: { play_id: playId, ...out } })
      .then((r) => { setRes(r); if (r.new_best) setBest(r.score); if (r.levels) setCard(r.levels); })
      .catch((e) => setError(e.message));
  }, [playId, run]);

  if (meta?.href) return null;                       // e.g. Trivia: it has its own pages
  if (!meta || !meta.C) {
    return <div className="max-w-md mx-auto px-4 py-16 text-center"><p className="mb-4">That game wasn&apos;t found.</p>
      <Link href="/play" className="font-bold" style={{ color: "#20B8A6" }}>All games</Link></div>;
  }
  const G = meta.C;

  return (
    <div className="fixed inset-0 z-[70] overflow-y-auto" style={{ ...playfield(meta.grad), color: "#FFFFFF" }}>
      <div className="max-w-xl mx-auto px-4 py-4 min-h-full">
        <div className="flex items-center justify-between mb-5">
          <button onClick={() => (phase === "play" ? setQuitAsk(true) : router.push("/play"))}
            className="w-11 h-11 rounded-full flex items-center justify-center" style={{ background: PANEL }} aria-label="Back">
            {phase === "play" ? <X className="w-5 h-5" /> : <ArrowLeft className="w-5 h-5" />}
          </button>
          <div className="text-center leading-tight">
            <p className="font-bold text-lg">{meta.name}</p>
            {phase === "play" && lvl && <p className="text-xs font-semibold" style={{ color: "rgba(255,255,255,0.8)" }}>Level {lvl.level} · ★ at {lvl.target.toLocaleString()}</p>}
          </div>
          <button onClick={() => { setSound(!sound); setSnd(!sound); }} className="w-11 h-11 rounded-full flex items-center justify-center" style={{ background: PANEL }}
            aria-label={sound ? "Sound off" : "Sound on"}>{sound ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}</button>
        </div>

        {error && <p className="text-sm font-semibold rounded-2xl p-3 mb-3" style={{ ...chunky(), color: INK }}>{error}</p>}

        {phase === "intro" && (
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="text-center pt-4">
            <motion.div animate={{ y: [0, -10, 0] }} transition={{ repeat: Infinity, duration: 2 }}
              className="mx-auto w-36 h-36 rounded-[40px] flex items-center justify-center text-8xl mb-6"
              style={{ ...chunky(), boxShadow: "0 10px 0 rgba(0,0,0,0.22)" }}>
              {meta.emoji}
            </motion.div>
            <h1 className="text-5xl font-bold mb-1" style={{ textShadow: "0 5px 0 rgba(0,0,0,0.2)" }}>{meta.name}</h1>
            <p className="text-lg mb-6" style={{ color: "rgba(255,255,255,0.85)" }}>{meta.tag}</p>
            {card && (
              <div className="rounded-3xl p-4 mb-4" style={{ background: PANEL }}>
                <div className="flex items-center justify-between mb-1">
                  <TierBadge level={card.next} max={card.max} />
                  <span className="text-sm font-semibold">{card.mastered ? "👑 Mastered" : `${card.cleared}/${card.max} cleared · ★ ${card.stars}`}</span>
                </div>
                <LevelRoad card={{ ...card, premium }} />
                <div className="flex items-center justify-center gap-3 text-sm font-semibold">
                  {card.thresholds.map((t, i) => (
                    <span key={i} className="inline-flex items-center gap-1"><Stars n={i + 1} size={11} gap={0} /> {t.toLocaleString()}</span>
                  ))}
                </div>
                {card.locked && !premium && (
                  <Link href="/subscribe" className="block mt-3 rounded-2xl py-2.5 text-sm font-bold" style={{ ...chunky("#FFC83D", "#C7901A"), color: INK }}>
                    👑 Levels {card.free_cap + 1}-{card.max} are Premium · replay {card.free_cap} for stars
                  </Link>
                )}
              </div>
            )}
            <div className="rounded-3xl p-4 mb-5 text-left space-y-3" style={{ ...chunky(), color: INK }}>
              {meta.how.map((h, i) => (
                <p key={i} className="flex items-start gap-3 font-medium">
                  <span className="shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-sm font-bold text-white" style={{ background: meta.grad[1] }}>{i + 1}</span>{h}
                </p>
              ))}
            </div>
            {best > 0 && <p className="font-semibold mb-3" style={{ color: "#FFE07A" }}>🏆 Your best: {best.toLocaleString()}</p>}
            {left != null && (
              <p className="text-sm font-semibold mb-3" style={{ color: left ? "rgba(255,255,255,0.85)" : "#FFD1D8" }}>
                {left ? `${left} round${left === 1 ? "" : "s"} left today` : premium ? "No rounds left today · back at midnight" : "Today's free round is used"}
              </p>
            )}
            {left === 0 && !premium && (
              <Link href="/subscribe" className="block w-full rounded-[22px] py-4 text-lg font-bold mb-3"
                style={{ ...chunky(), color: INK }}>
                👑 Premium: {perGame} rounds of every game a day
              </Link>
            )}
            <motion.button whileTap={{ scale: 0.95 }} whileHover={{ scale: 1.03 }} onClick={begin} disabled={starting || left === 0}
              className="w-full rounded-[24px] py-5 text-3xl font-bold flex items-center justify-center gap-2 disabled:opacity-40"
              style={{ ...chunky("#FFC83D", "#C7901A"), color: INK }}>
              {starting ? <Loader2 className="w-6 h-6 animate-spin" /> : <Play className="w-6 h-6" fill="currentColor" />} {card ? `LEVEL ${card.next}` : "PLAY"}
            </motion.button>
          </motion.div>
        )}

        {phase === "count" && <Countdown onDone={() => setPhase("play")} />}

        {phase === "play" && (
          <FxLayer fx={fx}>
            <G key={run} grade={user?.grade} level={lvl?.level || 1} items={items} fx={fx} onEnd={onEnd} />
          </FxLayer>
        )}

        {phase === "done" && local && (
          <Results meta={meta} res={res} local={local} onAgain={begin} perGame={perGame}
            onPick={(k) => { setPhase("intro"); router.push(`/play/game?g=${k}`); }} />
        )}
      </div>
      <AnimatePresence>
        {quitAsk && (
          <motion.div className="fixed inset-0 z-[95] flex items-center justify-center p-6" style={{ background: "rgba(10,8,30,0.6)" }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.div initial={{ scale: 0.8, y: 20 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.8 }}
              transition={{ type: "spring", stiffness: 420, damping: 24 }}
              className="w-full max-w-sm rounded-[28px] p-6 text-center" style={{ ...chunky(), color: INK }}>
              <p className="text-5xl mb-2">😮</p>
              <h2 className="text-2xl font-bold mb-1">Leave this round?</h2>
              <p className="text-sm mb-5" style={{ color: "rgba(27,19,64,0.65)" }}>Your score won&apos;t count, and the round is still used up.</p>
              <button onClick={() => setQuitAsk(false)} className="w-full rounded-[20px] py-4 text-lg font-bold mb-2"
                style={{ ...chunky("#FFC83D", "#C7901A"), color: INK }}>Keep playing</button>
              <button onClick={() => router.push("/play")} className="w-full rounded-[20px] py-3 font-semibold"
                style={{ color: "#C23349" }}>Leave</button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>{paywall && <Paywall perGame={perGame} name={meta.name} cap={card?.free_cap} onClose={() => { setPaywall(false); router.push("/play"); }} />}</AnimatePresence>
    </div>
  );
}

export default function ArcadePlayPage() {
  return (
    <MotionConfig reducedMotion="user">
      <Suspense fallback={<div className="flex justify-center py-20"><Loader2 className="w-8 h-8 animate-spin" style={{ color: "#20B8A6" }} /></div>}>
        <Arcade />
      </Suspense>
    </MotionConfig>
  );
}
