/* Chess helpers: a computer opponent (alpha-beta search on chess.js) and the
   tutorial lessons. Rules come from chess.js; you play white. */
import { Chess } from "chess.js";
import { PieceArt } from "./pieces";

const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
// Piece-square tables from white's point of view, a8 first (simplified evaluation function).
const PST = {
  p: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  n: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  b: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  r: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  q: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
  k: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
};

function evaluate(game) {
  // Positive = good for black (the computer).
  let v = 0;
  const rows = game.board();
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const sq = rows[r][c];
    if (!sq) continue;
    const idx = sq.color === "w" ? r * 8 + c : (7 - r) * 8 + c;
    const s = VAL[sq.type] + PST[sq.type][idx];
    v += sq.color === "b" ? s : -s;
  }
  return v;
}

const order = (moves) => moves.sort((a, b) => (b.captured ? VAL[b.captured] * 10 - VAL[b.piece] : 0) - (a.captured ? VAL[a.captured] * 10 - VAL[a.piece] : 0));

let deadline = Infinity;
const TIMEOUT = new Error("time");

function search(game, depth, alpha, beta, black) {
  if (Date.now() > deadline) throw TIMEOUT;
  if (game.isCheckmate()) return black ? -100000 - depth : 100000 + depth;
  if (game.isDraw() || game.isStalemate()) return 0;
  if (depth === 0) return evaluate(game);
  const moves = order(game.moves({ verbose: true }));
  let best = black ? -Infinity : Infinity;
  for (const m of moves) {
    game.move(m);
    const v = search(game, depth - 1, alpha, beta, !black);
    game.undo();
    if (black) { best = Math.max(best, v); alpha = Math.max(alpha, v); } else { best = Math.min(best, v); beta = Math.min(beta, v); }
    if (alpha >= beta) break;
  }
  return best;
}

/** The computer's move for the current position (black to move). */
export function computerMove(fen, level) {
  const game = new Chess(fen);
  const moves = game.moves({ verbose: true });
  if (!moves.length) return null;
  if (level === 1) {
    const caps = moves.filter((m) => m.captured);
    if (caps.length && Math.random() < 0.6) return caps[Math.floor(Math.random() * caps.length)];
    return moves[Math.floor(Math.random() * moves.length)];
  }
  // Level 4 thinks deeper while it has time (about 2 seconds), keeping the best finished answer.
  const plan = { 2: [1], 3: [2], 4: [2, 3] }[level] || [2];
  const shuffled = order(moves.sort(() => Math.random() - 0.5));
  let answer = shuffled[0];
  for (const depth of plan) {
    deadline = depth === 2 || plan.length === 1 ? Infinity : Date.now() + 2000;
    try {
      let best = null, bestV = -Infinity;
      for (const m of shuffled) {
        game.move(m);
        let v;
        try { v = search(game, depth - 1, -Infinity, Infinity, false); } finally { game.undo(); }
        v += level === 2 ? Math.random() * 40 : 0;
        if (v > bestV) { bestV = v; best = m; }
      }
      answer = best;
      shuffled.sort((a, b) => (a === best ? -1 : b === best ? 1 : 0));   // search the best first next time
    } catch (e) {
      if (e !== TIMEOUT) throw e;
      break;
    } finally { deadline = Infinity; }
  }
  return answer;
}

/* ── Tutorial: "collect" lessons use a simple single-piece board (no real game);
   puzzles use real chess positions. Squares are "e4"-style. ── */
const sq = (f, r) => "abcdefgh"[f] + (r + 1);
const fr = (s) => ["abcdefgh".indexOf(s[0]), Number(s[1]) - 1];
const RAYS = { r: [[1, 0], [-1, 0], [0, 1], [0, -1]], b: [[1, 1], [1, -1], [-1, 1], [-1, -1]] };
RAYS.q = [...RAYS.r, ...RAYS.b];

/** Where a lone piece can go, given target squares it can capture. */
export function pieceMoves(type, from, targets) {
  const [f, r] = fr(from), out = [];
  const inside = (a, b) => a >= 0 && a < 8 && b >= 0 && b < 8;
  if (RAYS[type]) {
    for (const [df, dr] of RAYS[type]) {
      let a = f + df, b = r + dr;
      while (inside(a, b)) { out.push(sq(a, b)); if (targets.includes(sq(a, b))) break; a += df; b += dr; }
    }
  } else if (type === "n" || type === "k") {
    const steps = type === "n" ? [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]
      : [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    for (const [df, dr] of steps) if (inside(f + df, r + dr)) out.push(sq(f + df, r + dr));
  } else if (type === "p") {
    const one = sq(f, r + 1);
    if (r < 7 && !targets.includes(one)) {
      out.push(one);
      const two = sq(f, r + 2);
      if (r === 1 && !targets.includes(two)) out.push(two);
    }
    for (const df of [-1, 1]) if (inside(f + df, r + 1) && targets.includes(sq(f + df, r + 1))) out.push(sq(f + df, r + 1));
  }
  return out;
}

export const CHESS_LESSONS = [
  { key: "rook", title: "The rook", kind: "collect", piece: "r", from: "a1", targets: ["a5", "e5", "e8"], par: 3, demo: ["a3", "f3", "f1", "a1"],
    text: "This is the rook. It moves in straight lines: up, down, left or right, as far as it likes. Watch.",
    task: "Your turn. Capture all 3 black pawns.", wrong: "Rooks only move in straight lines: up, down, left or right." },
  { key: "bishop", title: "The bishop", kind: "collect", piece: "b", from: "c1", targets: ["e3", "b6", "d8"], par: 3, demo: ["a3", "c5", "a3", "c1"],
    text: "The bishop moves diagonally, as far as it likes. It stays on squares of one colour for the whole game.",
    task: "Your turn. Capture all 3 pawns.", wrong: "Bishops only move diagonally, corner to corner." },
  { key: "queen", title: "The queen", kind: "collect", piece: "q", from: "d1", targets: ["d5", "h5", "e8"], par: 3, demo: ["a4", "a1", "d1"],
    text: "The queen is the strongest piece. She moves like a rook AND like a bishop: straight or diagonal, any distance.",
    task: "Your turn. Capture all 3 pawns.", wrong: "The queen moves straight or diagonally, but never in an L." },
  { key: "knight", title: "The knight", kind: "collect", piece: "n", from: "b1", targets: ["c3", "d5", "f6"], par: 3, demo: ["a3", "b1", "d2", "b1"],
    text: "The knight jumps in an L: two squares one way, then one to the side. It's the only piece that can jump over others.",
    task: "Your turn. Hop to every pawn.", wrong: "Knights jump in an L: two squares, then one to the side." },
  { key: "king", title: "The king", kind: "collect", piece: "k", from: "e1", targets: ["e2", "f3", "g3"], par: 3, demo: ["d2", "e1"],
    text: "The king moves one square in any direction. He's slow, and if he gets trapped, the game is lost.",
    task: "Your turn. Capture the 3 pawns.", wrong: "The king only moves one square at a time." },
  { key: "pawn", title: "The pawn", kind: "collect", piece: "p", from: "e2", targets: ["f5"], promote: true, par: 5, demo: ["e4"],
    text: "Pawns march forward one square, or two on their first move. But they capture diagonally. Reach the far side and a pawn becomes a queen!",
    task: "Your turn. Capture the pawn, then reach the far side.", wrong: "Pawns move straight forward, and only capture diagonally." },
  { key: "castle", title: "Castling", kind: "puzzle", fen: "r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1", goal: "castle", solution: "e1g1",
    text: "Castling tucks your king safely into the corner. The king moves two squares towards a rook, and the rook jumps over to his other side.",
    task: "Your turn. Tap your king, then the square two to the side.", fail: "That's not castling. Move the king two squares towards a rook." },
  { key: "mate1", title: "Checkmate!", kind: "puzzle", fen: "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1", goal: "mate", solution: "a1a8",
    text: "Check means the king is attacked. Checkmate means he's attacked and can't escape. That wins the game. Look: the black king is boxed in by his own pawns.",
    task: "Your turn. Find checkmate in one move.", fail: "Not checkmate. The king can still escape. Try again." },
  { key: "mate2", title: "Queen and king", kind: "puzzle", fen: "7k/8/6K1/8/8/8/8/5Q2 w - - 0 1", goal: "mate", solution: "f1f8",
    text: "Your king and queen can work as a team. The king guards the escape squares, and the queen gives the final check.",
    task: "Your turn. Checkmate the black king.", fail: "Not quite. The black king can still get away. Try again." },
  { key: "mate3", title: "The smothered mate", kind: "puzzle", fen: "6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1", goal: "mate", solution: "g5f7",
    text: "The black king is surrounded by his own pieces, with nowhere to run. One knight jump finishes the game.",
    task: "Your turn. Find the knight move that wins.", fail: "Not checkmate yet. Which knight jump attacks the king?" },
];

/* ── Adapter for the shared playing screens (components/board/play.js) ── */
const NAMES = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
const WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const START = { p: 8, n: 2, b: 2, r: 2, q: 1 };
export const sqName = (i) => "abcdefgh"[i % 8] + (8 - Math.floor(i / 8));
export const sqIndex = (s) => (8 - Number(s[1])) * 8 + "abcdefgh".indexOf(s[0]);
const pos4 = (f) => f.split(" ").slice(0, 4).join(" ");

const cache = new Map();
function cellsOf(fen) {
  if (cache.has(fen)) return cache.get(fen);
  const out = Array(64).fill(null);
  new Chess(fen).board().forEach((row, r) => row.forEach((p, c) => { if (p) out[r * 8 + c] = p.color + p.type; }));
  if (cache.size > 60) cache.clear();
  cache.set(fen, out);
  return out;
}

function Captured({ cells, side }) {
  const foe = side === "w" ? "b" : "w";
  const have = {};
  cells.forEach((c) => { if (c && c[0] === foe) have[c[1]] = (have[c[1]] || 0) + 1; });
  const taken = Object.entries(START).flatMap(([t, n]) => Array(Math.max(0, n - (have[t] || 0))).fill(foe + t));
  const mine = {};
  cells.forEach((c) => { if (c && c[0] === side) mine[c[1]] = (mine[c[1]] || 0) + 1; });
  const gain = (code) => WORTH[code[1]];
  const lostMine = Object.entries(START).reduce((a, [t, n]) => a + Math.max(0, n - (mine[t] || 0)) * WORTH[t], 0);
  const diff = taken.reduce((a, c) => a + gain(c), 0) - lostMine;
  return (
    <span className="flex items-center gap-1.5">
      <span className="flex -space-x-1.5">{taken.slice(0, 15).map((c, i) => <span key={i} className="w-4 h-4 inline-block"><PieceArt code={c} /></span>)}</span>
      {diff > 0 && <span className="font-black">+{diff}</span>}
    </span>
  );
}

export const chessAdapter = {
  key: "chess", title: "Chess",
  bg: "#191430",
  colors: { light: "#F2E6CF", dark: "#B9714B", frame: "#5A3A22", frameShadow: "#24160C", last: "rgba(255,194,61,0.5)", sel: "rgba(76,195,138,0.75)", hint: "#FFC23D" },
  coords: sqName,
  start: () => new Chess().fen(),
  cells: cellsOf,
  sideOf: (code) => code[0],
  render: (code) => <PieceArt code={code} />,
  name: (code) => NAMES[code[1]],
  turn: (fen) => fen.split(" ")[1],
  moves: (fen) => new Chess(fen).moves({ verbose: true }).filter((m) => !m.promotion || m.promotion === "q")
    .map((m) => ({ from: sqIndex(m.from), to: sqIndex(m.to), cap: !!m.captured, send: m.from + m.to + (m.promotion ? "q" : "") })),
  play: (fen, mv) => { const g = new Chess(fen); g.move({ from: sqName(mv.from), to: sqName(mv.to), promotion: "q" }); return g.fen(); },
  check: (fen) => {
    const g = new Chess(fen);
    return g.inCheck() ? cellsOf(fen).indexOf(g.turn() + "k") : null;
  },
  over: (hist) => {
    const fen = hist[hist.length - 1], g = new Chess(fen);
    if (g.isCheckmate()) return { result: g.turn() === "w" ? "b" : "w", reason: "Checkmate" };
    if (g.isStalemate()) return { result: "draw", reason: "Stalemate: no legal moves left" };
    if (g.isInsufficientMaterial()) return { result: "draw", reason: "Not enough pieces left to checkmate" };
    if (hist.filter((f) => pos4(f) === pos4(fen)).length >= 3) return { result: "draw", reason: "Same position three times" };
    if (g.isDraw()) return { result: "draw", reason: "Fifty moves with no capture" };
    return null;
  },
  ai: (fen, level) => { const m = computerMove(fen, level); return m ? { from: sqIndex(m.from), to: sqIndex(m.to) } : null; },
  fromServer: (m) => m.state,
  lastMove: (u) => ({ from: sqIndex(u.slice(0, 2)), to: sqIndex(u.slice(2, 4)) }),
  score: (cells, side) => <Captured cells={cells} side={side} />,
  lines: {
    start: "You're white, so you move first. Tap a piece to see where it can go.",
    inCheck: "You're in check! Move your king, block the attack, or capture the attacker.",
    afterLoss: ["Can you win it back?", "Watch for pieces nobody is guarding.", "Look before you leap!"],
    tips: ["Control the centre squares. Pieces there are strongest.", "Bring out your knights and bishops early.", "Castle soon to keep your king safe.",
      "Before you move, ask: what is my opponent threatening?", "Don't move the same piece twice in the opening.", "Trade pieces when you're ahead."],
    lossTip: "Before every move, check what your opponent is attacking. It saves pieces.",
    stuck: () => "That piece has no legal moves right now. Try another one.",
  },
};

/** Lesson runtime for components/board/play.js LessonPlayer. */
export function chessLesson(lesson) {
  if (lesson.kind === "collect") {
    const start = { pos: lesson.from, type: lesson.piece, left: lesson.targets };
    const play = (s, mv) => {
      const to = sqName(mv.to);
      return { pos: to, type: s.type === "p" && to[1] === "8" ? "q" : s.type, left: s.left.filter((t) => t !== to) };
    };
    const demo = [];
    (lesson.demo || []).reduce((from, to) => { demo.push({ from: sqIndex(from), to: sqIndex(to) }); return to; }, lesson.from);
    return {
      start, play, demo, intro: lesson.text, task: lesson.task, wrong: lesson.wrong, par: lesson.par,
      cells: (s) => { const c = Array(64).fill(null); c[sqIndex(s.pos)] = "w" + s.type; s.left.forEach((t) => { c[sqIndex(t)] = "bp"; }); return c; },
      moves: (s) => pieceMoves(s.type, s.pos, s.left).map((t) => ({ from: sqIndex(s.pos), to: sqIndex(t), cap: s.left.includes(t) })),
      done: (s) => !s.left.length && (!lesson.promote || s.type === "q"),
      fail: () => null,
      progress: (s, prev) => s.type !== prev.type ? "Promoted! Your pawn is now a queen."
        : s.left.length < prev.left.length ? (s.left.length ? `Got it! ${s.left.length} to go.` : lesson.promote ? "Now march to the far side!" : null) : null,
      autoSelect: (s) => sqIndex(s.pos),
      count: (s) => ({ done: lesson.targets.length - s.left.length + (lesson.promote && s.type === "q" ? 1 : 0), total: lesson.targets.length + (lesson.promote ? 1 : 0) }),
    };
  }
  const isDone = (fen) => {
    if (lesson.goal === "mate") return new Chess(fen).isCheckmate();
    const c = cellsOf(fen);
    return (c[sqIndex("g1")] === "wk" && c[sqIndex("f1")] === "wr") || (c[sqIndex("c1")] === "wk" && c[sqIndex("d1")] === "wr");
  };
  return {
    start: lesson.fen, demo: [], intro: lesson.text, task: lesson.task, wrong: "That piece can't go there. Tap a piece, then one of its dots.", par: 1,
    cells: cellsOf, play: chessAdapter.play,
    moves: (fen) => (chessAdapter.turn(fen) === "w" ? chessAdapter.moves(fen) : []),
    done: isDone, fail: (fen) => (isDone(fen) ? null : lesson.fail),
    progress: () => null, autoSelect: () => null,
    hint: { from: sqIndex(lesson.solution.slice(0, 2)), to: sqIndex(lesson.solution.slice(2, 4)) },
    count: (fen) => ({ done: isDone(fen) ? 1 : 0, total: 1 }),
  };
}
