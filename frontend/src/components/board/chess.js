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

/** The best move for white that Kibo can find in about 1.5 seconds (a paid hint). */
export function hintMove(fen) {
  const game = new Chess(fen);
  const moves = order(game.moves({ verbose: true }).sort(() => Math.random() - 0.5));
  if (!moves.length) return null;
  let answer = moves[0];
  for (const depth of [2, 3]) {
    deadline = Date.now() + 1500;
    try {
      let pick = null, pickV = Infinity;
      for (const m of moves) {
        game.move(m);
        let v;
        try { v = search(game, depth - 1, -Infinity, Infinity, true); } finally { game.undo(); }
        if (v < pickV) { pickV = v; pick = m; }
      }
      answer = pick;
    } catch (e) {
      if (e !== TIMEOUT) throw e;
      break;
    } finally { deadline = Infinity; }
  }
  return answer;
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

/* ── Squares: index 0..63, row 0 = rank 8 (a8), as the board draws them ── */
export const sqName = (i) => "abcdefgh"[i % 8] + (8 - Math.floor(i / 8));
export const sqIndex = (s) => (8 - Number(s[1])) * 8 + "abcdefgh".indexOf(s[0]);

const cache = new Map();
/** 64 cells of piece codes ("wq", "bp"...) for a FEN. */
export function cellsOf(fen) {
  if (cache.has(fen)) return cache.get(fen);
  const out = Array(64).fill(null);
  new Chess(fen).board().forEach((row, r) => row.forEach((p, c) => { if (p) out[r * 8 + c] = p.color + p.type; }));
  if (cache.size > 60) cache.clear();
  cache.set(fen, out);
  return out;
}

/* ── Drills: one white piece on a nearly empty board. It captures black pawns
   (targets), is blocked by its own pawns (blockers) and must never stop on a
   square a black guard pawn attacks. ── */
const RAYS = { r: [[1, 0], [-1, 0], [0, 1], [0, -1]], b: [[1, 1], [1, -1], [-1, 1], [-1, -1]] };
RAYS.q = [...RAYS.r, ...RAYS.b];
const STEPS = { n: [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]], k: [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] };
const fileRank = (sq) => [sq.charCodeAt(0) - 97, Number(sq[1]) - 1];
const at = (f, r) => (f >= 0 && f < 8 && r >= 0 && r < 8 ? "abcdefgh"[f] + (r + 1) : null);

/** Squares black guard pawns attack (they capture diagonally towards rank 1). */
export function guarded(guards) {
  return guards.flatMap((g) => { const [f, r] = fileRank(g); return [at(f - 1, r - 1), at(f + 1, r - 1)].filter(Boolean); });
}

/** Where the drill piece can go. */
export function drillMoves(type, from, { targets = [], blockers = [], guards = [] }) {
  const [f, r] = fileRank(from), out = [];
  const solid = new Set([...blockers, ...guards]);
  if (type === "k") {                     // the king may never move onto an attacked square
    const hot = new Set(guarded([...targets, ...guards]));
    return (STEPS.k || []).map(([df, dr]) => at(f + df, r + dr)).filter((s) => s && !solid.has(s) && !hot.has(s));
  }
  if (RAYS[type]) {
    for (const [df, dr] of RAYS[type]) {
      let a = f + df, b = r + dr;
      while (at(a, b) && !solid.has(at(a, b))) { out.push(at(a, b)); if (targets.includes(at(a, b))) break; a += df; b += dr; }
    }
  } else if (STEPS[type]) {
    for (const [df, dr] of STEPS[type]) { const s = at(f + df, r + dr); if (s && !solid.has(s)) out.push(s); }
  } else if (type === "p") {
    const busy = (s) => solid.has(s) || targets.includes(s);
    const one = at(f, r + 1);
    if (one && !busy(one)) { out.push(one); const two = at(f, r + 2); if (r === 1 && two && !busy(two)) out.push(two); }
    for (const df of [-1, 1]) { const s = at(f + df, r + 1); if (s && targets.includes(s)) out.push(s); }
  }
  return out;
}

export function drillPlay(s, to) {
  return { ...s, pos: to, type: s.type === "p" && to[1] === "8" ? "q" : s.type, targets: s.targets.filter((t) => t !== to) };
}
export const drillDone = (s, ex) => !s.targets.length && (!ex.star || s.pos === ex.star) && (!ex.promote || s.type === "q");

/* ── The lessons. Each one: Kibo explains and demonstrates, then a ladder of
   exercises from easy to hard. Exercise fields: from, targets, blockers,
   guards, star (square to reach), promote, max (move limit), task. ── */
const D = (from, o) => ({ from, targets: [], blockers: [], guards: [], ...o });
export const CHESS_LESSONS = [
  { key: "rook", title: "The rook", kind: "drill", piece: "r", demoFrom: "a1", demo: ["a4", "f4", "f1", "a1"],
    text: "This is the rook. It moves in straight lines: up, down, left or right, as far as it likes. Watch.",
    wrong: "Rooks only move in straight lines: up, down, left or right.",
    steps: [
      D("a1", { targets: ["a6"], task: "Capture the pawn." }),
      D("d4", { targets: ["d8", "h8"], task: "Capture both pawns." }),
      D("a1", { targets: ["b7", "f7"], blockers: ["a3", "c1"], task: "Your own pawns block the way. Find a route to both black pawns." }),
      D("a1", { star: "h8", guards: ["g2", "c7"], task: "Reach the star. Red squares are guarded by black pawns: never stop on one." }),
      D("h1", { targets: ["h6", "b6", "b2", "e2"], max: 4, task: "Challenge: capture all 4 pawns in 4 moves." }),
    ] },
  { key: "bishop", title: "The bishop", kind: "drill", piece: "b", demoFrom: "c1", demo: ["a3", "d6", "f4", "c1"],
    text: "The bishop moves diagonally, as far as it likes. It stays on squares of one colour for the whole game.",
    wrong: "Bishops only move diagonally, corner to corner.",
    steps: [
      D("c1", { targets: ["f4"], task: "Capture the pawn." }),
      D("f1", { targets: ["b5", "d7"], task: "Capture both pawns." }),
      D("c1", { targets: ["a3", "c5", "e7"], blockers: ["d2"], task: "Your pawn blocks one diagonal. Capture all 3." }),
      D("c1", { star: "h8", guards: ["a3", "e4"], task: "Reach the star without stopping on a red square." }),
      D("f1", { targets: ["h3", "e6", "b3", "d1"], max: 4, task: "Challenge: capture all 4 pawns in 4 moves." }),
    ] },
  { key: "queen", title: "The queen", kind: "drill", piece: "q", demoFrom: "d1", demo: ["d5", "a8", "h1", "d1"],
    text: "The queen is the strongest piece. She moves like a rook AND like a bishop: straight or diagonal, any distance.",
    wrong: "The queen moves straight or diagonally, but never in an L.",
    steps: [
      D("d1", { targets: ["d7"], task: "Capture the pawn." }),
      D("d1", { targets: ["h5", "a5"], task: "Capture both pawns." }),
      D("d1", { targets: ["h1", "h7", "b7"], blockers: ["c2", "d2", "e2"], task: "Your pawns block three ways out. Capture all 3." }),
      D("d1", { star: "h8", blockers: ["d4"], guards: ["g6", "g2"], task: "Reach the star. Stay off the red squares." }),
      D("a1", { targets: ["a8", "h8", "h1", "d4"], max: 4, task: "Challenge: capture all 4 in 4 moves. Think about the order." }),
    ] },
  { key: "knight", title: "The knight", kind: "drill", piece: "n", demoFrom: "b1", demo: ["c3", "e4", "c3", "b1"],
    text: "The knight jumps in an L: two squares one way, then one to the side. It's the only piece that can jump over others.",
    wrong: "Knights jump in an L: two squares, then one to the side.",
    steps: [
      D("b1", { targets: ["c3"], task: "Jump to the pawn." }),
      D("b1", { targets: ["d2", "f3"], task: "Capture both pawns." }),
      D("g1", { targets: ["f3", "d4", "b5"], blockers: ["e2", "f2", "g2", "h2"], task: "Knights jump over pieces. Capture all 3." }),
      D("b1", { star: "d7", guards: ["e6", "b6"], task: "Reach the star. Never land on a red square." }),
      D("d4", { targets: ["c6", "e7", "g6", "f4"], max: 4, task: "Challenge: capture all 4 in 4 jumps." }),
    ] },
  { key: "king", title: "The king", kind: "drill", piece: "k", demoFrom: "e1", demo: ["e2", "f3", "e2", "e1"],
    text: "The king moves one square in any direction. He may never move onto a square an enemy piece attacks. Black pawns attack the two squares diagonally in front of them: those squares turn red.",
    wrong: "The king only moves one square at a time.",
    steps: [
      D("e1", { targets: ["e2"], task: "Capture the pawn." }),
      D("e1", { targets: ["d3", "f3"], task: "Capture both pawns. The red squares are attacked, so the king can't go there." }),
      D("e1", { targets: ["c3", "c5", "e5"], task: "Capture all 3. A pawn guarded by another pawn can't be taken until its guard is gone." }),
      D("e1", { star: "e4", guards: ["d4", "f4"], task: "Walk to the star, steering around the attacked squares." }),
      D("a1", { targets: ["b3", "d3", "d5", "f5"], guards: ["c5"], max: 9, task: "Challenge: capture all 4 in 9 moves without stepping into an attack." }),
    ] },
  { key: "pawn", title: "The pawn", kind: "drill", piece: "p", demoFrom: "e2", demo: ["e4", "e5"],
    text: "Pawns march straight forward one square at a time. On its very first move a pawn may go one or two squares. Pawns capture one square diagonally forward. Reach the far side and a pawn is promoted: you choose a queen, rook, bishop or knight (almost everyone picks the queen).",
    wrong: "Pawns move straight forward, and only capture diagonally.",
    steps: [
      D("e2", { star: "e4", task: "On its first move a pawn may go two squares. Go to the star." }),
      D("d4", { targets: ["e5"], task: "Capture diagonally." }),
      D("d3", { targets: ["c4"], guards: ["d4"], star: "c6", task: "You're blocked. Capture to get past, then reach the star." }),
      D("e6", { promote: true, task: "Reach the far side to promote." }),
      D("b2", { targets: ["c5"], promote: true, max: 5, task: "Challenge: capture the pawn and promote in 5 moves." }),
    ] },
  { key: "castle", title: "Castling", kind: "puzzle",
    text: "Castling tucks your king safely into the corner: the king moves two squares towards a rook, and the rook jumps over to his other side. It's only allowed if neither piece has moved yet, the squares between them are empty, and the king is not in check and doesn't pass through or land on an attacked square.",
    steps: [
      { fen: "r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1", goal: "castle", solution: "e1g1", task: "Tap your king, then the square two to the side.", fail: "That's not castling. Move the king two squares towards a rook." },
      { fen: "r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3KB1R w KQkq - 0 1", goal: "castle", solution: "e1c1", task: "Your bishop is in the way on one side. Castle the other way.", fail: "Castle the side where the squares are empty." },
      { fen: "r3k2r/pppppppp/b7/8/8/8/PPPP1PPP/R3K2R w KQkq - 0 1", goal: "castle", solution: "e1c1", task: "You can't castle through a square that's attacked. Look at the black bishop.", fail: "The bishop attacks f1, so the king can't castle that way." },
    ] },
  { key: "enpassant", title: "En passant", kind: "puzzle",
    text: "A special pawn capture. If an enemy pawn moves two squares and lands right beside your pawn, you may capture it as if it had moved only one square. You must do it at once, on your very next move, or the chance is gone.",
    steps: [
      { fen: "4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1", goal: "move", solution: "e5d6", task: "Black's pawn just jumped two squares to d5, beside yours. Capture it en passant: move diagonally behind it.", fail: "Not that. Capture the d5 pawn by moving your pawn to d6, the square it skipped." },
      { fen: "4k3/8/8/pP6/8/8/8/4K3 w - a6 0 1", goal: "move", solution: "b5a6", task: "Black's pawn just jumped to a5. Take it en passant.", fail: "Move your pawn diagonally to a6, the square the black pawn skipped over." },
    ] },
  { key: "mate1", title: "Checkmate!", kind: "puzzle",
    text: "Check means the king is attacked. Checkmate means he's attacked and there's no way out: he can't move to safety, nothing can block the attack, and the attacker can't be captured. Checkmate wins the game.",
    steps: [
      { fen: "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1", goal: "mate", solution: "a1a8", task: "The black king is boxed in by his own pawns. Find checkmate in one.", fail: "Not checkmate. The king can still escape. Try again." },
      { fen: "6k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 1", goal: "mate", solution: "d1d8", task: "Same trap, different piece. Checkmate in one.", fail: "Not checkmate yet. Which square can't the king escape from?" },
      { fen: "k7/8/1K6/8/8/8/8/7R w - - 0 1", goal: "mate", solution: "h1h8", task: "Your king guards the escape squares. Finish it.", fail: "Not quite. Use the rook to attack along the top row." },
    ] },
  { key: "mate2", title: "Queen and king", kind: "puzzle",
    text: "Your king and queen work as a team. The king guards the escape squares, and the queen gives the final check.",
    steps: [
      { fen: "7k/8/6K1/8/8/8/8/5Q2 w - - 0 1", goal: "mate", solution: "f1f8", task: "Checkmate the black king.", fail: "Not quite. The king can still get away. Try again." },
      { fen: "k7/8/1K6/8/8/8/8/2Q5 w - - 0 1", goal: "mate", solution: "c1c8", task: "Checkmate in one. The king is in the corner.", fail: "Not mate. Find the check he can't escape." },
      { fen: "7k/5K2/8/8/8/8/8/6Q1 w - - 0 1", goal: "mate", solution: "g1g7", task: "Checkmate in one. Your king covers his escape squares. (There's more than one way!)", fail: "Not mate. Put the queen right next to his king, where yours protects her." },
    ] },
  { key: "mate3", title: "The smothered mate", kind: "puzzle",
    text: "When a king is surrounded by his own pieces, one knight jump can finish the game.",
    steps: [
      { fen: "6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1", goal: "mate", solution: "g5f7", task: "One knight jump wins. Find it.", fail: "Not checkmate yet. Which knight jump attacks the king?" },
      { fen: "kr6/pp6/8/3N4/8/8/8/6K1 w - - 0 1", goal: "mate", solution: "d5c7", task: "Same idea, other corner. Smother him.", fail: "Not yet. Jump to a square that attacks the king and can't be taken." },
    ] },
];

/** A lesson as the lesson player needs it: an intro + demo, then exercise steps. */
export function chessLesson(lesson) {
  if (lesson.kind === "drill") {
    const demoStart = { type: lesson.piece, pos: lesson.demoFrom, targets: [], blockers: [], guards: [] };
    const cellsFor = (s) => {
      const c = Array(64).fill(null);
      s.blockers.forEach((t) => { c[sqIndex(t)] = "wp"; });
      s.guards.forEach((t) => { c[sqIndex(t)] = "bp"; });
      s.targets.forEach((t) => { c[sqIndex(t)] = "bp"; });
      c[sqIndex(s.pos)] = "w" + s.type;
      return c;
    };
    const demo = [];
    (lesson.demo || []).reduce((from, to) => { demo.push({ from: sqIndex(from), to: sqIndex(to) }); return to; }, lesson.demoFrom);
    return {
      intro: lesson.text, demo, demoStart, demoCells: cellsFor,
      steps: lesson.steps.map((ex) => {
        const fixed = new Set(guarded(ex.guards).map(sqIndex));
        const king = lesson.piece === "k";
        // For the king, every black pawn still on the board attacks: the red squares change as pawns are taken.
        const danger = king ? (s) => new Set(guarded([...s.targets, ...s.guards]).map(sqIndex)) : fixed;
        return {
          start: { type: lesson.piece, pos: ex.from, targets: ex.targets, blockers: ex.blockers, guards: ex.guards },
          task: ex.task, wrong: lesson.wrong, max: ex.max || null, target: ex.star ? sqIndex(ex.star) : null, danger,
          guards: new Set(ex.guards.map(sqIndex)),
          cells: cellsFor,
          moves: (s) => drillMoves(s.type, s.pos, s).map((t) => ({ from: sqIndex(s.pos), to: sqIndex(t), cap: s.targets.includes(t) })),
          play: (s, mv) => drillPlay(s, sqName(mv.to)),
          done: (s) => drillDone(s, ex),
          fail: (s) => (!king && fixed.has(sqIndex(s.pos)) ? "Careful! A black pawn guards that square, so your piece would be captured." : null),
          why: (s, sq) => {
            if (!king) return null;
            const [f, r] = [sq % 8, 7 - Math.floor(sq / 8)], [kf, kr] = [s.pos.charCodeAt(0) - 97, Number(s.pos[1]) - 1];
            if (Math.max(Math.abs(f - kf), Math.abs(r - kr)) !== 1) return null;
            return danger(s).has(sq) ? (s.targets.includes(sqName(sq)) ? "That pawn is guarded by another pawn. Take the guard first." : "The king can't step there: a black pawn attacks that square.") : null;
          },
          progress: (s, prev) => (s.type !== prev.type ? "Promoted! Your pawn is now a queen."
            : s.targets.length < prev.targets.length && s.targets.length ? `Got it! ${s.targets.length} to go.` : null),
          autoSelect: (s) => sqIndex(s.pos),
        };
      }),
    };
  }
  return {
    intro: lesson.text, demo: [],
    steps: lesson.steps.map((p) => {
      const isDone = (fen) => {
        if (p.goal === "mate") return new Chess(fen).isCheckmate();
        if (p.goal === "move") { const g = new Chess(p.fen); g.move({ from: p.solution.slice(0, 2), to: p.solution.slice(2, 4), promotion: "q" }); return g.fen().split(" ")[0] === fen.split(" ")[0]; }
        const c = cellsOf(fen);
        return (c[sqIndex("g1")] === "wk" && c[sqIndex("f1")] === "wr") || (c[sqIndex("c1")] === "wk" && c[sqIndex("d1")] === "wr");
      };
      return {
        start: p.fen, task: p.task, wrong: "That piece can't go there. Tap one of your pieces, then a dot.", max: null, target: null,
        cells: cellsOf,
        moves: (fen) => (fen.split(" ")[1] !== "w" ? [] : new Chess(fen).moves({ verbose: true }).filter((m) => !m.promotion || m.promotion === "q")
          .map((m) => ({ from: sqIndex(m.from), to: sqIndex(m.to), cap: !!m.captured }))),
        play: (fen, mv) => { const g = new Chess(fen); g.move({ from: sqName(mv.from), to: sqName(mv.to), promotion: "q" }); return g.fen(); },
        done: isDone, fail: (fen) => (isDone(fen) ? null : p.fail),
        progress: () => null, autoSelect: () => null,
        hint: { from: sqIndex(p.solution.slice(0, 2)), to: sqIndex(p.solution.slice(2, 4)) },
      };
    }),
  };
}
