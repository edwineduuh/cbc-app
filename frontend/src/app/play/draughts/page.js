"use client";
/* StadiPlay Draughts: learn the moves, then beat the computer level by level or
   play a friend on the same phone. Street or classic rules - your choice. */
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Flag, Loader2, RotateCcw, Undo2 } from "lucide-react";
import { DRAUGHTS_LESSONS, RULES, apply, boardFrom, computerMove, initial, isKing, legalMoves, other, side } from "@/components/board/draughts";
import { Board, Disc, LEVEL_NAMES, Menu, ResultModal, TopBar, boardApi } from "@/components/board/ui";

const WORLD = { background: "#2A170C", minHeight: "100vh", color: "#fff" };
const COLORS = { light: "#EED9B6", dark: "#8A5A35", frame: "#3E2210" };
const piece = (p) => (p ? <Disc color={side(p)} king={isKing(p)} /> : null);

function marksFor(b, s, rules, sel, last) {
  const moves = legalMoves(b, s, rules);
  const froms = new Set(moves.map((m) => m.from));
  const mine = sel != null ? moves.filter((m) => m.from === sel) : [];
  const dest = new Set(mine.map((m) => m.path[m.path.length - 1]));
  const caps = new Set(mine.flatMap((m) => m.caps));
  return { moves, froms, mine, cells: (i) => ({ piece: piece(b[i]), mark: i === sel ? "sel" : dest.has(i) ? "move" : caps.has(i) ? "capture" : last?.includes(i) ? "last" : undefined }) };
}

function Lesson({ lesson, rules, onDone, onBack, onNext, isLast }) {
  const [b, setB] = useState(() => boardFrom(lesson.pieces));
  const [sel, setSel] = useState(null);
  const [n, setN] = useState(0);
  const [won, setWon] = useState(null);
  const [xp, setXp] = useState(0);
  const { froms, mine, cells } = marksFor(b, "w", rules, sel, null);
  const goalCell = lesson.goal.reach;
  const tap = async (i) => {
    if (won) return;
    const m = mine.find((x) => x.path[x.path.length - 1] === i);
    if (m) {
      const nb = apply(b, m), moves = n + 1;
      setB(nb); setSel(null); setN(moves);
      const done = goalCell != null ? nb[goalCell] && side(nb[goalCell]) === "w" : !nb.some((p) => side(p) === "b");
      if (done) {
        setWon(moves <= lesson.par ? 3 : moves <= lesson.par + 2 ? 2 : 1);
        try { const r = await onDone(lesson.key); setXp(r?.xp || 0); } catch { /* fine */ }
      }
      return;
    }
    setSel(froms.has(i) ? i : null);
  };
  const reset = () => { setB(boardFrom(lesson.pieces)); setSel(null); setN(0); setWon(null); };
  return (
    <div>
      <TopBar title={lesson.title} onBack={onBack} right={<button onClick={reset} aria-label="Restart" className="w-10 h-10 rounded-2xl flex items-center justify-center" style={{ background: "rgba(255,255,255,0.12)" }}><RotateCcw className="w-5 h-5" /></button>} />
      <p className="mb-4 rounded-2xl p-4 font-semibold" style={{ background: "rgba(255,255,255,0.1)" }}>{lesson.text}</p>
      <p className="mb-2 text-sm font-bold opacity-80">Moves: {n} · 3 stars in {lesson.par} · Tap a glowing piece, then a dot.</p>
      <Board colors={COLORS} onTap={tap} cells={(i) => {
        const c = cells(i);
        if (!c.piece && i === goalCell) return { ...c, mark: c.mark || "target" };
        return froms.has(i) && sel == null && !won ? { ...c, mark: c.mark || "last" } : c;
      }} />
      {won && (
        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="mt-4 rounded-3xl p-5 text-center" style={{ background: "#FFFFFF", color: "#2B1408" }}>
          <p className="text-3xl">{"⭐".repeat(won)}</p>
          <p className="text-xl font-bold">Lesson complete!</p>
          {xp > 0 && <p className="font-bold" style={{ color: "#C7901A" }}>+{xp} XP</p>}
          <div className="grid grid-cols-2 gap-2 mt-4">
            <button onClick={reset} className="rounded-2xl py-3 font-bold" style={{ background: "#F3E8DA" }}>Again</button>
            <button onClick={onNext} className="rounded-2xl py-3 font-bold text-white" style={{ background: "#B45309" }}>{isLast ? "Play the computer" : "Next lesson →"}</button>
          </div>
        </motion.div>
      )}
    </div>
  );
}

function Game({ level, rules, onBack, onResult, onNextLevel }) {
  const vsAI = level > 0;
  const [hist, setHist] = useState([{ b: initial(), s: "w", quiet: 0 }]);
  const [sel, setSel] = useState(null);
  const [last, setLast] = useState(null);
  const [thinking, setThinking] = useState(false);
  const [over, setOver] = useState(null);
  const cur = hist[hist.length - 1];
  const { froms, mine, cells } = marksFor(cur.b, cur.s, rules, sel, last);

  const end = async (result, text, emoji) => {
    setOver({ result, text, emoji });
    if (vsAI) { try { const r = await onResult(level, result); setOver({ result, text, emoji, xp: r?.xp, unlocked: r?.unlocked_now }); } catch { /* fine */ } }
  };
  const checkEnd = (h) => {
    const top = h[h.length - 1];
    if (!legalMoves(top.b, top.s, rules).length) {
      const winner = other(top.s);
      if (vsAI) end(winner === "w" ? "win" : "loss", winner === "w" ? "You win!" : "The computer wins", winner === "w" ? "🏆" : "⛂");
      else end("draw", `${winner === "w" ? "White" : "Black"} wins!`, "🏆");
      return true;
    }
    if (top.quiet >= 50) { end("draw", "50 moves with no capture - draw", "🤝"); return true; }
    return false;
  };
  const play = (h, m) => {
    const top = h[h.length - 1];
    const moved = top.b[m.from];
    const quiet = m.caps.length || !isKing(moved) ? 0 : top.quiet + 1;
    const next = [...h, { b: apply(top.b, m), s: other(top.s), quiet }];
    setHist(next); setSel(null); setLast([m.from, m.path[m.path.length - 1]]);
    return next;
  };
  const aiTurn = (h) => {
    setThinking(true);
    setTimeout(() => {
      const m = computerMove(h[h.length - 1].b, level, rules);
      const next = m ? play(h, m) : h;
      setThinking(false);
      checkEnd(next);
    }, 250);
  };
  const tap = (i) => {
    if (over || thinking || (vsAI && cur.s !== "w")) return;
    const m = mine.find((x) => x.path[x.path.length - 1] === i);
    if (m) { const next = play(hist, m); if (!checkEnd(next) && vsAI) aiTurn(next); return; }
    setSel(froms.has(i) ? i : null);
  };
  const undo = () => { setHist(hist.slice(0, Math.max(1, hist.length - (vsAI ? 2 : 1)))); setSel(null); setLast(null); };
  const restart = () => { setHist([{ b: initial(), s: "w", quiet: 0 }]); setSel(null); setLast(null); setOver(null); };
  const count = (s) => cur.b.filter((p) => side(p) === s).length;
  const mustCapture = mine.length ? mine[0].caps.length > 0 : [...froms].length && legalMoves(cur.b, cur.s, rules)[0]?.caps.length > 0;

  return (
    <div>
      <TopBar title={vsAI ? `vs Computer · ${LEVEL_NAMES[level - 1]}` : "Friend match"} onBack={onBack}
        right={<button onClick={() => !over && (vsAI ? end("loss", "You resigned", "⚑") : end("draw", `${cur.s === "w" ? "White" : "Black"} resigned`, "⚑"))} aria-label="Resign" className="w-10 h-10 rounded-2xl flex items-center justify-center" style={{ background: "rgba(255,255,255,0.12)" }}><Flag className="w-5 h-5" /></button>} />
      <div className="flex items-center justify-between mb-2 text-sm font-bold min-h-[28px]">
        <span><span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-full" style={{ background: "#2A201C", boxShadow: "0 0 0 1.5px rgba(255,255,255,0.5)" }} />{vsAI ? "Computer" : "Black"}</span> · {count("b")} pieces</span>
        {thinking ? <span className="flex items-center gap-1.5"><Loader2 className="w-4 h-4 animate-spin" /> Thinking…</span>
          : <span className="rounded-full px-3 py-1" style={{ background: cur.s === "w" ? "#FFFFFF" : "#000", color: cur.s === "w" ? "#2B1408" : "#fff" }}>{cur.s === "w" ? "White" : "Black"} to move{mustCapture ? " · must capture!" : ""}</span>}
      </div>
      <Board colors={COLORS} onTap={tap} cells={(i) => {
        const c = cells(i);
        return froms.has(i) && sel == null && !over && !(vsAI && cur.s !== "w") && mustCapture ? { ...c, mark: c.mark || "last" } : c;
      }} />
      <div className="flex items-center justify-between mt-2 text-sm font-bold">
        <span><span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-full" style={{ background: "#F3ECDF", boxShadow: "0 0 0 1.5px rgba(255,255,255,0.5)" }} />{vsAI ? "You" : "White"}</span> · {count("w")} pieces · <span className="opacity-70">{rules.name}</span></span>
        {(!vsAI || level <= 2) && <button onClick={undo} disabled={hist.length < 2 || thinking || !!over} className="rounded-xl px-3 py-1.5 flex items-center gap-1 disabled:opacity-40" style={{ background: "rgba(255,255,255,0.12)" }}><Undo2 className="w-4 h-4" /> Undo</button>}
      </div>
      {over && (
        <ResultModal title={{ emoji: over.emoji, text: over.text }} xp={over.xp} unlocked={over.unlocked}
          sub={vsAI && over.result === "loss" ? "Watch out for double jumps - try again!" : null}
          onAgain={restart} onMenu={onBack} onNext={over.unlocked && level < 4 ? () => onNextLevel(level + 1) : null} />
      )}
    </div>
  );
}

export default function DraughtsPage() {
  const [stats, setStats] = useState(null);
  const [view, setView] = useState({ v: "menu" });
  const [ruleKey, setRuleKey] = useState(() => (typeof window !== "undefined" && window.localStorage.getItem("draughts-rules")) || "street");
  const rules = RULES[ruleKey] || RULES.street;
  useEffect(() => { boardApi("draughts").then(setStats).catch(() => setStats(null)); }, []);
  const save = async (p) => { const r = await p; setStats(r); return r; };
  const pickRules = (k) => { setRuleKey(k); window.localStorage.setItem("draughts-rules", k); };

  const rulePicker = (
    <div className="rounded-2xl p-3" style={{ background: "rgba(255,255,255,0.10)" }}>
      <p className="text-sm font-bold mb-2">Rules</p>
      <div className="grid grid-cols-2 gap-2">
        {Object.values(RULES).map((r) => (
          <button key={r.key} onClick={() => pickRules(r.key)} className="rounded-xl p-3 text-left"
            style={{ background: ruleKey === r.key ? "#FFFFFF" : "rgba(255,255,255,0.08)", color: ruleKey === r.key ? "#2B1408" : "#fff" }}>
            <p className="font-bold">{r.name}</p><p className="text-xs opacity-75">{r.note}</p>
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div style={WORLD}>
      <div className="max-w-3xl mx-auto px-4 py-6 pb-16">
        {view.v === "menu" && (
          <>
            <TopBar title="Draughts" />
            <Menu emoji="⛀" name="Draughts" tint="#B4561B" stats={stats} lessons={DRAUGHTS_LESSONS} extra={rulePicker}
              blurb="The classic played on every verandah. Learn the jumps, crown your kings and beat the computer."
              onLesson={(i) => setView({ v: "lesson", i })} onLevel={(lv) => setView({ v: "game", level: lv, k: Date.now() })} onFriend={() => setView({ v: "game", level: 0, k: Date.now() })} />
          </>
        )}
        <AnimatePresence mode="wait">
          {view.v === "lesson" && (() => {
            const i = view.i, isLast = i === DRAUGHTS_LESSONS.length - 1;
            return <Lesson key={`${i}-${ruleKey}`} lesson={DRAUGHTS_LESSONS[i]} rules={rules} isLast={isLast} onBack={() => setView({ v: "menu" })}
              onNext={() => setView(isLast ? { v: "game", level: 1, k: Date.now() } : { v: "lesson", i: i + 1 })}
              onDone={(step) => save(boardApi("draughts", "tutorial/", { step }))} />;
          })()}
        </AnimatePresence>
        {view.v === "game" && (
          <Game key={`${view.k}-${ruleKey}`} level={view.level} rules={rules} onBack={() => setView({ v: "menu" })}
            onResult={(level, result) => save(boardApi("draughts", "result/", { level, result }))}
            onNextLevel={(lv) => setView({ v: "game", level: lv, k: Date.now() })} />
        )}
      </div>
    </div>
  );
}
