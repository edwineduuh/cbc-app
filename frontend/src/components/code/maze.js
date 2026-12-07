/* Code Quest engine - the same rules as coding/maze.py on the server, plus a
   frame-by-frame trace so the robot can be animated. */
const DIRS = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
const ORDER = ["N", "E", "S", "W"];
const MAX_ACTIONS = 600;

export const BLOCKS = {
  move: { label: "move forward", icon: "⬆️", color: "#3B82F6" },
  left: { label: "turn left", icon: "↰", color: "#8B5CF6" },
  right: { label: "turn right", icon: "↱", color: "#8B5CF6" },
  repeat: { label: "repeat", icon: "🔁", color: "#F59E0B", container: true },
  while: { label: "repeat until goal", icon: "♾️", color: "#10B981", container: true },
  if: { label: "if", icon: "❓", color: "#EC4899", container: true, hasElse: true },
};
export const CONDS = { path_ahead: "path ahead", path_left: "path to the left", path_right: "path to the right", not_goal: "not at the goal" };

export function countBlocks(prog) {
  return (prog || []).reduce((n, b) => n + 1 + countBlocks(b.body) + countBlocks(b.else), 0);
}

export function findCells(grid, ch) {
  const out = [];
  grid.forEach((row, y) => [...row].forEach((c, x) => { if (c === ch) out.push([x, y]); }));
  return out;
}

/** Run a program. Returns {ok, reason, frames:[{x,y,d,got:Set-as-array,block}]} */
export function runMaze(level, program) {
  const grid = level.grid;
  let [[x, y]] = findCells(grid, "S");
  let d = level.dir || "E";
  const gems = findCells(grid, "*").map(([a, b]) => `${a},${b}`);
  const got = new Set();
  const frames = [{ x, y, d, got: [], block: null }];
  let actions = 0;
  const cell = (cx, cy) => (grid[cy] && grid[cy][cx] !== undefined ? grid[cy][cx] : "#");
  const turn = (k) => ORDER[(ORDER.indexOf(d) + k + 4) % 4];
  const openAt = (dd) => cell(x + DIRS[dd][0], y + DIRS[dd][1]) !== "#";
  const atGoal = () => cell(x, y) === "G" && gems.every((g) => got.has(g));
  const test = (c) => (c === "path_ahead" ? openAt(d) : c === "path_left" ? openAt(turn(-1)) : c === "path_right" ? openAt(turn(1)) : !atGoal());
  const WON = {}, CRASH = (m) => ({ crash: m });
  const tick = () => { if (++actions > MAX_ACTIONS) throw CRASH("Your robot ran for too long - is a loop never ending?"); };
  const snap = (id) => frames.push({ x, y, d, got: [...got], block: id });
  const exec = (blocks) => {
    for (const b of blocks || []) {
      if (b.op === "move") {
        tick();
        const [dx, dy] = DIRS[d];
        if (cell(x + dx, y + dy) === "#") { frames.push({ x, y, d, got: [...got], block: b.id, bump: true }); throw CRASH("Bumped into a wall!"); }
        x += dx; y += dy;
        if (gems.includes(`${x},${y}`)) got.add(`${x},${y}`);
        snap(b.id);
        if (atGoal()) throw WON;
      } else if (b.op === "left" || b.op === "right") {
        tick(); d = turn(b.op === "left" ? -1 : 1); snap(b.id);
      } else if (b.op === "repeat") {
        for (let i = 0; i < Math.min(50, Math.max(0, b.n | 0)); i++) exec(b.body);
      } else if (b.op === "while") {
        while (test(b.cond)) { tick(); exec(b.body); }
      } else if (b.op === "if") {
        exec(test(b.cond) ? b.body : b.else);
      }
    }
  };
  try {
    exec(program);
    return { ok: false, reason: cell(x, y) === "G" ? "Collect every gem first." : "Not there yet - Bolt stopped before the flag.", frames };
  } catch (e) {
    if (e === WON) return { ok: true, reason: "", frames };
    return { ok: false, reason: e.crash || "Something went wrong.", frames };
  }
}

let uid = 0;
export const newBlock = (op) => ({
  id: `b${++uid}${Date.now() % 1000}`, op,
  ...(op === "repeat" ? { n: 3, body: [] } : {}),
  ...(op === "while" ? { cond: "not_goal", body: [] } : {}),
  ...(op === "if" ? { cond: "path_ahead", body: [], else: [] } : {}),
});

/** Strip editor ids before sending to the server. */
export const clean = (prog) => (prog || []).map(({ id: _id, ...b }) => ({
  ...b, ...(b.body ? { body: clean(b.body) } : {}), ...(b.else ? { else: clean(b.else) } : {}),
}));
