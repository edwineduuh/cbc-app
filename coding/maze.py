"""Code Quest maze engine. The browser runs the same rules (frontend
components/code/maze.js) to animate the robot; the server re-runs the program
to decide pass/stars, so progress can't be faked.

Grid cells: '#' wall, '.' path, 'S' start, 'G' goal, '*' gem (collected by
walking over it). The robot wins the moment it stands on G with every gem.

A program is a list of blocks:
  {"op": "move"} {"op": "left"} {"op": "right"}
  {"op": "repeat", "n": 3, "body": [...]}
  {"op": "while", "cond": "not_goal", "body": [...]}
  {"op": "if", "cond": "path_ahead", "body": [...], "else": [...]}
Conditions: path_ahead, path_left, path_right, not_goal.
"""
from __future__ import annotations

DIRS = {"N": (0, -1), "E": (1, 0), "S": (0, 1), "W": (-1, 0)}
ORDER = ["N", "E", "S", "W"]
OPS = {"move", "left", "right", "repeat", "while", "if"}
CONDS = {"path_ahead", "path_left", "path_right", "not_goal"}
MAX_ACTIONS = 600
MAX_BLOCKS = 80


class Crash(Exception):
    pass


class Won(Exception):
    pass


def count_blocks(program) -> int:
    n = 0
    for b in program or []:
        if not isinstance(b, dict):
            continue
        n += 1 + count_blocks(b.get("body")) + count_blocks(b.get("else"))
    return n


def _find(grid, ch):
    return [(x, y) for y, row in enumerate(grid) for x, c in enumerate(row) if c == ch]


def run(level: dict, program: list) -> dict:
    grid = level["grid"]
    (x, y), = _find(grid, "S")
    d = level.get("dir", "E")
    gems = set(_find(grid, "*"))
    got = set()
    actions = [0]
    trail = []

    def cell(cx, cy):
        if 0 <= cy < len(grid) and 0 <= cx < len(grid[cy]):
            return grid[cy][cx]
        return "#"

    def open_at(dd):
        dx, dy = DIRS[dd]
        return cell(x + dx, y + dy) != "#"

    def turn(k):
        return ORDER[(ORDER.index(d) + k) % 4]

    def test(cond):
        if cond == "path_ahead":
            return open_at(d)
        if cond == "path_left":
            return open_at(turn(-1))
        if cond == "path_right":
            return open_at(turn(1))
        if cond == "not_goal":
            return not (cell(x, y) == "G" and got >= gems)
        raise Crash("Unknown condition.")

    def tick():
        actions[0] += 1
        if actions[0] > MAX_ACTIONS:
            raise Crash("Your robot ran for too long - is a loop never ending?")

    def exec_(blocks):
        nonlocal x, y, d
        for b in blocks or []:
            op = b.get("op") if isinstance(b, dict) else None
            if op not in OPS:
                raise Crash("Unknown block.")
            if op == "move":
                tick()
                dx, dy = DIRS[d]
                if cell(x + dx, y + dy) == "#":
                    raise Crash("Bumped into a wall!")
                x, y = x + dx, y + dy
                trail.append([x, y])
                if (x, y) in gems:
                    got.add((x, y))
                if cell(x, y) == "G" and got >= gems:
                    raise Won()
            elif op in ("left", "right"):
                tick()
                d = turn(-1 if op == "left" else 1)
            elif op == "repeat":
                n = max(0, min(int(b.get("n") or 0), 50))
                for _ in range(n):
                    exec_(b.get("body"))
            elif op == "while":
                if b.get("cond") not in CONDS:
                    raise Crash("Unknown condition.")
                while test(b["cond"]):
                    tick()
                    exec_(b.get("body"))
            elif op == "if":
                if b.get("cond") not in CONDS:
                    raise Crash("Unknown condition.")
                exec_(b.get("body") if test(b["cond"]) else b.get("else"))

    blocks = count_blocks(program)
    allowed = set(level.get("blocks") or OPS)
    used = _ops(program)
    if blocks > MAX_BLOCKS:
        return {"ok": False, "reason": "That program is too big.", "blocks": blocks, "stars": 0}
    if used - allowed:
        return {"ok": False, "reason": "That level doesn't allow some of those blocks.", "blocks": blocks, "stars": 0}
    try:
        exec_(program)
        reason = "Not there yet." if not (cell(x, y) == "G") else "Collect every gem first."
        return {"ok": False, "reason": reason, "blocks": blocks, "stars": 0, "trail": trail}
    except Won:
        par = int(level.get("par") or blocks)
        stars = 3 if blocks <= par else 2 if blocks <= par + 2 else 1
        return {"ok": True, "reason": "", "blocks": blocks, "stars": stars, "trail": trail}
    except (Crash, ValueError, TypeError, RecursionError) as e:
        return {"ok": False, "reason": str(e) or "Something went wrong.", "blocks": blocks, "stars": 0, "trail": trail}


def _ops(program) -> set:
    out = set()
    for b in program or []:
        if isinstance(b, dict):
            out.add(b.get("op"))
            out |= _ops(b.get("body")) | _ops(b.get("else"))
    return out
