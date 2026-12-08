/* Draughts on an 8x8 board (pure rules, no React - the server runs the same
   rules in trivia/draughts_rules.py). Two documented rule sets:

   street  - East African draughts ("drafti", as played in Kenya and Tanzania):
             men move AND capture forwards only; kings fly (any distance, all
             four diagonals); a man that reaches the far row during a capture
             stops there and is a king from the next turn; men can capture
             kings; light moves first. (Russian draughts differs: men capture
             backwards and a man crowned mid-capture keeps going. Not used.)
   classic - English draughts: men capture forwards only; kings move and capture
             one square at a time; reaching the far row ends the move; dark
             moves first.

   Both: play on the dark squares; capturing is compulsory, but you may choose
   which capture (no "most pieces" rule); a capture sequence must be finished;
   jumped pieces stay on the board until the move ends, so no piece can be
   jumped twice. A flying king that captures must land where it can keep
   capturing, if such a square exists. You lose when you can't move.
   Draws: the same position three times (same side to move); street - kings
   only, one against one or two against two; 3+ kings failing to catch a lone
   king within 12 moves; and, so a game can't go on forever, 15 moves each
   with only kings moving and no capture; classic - 40 moves each with no capture
   and no man moved.
   Board: 64 cells, index = row * 8 + col, row 0 at the top. White starts at
   the bottom and moves up. */
export const RULES = {
  street: { key: "street", name: "Street rules", flying: true, menBack: false, midCrown: false, first: "w",
    note: "Kenyan street draughts (drafti). Men move and capture forwards only. Kings fly any distance. Light moves first." },
  classic: { key: "classic", name: "Classic rules", flying: false, menBack: false, midCrown: false, first: "b",
    note: "English checkers. Men move and capture forwards only. Kings move one square at a time. Dark moves first." },
};
const DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const on = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
export const side = (p) => (p ? p.toLowerCase() : null);
export const isKing = (p) => p === "W" || p === "B";
const fwd = (s) => (s === "w" ? -1 : 1);
const crownRow = (s) => (s === "w" ? 0 : 7);
export const rulesOf = (key) => RULES[key] || RULES.street;

export function initial() {
  const b = Array(64).fill(null);
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if ((r + c) % 2 === 1) {
    if (r < 3) b[r * 8 + c] = "b";
    else if (r > 4) b[r * 8 + c] = "w";
  }
  return b;
}

/** Every way the piece on `from` can keep capturing. Jumped pieces stay on the board until the end. */
function jumps(b, from, piece, rules, captured, path, out, crowned) {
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
      // A flying king may land on any empty square beyond the piece, but if
      // from some of them it can keep capturing, it must land on one of those.
      const lands = [];
      for (let lr = r + dr, lc = c + dc; on(lr, lc) && !b[lr * 8 + lc]; lr += dr, lc += dc) lands.push(lr * 8 + lc);
      const subs = lands.map((land) => {
        const nb = b.slice(); nb[land] = piece; nb[from] = null;
        const o = [];
        jumps(nb, land, piece, rules, [...captured, mid], [...path, land], o, crowned);
        return o;
      });
      const going = subs.filter((o) => o.some((m) => m.path.length > path.length + 1));
      (going.length ? going : subs).forEach((o) => out.push(...o));
      if (lands.length) extended = true;
    } else {
      const mr = r0 + dr, mc = c0 + dc, lr = r0 + 2 * dr, lc = c0 + 2 * dc;
      if (!on(lr, lc)) continue;
      const mid = mr * 8 + mc, land = lr * 8 + lc;
      if (!b[mid] || side(b[mid]) === s || captured.includes(mid) || b[land]) continue;
      extended = true;
      const nb = b.slice(); nb[from] = null;
      if (!isKing(piece) && lr === crownRow(s)) {
        if (!rules.midCrown) { out.push({ path: [...path, land], caps: [...captured, mid], crown: true }); continue; }   // English: crowning ends the move
        const king = piece.toUpperCase();                                                                           // Russian: carry on as a king
        nb[land] = king;
        jumps(nb, land, king, rules, [...captured, mid], [...path, land], out, true);
        continue;
      }
      nb[land] = piece;
      jumps(nb, land, piece, rules, [...captured, mid], [...path, land], out, crowned);
    }
  }
  if (!extended && captured.length) out.push({ path, caps: captured, crown: !!crowned });
}

/** All legal moves for a side: [{from, path, caps, crown}]. Captures are compulsory. */
export function legalMoves(b, s, rules) {
  const caps = [], simple = [];
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (side(p) !== s) continue;
    const found = [];
    jumps(b, i, p, rules, [], [], found, false);
    found.forEach((m) => caps.push({ from: i, ...m }));
    if (caps.length) continue;
    const r0 = Math.floor(i / 8), c0 = i % 8;
    for (const [dr, dc] of DIRS) {
      if (!isKing(p) && dr !== fwd(s)) continue;
      let r = r0 + dr, c = c0 + dc;
      while (on(r, c) && !b[r * 8 + c]) {
        simple.push({ from: i, path: [r * 8 + c], caps: [], crown: !isKing(p) && r === crownRow(s) });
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
  nb[to] = m.crown || (p === "w" && r === 0) || (p === "b" && r === 7) ? p.toUpperCase() : p;
  return nb;
}

export const other = (s) => (s === "w" ? "b" : "w");

/** Plies (single moves) allowed before a draw is called. */
export const QUIET_DRAW = { street: 30, classic: 80 };
export const LONE_KING_DRAW = 24;

/** Street rules: kings only, one against one or two against two, is a draw. */
export function equalKings(b) {
  const ps = b.filter(Boolean);
  if (!ps.every(isKing)) return false;
  const w = ps.filter((p) => side(p) === "w").length, k = ps.length - w;
  return w === k && (w === 1 || w === 2);
}

/** 3+ kings for one side against a single king: the stronger side gets 15 moves to win (street rules). */
export function loneKing(b) {
  const pieces = (s) => b.filter((p) => side(p) === s);
  const kings = (s) => pieces(s).filter(isKing).length;
  return (["w", "b"]).some((s) => kings(s) >= 3 && pieces(other(s)).length === 1 && isKing(pieces(other(s))[0]));
}

/**
 * The state after a move, with the draw counters kept up to date.
 * st: { b, s, quiet, lone, rules }. quiet = plies with only kings moving and no capture.
 */
export function playState(st, mv) {
  const piece = st.b[mv.from];
  const b = apply(st.b, mv);
  const quiet = mv.caps?.length || !isKing(piece) ? 0 : (st.quiet || 0) + 1;
  const lone = st.rules !== "classic" && loneKing(b) ? (st.lone || 0) + 1 : 0;
  return { ...st, b, s: other(st.s), quiet, lone };
}

/** Draw reason for the last state of a game, or null. hist: states, oldest first. */
export function drawReason(hist) {
  const st = hist[hist.length - 1];
  const key = (x) => x.s + x.b.map((p) => p || ".").join("");
  const now = key(st);
  if (hist.filter((x) => key(x) === now).length >= 3) return "The same position three times";
  if (st.rules !== "classic" && equalKings(st.b)) return "Only kings left, equal on both sides";
  if (st.quiet >= QUIET_DRAW[st.rules === "classic" ? "classic" : "street"])
    return st.rules === "classic" ? "40 moves each with no capture and no man moved" : "15 moves each with only kings moving";
  if (st.lone >= LONE_KING_DRAW) return "Three kings couldn't catch the lone king in 12 moves";
  return null;
}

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
  return v;   // positive is good for black
}

const TIMEOUT = new Error("time");
function search(b, s, depth, alpha, beta, rules, deadline) {
  if (Date.now() > deadline) throw TIMEOUT;
  const moves = legalMoves(b, s, rules);
  if (!moves.length) return s === "b" ? -100000 - depth : 100000 + depth;
  if (depth === 0) return evaluate(b, rules);
  if (s === "b") {
    let v = -Infinity;
    for (const m of moves) {
      v = Math.max(v, search(apply(b, m), "w", depth - 1, alpha, beta, rules, deadline));
      alpha = Math.max(alpha, v);
      if (alpha >= beta) break;
    }
    return v;
  }
  let v = Infinity;
  for (const m of moves) {
    v = Math.min(v, search(apply(b, m), "b", depth - 1, alpha, beta, rules, deadline));
    beta = Math.min(beta, v);
    if (alpha >= beta) break;
  }
  return v;
}

/** Best move for side s, searching deeper while time allows. */
function best(b, s, depths, rules, ms, noise = 0) {
  const moves = legalMoves(b, s, rules).sort(() => Math.random() - 0.5);
  if (!moves.length) return null;
  let answer = moves[0];
  const deadline = Date.now() + ms;
  for (const depth of depths) {
    try {
      let pick = null, pickV = s === "b" ? -Infinity : Infinity;
      for (const m of moves) {
        const v = search(apply(b, m), other(s), depth - 1, -Infinity, Infinity, rules, deadline) + (Math.random() - 0.5) * noise;
        if (s === "b" ? v > pickV : v < pickV) { pickV = v; pick = m; }
      }
      answer = pick;
    } catch (e) { if (e !== TIMEOUT) throw e; break; }
  }
  return answer;
}

/** The computer (black) picks a move. Level 1 plays loosely; level 4 looks far ahead. */
export function computerMove(b, level, rules) {
  const moves = legalMoves(b, "b", rules);
  if (!moves.length) return null;
  if (level === 1 && Math.random() < 0.5) return moves[Math.floor(Math.random() * moves.length)];
  const plan = { 1: [1], 2: [2, 3], 3: [3, 5], 4: [4, 6, 8] }[level] || [3];
  return best(b, "b", plan, rules, level === 4 ? 2200 : 1500, level <= 2 ? 40 : 0);
}

/** The move Kibo would suggest for white (a paid hint). */
export const hintMove = (b, rules) => best(b, "w", [2, 4, 6], rules, 1500);

/** A white piece black could jump next turn, if any (Kibo's warning at easy levels). */
export function threatened(b, rules) {
  const m = legalMoves(b, "b", rules).find((x) => x.caps.length);
  return m ? m.caps[0] : null;
}

/** Build a board from {"r,c": piece}. */
export function boardFrom(pieces) {
  const b = Array(64).fill(null);
  Object.entries(pieces).forEach(([k, p]) => { const [r, c] = k.split(",").map(Number); b[r * 8 + c] = p; });
  return b;
}

/* ── Lessons: Kibo explains (and sometimes demonstrates), then a ladder of
   exercises from easy to hard. Only white moves; black pieces stand still.
   goal: reach (square) | clear (capture everything) | crown (get a king). ── */
const X = (pieces, goal, task, only) => ({ pieces, goal, task, only });   // only: "street" | "classic"
export const DRAUGHTS_LESSONS = [
  { key: "move", title: "Moving", demoPieces: { "6,1": "w" }, demo: [[49, 42], [42, 35]],
    text: "Draughts pieces live on the dark squares. They move one step diagonally forwards. Watch.",
    wrong: "Pieces move one square diagonally forwards, on dark squares only.",
    steps: [
      X({ "6,1": "w" }, { reach: 42 }, "Move one step to the circle."),
      X({ "6,1": "w" }, { reach: 21 }, "Walk your piece to the circle."),
      X({ "6,3": "w", "5,4": "b", "4,5": "b" }, { reach: 26 }, "Black pieces are in the way. Walk around them to the circle."),
    ] },
  { key: "capture", title: "Capturing",
    text: "To capture, jump diagonally over an enemy piece onto the empty square right behind it. The piece you jump is out. Men only move and capture forwards: only a king can go backwards.",
    wrong: "Jump diagonally over a black piece, onto the empty square behind it.",
    steps: [
      X({ "5,2": "w", "4,3": "b" }, { clear: true }, "Jump the black piece."),
      X({ "6,1": "w", "5,2": "b", "2,5": "b" }, { clear: true }, "Capture one, walk on, capture the other."),
      X({ "5,2": "w", "6,5": "w", "4,1": "b", "5,6": "b" }, { clear: true }, "Capture both black pieces."),
    ] },
  { key: "forced", title: "You must capture",
    text: "The big rule: if you can capture, you MUST. When a capture is possible, no other move is allowed.",
    wrong: "A capture is possible, so you must take it. Which piece can jump?",
    steps: [
      X({ "5,0": "w", "5,6": "w", "4,5": "b" }, { clear: true }, "Find the piece that must capture."),
      X({ "6,1": "w", "6,5": "w", "5,6": "b", "3,2": "b" }, { clear: true }, "Capture, then hunt down the last piece."),
      X({ "5,2": "w", "5,4": "w", "7,0": "w", "4,3": "b", "2,1": "b" }, { clear: true }, "Two pieces can capture. Pick the one that helps you win."),
    ] },
  { key: "multi", title: "Double jump",
    text: "After a jump, if the same piece can jump again, it must keep going. Tap each jump in turn. One move can capture many pieces!",
    wrong: "Jump, then keep jumping with the same piece.",
    steps: [
      X({ "6,1": "w", "5,2": "b", "3,4": "b" }, { clear: true }, "Capture both pieces in one move."),
      X({ "7,0": "w", "6,1": "b", "4,3": "b", "2,5": "b" }, { clear: true }, "Three in one move! Tap each jump."),
      X({ "6,1": "w", "6,5": "w", "5,2": "b", "3,4": "b", "5,6": "b" }, { clear: true }, "Capture all three pieces."),
    ] },
  { key: "king", title: "Crown a king",
    text: { street: "Reach the far row and your piece is crowned a king. With street rules a king flies any distance along a diagonal, forwards or backwards, and can capture from far away. A man that reaches the far row in the middle of a capture stops there: it's a king from your next turn. After a king captures, if it can capture again it must land where it can.",
      classic: "Reach the far row and your piece is crowned a king. Kings move one square, forwards or backwards, and capture both ways. With classic rules, a piece that is crowned by a capture stops there: its move ends." },
    wrong: "Head for the far row to get crowned.",
    steps: [
      X({ "1,2": "w" }, { crown: true }, "Move to the far row to be crowned."),
      X({ "1,2": "w", "1,4": "b" }, { clear: true }, "Get crowned, then capture with your king."),
      X({ "7,0": "W", "3,4": "b", "2,1": "b" }, { clear: true }, "Your king can move backwards. Capture both pieces."),
      X({ "7,0": "W", "5,2": "b", "2,3": "b" }, { clear: true }, "Street rules: after a capture, a flying king must land on the square that lets it capture again. Take both in one move.", "street"),
    ] },
];

/** A lesson as the lesson player needs it. */
export function draughtsLesson(lesson, rulesKey = "street") {
  const rules = rulesOf(rulesKey);
  const toMove = (m) => ({ from: m.from, to: m.path[m.path.length - 1], cap: m.caps.length > 0, caps: m.caps, path: m.path, crown: m.crown });
  const moves = (b) => legalMoves(b, "w", rules).map(toMove);
  const play = (b, mv) => apply(b, mv);
  const count = (b, s) => b.filter((p) => side(p) === s).length;
  const kings = (b) => b.filter((p) => p === "W").length;
  const demoStart = lesson.demoPieces ? boardFrom(lesson.demoPieces) : null;
  const demo = [];
  if (demoStart) {
    (lesson.demo || []).reduce((b, [from, to]) => { const m = moves(b).find((x) => x.from === from && x.to === to); if (!m) return b; demo.push(m); return play(b, m); }, demoStart);
  }
  return {
    intro: typeof lesson.text === "string" ? lesson.text : lesson.text[rulesKey === "classic" ? "classic" : "street"], demo, demoStart, demoCells: (b) => b,
    steps: lesson.steps.filter((ex) => !ex.only || ex.only === (rulesKey === "classic" ? "classic" : "street")).map((ex) => {
      const start = boardFrom(ex.pieces);
      const kings0 = kings(start);
      const done = (b) => (ex.goal.reach != null ? side(b[ex.goal.reach]) === "w" : ex.goal.crown ? kings(b) > kings0 : !b.some((p) => side(p) === "b"));
      return {
        start, task: ex.task, wrong: lesson.wrong, max: null, target: ex.goal.reach ?? null, goal: ex.goal,
        cells: (b) => b, moves, play, done, fail: () => null,
        progress: (b, prev) => (kings(b) > kings(prev) && !done(b) ? "Crowned! Your king can move backwards now."
          : count(b, "b") < count(prev, "b") && !done(b) ? "Got one!" : null),
        autoSelect: (b) => { const mine = b.map((p, i) => (side(p) === "w" ? i : -1)).filter((i) => i >= 0); return mine.length === 1 ? mine[0] : null; },
      };
    }),
  };
}
