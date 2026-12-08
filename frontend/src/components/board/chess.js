/* Chess helpers: a computer opponent (alpha-beta search on chess.js) and the
   tutorial lessons. Rules come from chess.js; you play white. */
import { Chess } from "chess.js";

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
  { key: "rook", title: "The rook", kind: "collect", piece: "r", from: "a1", targets: ["a5", "e5", "e8"], par: 3,
    text: "The rook moves in straight lines - up, down, left or right - as far as it likes. Capture every black pawn." },
  { key: "bishop", title: "The bishop", kind: "collect", piece: "b", from: "c1", targets: ["e3", "b6", "d8"], par: 3,
    text: "The bishop moves diagonally, as far as it likes. It stays on the same colour square forever." },
  { key: "queen", title: "The queen", kind: "collect", piece: "q", from: "d1", targets: ["d5", "h5", "e8"], par: 3,
    text: "The queen is the most powerful piece: straight lines AND diagonals, any distance." },
  { key: "knight", title: "The knight", kind: "collect", piece: "n", from: "b1", targets: ["c3", "d5", "f6"], par: 3,
    text: "The knight jumps in an L shape: two squares one way, then one to the side. It's the only piece that can jump over others." },
  { key: "king", title: "The king", kind: "collect", piece: "k", from: "e1", targets: ["e2", "f3", "g3"], par: 3,
    text: "The king moves one square in any direction. He's slow - but if he's trapped, the game is lost." },
  { key: "pawn", title: "The pawn", kind: "collect", piece: "p", from: "e2", targets: ["f5"], promote: true, par: 5,
    text: "Pawns move forward one square (two on their first move) but capture diagonally. Reach the far side and a pawn becomes a queen! Capture the pawn, then promote." },
  { key: "castle", title: "Castling", kind: "puzzle", fen: "r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1", goal: "castle",
    text: "Castling keeps your king safe: the king moves two squares towards a rook, and the rook jumps over. Tap your king, then the square two to the side." },
  { key: "mate1", title: "Checkmate!", kind: "puzzle", fen: "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1", goal: "mate",
    text: "Check means the king is attacked. Checkmate means it's attacked and can't escape - you win. Find the checkmate in one move. (The black king is trapped by its own pawns...)" },
  { key: "mate2", title: "Queen and king", kind: "puzzle", fen: "7k/8/6K1/8/8/8/8/5Q2 w - - 0 1", goal: "mate",
    text: "Your king and queen work together. Find the move that checkmates the black king." },
  { key: "mate3", title: "The smothered mate", kind: "puzzle", fen: "6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1", goal: "mate",
    text: "The black king is boxed in by its own pieces. One knight jump wins the game. Find it!" },
];
