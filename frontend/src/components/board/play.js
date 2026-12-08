"use client";
/* The playing screens shared by every StadiPlay board game. A game supplies an
   adapter (adapters.js): how to read its board, list legal moves, play a move,
   spot the end, pick the computer's move, give a hint and spot a threat.
     VsComputer    - you against Kibo's engine, four levels (hints cost XP)
     OnlineGame    - you against a friend on their own device (no hints)
     LessonPlayer  - a lesson: explanation, demonstration, then a ladder of exercises
     OnlineSection, WaitingRoom - creating, sharing and joining online games */
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Copy, Eye, Flag, Heart, Lightbulb, Loader2, MessageCircle, Plus, RotateCcw, Undo2, Users } from "lucide-react";
import { Coach, Kibo } from "./Coach";
import { INK, PieceArt } from "./pieces";
import { sfx } from "./sound";
import { usePieces } from "./track";
import { shortest } from "./solve";
import { ActionButton, Board, GameShell, IconButton, LEVEL_NAMES, PlayerBar, ResultModal, Section, boardApi, matchApi } from "./ui";

const pick = (list, n) => list[Math.abs(Math.floor(n)) % list.length];
const pathOf = (m) => m.path || [m.to];

/** Pieces of `side` that disappeared between two boards. */
function lost(before, after, side, sideOf) {
  const count = (cells) => cells.reduce((m, c) => { if (c && sideOf(c) === side) m[c] = (m[c] || 0) + 1; return m; }, {});
  const a = count(before), b = count(after);
  return Object.keys(a).filter((k) => (b[k] || 0) < a[k]);
}

/** The board while a multi-jump is half done: the piece sits on its latest landing square. */
function moveAlong(cells, from, prefix) {
  const c = cells.slice();
  const p = c[from];
  c[from] = null;
  c[prefix[prefix.length - 1]] = p;
  return c;
}

/** A draughts multi-jump played out one diagonal jump at a time, so a double
 *  jump (down-left then down-right) never looks like a straight move. Returns
 *  how long it takes; the caller shows the final board after that. */
const HOP_MS = 520;
function playHops(cells, from, path, setBoard) {
  if (!path || path.length < 2) return 0;
  path.slice(0, -1).forEach((_, k) => setTimeout(() => { setBoard(moveAlong(cells, from, path.slice(0, k + 1))); sfx("capture"); }, k * HOP_MS));
  return (path.length - 1) * HOP_MS;
}

/**
 * Tap input that understands moves of several steps: a draughts capture is
 * tapped one jump at a time, so you choose your own route. Chess moves are one
 * step. auto = a square to treat as selected (lessons with a single piece).
 */
function useMoveInput(moves, auto = null) {
  const [picked, setPicked] = useState(null);
  const [prefix, setPrefix] = useState([]);
  const sel = picked ?? auto;
  const opts = sel == null ? [] : moves.filter((m) => m.from === sel && prefix.every((s, i) => pathOf(m)[i] === s));
  const next = [...new Set(opts.map((m) => pathOf(m)[prefix.length]).filter((x) => x != null))];
  const mid = prefix.length > 0;
  const clear = () => { setPicked(null); setPrefix([]); };
  return {
    sel, mid, next, prefix, capturing: opts.some((m) => m.cap),
    at: mid ? prefix[prefix.length - 1] : sel,
    doomed: mid && opts[0] ? (opts[0].caps || []).slice(0, prefix.length) : [],
    select: (sq) => { setPicked(sq); setPrefix([]); },
    clear,
    /** -> { move } when a move is complete, { hop } for one jump of several, or null. */
    step: (sq) => {
      if (!next.includes(sq)) return null;
      const np = [...prefix, sq];
      const here = opts.filter((m) => pathOf(m)[prefix.length] === sq);
      const full = here.find((m) => pathOf(m).length === np.length);
      if (full) { clear(); return { move: full }; }
      setPrefix(np);
      return { hop: np };
    },
  };
}

/** Pieces that must capture (draughts): shown until one is picked. */
function mustCapture(adapter, moves, input) {
  if (adapter?.key !== "draughts" || input.sel != null || input.mid || !moves?.some((m) => m.cap)) return null;
  return new Set(moves.filter((m) => m.cap).map((m) => m.from));
}

function marksFor({ input, last, check, cells, hint, threat, danger, target, must }) {
  return (sq) => {
    const d = danger?.has(sq) || undefined;
    if (hint && (sq === hint.from || sq === hint.to)) return { mark: "hint", danger: d };
    if (input.doomed.includes(sq)) return { mark: "check" };
    if (sq === input.at) return { mark: "sel", danger: d };
    const t = input.next.indexOf(sq);
    if (t >= 0) return { mark: cells[sq] || input.capturing ? "capture" : "move", delay: t * 0.03, danger: d };
    if (sq === threat || sq === check) return { mark: "check" };
    if (target === sq && !cells[sq]) return { mark: "target", danger: d };
    if (must?.has(sq)) return { mark: "must", danger: d };
    if (last && (last.from === sq || last.to === sq)) return { mark: "last", danger: d };
    return d ? { danger: d } : null;
  };
}

/**
 * One tap on the board: finish or continue a move, pick a piece, or explain why not.
 * on: { move(m), hop(prefix), wrong(text), stuck() }
 */
function handleTap(sq, { input, cells, moves, mine, adapter, on }) {
  const r = input.step(sq);
  if (r?.move) { on.move(r.move); return; }
  if (r?.hop) { on.hop(r.hop); return; }
  if (input.mid) { sfx("wrong"); on.wrong("Keep jumping! A capture must be finished."); return; }
  if (cells[sq] && adapter.sideOf(cells[sq]) === mine) {
    if (!moves.some((m) => m.from === sq)) { sfx("wrong"); on.wrong(adapter.lines.stuck(moves)); return; }
    sfx("select");
    if (sq === input.sel) input.clear(); else input.select(sq);
    return;
  }
  if (input.sel != null && on.miss) { on.miss(sq); return; }
  input.clear();
}

/** A pawn reached the far side: the player picks what it becomes. */
function PromotionPicker({ color, onPick }) {
  return (
    <motion.div className="fixed inset-0 z-[96] flex items-center justify-center p-6" style={{ background: "rgba(10,8,25,0.6)" }} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <motion.div initial={{ scale: 0.8 }} animate={{ scale: 1 }} className="rounded-3xl p-5 text-center" style={{ background: "#FFF8EC", border: `3px solid ${INK}`, boxShadow: `0 6px 0 ${INK}`, color: INK }}>
        <p className="font-black text-lg mb-1">Promote your pawn</p>
        <p className="text-sm font-semibold opacity-70 mb-4">Choose what it becomes.</p>
        <div className="flex gap-2">
          {[["q", "Queen"], ["r", "Rook"], ["b", "Bishop"], ["n", "Knight"]].map(([p, name]) => (
            <motion.button key={p} whileTap={{ scale: 0.92 }} onClick={() => onPick(p)} aria-label={name}
              className="w-16 sm:w-20 rounded-2xl p-1.5 flex flex-col items-center" style={{ background: "#F2E6CF", border: `2px solid ${INK}` }}>
              <span className="w-full aspect-square block"><PieceArt code={color + p} /></span>
              <span className="text-xs font-black">{name}</span>
            </motion.button>
          ))}
        </div>
      </motion.div>
    </motion.div>
  );
}

/* ───────────── vs the computer ───────────── */
export function VsComputer({ adapter, level, rules, onBack, onResult, onNextLevel }) {
  const startLine = typeof adapter.lines.start === "function" ? adapter.lines.start(rules) : adapter.lines.start;
  const [game, setGame] = useState(() => ({ id: 1, start: adapter.start(rules) }));
  const [hist, setHist] = useState(() => [game.start]);
  const state = hist[hist.length - 1];
  const cells = adapter.cells(state);
  const [pieces, fx, setBoard] = usePieces(cells, adapter.sideOf);
  const [last, setLast] = useState(null);
  const [thinking, setThinking] = useState(false);
  const [over, setOver] = useState(null);
  const [coach, setCoach] = useState({ say: startLine, mood: "happy" });
  const [moveNo, setMoveNo] = useState(0);
  const [hint, setHint] = useState(null);
  const [hintBusy, setHintBusy] = useState(false);
  const [threat, setThreat] = useState(null);
  const [promo, setPromo] = useState(null);
  const turn = adapter.turn(state);
  const yourTurn = !over && !thinking && turn === "w";
  const moves = useMemo(() => (yourTurn ? adapter.moves(state) : []), [adapter, state, yourTurn]);
  const input = useMoveInput(moves);

  const finish = async (end, list) => {
    const kind = end.result === "draw" ? "draw" : end.result === "w" ? "win" : "loss";
    sfx(kind === "win" ? "win" : kind === "loss" ? "lose" : "pop");
    const base = { kind, reason: end.reason, plies: list.length - 1 };
    setOver(base);
    setCoach({ say: kind === "win" ? "You beat me. Well played!" : kind === "loss" ? "Got you this time. Want a rematch?" : "A draw. Nobody wins this one.", mood: kind === "win" ? "sad" : kind === "loss" ? "cheer" : "happy" });
    try { const r = await onResult(level, kind); setOver({ ...base, xp: r?.xp, unlocked: r?.unlocked_now }); } catch { /* offline */ }
  };

  const commit = (list, mv, byYou) => {
    const before = adapter.cells(list[list.length - 1]);
    const next = adapter.play(list[list.length - 1], mv);
    const after = adapter.cells(next);
    const nl = [...list, next];
    setHist(nl); setBoard(after); setLast({ from: mv.from, to: mv.to }); input.clear(); setHint(null); setThreat(null);
    const took = lost(before, after, byYou ? "b" : "w", adapter.sideOf);
    const end = adapter.over(nl, rules);
    const chk = adapter.check(next);
    sfx(took.length ? "capture" : "move");
    if (chk != null && !end) setTimeout(() => sfx("check"), 300);
    if (end) { setTimeout(() => finish(end, nl), 900); return { nl, end }; }
    const n = moveNo + 1;
    setMoveNo(n);
    const warn = !byYou && level <= 2 ? adapter.threat?.(next) : null;
    if (took.length) setCoach(byYou ? { say: `You took my ${adapter.name(took[0])}!`, mood: "wow" } : { say: `I took your ${adapter.name(took[0])}. ${pick(adapter.lines.afterLoss, n)}`, mood: "happy" });
    else if (chk != null) setCoach(byYou ? { say: "Check! My king is in danger.", mood: "oops" } : { say: adapter.lines.inCheck, mood: "wow" });
    else if (warn) { setCoach({ say: warn.say, mood: "wow" }); setThreat(warn.sq); }
    else if (byYou && n <= 2) setCoach({ say: "Good. My turn now...", mood: "happy" });
    else if (byYou && n % 3 === 0) setCoach({ say: pick(adapter.lines.tips, n / 3), mood: "idle" });
    if (took.length && warn) setThreat(warn.sq);
    return { nl, end };
  };

  const aiTurn = (list) => {
    setThinking(true);
    if (level >= 3) setCoach((c) => ({ say: c.mood === "wow" || c.mood === "oops" ? c.say : "Hmm, let me think...", mood: "think" }));
    setTimeout(() => {
      const mv = adapter.ai(list[list.length - 1], level, rules);
      if (!mv) { setThinking(false); return; }
      const wait = playHops(adapter.cells(list[list.length - 1]), mv.from, mv.path, setBoard);
      setTimeout(() => { setThinking(false); commit(list, mv, false); }, wait);
    }, 1100);
  };
  // Some rules (classic draughts) let the dark side start: Kibo moves first.
  const aiRef = useRef(aiTurn);
  useEffect(() => { aiRef.current = aiTurn; });
  useEffect(() => {
    if (adapter.turn(game.start) !== "b") return undefined;
    const t = setTimeout(() => aiRef.current([game.start]), 1400);
    return () => clearTimeout(t);
  }, [game, adapter]);

  const tap = (sq) => {
    if (!yourTurn) return;
    handleTap(sq, { input, cells, moves, mine: "w", adapter, on: {
      move: (mv) => { if (mv.promo) { setPromo(mv); return; } const { nl, end } = commit(hist, mv, true); if (!end) aiTurn(nl); },
      hop: (np) => { setBoard(moveAlong(cells, input.sel, np)); sfx("move"); setCoach({ say: "Keep jumping!", mood: "wow" }); },
      wrong: (say) => setCoach({ say, mood: "oops" }),
    } });
  };

  const askHint = async () => {
    if (!yourTurn || hintBusy || input.mid) return;
    setHintBusy(true);
    try {
      await boardApi(adapter.key, "hint/", {});
      const h = adapter.hint(state, rules);
      if (h) { setHint({ from: h.from, to: h.to }); setCoach({ say: h.path?.length > 1 ? `Capture with the glowing piece: ${h.path.length} jumps, ending on the glowing square.` : h.cap ? "Capture with the glowing piece. It lands on the glowing square." : "Try moving the glowing piece to the glowing square.", mood: "wow" }); sfx("pop"); }
    } catch (e) {
      setCoach({ say: e.message || "No hint right now.", mood: "oops" });
    } finally { setHintBusy(false); }
  };
  const undo = () => {
    const nl = hist.slice(0, Math.max(1, hist.length - 2));
    setHist(nl); setBoard(adapter.cells(nl[nl.length - 1])); input.clear(); setLast(null); setHint(null); setThreat(null);
    setCoach({ say: "Taking it back. Try something else.", mood: "idle" });
  };
  const restart = () => {
    const s = adapter.start(rules);
    setGame((g) => ({ id: g.id + 1, start: s }));
    setHist([s]); setBoard(adapter.cells(s)); input.clear(); setLast(null); setOver(null); setMoveNo(0); setHint(null); setThreat(null);
    setCoach({ say: startLine, mood: "happy" });
  };
  const resign = () => { if (!over) finish({ result: "b", reason: "You resigned" }, hist); };

  const check = adapter.check(state);
  const lifted = input.at == null ? null : pieces.find((p) => p.sq === input.at)?.id;
  const kind = over?.kind;
  return (
    <>
      <GameShell bg={adapter.bg} title={`vs ${LEVEL_NAMES[level - 1]}`} sub={`${adapter.title}${rules ? ` · ${adapter.rulesName(rules)}` : ""}`} onBack={onBack}
        actions={<IconButton onClick={resign} label="Resign" disabled={!!over}><Flag className="w-5 h-5" /></IconButton>}
        top={<PlayerBar name={`Kibo · ${LEVEL_NAMES[level - 1]}`} color="b" active={turn === "b" && !over} thinking={thinking} right={adapter.score?.(cells, "b")} />}
        bottom={<PlayerBar name="You" color="w" active={turn === "w" && !over} right={adapter.score?.(cells, "w")} />}
        board={<Board pieces={pieces} render={adapter.render} fx={fx} lifted={lifted} colors={adapter.colors} coords={adapter.coords} onTap={tap}
          marks={marksFor({ input, last, check, cells, hint, threat, must: mustCapture(adapter, moves, input) })} />}
        coach={<Coach say={coach.say} mood={coach.mood} size={64} />}
        controls={<>
          <ActionButton onClick={askHint} disabled={!yourTurn || hintBusy || input.mid}>
            {hintBusy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Lightbulb className="w-5 h-5" />} <span className="whitespace-nowrap">Hint <span className="opacity-70 text-sm">5 XP</span></span>
          </ActionButton>
          {level <= 2 && <ActionButton onClick={undo} disabled={hist.length < 3 || thinking || !!over}><Undo2 className="w-5 h-5" /> Undo</ActionButton>}
          <ActionButton onClick={restart} disabled={thinking}><RotateCcw className="w-5 h-5" /> New</ActionButton>
        </>} />
      {over && (
        <ResultModal kind={kind} title={kind === "win" ? "You win!" : kind === "loss" ? "Kibo wins" : "It's a draw"} sub={over.reason}
          say={kind === "loss" ? adapter.lines.lossTip : kind === "win" && level < 4 ? `${LEVEL_NAMES[level]} is waiting for you.` : null}
          xp={over.xp} unlocked={over.unlocked} onAgain={restart} onMenu={onBack}
          onNext={over.unlocked && level < 4 ? () => onNextLevel(level + 1) : null} nextLabel={`Play ${LEVEL_NAMES[level] || ""}`} />
      )}
      {promo && <PromotionPicker color="w" onPick={(p) => { const mv = adapter.promote(promo, p); setPromo(null); const { nl, end } = commit(hist, mv, true); if (!end) aiTurn(nl); }} />}
    </>
  );
}

/* ───────────── Online ───────────── */
/** Polls a match. Faster while it's someone's turn, slower in the background. */
export function useMatch(code, listenerRef) {
  const [match, setMatch] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let stop = false, timer;
    const tick = async () => {
      try { const m = await matchApi(code); if (!stop) { listenerRef?.current?.(m); setMatch(m); setError(""); } }
      catch (e) { if (!stop) setError(e.message || "Can't reach the game."); }
      if (!stop) timer = setTimeout(tick, document.hidden ? 5000 : 1500);
    };
    tick();
    return () => { stop = true; clearTimeout(timer); };
  }, [code, listenerRef]);
  return [match, setMatch, error];
}

function shareText(game, code) {
  const link = `${window.location.origin}/play/${game}?join=${code}`;
  return { link, text: `Play ${game} with me on StadiSpace. Tap ${link} or enter code ${code}.` };
}

export function WaitingRoom({ adapter, match, onBack, onCancel }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(shareText(adapter.key, match.code).link); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* no clipboard */ }
  };
  return (
    <motion.div className="fixed inset-0 z-[90] flex flex-col items-center justify-center px-5 text-white text-center overflow-y-auto" style={{ background: adapter.bg }} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <div className="absolute left-3 top-3"><IconButton onClick={onBack} label="Back"><span className="font-black text-lg">&larr;</span></IconButton></div>
      <Kibo mood="think" size={110} />
      <h2 className="text-2xl sm:text-3xl font-black mt-4">Waiting for your friend</h2>
      <p className="mt-1 font-semibold opacity-75 max-w-sm">Send them this code. The game starts the moment they join.</p>
      <div className="flex gap-2 mt-6">
        {match.code.split("").map((ch, i) => (
          <motion.span key={i} initial={{ y: 30, opacity: 0, rotate: -12 }} animate={{ y: 0, opacity: 1, rotate: 0 }} transition={{ delay: 0.1 + i * 0.07, type: "spring", stiffness: 400, damping: 18 }}
            className="w-11 h-14 sm:w-14 sm:h-16 rounded-xl flex items-center justify-center text-2xl sm:text-3xl font-black" style={{ background: "#FFF8EC", color: INK, border: `3px solid ${INK}`, boxShadow: `0 5px 0 ${INK}` }}>
            {ch}
          </motion.span>
        ))}
      </div>
      <div className="flex flex-col sm:flex-row gap-2 mt-7 w-full max-w-sm">
        <a href={`https://wa.me/?text=${encodeURIComponent(shareText(adapter.key, match.code).text)}`} target="_blank" rel="noreferrer"
          className="flex-1 rounded-2xl py-3.5 font-black flex items-center justify-center gap-2" style={{ background: "#25D366", color: INK, border: `3px solid ${INK}`, boxShadow: `0 4px 0 ${INK}` }}>
          <MessageCircle className="w-5 h-5" /> Send on WhatsApp
        </a>
        <ActionButton onClick={copy}><Copy className="w-5 h-5" /> {copied ? "Link copied" : "Copy link"}</ActionButton>
      </div>
      <div className="flex gap-1.5 mt-8 items-center opacity-80 font-bold">
        Waiting
        {[0, 1, 2].map((i) => <motion.span key={i} className="w-1.5 h-1.5 rounded-full bg-white" animate={{ y: [0, -6, 0] }} transition={{ duration: 0.7, repeat: Infinity, delay: i * 0.15 }} />)}
      </div>
      <button onClick={onCancel} className="mt-6 font-bold underline opacity-60">Cancel this game</button>
    </motion.div>
  );
}

export function OnlineGame({ adapter, code, onBack, onOpen }) {
  const listenerRef = useRef(null);
  const [match, setMatch, error] = useMatch(code, listenerRef);
  if (!match) {
    return (
      <div className="fixed inset-0 z-[90] flex flex-col items-center justify-center text-white gap-3" style={{ background: adapter.bg }}>
        {error ? <><Kibo mood="oops" size={90} /><p className="font-bold">{error}</p><ActionButton onClick={onBack}>Back</ActionButton></> : <Loader2 className="w-8 h-8 animate-spin" />}
      </div>
    );
  }
  if (match.status === "waiting") {
    return <WaitingRoom adapter={adapter} match={match} onBack={onBack} onCancel={async () => { try { await matchApi(code, "resign/", {}); } catch { /* gone */ } onBack(); }} />;
  }
  return <LiveBoard key={match.code} adapter={adapter} match={match} setMatch={setMatch} listenerRef={listenerRef} onBack={onBack} onOpen={onOpen} />;
}

function LiveBoard({ adapter, match, setMatch, listenerRef, onBack, onOpen }) {
  const you = match.you;
  const state = adapter.fromServer(match);
  const cells = adapter.cells(state);
  const [pieces, fx, setBoard] = usePieces(cells, adapter.sideOf);
  const [coach, setCoach] = useState(() => ({ say: match.status === "over" ? "This game is finished." : match.turn === you ? "Your move." : `Waiting for ${opp(match)} to move.`, mood: "idle" }));
  const [sending, setSending] = useState(false);
  const seen = useRef(match.ply);
  const prevCells = useRef(cells);
  const [shownOver, setShownOver] = useState(false);
  const [promo, setPromo] = useState(null);
  const live = match.status === "active";
  const myTurn = live && !sending && match.turn === you;
  const moves = useMemo(() => (myTurn ? adapter.moves(state) : []), [adapter, state, myTurn]);
  const input = useMoveInput(moves);

  // The server has news: their move, or the board after a refused move.
  const onServer = (m) => {
    if (m.ply === seen.current) return;
    const s = adapter.fromServer(m), now = adapter.cells(s), before = prevCells.current;
    seen.current = m.ply;
    prevCells.current = now;
    const hops = m.last?.path && before ? playHops(before, m.last.from, m.last.path, setBoard) : 0;
    setTimeout(() => setBoard(now), hops);
    input.clear();
    const took = lost(before, now, you, adapter.sideOf);
    sfx(took.length ? "capture" : "move");
    if (m.status === "over") return;
    if (took.length) setCoach({ say: `${opp(m)} took your ${adapter.name(took[0])}.`, mood: "oops" });
    else if (adapter.check(s) != null) setCoach({ say: adapter.lines.inCheck, mood: "wow" });
    else setCoach({ say: "Your move.", mood: "idle" });
  };
  useEffect(() => { listenerRef.current = onServer; });

  const send = async (mv) => {
    const before = cells;
    const next = adapter.play(state, mv);
    const after = adapter.cells(next);
    // Show the move straight away; the server confirms it.
    seen.current = match.ply + 1;
    prevCells.current = after;
    setBoard(after); setSending(true);
    const took = lost(before, after, you === "w" ? "b" : "w", adapter.sideOf);
    sfx(took.length ? "capture" : "move");
    setCoach(took.length ? { say: `You took their ${adapter.name(took[0])}!`, mood: "wow" } : { say: `Waiting for ${opp(match)}...`, mood: "think" });
    try {
      const m = await matchApi(match.code, "move/", { move: mv.send, ply: match.ply });
      setMatch(m);
    } catch (e) {
      const m = e.data?.match;
      seen.current = -1;
      if (m) { onServer(m); setMatch(m); }
      setCoach({ say: e.message || "That move didn't go through.", mood: "oops" });
    } finally { setSending(false); }
  };

  const tap = (sq) => {
    if (!myTurn) return;
    handleTap(sq, { input, cells, moves, mine: you, adapter, on: {
      move: (mv) => (mv.promo ? setPromo(mv) : send(mv)),
      hop: (np) => { setBoard(moveAlong(cells, input.sel, np)); sfx("move"); setCoach({ say: "Keep jumping!", mood: "wow" }); },
      wrong: (say) => setCoach({ say, mood: "oops" }),
    } });
  };

  const resign = async () => {
    if (!live) return;
    try { setMatch(await matchApi(match.code, "resign/", {})); } catch { /* retry later */ }
  };
  const rematch = async () => {
    try { const m = await matchApi(match.code, "rematch/", {}); onOpen(m.code); } catch { /* offline */ }
  };

  const lastMv = match.last ? adapter.lastMove(match.last) : null;
  const check = adapter.check(state);
  const lifted = input.at == null ? null : pieces.find((p) => p.sq === input.at)?.id;
  const them = you === "w" ? "b" : "w";
  const outcome = match.status === "over" ? (match.result === "draw" ? "draw" : match.result === you ? "win" : "loss") : null;
  return (
    <>
      <GameShell bg={adapter.bg} title={`vs ${opp(match)}`} sub={`${adapter.title}${match.rules ? ` · ${adapter.rulesName(match.rules)}` : ""} · code ${match.code}`} onBack={onBack}
        actions={<IconButton onClick={resign} label="Resign" disabled={!live}><Flag className="w-5 h-5" /></IconButton>}
        top={<PlayerBar name={opp(match)} color={them} active={live && match.turn === them} thinking={live && match.turn === them} right={adapter.score?.(cells, them)} />}
        bottom={<PlayerBar name="You" color={you} active={live && match.turn === you} right={adapter.score?.(cells, you)} />}
        board={<Board pieces={pieces} render={adapter.render} fx={fx} lifted={lifted} colors={adapter.colors} coords={adapter.coords} onTap={tap} flipped={you === "b"}
          marks={marksFor({ input, last: lastMv, check, cells, must: mustCapture(adapter, moves, input) })} />}
        coach={<Coach say={coach.say} mood={coach.mood} size={64} />}
        controls={match.status === "over" ? <ActionButton primary onClick={rematch}><RotateCcw className="w-5 h-5" /> Rematch</ActionButton> : null} />
      {outcome && !shownOver && (
        <ResultModal kind={outcome} title={outcome === "win" ? "You win!" : outcome === "loss" ? `${opp(match)} wins` : "It's a draw"} sub={match.reason === "resigned" ? (outcome === "win" ? `${opp(match)} resigned` : "You resigned") : reasonText(match.reason)}
          xp={match.xp} onAgain={rematch} againLabel="Rematch" onMenu={() => setShownOver(true)} />
      )}
      {promo && <PromotionPicker color={you} onPick={(p) => { const mv = adapter.promote(promo, p); setPromo(null); send(mv); }} />}
    </>
  );
}

const opp = (m) => (m.you === "w" ? m.black : m.white) || "your friend";
const reasonText = (r) => (r ? r[0].toUpperCase() + r.slice(1) : "");

/** Menu card: start a game, join with a code, and your recent games. */
export function OnlineSection({ game, rules, onOpen }) {
  const [list, setList] = useState(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let stop = false;
    boardApi(game, "matches/").then((d) => { if (!stop) setList(d); }).catch(() => { if (!stop) setList({ matches: [], waiting: [] }); });
    return () => { stop = true; };
  }, [game]);

  const create = async () => {
    setBusy("create"); setError("");
    try { const m = await boardApi(game, "matches/", { rules: rules || "street" }); onOpen(m.code); } catch (e) { setError(e.message); } finally { setBusy(""); }
  };
  const join = async (e) => {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (c.length < 6) { setError("Game codes have 6 letters and numbers."); return; }
    setBusy("join"); setError("");
    try { await matchApi(c, "join/", {}); onOpen(c); } catch (err) { setError(err.message); } finally { setBusy(""); }
  };
  const games = list?.matches || [];
  return (
    <Section title="Play a friend online" note="Each player on their own phone or laptop">
      <div className="rounded-[24px] p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-4" style={{ background: "rgba(255,255,255,0.07)", border: "2px solid rgba(255,255,255,0.12)" }}>
        <div className="flex flex-col gap-2 min-w-0">
          <p className="font-black flex items-center gap-2"><Users className="w-5 h-5" /> Start a game</p>
          <p className="text-sm font-semibold opacity-70">You get a code to send. Your friend joins from their own device.</p>
          <ActionButton primary onClick={create} disabled={!!busy}>{busy === "create" ? <Loader2 className="w-5 h-5 animate-spin" /> : <Plus className="w-5 h-5" />} Create a game</ActionButton>
        </div>
        <form onSubmit={join} className="flex flex-col gap-2 min-w-0">
          <p className="font-black">Got a code?</p>
          <p className="text-sm font-semibold opacity-70">Type the 6-letter code your friend sent you.</p>
          <div className="flex gap-2">
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))} placeholder="ABC123" aria-label="Game code"
              className="w-0 flex-1 min-w-0 rounded-2xl px-4 py-3 font-black tracking-[0.3em] text-lg uppercase outline-none" style={{ background: "#FFF8EC", color: INK, border: `3px solid ${INK}` }} />
            <motion.button whileTap={{ scale: 0.95, y: 3 }} disabled={!!busy} className="rounded-2xl px-5 font-black" style={{ background: "#FFC23D", color: INK, border: `3px solid ${INK}`, boxShadow: `0 4px 0 ${INK}` }}>
              {busy === "join" ? <Loader2 className="w-5 h-5 animate-spin" /> : "Join"}
            </motion.button>
          </div>
        </form>
        <AnimatePresence>{error && <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="sm:col-span-2 font-bold text-[#FFB4A8]">{error}</motion.p>}</AnimatePresence>
        {(games.length > 0 || list?.waiting?.length > 0) && (
          <div className="sm:col-span-2 flex flex-col gap-2">
            <p className="text-xs font-black opacity-60 tracking-wider uppercase">Your games</p>
            {list.waiting.map((m) => (
              <button key={m.code} onClick={() => onOpen(m.code)} className="flex items-center gap-3 rounded-2xl px-3 py-2.5 text-left" style={{ background: "rgba(255,255,255,0.06)" }}>
                <span className="font-black tracking-widest">{m.code}</span><span className="text-sm font-bold opacity-70">Waiting for a friend to join</span>
              </button>
            ))}
            {games.map((m) => {
              const yourTurn = m.status === "active" && m.turn === m.you;
              const label = m.status === "over" ? (m.result === "draw" ? "Draw" : m.result === m.you ? "You won" : "You lost") : yourTurn ? "Your move" : "Their move";
              return (
                <button key={m.code} onClick={() => onOpen(m.code)} className="flex items-center gap-3 rounded-2xl px-3 py-2.5 text-left" style={{ background: "rgba(255,255,255,0.06)" }}>
                  <span className="font-black truncate">vs {opp(m)}</span>
                  <span className="ml-auto text-xs font-black rounded-full px-2.5 py-1" style={yourTurn ? { background: "#FFC23D", color: INK } : { background: "rgba(255,255,255,0.12)" }}>{label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </Section>
  );
}

/* ───────────── Lessons ───────────── */
/**
 * A lesson the way a good teacher runs it: Kibo explains and demonstrates
 * (replay any time with "Watch again"), then a ladder of exercises that start
 * easy and get harder. Stars come from how few mistakes you make overall.
 * L comes from chessLesson() / draughtsLesson(): { intro, demo, demoStart, demoCells, steps }.
 */
const LIVES = 3;

export function LessonPlayer({ adapter, L, title, index, total, onDone, onBack, onNext, isLast, onMistake }) {
  const steps = L.steps;
  const [si, setSi] = useState(0);
  // Every exercise has a move target: the lesson's own challenge number, or
  // the fewest moves it takes (one spare on longer ones).
  const limits = useMemo(() => steps.map((x) => {
    if (x.max) return x.max;
    const d = shortest(x, 12, 60000);
    return d == null ? null : d <= 1 ? 1 : d + 1;
  }), [steps]);
  const MAX = limits[si];
  const taskOf = (k) => {
    const x = steps[k], m = limits[k];
    return m && !x.max && m > 1 ? `${x.task} Do it in ${m} moves or fewer.` : x.task;
  };
  const [lives, setLives] = useState(LIVES);
  const [failed, setFailed] = useState(false);
  const [usedHint, setUsedHint] = useState(false);
  const S = steps[si];
  const [st, setSt] = useState(steps[0].start);
  const [pieces, fx, setBoard] = usePieces(L.demoStart ? L.demoCells(L.demoStart) : steps[0].cells(steps[0].start), adapter.sideOf);
  const [demoRun, setDemoRun] = useState(L.demo.length ? 1 : 0);
  const [demoing, setDemoing] = useState(L.demo.length > 0);
  const [phase, setPhase] = useState("intro");
  const [n, setN] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [last, setLast] = useState(null);
  const [hint, setHint] = useState(false);
  const [coach, setCoach] = useState({ say: L.intro, mood: "happy" });
  const [won, setWon] = useState(null);
  const [xp, setXp] = useState(0);
  const [busy, setBusy] = useState(false);          // between steps, or resetting after a slip

  // What the board should show once a demonstration ends.
  const restoreRef = useRef(null);
  useEffect(() => { restoreRef.current = () => (phase === "intro" ? (L.demoStart ? L.demoCells(L.demoStart) : S.cells(S.start)) : S.cells(st)); });

  // Kibo demonstrates slowly, one move at a time, then puts the board back.
  useEffect(() => {
    if (!demoRun || !L.demo.length) return undefined;
    let s = L.demoStart;
    const first = demoRun === 1 ? 2600 : 1000, gap = 2100;
    const timers = L.demo.map((mv, k) => setTimeout(() => { s = L.play ? L.play(s, mv) : steps[0].play(s, mv); setBoard(L.demoCells(s)); setLast(mv); sfx("move"); }, first + k * gap));
    timers.push(setTimeout(() => { setBoard(restoreRef.current()); setLast(null); setDemoing(false); }, first + L.demo.length * gap + 1200));
    return () => timers.forEach(clearTimeout);
  }, [demoRun, L, steps, setBoard]);

  const finished = phase === "play" && S.done(st);
  const active = phase === "play" && !finished && !demoing && !busy && !won && !failed;
  const moves = active ? S.moves(st) : [];
  const input = useMoveInput(moves, active ? S.autoSelect(st) : null);
  const cells = S.cells(st);

  const begin = () => {
    setPhase("play"); setBoard(S.cells(st)); setLast(null);
    setCoach({ say: taskOf(si), mood: "idle" }); sfx("pop");
  };
  const replay = () => {
    input.clear(); setHint(false); setLast(null);
    setBoard(L.demoStart ? L.demoCells(L.demoStart) : S.cells(S.start));
    setDemoing(true); setDemoRun((r) => r + 1);
    setCoach({ say: "Watch again. Follow the piece.", mood: "happy" });
  };
  const resetStep = (say) => {
    setSt(S.start); setBoard(S.cells(S.start)); setN(0); setLast(null); setHint(false); input.clear();
    setCoach({ say: say || taskOf(si), mood: "idle" });
  };
  const restartLesson = () => {
    const f0 = steps[0];
    setFailed(false); setWon(null); setLives(LIVES); setUsedHint(false); setMistakes(0);
    setSi(0); setSt(f0.start); setBoard(f0.cells(f0.start)); setN(0); setLast(null); setHint(false); setBusy(false); input.clear();
    setCoach({ say: taskOf(0), mood: "idle" });
  };
  // A real mistake costs a heart: 3 per lesson. Free accounts also spend one
  // of their daily hearts; with none left the paywall opens.
  const loseLife = () => {
    const left = lives - 1;
    setLives(left);
    onMistake?.();
    if (left <= 0) { setTimeout(() => { sfx("wrong"); setFailed(true); }, 1400); return true; }
    return false;
  };

  const stepDone = () => {
    if (si === steps.length - 1) {
      const stars = Math.max(1, Math.min(lives, usedHint ? 2 : 3));
      setCoach({ say: "You did it!", mood: "cheer" });
      setTimeout(() => sfx("win"), 400);
      setTimeout(() => setWon({ stars }), 1300);
      onDone().then((r) => setXp(r?.xp || 0)).catch(() => {});
      return;
    }
    setBusy(true);
    setCoach({ say: `${pick(["Nice!", "Great move!", "Perfect!", "You got it!"], si)} The next one is a little harder.`, mood: "cheer" });
    setTimeout(() => sfx("star"), 300);
    setTimeout(() => {
      const nx = steps[si + 1];
      setSi(si + 1); setSt(nx.start); setBoard(nx.cells(nx.start)); setN(0); setLast(null); setHint(false); setBusy(false);
      setCoach({ say: taskOf(si + 1), mood: "idle" });
    }, 2200);
  };

  const playMove = (mv) => {
    const next = S.play(st, mv), count = n + 1;
    setSt(next); setBoard(S.cells(next)); setN(count); setLast(mv); setHint(false);
    sfx(mv.cap ? "capture" : "move");
    if (S.done(next)) { stepDone(); return; }
    const slip = S.fail(next) || (MAX && count >= MAX ? `Out of moves! You get ${MAX}.` : null);
    if (slip) {
      setMistakes((m) => m + 1); setBusy(true);
      const out = loseLife();
      setCoach({ say: out ? `${slip} No hearts left.` : `${slip} You lost a heart. Try again.`, mood: "oops" });
      setTimeout(() => sfx("wrong"), 500);
      if (!out) setTimeout(() => { resetStep(); setBusy(false); }, 2200);
      return;
    }
    const line = S.progress(next, st);
    setCoach(line ? { say: line, mood: "happy" } : { say: taskOf(si), mood: "idle" });
  };

  const tap = (sq) => {
    if (phase !== "play") { if (!demoing) begin(); return; }
    if (!active) return;
    handleTap(sq, { input, cells, moves, mine: "w", adapter, on: {
      move: playMove,
      hop: (np) => { setBoard(moveAlong(cells, input.sel, np)); sfx("move"); setCoach({ say: "Keep jumping!", mood: "wow" }); },
      wrong: (say) => setCoach({ say, mood: "oops" }),
      miss: (sq) => { sfx("wrong"); setMistakes((m) => m + 1); setCoach({ say: S.why?.(st, sq) || S.wrong, mood: "oops" }); },
    } });
  };

  const intro = phase === "intro";
  const marks = (sq) => {
    if (intro && !L.demo.length) {
      const k = S.moves(S.start).findIndex((m) => m.to === sq);
      if (k >= 0) return { mark: "hint", delay: 0.8 + k * 0.1 };
    }
    if (intro || demoing) return last && (last.from === sq || last.to === sq) ? { mark: "last" } : null;
    return marksFor({ input, last, cells, hint: hint ? S.hint : null, danger: typeof S.danger === "function" ? S.danger(st) : S.danger, target: S.target, must: mustCapture(adapter, moves, input) })(sq);
  };

  const lifted = input.at == null ? null : pieces.find((p) => p.sq === input.at)?.id;
  const hasDemo = L.demo.length > 0;
  return (
    <>
      <GameShell bg={adapter.bg} title={title} sub={`Lesson ${index + 1} of ${total}${intro ? "" : ` · exercise ${si + 1} of ${steps.length}`}`} onBack={onBack}
        top={(
          <div className="flex items-center gap-1.5 w-full">
            {steps.map((_, k) => (
              <div key={k} className="flex-1 h-3.5 rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.12)" }}>
                <motion.div className="h-full rounded-full" style={{ background: "#FFC23D" }} initial={false}
                  animate={{ width: k < si || (k === si && finished) ? "100%" : k === si && !intro ? "35%" : "0%" }} transition={{ duration: 0.8, ease: [0.4, 0, 0.2, 1] }} />
              </div>
            ))}
            {MAX && !intro && <span className="text-sm font-black opacity-80 ml-2 whitespace-nowrap">{n}/{MAX} moves</span>}
            <span className="flex items-center gap-0.5 ml-2" aria-label={`${lives} hearts left`}>
              {Array.from({ length: LIVES }, (_, k) => (
                <motion.span key={k} animate={k === lives ? { scale: [1, 1.5, 0.8], opacity: [1, 1, 0.35] } : {}} transition={{ duration: 0.5 }}>
                  <Heart className="w-5 h-5" fill={k < lives ? "#FF5A6E" : "transparent"} color={k < lives ? "#FF5A6E" : "rgba(255,255,255,0.35)"} />
                </motion.span>
              ))}
            </span>
          </div>
        )}
        board={<Board pieces={pieces} render={adapter.render} fx={fx} lifted={lifted} colors={adapter.colors} coords={adapter.coords} onTap={tap} marks={marks} slow={demoing} />}
        coach={<Coach say={coach.say} mood={coach.mood} size={70} />}
        controls={intro ? (
          <>
            {hasDemo && <ActionButton onClick={replay} disabled={demoing}><Eye className="w-5 h-5" /> Watch again</ActionButton>}
            <ActionButton primary onClick={begin} disabled={demoing}>{demoing ? "Watch Kibo..." : "Let me try"}</ActionButton>
          </>
        ) : (
          <>
            {hasDemo && <ActionButton onClick={replay} disabled={demoing || busy}><Eye className="w-5 h-5" /> Watch</ActionButton>}
            <ActionButton onClick={() => resetStep()} disabled={demoing || busy}><RotateCcw className="w-5 h-5" /> Restart</ActionButton>
            {S.hint && <ActionButton onClick={() => { setHint(true); setUsedHint(true); setCoach({ say: "Try the glowing piece and the glowing square. (With a hint, the best you can get is 2 stars.)", mood: "wow" }); }} disabled={hint || busy}>Show me</ActionButton>}
          </>
        )} />
      {won && (
        <ResultModal kind="win" title="Lesson complete!" stars={won.stars} xp={xp}
          sub={lives === LIVES && !usedHint ? "Perfect! Not a single heart lost." : `${LIVES - lives} ${LIVES - lives === 1 ? "heart" : "hearts"} lost. Keep all 3 for 3 stars.`}
          onNext={onNext} nextLabel={isLast ? "Play the computer" : "Next lesson"}
          onAgain={restartLesson}
          againLabel="Try again" onMenu={onBack} />
      )}
      {failed && (
        <ResultModal kind="loss" title="Lesson failed"
          sub="You ran out of hearts. Start the lesson again from the first exercise. You've got this."
          say="Watch the moves again if you need to, then take your time."
          onAgain={restartLesson} againLabel="Start again" onMenu={onBack} />
      )}
    </>
  );
}
