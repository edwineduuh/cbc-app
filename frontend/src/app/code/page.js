"use client";
/* StadiSpace Code home: your streak, today's goal, one big "keep going" button,
   the three tracks and a winding path of lessons. */
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Award, Check, ChevronRight, Crown, Flame, Lock, Play, Sparkles, Trophy, Zap } from "lucide-react";
import { codeApi } from "@/components/code/api";
import { Ring, Stars, T, cardStyle } from "@/components/code/ui";

const SPACE = {
  backgroundColor: T.bg,
  backgroundImage: "linear-gradient(rgba(88,166,255,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(88,166,255,0.05) 1px, transparent 1px), radial-gradient(90% 60% at 50% -10%, rgba(88,120,255,0.22) 0%, transparent 70%)",
  backgroundSize: "40px 40px, 40px 40px, 100% 100%",
};
const KIND = { maze: "Maze", python: "Python", web: "Web", quiz: "Quiz", parsons: "Puzzle", project: "Capstone" };

function Stat({ icon, value, label, color }) {
  return (
    <div className="rounded-2xl px-4 py-3 flex items-center gap-3" style={{ background: "rgba(13,21,40,0.8)", border: `1px solid ${T.line}` }}>
      <span style={{ color }}>{icon}</span>
      <div><p className="text-xl font-bold leading-none tabular-nums">{value}</p><p className="text-[11px] mt-1" style={{ color: T.muted }}>{label}</p></div>
    </div>
  );
}

function TrackCard({ t, active, recommended, onPick, i }) {
  const pct = t.total ? Math.round((t.done / t.total) * 100) : 0;
  return (
    <motion.button initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 * i }} whileHover={{ y: -3 }}
      onClick={onPick} className="relative text-left rounded-3xl p-4 overflow-hidden"
      style={{ ...cardStyle, borderColor: active ? t.color : T.line, boxShadow: active ? `0 0 0 1px ${t.color}, 0 12px 40px -12px ${t.color}` : "none" }}>
      <div className="absolute -right-6 -top-6 w-28 h-28 rounded-full opacity-20 blur-2xl" style={{ background: t.color }} />
      <div className="flex items-start justify-between gap-2">
        <span className="text-3xl">{t.emoji}</span>
        {recommended && <span className="text-[10px] font-bold tracking-widest rounded-full px-2 py-1" style={{ background: `${t.color}26`, color: t.color }}>FOR YOUR GRADE</span>}
        {t.certificate && <Award className="w-5 h-5" color={T.gold} />}
      </div>
      <p className="text-lg font-bold mt-2">{t.title}</p>
      <p className="text-sm" style={{ color: T.muted }}>{t.tagline}</p>
      <p className="text-[11px] mt-1" style={{ color: T.muted }}>Grades {t.grade_min}–{t.grade_max}</p>
      <div className="mt-3 h-2 rounded-full overflow-hidden" style={{ background: "#1A2440" }}>
        <motion.div className="h-full rounded-full" style={{ background: t.color }} initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.8 }} />
      </div>
      <p className="text-xs mt-1.5 flex justify-between" style={{ color: T.muted }}>
        <span>{t.done}/{t.total} lessons</span><span style={{ color: T.gold }}>★ {t.stars}/{t.total * 3}</span>
      </p>
    </motion.button>
  );
}

function Node({ row, color, isNext, x }) {
  if (row.kind === "project") return <CapstoneNode row={row} color={color} isNext={isNext} x={x} />;
  const state = row.passed ? "done" : row.locked || row.blocked ? "locked" : isNext ? "next" : "open";
  const bg = state === "done" ? color : state === "next" ? "#fff" : "#16213B";
  const inner = (
    <div className="flex flex-col items-center" style={{ transform: `translateX(${x}px)` }}>
      <div className="relative">
        {isNext && <motion.span className="absolute inset-0 rounded-full" style={{ border: `3px solid ${color}` }}
          animate={{ scale: [1, 1.45], opacity: [0.8, 0] }} transition={{ repeat: Infinity, duration: 1.6 }} />}
        <motion.div whileHover={state !== "locked" ? { scale: 1.08 } : undefined} whileTap={{ scale: 0.94 }}
          className="relative w-[68px] h-[68px] rounded-full flex items-center justify-center text-xl font-bold"
          style={{ background: bg, color: state === "next" ? color : state === "done" ? "#fff" : T.muted,
            boxShadow: state === "locked" ? "inset 0 0 0 2px #22304F" : `0 6px 0 ${state === "done" ? "rgba(0,0,0,0.35)" : state === "next" ? color : "#0B1222"}` }}>
          {state === "done" ? <Check className="w-8 h-8" strokeWidth={3} /> : state === "locked" ? <Lock className="w-6 h-6" /> : state === "next" ? <Play className="w-7 h-7 ml-1" fill={color} /> : row.order}
        </motion.div>
        {isNext && (
          <motion.span initial={{ y: 4 }} animate={{ y: [0, -5, 0] }} transition={{ repeat: Infinity, duration: 1.8 }}
            className="absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-xl px-2.5 py-1 text-xs font-bold"
            style={{ background: color, color: "#fff" }}>START</motion.span>
        )}
      </div>
      <div className="mt-2 text-center max-w-[150px]">
        {row.passed && <div className="flex justify-center mb-0.5"><Stars n={row.stars} size={13} /></div>}
        <p className="text-xs font-semibold leading-tight" style={{ color: state === "locked" ? "#5B6B8C" : T.text }}>{row.title}</p>
        <p className="text-[10px] mt-0.5" style={{ color: "#5B6B8C" }}>{KIND[row.kind]} · {row.xp} XP{row.free && !row.passed ? " · free" : ""}</p>
        {row.testout && !row.passed && !row.locked && <p className="mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold" style={{ background: "#F5C04422", color: T.gold }}>⚡ TEST OUT</p>}
      </div>
    </div>
  );
  if (row.blocked && !row.testout) return <div className="block opacity-60 cursor-not-allowed" title="Finish the lessons before this one first" aria-label={`${row.title} (locked until you reach it)`}>{inner}</div>;
  return <Link href={`/code/lesson?id=${row.id}`} className="block" aria-label={`${row.title}${state === "locked" ? " (Premium)" : ""}`}>{inner}</Link>;
}

function CapstoneNode({ row, color, isNext, x }) {
  const title = row.title.replace("Capstone: ", "");
  const Wrap = row.blocked ? "div" : Link;
  return (
    <Wrap {...(row.blocked ? { title: "Finish the unit before it to unlock this project" } : { href: `/code/lesson?id=${row.id}` })} className={`block${row.blocked ? " opacity-60 cursor-not-allowed" : ""}`} aria-label={`Capstone: ${title}${row.locked ? " (Premium)" : ""}`} style={{ transform: `translateX(${x / 2}px)` }}>
      <motion.div whileHover={{ y: -3 }} whileTap={{ scale: 0.97 }} className="relative w-[260px] rounded-3xl p-4 text-center overflow-hidden"
        style={{ background: row.passed ? `linear-gradient(150deg, ${color}, #F5C044)` : "linear-gradient(150deg, #1C2440, #121A30)",
          border: `2px solid ${row.passed ? "#F5C044" : isNext ? color : "#2A3658"}`, boxShadow: isNext ? `0 0 0 4px ${color}33, 0 10px 30px -10px ${color}` : "0 6px 0 #0B1222" }}>
        {isNext && <motion.span className="absolute inset-0 rounded-3xl" style={{ border: `2px solid ${color}` }} animate={{ opacity: [0.9, 0.2, 0.9] }} transition={{ repeat: Infinity, duration: 1.8 }} />}
        <div className="mx-auto w-14 h-14 rounded-2xl flex items-center justify-center mb-2" style={{ background: row.passed ? "rgba(0,0,0,0.2)" : "#F5C04422" }}>
          {row.locked || row.blocked ? <Lock className="w-6 h-6" color={T.muted} /> : <Trophy className="w-7 h-7" color={row.passed ? "#fff" : T.gold} />}
        </div>
        <p className="text-[10px] font-bold tracking-[0.25em]" style={{ color: row.passed ? "#1A1300" : T.gold }}>CAPSTONE PROJECT</p>
        <p className="font-bold mt-0.5" style={{ color: row.passed ? "#1A1300" : T.text }}>{title}</p>
        {row.passed ? <div className="flex justify-center mt-1"><Stars n={row.stars} size={14} /></div>
          : <p className="text-[11px] mt-1" style={{ color: T.muted }}>Multi-step build · {row.xp} XP · teacher review + project page</p>}
        {isNext && !row.locked && <span className="inline-block mt-2 rounded-xl px-3 py-1 text-xs font-bold text-white" style={{ background: color }}>START PROJECT</span>}
      </motion.div>
    </Wrap>
  );
}

function Path({ track }) {
  const units = useMemo(() => {
    const out = [];
    for (const r of track.lessons) {
      const last = out[out.length - 1];
      if (last && last.name === (r.unit || "")) last.rows.push(r); else out.push({ name: r.unit || "", rows: [r] });
    }
    return out;
  }, [track]);
  let k = 0;
  return (
    <div className="space-y-8">
      {units.map((u, ui) => {
        const done = u.rows.filter((r) => r.passed).length;
        return (
          <section key={ui}>
            <div className="rounded-2xl px-4 py-3 mb-6 flex items-center justify-between" style={{ background: `linear-gradient(90deg, ${track.color}33, transparent)`, borderLeft: `4px solid ${track.color}` }}>
              <div><p className="text-[10px] font-bold tracking-widest" style={{ color: track.color }}>UNIT {ui + 1}</p><p className="font-bold">{u.name || track.title}</p></div>
              <span className="flex items-center gap-2">
                {(() => { const t = u.rows.find((r) => r.testout && !r.passed && !r.locked); return t ? (
                  <Link href={`/code/lesson?id=${t.id}`} className="rounded-xl px-2.5 py-1 text-xs font-bold" style={{ background: "#F5C04422", color: T.gold }}>⚡ Test out</Link>) : null; })()}
                <span className="text-xs font-semibold" style={{ color: T.muted }}>{done}/{u.rows.length}</span>
              </span>
            </div>
            <div className="flex flex-col items-center gap-7">
              {u.rows.map((r) => {
                const x = Math.round(Math.sin(k++ * 0.95) * 70);
                return <Node key={r.id} row={r} color={track.color} isNext={track.next === r.id} x={x} />;
              })}
            </div>
          </section>
        );
      })}
      {track.certificate ? (
        <Link href={`/code/certificate?c=${track.certificate}`} className="block rounded-3xl p-5 text-center font-bold" style={{ background: T.gold, color: "#1A1300" }}>
          🎓 Track complete - view your certificate
        </Link>
      ) : (
        <div className="rounded-3xl p-5 text-center" style={{ ...cardStyle, borderStyle: "dashed" }}>
          <p className="text-3xl mb-1">🎓</p>
          <p className="font-bold">Finish all {track.total} to earn your certificate</p>
          <p className="text-sm" style={{ color: T.muted }}>A shareable certificate with your name and a verification code.</p>
        </div>
      )}
    </div>
  );
}

function Board() {
  const [rows, setRows] = useState(null);
  useEffect(() => { codeApi("board/").then((d) => setRows(d.rows)).catch(() => setRows([])); }, []);
  return (
    <div className="rounded-3xl p-4" style={cardStyle}>
      <p className="font-bold flex items-center gap-2 mb-3"><Trophy className="w-4 h-4" color={T.gold} /> This week&apos;s top coders</p>
      {!rows ? <div className="h-32 rounded-2xl animate-pulse" style={{ background: "#16213B" }} />
        : rows.length === 0 ? <p className="text-sm py-4 text-center" style={{ color: T.muted }}>No one yet this week. Pass a lesson and take #1.</p>
          : (
            <div className="space-y-1">
              {rows.slice(0, 10).map((r) => (
                <div key={r.rank} className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-sm"
                  style={{ background: r.you ? "rgba(245,192,68,0.12)" : "transparent", border: r.you ? `1px solid ${T.gold}` : "1px solid transparent" }}>
                  <span className="w-6 text-center font-bold">{r.rank <= 3 ? ["🥇", "🥈", "🥉"][r.rank - 1] : r.rank}</span>
                  <span className="flex-1 truncate">{r.name}</span>
                  <span className="font-bold tabular-nums" style={{ color: T.muted }}>{r.value}</span>
                </div>
              ))}
            </div>
          )}
    </div>
  );
}

export default function CodeHome() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [pick, setPick] = useState(null);
  useEffect(() => {
    codeApi("").then((d) => { setData(d); setPick(d.continue?.track || d.recommended || d.tracks[0]?.key); }).catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="min-h-screen px-4 py-20 text-center" style={SPACE}><p className="text-5xl mb-3">🛰️</p><p>{error}</p></div>;
  if (!data) {
    return (
      <div className="min-h-screen" style={SPACE}>
        <div className="max-w-6xl mx-auto px-4 py-8 space-y-4">
          <div className="h-52 rounded-[28px] animate-pulse" style={{ background: T.card }} />
          <div className="grid sm:grid-cols-3 gap-3">{[0, 1, 2].map((i) => <div key={i} className="h-44 rounded-3xl animate-pulse" style={{ background: T.card }} />)}</div>
        </div>
      </div>
    );
  }
  const track = data.tracks.find((t) => t.key === pick) || data.tracks[0];
  const cont = data.continue;
  const contTrack = cont && data.tracks.find((t) => t.key === cont.track);
  const goalDone = data.today >= data.goal;

  return (
    <div className="min-h-screen pb-24" style={SPACE}>
      <div className="max-w-6xl mx-auto px-4 pt-6 sm:pt-10">
        {/* Hero */}
        <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="relative rounded-[28px] p-5 sm:p-8 overflow-hidden mb-6"
          style={{ background: "linear-gradient(135deg, #131D38 0%, #0E1530 60%, #1B1240 100%)", border: `1px solid ${T.line}` }}>
          <div className="absolute right-0 top-0 h-full w-1/2 opacity-[0.07] pointer-events-none hidden md:block select-none"
            style={{ fontFamily: "var(--font-code), monospace", fontSize: 13, lineHeight: 1.7, whiteSpace: "pre", color: "#fff" }}>
            {"def climb(level):\n    while level < 30:\n        level += 1\n        print('🚀', level)\n\nfor step in range(5):\n    move()\n    if path_left():\n        turn_left()\n\n<button onclick=\"go()\">\n  Launch\n</button>"}
          </div>
          <p className="text-xs font-bold tracking-[0.3em] mb-2" style={{ color: "#79C0FF" }}>STADISPACE CODE</p>
          <h1 className="text-3xl sm:text-5xl font-bold leading-tight max-w-xl">
            {data.streak > 0 ? <>Day {data.streak}. <span style={{ color: T.gold }}>Keep the streak alive.</span></> : <>Learn to code. <span style={{ color: T.gold }}>One mission at a time.</span></>}
          </h1>
          <p className="mt-2 max-w-lg" style={{ color: T.muted }}>Real Python and real web pages, right in your browser. A coach that gives hints, not answers.</p>

          <div className="mt-6 flex flex-col lg:flex-row lg:items-center gap-4">
            {cont && contTrack ? (
              <Link href={`/code/lesson?id=${cont.id}`} className="group flex items-center gap-4 rounded-2xl pl-4 pr-5 py-3.5 lg:min-w-[360px]"
                style={{ background: contTrack.color, boxShadow: "0 6px 0 rgba(0,0,0,0.35)" }}>
                <span className="w-11 h-11 rounded-xl flex items-center justify-center text-2xl" style={{ background: "rgba(0,0,0,0.2)" }}>{contTrack.emoji}</span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[11px] font-bold tracking-widest opacity-80">{cont.order === 1 ? "START HERE" : "CONTINUE"}</span>
                  <span className="block text-lg font-bold truncate">{cont.title}</span>
                </span>
                <ChevronRight className="w-6 h-6 transition-transform group-hover:translate-x-1" />
              </Link>
            ) : (
              <div className="rounded-2xl px-5 py-4 font-bold" style={{ background: "rgba(63,185,80,0.12)", color: "#56D364" }}>Every unlocked lesson is done. Legend.</div>
            )}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 flex-1">
              <div className="rounded-2xl px-3 py-2 flex items-center gap-3" style={{ background: "rgba(13,21,40,0.8)", border: `1px solid ${T.line}` }}>
                <Ring value={data.today} max={data.goal} size={44} color={goalDone ? T.ok : T.gold}><span className="text-xs font-bold">{Math.min(data.today, data.goal)}/{data.goal}</span></Ring>
                <p className="text-[11px] leading-tight" style={{ color: T.muted }}>{goalDone ? "Goal done today" : "Today's goal"}</p>
              </div>
              <Stat icon={<Flame className="w-6 h-6" />} value={data.streak} label="day streak" color="#FF8A3D" />
              <Stat icon={<Zap className="w-6 h-6" />} value={data.xp.toLocaleString()} label="coding XP" color={T.gold} />
              <Stat icon={<Award className="w-6 h-6" />} value={data.certificates} label="certificates" color="#A371F7" />
            </div>
          </div>
        </motion.section>

        {/* Tracks */}
        <div className="grid sm:grid-cols-3 gap-3 mb-8">
          {data.tracks.map((t, i) => <TrackCard key={t.key} t={t} i={i} active={t.key === track?.key} recommended={t.key === data.recommended} onPick={() => setPick(t.key)} />)}
        </div>

        {track && (
          <div className="grid lg:grid-cols-[minmax(0,1fr)_320px] gap-6">
            <div>
              <div className="flex items-end justify-between mb-4">
                <div>
                  <h2 className="text-2xl font-bold">{track.emoji} {track.title}</h2>
                  <p className="text-sm max-w-xl" style={{ color: T.muted }}>{track.description}</p>
                </div>
              </div>
              <Path track={track} />
            </div>
            <aside className="space-y-4 lg:sticky lg:top-20 self-start">
              {!data.premium && (
                <div className="rounded-3xl p-5 relative overflow-hidden" style={{ background: "linear-gradient(150deg, #2A2109, #141A2E)", border: `1px solid ${T.gold}55` }}>
                  <Crown className="w-7 h-7 mb-2" color={T.gold} />
                  <p className="font-bold text-lg">Unlock every lesson</p>
                  <p className="text-sm mt-1 mb-4" style={{ color: T.muted }}>
                    The first {track.free_lessons} lessons of each track are free. Premium opens all {data.tracks.reduce((a, t) => a + t.total, 0)} lessons, coding hints and certificates.
                  </p>
                  <Link href="/subscribe" className="block text-center rounded-2xl py-3 font-bold" style={{ background: T.gold, color: "#1A1300" }}>Go Premium</Link>
                </div>
              )}
              <Board />
              <div className="rounded-3xl p-4 text-sm" style={cardStyle}>
                <p className="font-bold flex items-center gap-2 mb-2"><Sparkles className="w-4 h-4" color="#D2A8FF" /> How stars work</p>
                <ul className="space-y-1" style={{ color: T.muted }}>
                  <li>★★★ First try, no hints (mazes: fewest blocks)</li>
                  <li>★★ Within 3 tries, at most 1 hint</li>
                  <li>★ You got there - that counts</li>
                </ul>
              </div>
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}
