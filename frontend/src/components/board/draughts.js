/* Draughts on an 8x8 board. Two rule sets:
   classic - kings move one square, men capture forwards only (English draughts)
   street  - flying kings (any distance) and men may capture backwards
   Captures are compulsory and multi-jumps must be finished. Board: 64 cells,
   index = row * 8 + col, row 0 at the top. You (white) start at the bottom. */
import { DiscArt } from "./pieces";

export const RULES = {
  street: { key: "street", name: "Street rules", flying: true, menBack: true, note: "Flying kings, men can capture backwards." },
  classic: { key: "classic", name: "Classic rules", flying: false, menBack: false, note: "Kings move one square, men capture forwards only." },
};
const DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const on = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
export const side = (p) => (p ? p.toLowerCase() : null);
export const isKing = (p) => p === "W" || p === "B";
const fwd = (s) => (s === "w" ? -1 : 1);

export function initial() {
  const b = Array(64).fill(null);
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if ((r + c) % 2 === 1) {
    if (r < 3) b[r * 8 + c] = "b";
    else if (r > 4) b[r * 8 + c] = "w";
  }
  return b;
}

function jumps(b, from, piece, rules, captured, path, out) {
  const r0 = Math.floor(from / 8), c0 = from % 8, s = side(piece);
  let extended = false;
  for (const [dr, dc] of DIRS) {
    if (!isKing(piece) && !rules.menBack && dr !== fwd(s)) continue;
    if (isKing(piece) && rules.flying) {
      let r = r0 + dr, c = c0 + dc;
      while (on(r, c) && !b[r * 8 + c]) { r += dr; c += dc; }
      if (!on(r, c)) continue;
      const mid = r * 8 + c;
      if (side(b[mid]) === s || captured.includes(mid)) continue;
      let lr = r + dr, lc = c + dc;
      while (on(lr, lc) && !b[lr * 8 + lc]) {
        const land = lr * 8 + lc;
        const nb = b.slice(); nb[land] = piece; nb[from] = null;
        extended = true;
        jumps(nb, land, piece, rules, [...captured, mid], [...path, land], out);
        lr += dr; lc += dc;
      }
    } else {
      const mr = r0 + dr, mc = c0 + dc, lr = r0 + 2 * dr, lc = c0 + 2 * dc;
      if (!on(lr, lc)) continue;
      const mid = mr * 8 + mc, land = lr * 8 + lc;
      if (!b[mid] || side(b[mid]) === s || captured.includes(mid) || b[land]) continue;
      extended = true;
      const crowns = !isKing(piece) && (lr === 0 || lr === 7) && lr !== (s === "w" ? 7 : 0);
      if (crowns) { out.push({ path: [...path, land], caps: [...captured, mid] }); continue; }   // crowning ends the move
      const nb = b.slice(); nb[land] = piece; nb[from] = null;
      jumps(nb, land, piece, rules, [...captured, mid], [...path, land], out);
    }
  }
  if (!extended && captured.length) out.push({ path, caps: captured });
}

/** All legal moves for a side: [{from, path: [squares...], caps: [squares...]}]. Captures are compulsory. */
export function legalMoves(b, s, rules) {
  const caps = [], simple = [];
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (side(p) !== s) continue;
    const found = [];
    jumps(b, i, p, rules, [], [], found);
    found.forEach((m) => caps.push({ from: i, ...m }));
    if (caps.length) continue;
    const r0 = Math.floor(i / 8), c0 = i % 8;
    for (const [dr, dc] of DIRS) {
      if (!isKing(p) && dr !== fwd(s)) continue;
      let r = r0 + dr, c = c0 + dc;
      while (on(r, c) && !b[r * 8 + c]) {
        simple.push({ from: i, path: [r * 8 + c], caps: [] });
        if (!(isKing(p) && rules.flying)) break;
        r += dr; c += dc;
      }
    }
  }
  return caps.length ? caps : simple;
}

export function apply(b, m) {
  const nb = b.slice();
  const p = nb[m.from], to = m.path[m.path.length - 1];
  nb[m.from] = null;
  m.caps.forEach((k) => { nb[k] = null; });
  const r = Math.floor(to / 8);
  nb[to] = p === "w" && r === 0 ? "W" : p === "b" && r === 7 ? "B" : p;
  return nb;
}

export const other = (s) => (s === "w" ? "b" : "w");

function evaluate(b, rules) {
  let v = 0;
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (!p) continue;
    const r = Math.floor(i / 8), c = i % 8;
    const centre = (c >= 2 && c <= 5 && r >= 2 && r <= 5) ? 4 : 0;
    let val = isKing(p) ? (rules.flying ? 320 : 220) : 100;
    if (p === "b") val += r * 4 + (r === 0 ? 6 : 0);
    if (p === "w") val += (7 - r) * 4 + (r === 7 ? 6 : 0);
    val += centre;
    v += side(p) === "b" ? val : -val;
  }
  return v;   // positive is good for the computer (black)
}

function search(b, s, depth, alpha, beta, rules) {
  const moves = legalMoves(b, s, rules);
  if (!moves.length) return s === "b" ? -100000 - depth : 100000 + depth;
  if (depth === 0) return evaluate(b, rules);
  if (s === "b") {
    let best = -Infinity;
    for (const m of moves) {
      best = Math.max(best, search(apply(b, m), "w", depth - 1, alpha, beta, rules));
      alpha = Math.max(alpha, best);
      if (alpha >= beta) break;
    }
    return best;
  }
  let best = Infinity;
  for (const m of moves) {
    best = Math.min(best, search(apply(b, m), "b", depth - 1, alpha, beta, rules));
    beta = Math.min(beta, best);
    if (alpha >= beta) break;
  }
  return best;
}

/** The computer (black) picks a move. Level 1 plays loosely; level 4 looks 7 moves ahead. */
export function computerMove(b, level, rules) {
  const moves = legalMoves(b, "b", rules);
  if (!moves.length) return null;
  if (level === 1 && Math.random() < 0.55) return moves[Math.floor(Math.random() * moves.length)];
  const depth = { 1: 1, 2: 3, 3: 5, 4: 7 }[level] || 3;
  let best = null, bestV = -Infinity;
  for (const m of moves.sort(() => Math.random() - 0.5)) {
    const v = search(apply(b, m), "w", depth - 1, -Infinity, Infinity, rules) + (level <= 2 ? Math.random() * 30 : 0);
    if (v > bestV) { bestV = v; best = m; }
  }
  return best;
}

/** Build a tutorial board from {"r,c": piece}. */
export function boardFrom(pieces) {
  const b = Array(64).fill(null);
  Object.entries(pieces).forEach(([k, p]) => { const [r, c] = k.split(",").map(Number); b[r * 8 + c] = p; });
  return b;
}

export const DRAUGHTS_LESSONS = [
  { key: "move", title: "Moving", pieces: { "6,1": "w" }, goal: { reach: 2 * 8 + 5 }, par: 4, demo: [[49, 42], [42, 35]],
    text: "Draughts pieces live on the dark squares. They move one step diagonally forwards. Watch.",
    task: "Your turn. Walk your piece to the yellow circle.", wrong: "Pieces move one square diagonally forwards, on dark squares only." },
  { key: "capture", title: "Capturing", pieces: { "5,2": "w", "4,3": "b" }, goal: { clear: true }, par: 1,
    text: "To capture, jump diagonally over an enemy piece onto the empty square behind it. The piece you jump is gone.",
    task: "Your turn. Jump the black piece.", wrong: "Jump diagonally over the black piece, onto the empty square behind it." },
  { key: "forced", title: "You must capture", pieces: { "5,0": "w", "5,6": "w", "4,5": "b" }, goal: { clear: true }, par: 1,
    text: "Here's the big rule: if you can capture, you MUST. When a capture is possible, no other move is allowed.",
    task: "Your turn. Find the piece that must capture.", wrong: "A capture is possible, so you must take it. Which piece can jump?" },
  { key: "multi", title: "Double jump", pieces: { "6,1": "w", "5,2": "b", "3,4": "b" }, goal: { clear: true }, par: 1,
    text: "After a jump, if the same piece can jump again, it keeps going. One move can capture many pieces!",
    task: "Your turn. Capture both pieces in one move.", wrong: "Jump, then keep jumping with the same piece." },
  { key: "king", title: "Crown a king", pieces: { "1,2": "w", "1,4": "b" }, goal: { clear: true }, par: 2,
    text: "Reach the far row and your piece is crowned a king. Kings can move backwards too, which makes them powerful.",
    task: "Your turn. Get crowned, then capture with your king.", wrong: "Head for the far row first to get crowned." },
];

/* ── Adapter for the shared playing screens (components/board/play.js) ── */
const toMove = (m) => ({ from: m.from, to: m.path[m.path.length - 1], cap: m.caps.length > 0, caps: m.caps, path: m.path, send: { from: m.from, path: m.path } });
const count = (b, s) => b.filter((p) => side(p) === s).length;

export const draughtsAdapter = {
  key: "draughts", title: "Draughts",
  bg: "#1B2620",
  colors: { light: "#F1E3C6", dark: "#3E6B4E", frame: "#6B3F1F", frameShadow: "#2A170A", last: "rgba(255,194,61,0.45)", sel: "rgba(255,194,61,0.8)", hint: "#FFC23D" },
  coords: null,
  start: (rules = "street") => ({ b: initial(), s: "w", quiet: 0, rules }),
  cells: (st) => st.b,
  sideOf: (code) => code.toLowerCase(),
  render: (code) => <DiscArt code={code} />,
  name: (code) => (isKing(code) ? "king" : "piece"),
  turn: (st) => st.s,
  moves: (st) => legalMoves(st.b, st.s, RULES[st.rules] || RULES.street).map(toMove),
  play: (st, mv) => ({ ...st, b: apply(st.b, { from: mv.from, path: mv.path, caps: mv.caps }), s: other(st.s), quiet: mv.caps?.length ? 0 : st.quiet + 1 }),
  check: () => null,
  over: (hist) => {
    const st = hist[hist.length - 1];
    if (!legalMoves(st.b, st.s, RULES[st.rules] || RULES.street).length) return { result: other(st.s), reason: st.s === "w" ? "You have no moves left" : "Kibo has no moves left" };
    if (st.quiet >= 50) return { result: "draw", reason: "Fifty moves with no capture" };
    return null;
  },
  ai: (st, level) => { const m = computerMove(st.b, level, RULES[st.rules] || RULES.street); return m ? toMove(m) : null; },
  fromServer: (m) => ({ b: m.state.split("").map((c) => (c === "." ? null : c)), s: m.turn, quiet: 0, rules: m.rules || "street" }),
  lastMove: (l) => ({ from: l.from, to: l.path[l.path.length - 1] }),
  score: (cells, s) => `${count(cells, s)} pieces`,
  rulesName: (r) => RULES[r]?.name || "",
  lines: {
    start: "You're white and move first. Pieces move diagonally forwards, on the dark squares.",
    inCheck: "",
    afterLoss: ["Can you jump back?", "Keep your pieces close together.", "Watch out for double jumps!"],
    tips: ["Pieces in the middle are harder to trap.", "Keep your back row full. It stops kings.", "Move in pairs so pieces protect each other.",
      "Sometimes giving one piece wins you two.", "Race for a king when the board opens up."],
    lossTip: "Keep your back row full for as long as you can. It stops the other side getting kings.",
    stuck: (moves) => (moves.some((m) => m.cap) ? "You must capture! Find the piece that can jump." : "That piece is blocked. Try another one."),
  },
};

/** Lesson runtime for components/board/play.js LessonPlayer. */
export function draughtsLesson(lesson, rulesKey = "street") {
  const rules = RULES[rulesKey] || RULES.street;
  const start = boardFrom(lesson.pieces);
  const moves = (b) => legalMoves(b, "w", rules).map(toMove);
  const play = (b, mv) => apply(b, { from: mv.from, path: mv.path, caps: mv.caps });
  const isDone = (b) => (lesson.goal.reach != null ? side(b[lesson.goal.reach]) === "w" : !b.some((p) => side(p) === "b"));
  const demo = [];
  (lesson.demo || []).reduce((b, [from, to]) => { const m = moves(b).find((x) => x.from === from && x.to === to); if (!m) return b; demo.push(m); return play(b, m); }, start);
  const blacks = count(start, "b");
  return {
    start, play, moves, demo, intro: lesson.text, task: lesson.task, wrong: lesson.wrong, par: lesson.par,
    cells: (b) => b, done: isDone, fail: () => null, target: lesson.goal.reach ?? null,
    progress: (b, prev) => (b.filter(isKing).length > prev.filter(isKing).length ? "Crowned! Your king can move backwards now."
      : count(b, "b") < count(prev, "b") && !isDone(b) ? "Got one!" : null),
    autoSelect: (b) => { const mine = b.map((p, i) => (side(p) === "w" ? i : -1)).filter((i) => i >= 0); return mine.length === 1 ? mine[0] : null; },
    count: (b) => (lesson.goal.reach != null ? { done: isDone(b) ? 1 : 0, total: 1 } : { done: blacks - count(b, "b"), total: blacks }),
  };
}
