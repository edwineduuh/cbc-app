/* How each board game plugs into the shared playing screens (play.js):
   reading the board, legal moves, the computer's move, piece art and Kibo's lines.
   The rules themselves live in chess.js and draughts.js (pure, no React). */
import { Chess } from "chess.js";
import { cellsOf, computerMove, hintMove, sqIndex, sqName } from "./chess";
import { computerMove as draughtsMove, drawReason, hintMove as draughtsHint, initial, isKing, legalMoves, other, playState, rulesOf, side, threatened } from "./draughts";
import { DiscArt, PieceArt } from "./pieces";

/* ── Adapter for the shared playing screens (components/board/play.js) ── */
const NAMES = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
const WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const START = { p: 8, n: 2, b: 2, r: 2, q: 1 };
const pos4 = (f) => f.split(" ").slice(0, 4).join(" ");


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
    .map((m) => ({ from: sqIndex(m.from), to: sqIndex(m.to), cap: !!m.captured, promo: !!m.promotion, send: m.from + m.to + (m.promotion ? "q" : "") })),
  /** The player chose what a pawn becomes: q, r, b or n. */
  promote: (mv, p) => ({ ...mv, promotion: p, send: mv.send.slice(0, 4) + p }),
  play: (fen, mv) => { const g = new Chess(fen); g.move({ from: sqName(mv.from), to: sqName(mv.to), promotion: mv.promotion || "q" }); return g.fen(); },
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
    if (g.isDraw()) return { result: "draw", reason: "Fifty moves with no capture and no pawn move" };
    return null;
  },
  ai: (fen, level) => { const m = computerMove(fen, level); return m ? { from: sqIndex(m.from), to: sqIndex(m.to) } : null; },
  hint: (fen) => { const m = hintMove(fen); return m ? { from: sqIndex(m.from), to: sqIndex(m.to) } : null; },
  /** Your most valuable piece that is attacked and unprotected (Kibo warns at easy levels). */
  threat: (fen) => {
    const g = new Chess(fen);
    if (g.turn() !== "w") return null;
    let worst = null;
    g.board().flat().forEach((p) => {
      if (!p || p.color !== "w" || p.type === "k" || p.type === "p") return;
      if (g.isAttacked(p.square, "b") && !g.isAttacked(p.square, "w") && (!worst || WORTH[p.type] > WORTH[worst.type])) worst = p;
    });
    return worst ? { sq: sqIndex(worst.square), say: `Watch out! Your ${NAMES[worst.type]} on ${worst.square} is under attack and nobody protects it.` } : null;
  },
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
    stuck: () => "That piece can't move right now: it's blocked, pinned to your king, or it can't get you out of check. Try another piece.",
  },
};


/* ── Adapter for the shared playing screens (components/board/play.js) ── */
const toMove = (m) => ({ from: m.from, to: m.path[m.path.length - 1], cap: m.caps.length > 0, caps: m.caps, path: m.path, crown: m.crown, send: { from: m.from, path: m.path } });
const count = (b, s) => b.filter((p) => side(p) === s).length;

export const draughtsAdapter = {
  key: "draughts", title: "Draughts",
  bg: "#1B2620",
  colors: { light: "#F1E3C6", dark: "#3E6B4E", frame: "#6B3F1F", frameShadow: "#2A170A", last: "rgba(255,194,61,0.45)", sel: "rgba(255,194,61,0.8)", hint: "#FFC23D" },
  coords: null,
  start: (rules = "street") => ({ b: initial(), s: rulesOf(rules).first, quiet: 0, lone: 0, rules }),
  cells: (st) => st.b,
  sideOf: (code) => code.toLowerCase(),
  render: (code) => <DiscArt code={code} />,
  name: (code) => (isKing(code) ? "king" : "piece"),
  turn: (st) => st.s,
  moves: (st) => legalMoves(st.b, st.s, rulesOf(st.rules)).map(toMove),
  play: playState,
  check: () => null,
  over: (hist) => {
    const st = hist[hist.length - 1];
    if (!legalMoves(st.b, st.s, rulesOf(st.rules)).length) return { result: other(st.s), reason: st.s === "w" ? "You have no moves left" : "Kibo has no moves left" };
    const draw = drawReason(hist);
    return draw ? { result: "draw", reason: draw } : null;
  },
  ai: (st, level) => { const m = draughtsMove(st.b, level, rulesOf(st.rules)); return m ? toMove(m) : null; },
  hint: (st) => { const m = draughtsHint(st.b, rulesOf(st.rules)); return m ? toMove(m) : null; },
  threat: (st) => {
    if (st.s !== "w") return null;
    const sq = threatened(st.b, rulesOf(st.rules));
    return sq == null ? null : { sq, say: "Watch out! That piece can be jumped on Kibo's next move." };
  },
  fromServer: (m) => ({ b: m.state.split("").map((c) => (c === "." ? null : c)), s: m.turn, quiet: 0, rules: m.rules || "street" }),
  lastMove: (l) => ({ from: l.from, to: l.path[l.path.length - 1] }),
  score: (cells, s) => `${count(cells, s)} pieces`,
  rulesName: (r) => rulesOf(r).name,
  lines: {
    start: (rules) => (rulesOf(rules).first === "b" ? "Classic rules: the dark pieces move first, so I start. You're white." : "You're white and move first. Pieces move diagonally forwards, on the dark squares."),
    inCheck: "",
    afterLoss: ["Can you jump back?", "Keep your pieces close together.", "Watch out for double jumps!"],
    tips: ["Pieces in the middle are harder to trap.", "Keep your back row full. My pieces can't be crowned while it's guarded.", "Move in pairs so pieces protect each other.",
      "Sometimes giving one piece wins you two.", "Race for a king when the board opens up."],
    lossTip: "Keep your back row full for as long as you can. It stops the other side getting kings.",
    stuck: (moves) => (moves.some((m) => m.cap) ? "You must capture! In draughts, if you can jump, you have to. Find the piece that can jump." : "That piece is blocked. Try another one."),
  },
};

