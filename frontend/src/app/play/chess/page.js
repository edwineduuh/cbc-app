"use client";
/* StadiPlay Chess: learn the pieces, solve checkmate puzzles, then beat the
   computer level by level - or play a friend on the same phone. */
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Flag, Loader2, RotateCcw, Undo2 } from "lucide-react";
import { Chess } from "chess.js";
import { CHESS_LESSONS, computerMove, pieceMoves } from "@/components/board/chess";
import { Board, ChessPiece, LEVEL_NAMES, Menu, ResultModal, TopBar, boardApi } from "@/components/board/ui";

const WORLD = { background: "#1E1838", minHeight: "100vh", color: "#fff" };
const name = (i) => "abcdefgh"[i % 8] + (8 - Math.floor(i / 8));
const index = (s) => (8 - Number(s[1])) * 8 + "abcdefgh".indexOf(s[0]);
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/* ───────────── Tutorial lesson ───────────── */
function Lesson({ lesson, onDone, onBack, onNext, isLast }) {
  const [pos, setPos] = useState(lesson.from);
  const [type, setType] = useState(lesson.piece);
  const [left, setLeft] = useState(lesson.targets || []);
  const [moves, setMoves] = useState(0);
  const [sel, setSel] = useState(false);
  const [game, setGame] = useState(() => (lesson.fen ? new Chess(lesson.fen) : null));
  const [psel, setPsel] = useState(null);
  const [msg, setMsg] = useState("");
  const [won, setWon] = useState(null);
  const [xp, setXp] = useState(0);

  const finish = async (n) => {
    const stars = !lesson.par || n <= lesson.par ? 3 : n <= lesson.par + 2 ? 2 : 1;
    setWon(stars);
    try { const r = await onDone(lesson.key); setXp(r?.xp || 0); } catch { /* offline: still fine */ }
  };

  let cells, tap;
  if (lesson.kind === "collect") {
    const legal = sel ? pieceMoves(type, pos, left) : [];
    cells = (i) => {
      const s = name(i);
      if (s === pos) return { piece: <ChessPiece type={type} color="w" />, mark: sel ? "sel" : undefined };
      if (left.includes(s)) return { piece: <ChessPiece type="p" color="b" />, mark: legal.includes(s) ? "capture" : undefined };
      return { mark: legal.includes(s) ? "move" : undefined };
    };
    tap = (i) => {
      if (won) return;
      const s = name(i);
      if (s === pos) { setSel(!sel); return; }
      if (!sel || !legal.includes(s)) { setSel(false); return; }
      const nl = left.filter((t) => t !== s), n = moves + 1;
      const nt = type === "p" && s[1] === "8" ? "q" : type;
      setPos(s); setLeft(nl); setMoves(n); setType(nt); setSel(false);
      setMsg(nt !== type ? "Promoted to a queen!" : "");
      if (!nl.length && (!lesson.promote || nt === "q")) finish(n);
    };
  } else {
    const legal = psel ? game.moves({ square: psel, verbose: true }) : [];
    cells = (i) => {
      const p = game.get(name(i));
      const mv = legal.find((m) => m.to === name(i));
      return { piece: p ? <ChessPiece type={p.type} color={p.color} /> : null, mark: name(i) === psel ? "sel" : mv ? (mv.captured ? "capture" : "move") : undefined };
    };
    tap = (i) => {
      if (won) return;
      const s = name(i), mv = legal.find((m) => m.to === s);
      if (mv) {
        const g = new Chess(game.fen());
        const done = g.move({ from: mv.from, to: mv.to, promotion: "q" });
        setGame(g); setPsel(null);
        const ok = lesson.goal === "mate" ? g.isCheckmate() : /[kq]/.test(done.flags);
        if (ok) { setMsg(lesson.goal === "mate" ? "Checkmate!" : "Castled - your king is safe."); finish(1); }
        else { setMsg(lesson.goal === "mate" ? "Not checkmate - the king can still escape. Try again!" : "That's not castling. Try again!"); setTimeout(() => { setGame(new Chess(lesson.fen)); setMsg(""); }, 1100); }
        return;
      }
      const p = game.get(s);
      setPsel(p && p.color === "w" ? s : null);
    };
  }
  const reset = () => { setPos(lesson.from); setType(lesson.piece); setLeft(lesson.targets || []); setMoves(0); setSel(false); setMsg(""); setGame(lesson.fen ? new Chess(lesson.fen) : null); setPsel(null); };

  return (
    <div>
      <TopBar title={lesson.title} onBack={onBack} right={<button onClick={reset} aria-label="Restart" className="w-10 h-10 rounded-2xl flex items-center justify-center" style={{ background: "rgba(255,255,255,0.12)" }}><RotateCcw className="w-5 h-5" /></button>} />
      <p className="mb-4 rounded-2xl p-4 font-semibold" style={{ background: "rgba(255,255,255,0.1)" }}>{lesson.text}</p>
      {lesson.kind === "collect" && <p className="mb-2 text-sm font-bold opacity-80">Moves: {moves}{lesson.par ? ` · 3 stars in ${lesson.par}` : ""} · Tap your piece, then a dot.</p>}
      <Board cells={cells} onTap={tap} coords={name} />
      <AnimatePresence>{msg && <motion.p initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-3 text-center font-bold">{msg}</motion.p>}</AnimatePresence>
      {won && (
        <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="mt-4 rounded-3xl p-5 text-center" style={{ background: "#FFFFFF", color: "#1B1340" }}>
          <p className="text-3xl">{"⭐".repeat(won)}</p>
          <p className="text-xl font-bold">Lesson complete!</p>
          {xp > 0 && <p className="font-bold" style={{ color: "#C7901A" }}>+{xp} XP</p>}
          <div className="grid grid-cols-2 gap-2 mt-4">
            <button onClick={reset} className="rounded-2xl py-3 font-bold" style={{ background: "#EEEAF8" }}>Again</button>
            <button onClick={onNext} className="rounded-2xl py-3 font-bold text-white" style={{ background: "#6D28D9" }}>{isLast ? "Play the computer" : "Next lesson →"}</button>
          </div>
        </motion.div>
      )}
    </div>
  );
}

/* ───────────── A real game ───────────── */
function Game({ level, onBack, onResult, onNextLevel }) {
  const vsAI = level > 0;
  const [fens, setFens] = useState([new Chess().fen()]);
  const [sel, setSel] = useState(null);
  const [last, setLast] = useState(null);
  const [thinking, setThinking] = useState(false);
  const [over, setOver] = useState(null);       // {result, text, emoji, xp, unlocked}
  const fen = fens[fens.length - 1];
  const g = useMemo(() => new Chess(fen), [fen]);

  const end = async (result, text, emoji) => {
    setOver({ result, text, emoji });
    if (vsAI) { try { const r = await onResult(level, result); setOver({ result, text, emoji, xp: r?.xp, unlocked: r?.unlocked_now }); } catch { /* keep playing */ } }
  };
  const checkEnd = (list) => {
    const now = new Chess(list[list.length - 1]);
    const key = (f) => f.split(" ").slice(0, 4).join(" ");
    const repeats = list.filter((f) => key(f) === key(list[list.length - 1])).length;
    if (now.isCheckmate()) {
      const loser = now.turn();
      if (vsAI) end(loser === "b" ? "win" : "loss", loser === "b" ? "Checkmate - you win!" : "Checkmate - the computer wins", loser === "b" ? "🏆" : "♚");
      else end("draw", `Checkmate - ${loser === "b" ? "White" : "Black"} wins!`, "🏆");
      return true;
    }
    if (now.isDraw() || now.isStalemate() || repeats >= 3) { end("draw", now.isStalemate() ? "Stalemate - it's a draw" : repeats >= 3 ? "Same position 3 times - draw" : "It's a draw", "🤝"); return true; }
    return false;
  };
  const play = (list, m) => {
    const ng = new Chess(list[list.length - 1]);
    const done = ng.move(m);
    const next = [...list, ng.fen()];
    setFens(next); setLast([index(done.from), index(done.to)]); setSel(null);
    return next;
  };
  const aiTurn = (list) => {
    setThinking(true);
    setTimeout(() => {
      const m = computerMove(list[list.length - 1], level);
      const next = m ? play(list, { from: m.from, to: m.to, promotion: m.promotion || "q" }) : list;
      setThinking(false);
      checkEnd(next);
    }, 60);
  };

  const turn = g.turn();
  const legal = sel != null ? g.moves({ square: name(sel), verbose: true }) : [];
  const kingSq = g.inCheck() ? g.board().flat().find((p) => p && p.type === "k" && p.color === turn)?.square : null;
  const cells = (i) => {
    const p = g.get(name(i));
    const mv = legal.find((m) => m.to === name(i));
    const mark = i === sel ? "sel" : mv ? (mv.captured ? "capture" : "move") : name(i) === kingSq ? "check" : last?.includes(i) ? "last" : undefined;
    return { piece: p ? <ChessPiece type={p.type} color={p.color} /> : null, mark };
  };
  const tap = (i) => {
    if (over || thinking || (vsAI && turn !== "w")) return;
    const mv = legal.find((m) => m.to === name(i));
    if (mv) {
      const next = play(fens, { from: mv.from, to: mv.to, promotion: "q" });
      if (!checkEnd(next) && vsAI) aiTurn(next);
      return;
    }
    const p = g.get(name(i));
    setSel(p && p.color === turn ? i : null);
  };
  const undo = () => { setFens(fens.slice(0, Math.max(1, fens.length - (vsAI ? 2 : 1)))); setSel(null); setLast(null); };
  const restart = () => { setFens([new Chess().fen()]); setSel(null); setLast(null); setOver(null); };

  // Material captured, from the board.
  const counts = { w: {}, b: {} };
  g.board().flat().forEach((p) => { if (p) counts[p.color][p.type] = (counts[p.color][p.type] || 0) + 1; });
  const START = { p: 8, n: 2, b: 2, r: 2, q: 1 };
  const taken = (color) => Object.entries(START).flatMap(([t, n]) => Array(Math.max(0, n - (counts[color][t] || 0))).fill(t));
  const score = (color) => taken(color === "w" ? "b" : "w").reduce((a, t) => a + VAL[t], 0);
  const icons = (list) => list.map((t) => ({ p: "♟", n: "♞", b: "♝", r: "♜", q: "♛" }[t])).join("");

  return (
    <div>
      <TopBar title={vsAI ? `vs Computer · ${LEVEL_NAMES[level - 1]}` : "Friend match"} onBack={onBack}
        right={<button onClick={() => !over && (vsAI ? end("loss", "You resigned", "⚑") : end("draw", `${turn === "w" ? "White" : "Black"} resigned`, "⚑"))} aria-label="Resign" className="w-10 h-10 rounded-2xl flex items-center justify-center" style={{ background: "rgba(255,255,255,0.12)" }}><Flag className="w-5 h-5" /></button>} />
      <div className="flex items-center justify-between mb-2 text-sm font-bold min-h-[28px]">
        <span><span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-full" style={{ background: "#1B1B1F", boxShadow: "0 0 0 1.5px rgba(255,255,255,0.5)" }} />{vsAI ? "Computer" : "Black"}</span> <span className="opacity-70">{icons(taken("w"))}</span> {score("b") > score("w") ? `+${score("b") - score("w")}` : ""}</span>
        {thinking ? <span className="flex items-center gap-1.5 opacity-90"><Loader2 className="w-4 h-4 animate-spin" /> Thinking…</span>
          : <span className="rounded-full px-3 py-1" style={{ background: turn === "w" ? "#FFFFFF" : "#000", color: turn === "w" ? "#1B1340" : "#fff" }}>{turn === "w" ? "White" : "Black"} to move{g.inCheck() ? " · CHECK!" : ""}</span>}
      </div>
      <Board cells={cells} onTap={tap} coords={name} />
      <div className="flex items-center justify-between mt-2 text-sm font-bold">
        <span><span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-full" style={{ background: "#FFFDF5", boxShadow: "0 0 0 1.5px rgba(255,255,255,0.5)" }} />{vsAI ? "You" : "White"}</span> <span className="opacity-70">{icons(taken("b"))}</span> {score("w") > score("b") ? `+${score("w") - score("b")}` : ""}</span>
        {(!vsAI || level <= 2) && <button onClick={undo} disabled={fens.length < 2 || thinking || !!over} className="rounded-xl px-3 py-1.5 flex items-center gap-1 disabled:opacity-40" style={{ background: "rgba(255,255,255,0.12)" }}><Undo2 className="w-4 h-4" /> Undo</button>}
      </div>
      {over && (
        <ResultModal title={{ emoji: over.emoji, text: over.text }} xp={over.xp} unlocked={over.unlocked}
          sub={vsAI && over.result === "loss" ? "Every master lost hundreds of games. Go again!" : null}
          onAgain={restart} onMenu={onBack} onNext={over.unlocked && level < 4 ? () => onNextLevel(level + 1) : null} />
      )}
    </div>
  );
}

export default function ChessPage() {
  const [stats, setStats] = useState(null);
  const [view, setView] = useState({ v: "menu" });
  useEffect(() => { boardApi("chess").then(setStats).catch(() => setStats(null)); }, []);
  const save = async (p) => { const r = await p; setStats(r); return r; };

  return (
    <div style={WORLD}>
      <div className="max-w-3xl mx-auto px-4 py-6 pb-16">
        {view.v === "menu" && (
          <>
            <TopBar title="Chess" />
            <Menu emoji="♞" name="Chess" tint="#5B3FBF" stats={stats} lessons={CHESS_LESSONS}
              blurb="The world's greatest strategy game. Learn every piece, solve checkmates, then climb from Rookie to Master."
              onLesson={(i) => setView({ v: "lesson", i })} onLevel={(lv) => setView({ v: "game", level: lv, k: Date.now() })} onFriend={() => setView({ v: "game", level: 0, k: Date.now() })} />
          </>
        )}
        {view.v === "lesson" && (() => {
          const i = view.i, isLast = i === CHESS_LESSONS.length - 1;
          const next = () => setView(isLast ? { v: "game", level: 1, k: Date.now() } : { v: "lesson", i: i + 1 });
          return <Lesson key={i} lesson={CHESS_LESSONS[i]} onBack={() => setView({ v: "menu" })} onNext={next} isLast={isLast}
            onDone={(step) => save(boardApi("chess", "tutorial/", { step }))} />;
        })()}
        {view.v === "game" && (
          <Game key={view.k} level={view.level} onBack={() => setView({ v: "menu" })}
            onResult={(level, result) => save(boardApi("chess", "result/", { level, result }))}
            onNextLevel={(lv) => setView({ v: "game", level: lv, k: Date.now() })} />
        )}
      </div>
    </div>
  );
}
