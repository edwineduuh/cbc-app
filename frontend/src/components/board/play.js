"use client";
/* The playing screens shared by every StadiPlay board game. A game supplies an
   adapter (see chess.js / draughts.js): how to read its board, list legal
   moves, play a move, spot the end and pick the computer's move.
     VsComputer  - you against Kibo's engine, four levels
     OnlineGame  - you against a friend on their own device (polls the server)
     OnlineSection, WaitingRoom - creating, sharing and joining online games */
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Copy, Flag, Loader2, MessageCircle, Plus, RotateCcw, Undo2, Users } from "lucide-react";
import { Coach, Kibo } from "./Coach";
import { INK } from "./pieces";
import { sfx } from "./sound";
import { usePieces } from "./track";
import { ActionButton, Board, GameShell, IconButton, LEVEL_NAMES, PlayerBar, ResultModal, Section, boardApi, matchApi } from "./ui";

const pick = (list, n) => list[n % list.length];

/** Pieces of `side` that disappeared between two boards. */
function lost(before, after, side, sideOf) {
  const count = (cells) => cells.reduce((m, c) => { if (c && sideOf(c) === side) m[c] = (m[c] || 0) + 1; return m; }, {});
  const a = count(before), b = count(after);
  return Object.keys(a).filter((k) => (b[k] || 0) < a[k]);
}

/** Taps -> selection and legal targets, shared by both modes. */
function useSelection(adapter, state, canMove, you) {
  const [sel, setSel] = useState(null);
  const moves = useMemo(() => (canMove ? adapter.moves(state) : []), [adapter, state, canMove]);
  const targets = sel == null ? [] : moves.filter((m) => m.from === sel);
  return { sel, setSel, moves, targets, ownAt: (cells, sq) => cells[sq] && adapter.sideOf(cells[sq]) === you };
}

function boardMarks({ sel, targets, last, check, cells }) {
  return (sq) => {
    if (sq === sel) return { mark: "sel" };
    const t = targets.findIndex((m) => m.to === sq);
    if (t >= 0) return { mark: cells[sq] || targets[t].cap ? "capture" : "move", delay: t * 0.025 };
    if (sq === check) return { mark: "check" };
    if (last && (last.from === sq || last.to === sq)) return { mark: "last" };
    return null;
  };
}

/* ───────────── vs the computer ───────────── */
export function VsComputer({ adapter, level, rules, onBack, onResult, onNextLevel }) {
  const [hist, setHist] = useState(() => [adapter.start(rules)]);
  const state = hist[hist.length - 1];
  const cells = adapter.cells(state);
  const [pieces, fx, setBoard] = usePieces(cells, adapter.sideOf);
  const [last, setLast] = useState(null);
  const [thinking, setThinking] = useState(false);
  const [over, setOver] = useState(null);
  const [coach, setCoach] = useState({ say: adapter.lines.start, mood: "happy" });
  const [moveNo, setMoveNo] = useState(0);
  const turn = adapter.turn(state);
  const { sel, setSel, moves, targets, ownAt } = useSelection(adapter, state, !over && !thinking && turn === "w", "w");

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
    setHist(nl); setBoard(after); setLast({ from: mv.from, to: mv.to }); setSel(null);
    const took = lost(before, after, byYou ? "b" : "w", adapter.sideOf);
    const end = adapter.over(nl, rules);
    const chk = adapter.check(next);
    sfx(took.length ? "capture" : "move");
    if (chk != null && !end) setTimeout(() => sfx("check"), 120);
    if (end) { finish(end, nl); return { nl, end }; }
    const n = moveNo + 1;
    setMoveNo(n);
    if (took.length) setCoach(byYou ? { say: `You took my ${adapter.name(took[0])}!`, mood: "wow" } : { say: `I took your ${adapter.name(took[0])}. ${pick(adapter.lines.afterLoss, n)}`, mood: "happy" });
    else if (chk != null) setCoach(byYou ? { say: "Check! My king is in danger.", mood: "oops" } : { say: adapter.lines.inCheck, mood: "wow" });
    else if (byYou && n === 1) setCoach({ say: "Good start. My turn now...", mood: "happy" });
    else if (byYou && n % 3 === 0) setCoach({ say: pick(adapter.lines.tips, n / 3), mood: "idle" });
    return { nl, end };
  };

  const aiTurn = (list) => {
    setThinking(true);
    if (level >= 3) setCoach((c) => ({ say: c.mood === "wow" || c.mood === "oops" ? c.say : "Hmm, let me think...", mood: "think" }));
    setTimeout(() => {
      const mv = adapter.ai(list[list.length - 1], level, rules);
      setThinking(false);
      if (mv) commit(list, mv, false);
    }, 350);
  };

  const tap = (sq) => {
    if (over || thinking || turn !== "w") return;
    const options = targets.filter((m) => m.to === sq);
    if (options.length) {
      const mv = options.reduce((a, b) => ((b.caps?.length || 0) > (a.caps?.length || 0) ? b : a));
      const { nl, end } = commit(hist, mv, true);
      if (!end) aiTurn(nl);
      return;
    }
    if (ownAt(cells, sq)) {
      const mine = moves.filter((m) => m.from === sq);
      if (!mine.length) { sfx("wrong"); setCoach({ say: adapter.lines.stuck(moves), mood: "oops" }); setSel(null); return; }
      sfx("select"); setSel(sq === sel ? null : sq);
      return;
    }
    setSel(null);
  };

  const undo = () => {
    const nl = hist.slice(0, Math.max(1, hist.length - 2));
    setHist(nl); setBoard(adapter.cells(nl[nl.length - 1])); setSel(null); setLast(null);
    setCoach({ say: "Taking it back. Try something else.", mood: "idle" });
  };
  const restart = () => {
    const s = adapter.start(rules);
    setHist([s]); setBoard(adapter.cells(s)); setSel(null); setLast(null); setOver(null); setMoveNo(0);
    setCoach({ say: adapter.lines.start, mood: "happy" });
  };
  const resign = () => { if (!over) finish({ result: "b", reason: "You resigned" }, hist); };

  const check = adapter.check(state);
  const lifted = sel == null ? null : pieces.find((p) => p.sq === sel)?.id;
  const kind = over?.kind;
  return (
    <>
      <GameShell bg={adapter.bg} title={`vs ${LEVEL_NAMES[level - 1]}`} sub={`${adapter.title}${rules ? ` · ${adapter.rulesName(rules)}` : ""}`} onBack={onBack}
        actions={<IconButton onClick={resign} label="Resign" disabled={!!over}><Flag className="w-5 h-5" /></IconButton>}
        top={<PlayerBar name={`Kibo · ${LEVEL_NAMES[level - 1]}`} color="b" active={turn === "b" && !over} thinking={thinking} right={adapter.score?.(cells, "b")} />}
        bottom={<PlayerBar name="You" color="w" active={turn === "w" && !over} right={adapter.score?.(cells, "w")} />}
        board={<Board pieces={pieces} render={adapter.render} fx={fx} lifted={lifted} colors={adapter.colors} coords={adapter.coords} onTap={tap}
          marks={boardMarks({ sel, targets, last, check, cells })} />}
        coach={<Coach say={coach.say} mood={coach.mood} size={64} />}
        controls={<>
          {level <= 2 && <ActionButton onClick={undo} disabled={hist.length < 3 || thinking || !!over}><Undo2 className="w-5 h-5" /> Undo</ActionButton>}
          <ActionButton onClick={restart} disabled={thinking}><RotateCcw className="w-5 h-5" /> New game</ActionButton>
        </>} />
      {over && (
        <ResultModal kind={kind} title={kind === "win" ? "You win!" : kind === "loss" ? "Kibo wins" : "It's a draw"} sub={over.reason}
          say={kind === "loss" ? adapter.lines.lossTip : kind === "win" && level < 4 ? `${LEVEL_NAMES[level]} is waiting for you.` : null}
          xp={over.xp} unlocked={over.unlocked} onAgain={restart} onMenu={onBack}
          onNext={over.unlocked && level < 4 ? () => onNextLevel(level + 1) : null} nextLabel={`Play ${LEVEL_NAMES[level] || ""}`} />
      )}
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
  const live = match.status === "active";
  const { sel, setSel, moves, targets, ownAt } = useSelection(adapter, state, live && !sending && match.turn === you, you);

  // The server has news: their move, or the board after a refused move.
  const onServer = (m) => {
    if (m.ply === seen.current) return;
    const s = adapter.fromServer(m), now = adapter.cells(s), before = prevCells.current;
    seen.current = m.ply;
    prevCells.current = now;
    setBoard(now);
    setSel(null);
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
    setBoard(after); setSel(null); setSending(true);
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
    if (!live || sending || match.turn !== you) return;
    const options = targets.filter((m) => m.to === sq);
    if (options.length) { send(options.reduce((a, b) => ((b.caps?.length || 0) > (a.caps?.length || 0) ? b : a))); return; }
    if (ownAt(cells, sq)) {
      if (!moves.some((m) => m.from === sq)) { sfx("wrong"); setCoach({ say: adapter.lines.stuck(moves), mood: "oops" }); return; }
      sfx("select"); setSel(sq === sel ? null : sq); return;
    }
    setSel(null);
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
  const lifted = sel == null ? null : pieces.find((p) => p.sq === sel)?.id;
  const them = you === "w" ? "b" : "w";
  const outcome = match.status === "over" ? (match.result === "draw" ? "draw" : match.result === you ? "win" : "loss") : null;
  const xp = match.xp;
  return (
    <>
      <GameShell bg={adapter.bg} title={`vs ${opp(match)}`} sub={`${adapter.title} · online · code ${match.code}`} onBack={onBack}
        actions={<IconButton onClick={resign} label="Resign" disabled={!live}><Flag className="w-5 h-5" /></IconButton>}
        top={<PlayerBar name={opp(match)} color={them} active={live && match.turn === them} thinking={live && match.turn === them} right={adapter.score?.(cells, them)} />}
        bottom={<PlayerBar name="You" color={you} active={live && match.turn === you} right={adapter.score?.(cells, you)} />}
        board={<Board pieces={pieces} render={adapter.render} fx={fx} lifted={lifted} colors={adapter.colors} coords={adapter.coords} onTap={tap} flipped={you === "b"}
          marks={boardMarks({ sel, targets, last: lastMv, check, cells })} />}
        coach={<Coach say={coach.say} mood={coach.mood} size={64} />}
        controls={match.status === "over" ? <ActionButton primary onClick={rematch}><RotateCcw className="w-5 h-5" /> Rematch</ActionButton> : null} />
      {outcome && !shownOver && (
        <ResultModal kind={outcome} title={outcome === "win" ? "You win!" : outcome === "loss" ? `${opp(match)} wins` : "It's a draw"} sub={match.reason === "resigned" ? (outcome === "win" ? `${opp(match)} resigned` : "You resigned") : reasonText(match.reason)}
          xp={xp} onAgain={rematch} againLabel="Rematch" onMenu={() => setShownOver(true)} />
      )}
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
 * A lesson in the style of a good teacher: Kibo explains, the legal squares
 * light up, Kibo demonstrates, then you try - with a reaction to every tap.
 * L is a lesson runtime from chessLesson() / draughtsLesson().
 */
export function LessonPlayer({ adapter, L, title, index, total, onDone, onBack, onNext, isLast }) {
  const [st, setSt] = useState(L.start);
  const [pieces, fx, setBoard] = usePieces(L.cells(L.start), adapter.sideOf);
  const [ready, setReady] = useState(!L.demo.length);
  const [phase, setPhase] = useState("intro");
  const [n, setN] = useState(0);
  const [pick, setPick] = useState(null);
  const [last, setLast] = useState(null);
  const [hint, setHint] = useState(false);
  const [coach, setCoach] = useState({ say: L.intro, mood: "happy" });
  const [won, setWon] = useState(null);
  const [xp, setXp] = useState(0);
  const [locked, setLocked] = useState(false);

  // Kibo demonstrates, then puts the board back.
  useEffect(() => {
    if (!L.demo.length) return undefined;
    let s = L.start;
    const timers = L.demo.map((mv, k) => setTimeout(() => { s = L.play(s, mv); setBoard(L.cells(s)); setLast(mv); sfx("move"); }, 1500 + k * 800));
    timers.push(setTimeout(() => { setBoard(L.cells(L.start)); setLast(null); setReady(true); }, 1500 + L.demo.length * 800 + 600));
    return () => timers.forEach(clearTimeout);
  }, [L, setBoard]);

  const finished = L.done(st);
  const sel = phase === "play" && !finished ? (L.autoSelect(st) ?? pick) : null;
  const moves = phase === "play" && !finished ? L.moves(st) : [];
  const targets = sel == null ? [] : moves.filter((m) => m.from === sel);
  const cells = L.cells(st);
  const progress = L.count(st);

  const begin = () => { setPhase("play"); setCoach({ say: L.task, mood: "idle" }); sfx("pop"); };
  const reset = () => { setSt(L.start); setBoard(L.cells(L.start)); setN(0); setPick(null); setLast(null); setHint(false); setWon(null); setXp(0); setLocked(false); setCoach({ say: L.task, mood: "idle" }); };

  const tap = async (sq) => {
    if (phase !== "play") { if (ready) begin(); return; }
    if (won || locked) return;
    const options = targets.filter((m) => m.to === sq);
    if (options.length) {
      const mv = options.reduce((a, b) => ((b.caps?.length || 0) > (a.caps?.length || 0) ? b : a));
      const next = L.play(st, mv), moves = n + 1;
      setSt(next); setBoard(L.cells(next)); setN(moves); setPick(null); setLast(mv); setHint(false);
      sfx(mv.cap ? "capture" : "move");
      if (L.done(next)) {
        const stars = moves <= L.par ? 3 : moves <= L.par + 2 ? 2 : 1;
        setCoach({ say: "You did it!", mood: "cheer" });
        setTimeout(() => sfx("win"), 250);
        setTimeout(() => setWon({ stars }), 700);
        try { const r = await onDone(); setXp(r?.xp || 0); } catch { /* offline */ }
        return;
      }
      const failed = L.fail(next);
      if (failed) {
        setLocked(true);
        setCoach({ say: failed, mood: "oops" });
        setTimeout(() => sfx("wrong"), 200);
        setTimeout(() => { setSt(L.start); setBoard(L.cells(L.start)); setLast(null); setLocked(false); }, 1500);
        return;
      }
      const line = L.progress(next, st);
      setCoach(line ? { say: line, mood: "happy" } : { say: L.task, mood: "idle" });
      return;
    }
    const own = cells[sq] && adapter.sideOf(cells[sq]) === "w";
    if (own && moves.some((m) => m.from === sq)) { sfx("select"); setPick(sq === pick ? null : sq); return; }
    sfx("wrong");
    setCoach({ say: L.wrong, mood: "oops" });
  };

  const marks = (sq) => {
    if (phase === "intro" && !L.demo.length) {
      const k = L.moves(L.start).findIndex((m) => m.to === sq);
      if (k >= 0) return { mark: "hint", delay: 0.6 + k * 0.06 };
    }
    if (hint && L.hint && (sq === L.hint.from || sq === L.hint.to)) return { mark: "hint" };
    if (sq === sel) return { mark: "sel" };
    const t = targets.findIndex((m) => m.to === sq);
    if (t >= 0) return { mark: cells[sq] || targets[t].cap ? "capture" : "move", delay: t * 0.03 };
    if (L.target === sq && !cells[sq]) return { mark: "target" };
    if (last && (last.from === sq || last.to === sq)) return { mark: "last" };
    return null;
  };

  const lifted = sel == null ? null : pieces.find((p) => p.sq === sel)?.id;
  return (
    <>
      <GameShell bg={adapter.bg} title={title} sub={`Lesson ${index + 1} of ${total}`} onBack={onBack}
        top={(
          <div className="flex items-center gap-3 w-full">
            <div className="flex-1 h-3.5 rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.12)" }}>
              <motion.div className="h-full rounded-full" style={{ background: "#FFC23D" }} animate={{ width: `${(progress.done / progress.total) * 100}%` }} transition={{ type: "spring", stiffness: 160, damping: 20 }} />
            </div>
            <span className="text-sm font-black opacity-80">{n} {n === 1 ? "move" : "moves"} · 3 stars in {L.par}</span>
          </div>
        )}
        board={<Board pieces={pieces} render={adapter.render} fx={fx} lifted={lifted} colors={adapter.colors} coords={adapter.coords} onTap={tap} marks={marks} />}
        coach={<Coach say={coach.say} mood={coach.mood} size={70} />}
        controls={phase === "intro" ? (
          <ActionButton primary onClick={begin} disabled={!ready}>{ready ? "Let me try" : "Watch Kibo..."}</ActionButton>
        ) : (
          <>
            <ActionButton onClick={reset}><RotateCcw className="w-5 h-5" /> Restart</ActionButton>
            {L.hint && <ActionButton onClick={() => { setHint(true); setCoach({ say: "Try the glowing piece, and the glowing square.", mood: "wow" }); }}>Show me</ActionButton>}
          </>
        )} />
      {won && (
        <ResultModal kind="win" title="Lesson complete!" stars={won.stars} xp={xp}
          sub={won.stars === 3 ? "Perfect!" : `Do it in ${L.par} ${L.par === 1 ? "move" : "moves"} for 3 stars.`}
          onNext={onNext} nextLabel={isLast ? "Play the computer" : "Next lesson"} onAgain={reset} againLabel="Try again" onMenu={onBack} />
      )}
    </>
  );
}
