"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { ArrowLeft, Crown, Loader2, Play, RotateCcw, Trophy, Volume2, VolumeX, X } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { LevelRing, XPBar, setSound, soundOn, triviaApi } from "@/components/trivia/shared";
import { FxLayer, sfx, useFx } from "@/components/arcade/kit";
import { GAMES, GAME_BY_KEY } from "@/components/arcade/games";

const BG = "#080F1D";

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
          className="text-[120px] font-black" style={{ color: n ? "#F5F7FA" : "#3CCB8B" }}>
          {n || "GO!"}
        </motion.span>
      </AnimatePresence>
    </div>
  );
}

function Paywall({ onClose, perGame = 5, name }) {
  return (
    <motion.div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-6"
      style={{ background: "rgba(4,10,20,0.85)" }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div initial={{ y: 80 }} animate={{ y: 0 }} className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-6 text-center"
        style={{ background: "linear-gradient(160deg,#1B3B5A,#14243A 60%)", border: "1px solid #E8B65B66" }}>
        <motion.div animate={{ rotate: [0, -8, 8, 0] }} transition={{ repeat: Infinity, duration: 2 }} className="text-6xl mb-2">👑</motion.div>
        <h2 className="text-2xl font-black mb-1">You&apos;re on a roll!</h2>
        <p className="text-sm mb-5" style={{ color: "#A9B9CC" }}>
          That was today&apos;s free round of {name}. Go Premium for <b style={{ color: "#F5F7FA" }}>{perGame} rounds of every game a day</b>,
          plus every quiz, marking and revision tools that push your real marks up.
        </p>
        <Link href="/subscribe" className="block w-full rounded-2xl py-4 text-lg font-black mb-2"
          style={{ background: "linear-gradient(90deg,#E8B65B,#FF9F5A)", color: "#080F1D" }}>
          <Crown className="inline w-5 h-5 -mt-1 mr-1" /> Go Premium
        </Link>
        <button onClick={onClose} className="w-full rounded-2xl py-3 text-sm font-bold" style={{ color: "#A9B9CC" }}>Play another game</button>
      </motion.div>
    </motion.div>
  );
}

function Results({ meta, res, local, onAgain, onPick, perGame }) {
  const best = res?.new_best;
  useEffect(() => { if (best) sfx.best(); else sfx.end(); }, [best]);
  useEffect(() => {
    const h = (e) => { if ((e.key === "Enter" || e.key === " ") && res?.plays_left !== 0) { e.preventDefault(); onAgain(); } };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onAgain, res]);
  const score = res?.score ?? local.score;
  const nextMix = res?.mix?.games?.find((g) => !res.mix.done.includes(g) && g !== meta.key);
  const suggestion = GAME_BY_KEY[nextMix] || GAMES.filter((g) => g.key !== meta.key)[Math.floor((score / 7) % (GAMES.length - 1))];
  const gap = res && res.best > score ? res.best - score : 0;
  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="text-center">
      {best && <Confetti />}
      <p className="text-5xl mb-1">{meta.emoji}</p>
      {best ? (
        <motion.p initial={{ scale: 0 }} animate={{ scale: [0, 1.3, 1] }} transition={{ delay: 0.5 }}
          className="inline-block rounded-full px-4 py-1 text-sm font-black tracking-widest mb-2" style={{ background: "#E8B65B", color: "#080F1D" }}>
          🏆 NEW PERSONAL BEST
        </motion.p>
      ) : res?.first_play ? (
        <p className="text-sm font-black tracking-widest mb-2" style={{ color: "#3CCB8B" }}>FIRST SCORE ON THE BOARD</p>
      ) : (
        <p className="text-sm font-bold mb-2" style={{ color: "#A9B9CC" }}>Best {res?.best?.toLocaleString() ?? "-"} · {gap ? `${gap.toLocaleString()} to beat it` : ""}</p>
      )}
      <p className="text-7xl font-black tabular-nums mb-1"><CountUp to={score} /></p>
      <p className="text-sm mb-5" style={{ color: "#A9B9CC" }}>points</p>

      {res ? (
        <div className="grid grid-cols-3 gap-2 mb-5">
          <div className="rounded-2xl p-3" style={{ background: "#14243A" }}>
            <p className="text-2xl font-black" style={{ color: "#E8B65B" }}>+{res.xp + (res.mix_bonus || 0)}</p>
            <p className="text-[11px] font-bold" style={{ color: "#A9B9CC" }}>XP{res.mix_bonus ? " (mix bonus!)" : ""}</p>
          </div>
          <div className="rounded-2xl p-3" style={{ background: "#14243A" }}>
            <p className="text-2xl font-black">🔥 {res.streak}</p>
            <p className="text-[11px] font-bold" style={{ color: "#A9B9CC" }}>day streak</p>
          </div>
          <div className="rounded-2xl p-3" style={{ background: "#14243A" }}>
            <p className="text-2xl font-black">#{res.week_rank ?? "-"}</p>
            <p className="text-[11px] font-bold" style={{ color: "#A9B9CC" }}>this week</p>
          </div>
        </div>
      ) : (
        <div className="flex justify-center mb-5"><Loader2 className="w-6 h-6 animate-spin" style={{ color: "#20B8A6" }} /></div>
      )}

      {res?.level && (
        <div className="rounded-2xl p-3 mb-5 flex items-center gap-3 text-left" style={{ background: "#14243A" }}>
          <LevelRing level={res.level} size={56} />
          <div className="flex-1 min-w-0"><p className="font-extrabold text-sm mb-1">{res.level.name}</p><XPBar level={res.level} /></div>
        </div>
      )}

      {res?.mix && res.mix.games.includes(meta.key) && (
        <div className="rounded-2xl p-3 mb-5 text-sm font-bold" style={{ background: "rgba(232,182,91,0.12)", border: "1px solid rgba(232,182,91,0.35)" }}>
          Daily Mix {res.mix.done.length}/{res.mix.games.length}
          {res.mix.done.length < res.mix.games.length ? " - finish all three for bonus XP" : " complete! 🎉"}
        </div>
      )}

      {res?.plays_left === 0 ? (
        <>
          {suggestion && (
            <motion.button whileTap={{ scale: 0.95 }} whileHover={{ scale: 1.02 }} onClick={() => onPick(suggestion.key)}
              animate={{ boxShadow: ["0 0 0 rgba(32,184,166,0)", "0 0 30px rgba(32,184,166,0.6)", "0 0 0 rgba(32,184,166,0)"] }}
              transition={{ repeat: Infinity, duration: 1.6 }}
              className="w-full rounded-2xl py-5 text-xl font-black mb-3 flex items-center justify-center gap-2"
              style={{ background: "linear-gradient(90deg,#20B8A6,#3CCB8B)", color: "#080F1D" }}>
              {nextMix ? "Next in Daily Mix:" : "Play"} {suggestion.emoji} {suggestion.name}
            </motion.button>
          )}
          {res.premium ? (
            <p className="text-sm font-bold rounded-2xl py-3 mb-2" style={{ background: "#14243A", color: "#A9B9CC" }}>
              That&apos;s all your {meta.name} rounds today · back at midnight
            </p>
          ) : (
            <Link href="/subscribe" className="block text-sm font-black rounded-2xl py-3.5 mb-2" style={{ background: "linear-gradient(90deg,#E8B65B,#FF9F5A)", color: "#080F1D" }}>
              👑 Want another go at {meta.name}? Premium gets {perGame} rounds of every game a day
            </Link>
          )}
        </>
      ) : (
        <>
          <motion.button whileTap={{ scale: 0.95 }} whileHover={{ scale: 1.02 }} onClick={onAgain}
            animate={{ boxShadow: ["0 0 0 rgba(32,184,166,0)", "0 0 30px rgba(32,184,166,0.6)", "0 0 0 rgba(32,184,166,0)"] }}
            transition={{ repeat: Infinity, duration: 1.6 }}
            className="w-full rounded-2xl py-5 text-2xl font-black mb-1 flex items-center justify-center gap-2"
            style={{ background: "linear-gradient(90deg,#20B8A6,#3CCB8B)", color: "#080F1D" }}>
            <RotateCcw className="w-6 h-6" /> {best ? "Go again" : gap ? "Beat your best" : "Play again"}
          </motion.button>
          {res && <p className="text-xs font-bold mb-3" style={{ color: "#A9B9CC" }}>{res.plays_left} round{res.plays_left === 1 ? "" : "s"} of {meta.name} left today</p>}
          {suggestion && (
            <button onClick={() => onPick(suggestion.key)} className="w-full rounded-2xl py-3.5 font-extrabold mb-3 flex items-center justify-center gap-2"
              style={{ background: "#14243A" }}>
              {nextMix ? "Next in Daily Mix:" : "Try"} {suggestion.emoji} {suggestion.name}
            </button>
          )}
        </>
      )}
      <Link href="/trivia/arcade" className="inline-flex items-center gap-1 text-sm font-bold py-2" style={{ color: "#A9B9CC" }}>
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
  const fx = useFx();
  const endedRun = useRef(-1);

  useEffect(() => {
    triviaApi("arcade/").then((h) => {
      const g = h.games.find((x) => x.key === key);
      setSnd(soundOn()); setBest(g?.best ?? 0); setLeft(g?.left ?? null);
      setPerGame(h.premium_plays_per_game || 5); setPremium(!!h.premium);
    }).catch(() => {});
  }, [key]);

  const begin = useCallback(async () => {
    if (starting) return;
    setStarting(true); setError("");
    try {
      const r = await triviaApi("arcade/start/", { method: "POST", body: { game: key } });
      setPlayId(r.play_id); setRes(null); setLocal(null); setLeft(r.plays_left);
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
      .then((r) => { setRes(r); if (r.new_best) setBest(r.score); })
      .catch((e) => setError(e.message));
  }, [playId, run]);

  if (!meta) {
    return <div className="max-w-md mx-auto px-4 py-16 text-center"><p className="mb-4">That game wasn&apos;t found.</p>
      <Link href="/trivia/arcade" className="font-bold" style={{ color: "#20B8A6" }}>All games</Link></div>;
  }
  const G = meta.C;

  return (
    <div className="min-h-screen" style={{ background: BG, color: "#F5F7FA" }}>
      <div className="max-w-xl mx-auto px-4 py-4">
        <div className="flex items-center justify-between mb-4">
          <button onClick={() => (phase === "play" ? (confirm("Quit this game? It still counts as a play.") && router.push("/trivia/arcade")) : router.push("/trivia/arcade"))}
            className="p-2 rounded-full" style={{ background: "#14243A" }} aria-label="Back">
            {phase === "play" ? <X className="w-5 h-5" /> : <ArrowLeft className="w-5 h-5" />}
          </button>
          <p className="font-black">{meta.emoji} {meta.name}</p>
          <button onClick={() => { setSound(!sound); setSnd(!sound); }} className="p-2 rounded-full" style={{ background: "#14243A" }}
            aria-label={sound ? "Sound off" : "Sound on"}>{sound ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}</button>
        </div>

        {error && <p className="text-sm rounded-xl p-3 mb-3" style={{ background: "rgba(240,113,120,0.15)", color: "#F07178" }}>{error}</p>}

        {phase === "intro" && (
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="text-center pt-4">
            <motion.div animate={{ y: [0, -10, 0] }} transition={{ repeat: Infinity, duration: 2 }}
              className="mx-auto w-32 h-32 rounded-[36px] flex items-center justify-center text-7xl mb-5"
              style={{ background: `linear-gradient(135deg, ${meta.grad[0]}, ${meta.grad[1]})`, boxShadow: `0 20px 60px ${meta.grad[0]}66` }}>
              {meta.emoji}
            </motion.div>
            <h1 className="text-4xl font-black mb-1">{meta.name}</h1>
            <p className="mb-5" style={{ color: "#A9B9CC" }}>{meta.tag}</p>
            <div className="rounded-2xl p-4 mb-5 text-left space-y-2" style={{ background: "#14243A" }}>
              {meta.how.map((h, i) => (
                <p key={i} className="flex gap-3 text-sm font-semibold"><span className="font-black" style={{ color: meta.grad[0] }}>{i + 1}</span>{h}</p>
              ))}
            </div>
            {best > 0 && <p className="text-sm font-bold mb-3" style={{ color: "#E8B65B" }}>🏆 Your best: {best.toLocaleString()}</p>}
            {left != null && (
              <p className="text-sm font-bold mb-3" style={{ color: left ? "#A9B9CC" : "#F07178" }}>
                {left ? `${left} round${left === 1 ? "" : "s"} left today` : premium ? "No rounds left today · back at midnight" : "Today's free round is used"}
              </p>
            )}
            {left === 0 && !premium && (
              <Link href="/subscribe" className="block w-full rounded-2xl py-4 text-lg font-black mb-3"
                style={{ background: "linear-gradient(90deg,#E8B65B,#FF9F5A)", color: "#080F1D" }}>
                👑 Premium: {perGame} rounds of every game a day
              </Link>
            )}
            <motion.button whileTap={{ scale: 0.95 }} whileHover={{ scale: 1.03 }} onClick={begin} disabled={starting || left === 0}
              className="w-full rounded-2xl py-5 text-2xl font-black flex items-center justify-center gap-2 disabled:opacity-40"
              style={{ background: `linear-gradient(90deg, ${meta.grad[0]}, ${meta.grad[1]})`, color: "#080F1D" }}>
              {starting ? <Loader2 className="w-6 h-6 animate-spin" /> : <Play className="w-6 h-6" fill="currentColor" />} PLAY
            </motion.button>
          </motion.div>
        )}

        {phase === "count" && <Countdown onDone={() => setPhase("play")} />}

        {phase === "play" && (
          <FxLayer fx={fx}>
            <G key={run} grade={user?.grade} fx={fx} onEnd={onEnd} />
          </FxLayer>
        )}

        {phase === "done" && local && (
          <Results meta={meta} res={res} local={local} onAgain={begin} perGame={perGame}
            onPick={(k) => { setPhase("intro"); router.push(`/trivia/arcade/play?g=${k}`); }} />
        )}
      </div>
      <AnimatePresence>{paywall && <Paywall perGame={perGame} name={meta.name} onClose={() => { setPaywall(false); router.push("/trivia/arcade"); }} />}</AnimatePresence>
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
