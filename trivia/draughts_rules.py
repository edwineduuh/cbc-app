"""Draughts rules on the server, for online matches - exactly the rules in
frontend/src/components/board/draughts.js:

  street  - East African draughts ("drafti", Kenya and Tanzania): men move and
            capture forwards only, kings fly, a man that reaches the far row
            during a capture stops there, light moves first.
  classic - English draughts: men capture forwards only, kings step one square,
            crowning ends the move, dark moves first.
  Both: capturing is compulsory (free choice of which), sequences must be
  finished, jumped pieces stay until the move ends (no piece jumped twice); a
  flying king must land where it can keep capturing if such a square exists.
  Draws: same position three times; street - kings only, 1 v 1 or 2 v 2; 3+
  kings failing to catch a lone king in 12 moves; 15 moves each with only kings
  moving and no capture (so a game can't run forever);
  classic - 40 moves each with no capture and no man moved.

A board is a 64-character string, index = row * 8 + col, row 0 at the top:
"." empty, "w"/"b" men, "W"/"B" kings. White starts at the bottom and moves up."""

RULES = {
    "street": {"flying": True, "men_back": False, "mid_crown": False, "first": "w"},
    "classic": {"flying": False, "men_back": False, "mid_crown": False, "first": "b"},
}
DIRS = [(-1, -1), (-1, 1), (1, -1), (1, 1)]


def initial():
    b = []
    for r in range(8):
        for c in range(8):
            b.append(("b" if r < 3 else "w" if r > 4 else ".") if (r + c) % 2 else ".")
    return "".join(b)


def side(p):
    return p.lower() if p != "." else None


def is_king(p):
    return p in ("W", "B")


def _fwd(s):
    return -1 if s == "w" else 1


def _crown_row(s):
    return 0 if s == "w" else 7


def _on(r, c):
    return 0 <= r < 8 and 0 <= c < 8


def _jumps(b, frm, piece, rules, captured, path, out, crowned=False):
    r0, c0, s = frm // 8, frm % 8, side(piece)
    extended = False
    for dr, dc in DIRS:
        if not is_king(piece) and not rules["men_back"] and dr != _fwd(s):
            continue
        if is_king(piece) and rules["flying"]:
            r, c = r0 + dr, c0 + dc
            while _on(r, c) and b[r * 8 + c] == ".":
                r, c = r + dr, c + dc
            if not _on(r, c):
                continue
            mid = r * 8 + c
            if side(b[mid]) == s or mid in captured:
                continue
            # any empty square beyond - but if some let the king keep capturing, it must use one of those
            lands = []
            lr, lc = r + dr, c + dc
            while _on(lr, lc) and b[lr * 8 + lc] == ".":
                lands.append(lr * 8 + lc)
                lr, lc = lr + dr, lc + dc
            subs = []
            for land in lands:
                nb = list(b)
                nb[land], nb[frm] = piece, "."
                o = []
                _jumps(nb, land, piece, rules, captured + [mid], path + [land], o, crowned)
                subs.append(o)
            going = [o for o in subs if any(len(m["path"]) > len(path) + 1 for m in o)]
            for o in (going or subs):
                out.extend(o)
            if lands:
                extended = True
        else:
            mr, mc, lr, lc = r0 + dr, c0 + dc, r0 + 2 * dr, c0 + 2 * dc
            if not _on(lr, lc):
                continue
            mid, land = mr * 8 + mc, lr * 8 + lc
            if b[mid] == "." or side(b[mid]) == s or mid in captured or b[land] != ".":
                continue
            extended = True
            nb = list(b)
            nb[frm] = "."
            if not is_king(piece) and lr == _crown_row(s):
                if not rules["mid_crown"]:              # English: crowning ends the move
                    out.append({"path": path + [land], "caps": captured + [mid], "crown": True})
                    continue
                king = piece.upper()                    # Russian: carry on as a king
                nb[land] = king
                _jumps(nb, land, king, rules, captured + [mid], path + [land], out, True)
                continue
            nb[land] = piece
            _jumps(nb, land, piece, rules, captured + [mid], path + [land], out, crowned)
    if not extended and captured:
        out.append({"path": path, "caps": captured, "crown": crowned})


def legal_moves(b, s, rules):
    """[{from, path, caps}] for side s. Captures are compulsory."""
    caps, simple = [], []
    for i in range(64):
        p = b[i]
        if side(p) != s:
            continue
        found = []
        _jumps(b, i, p, rules, [], [], found)
        caps += [{"from": i, **m} for m in found]
        if caps:
            continue
        r0, c0 = i // 8, i % 8
        for dr, dc in DIRS:
            if not is_king(p) and dr != _fwd(s):
                continue
            r, c = r0 + dr, c0 + dc
            while _on(r, c) and b[r * 8 + c] == ".":
                simple.append({"from": i, "path": [r * 8 + c], "caps": [], "crown": not is_king(p) and r == _crown_row(s)})
                if not (is_king(p) and rules["flying"]):
                    break
                r, c = r + dr, c + dc
    return caps or simple


def apply(b, m):
    nb = list(b)
    p, to = nb[m["from"]], m["path"][-1]
    nb[m["from"]] = "."
    for k in m["caps"]:
        nb[k] = "."
    row = to // 8
    crown = m.get("crown") or (p == "w" and row == 0) or (p == "b" and row == 7)
    nb[to] = p.upper() if crown else p
    return "".join(nb)


QUIET_DRAW = {"street": 30, "classic": 80}       # plies
LONE_KING_DRAW = 24


def equal_kings(b):
    ps = [p for p in b if p != "."]
    if not ps or not all(is_king(p) for p in ps):
        return False
    w = sum(1 for p in ps if side(p) == "w")
    return w == len(ps) - w and w in (1, 2)


def lone_king(b):
    for s, o in (("w", "b"), ("b", "w")):
        mine = [p for p in b if side(p) == s]
        theirs = [p for p in b if side(p) == o]
        if sum(1 for p in mine if is_king(p)) >= 3 and len(theirs) == 1 and is_king(theirs[0]):
            return True
    return False


def draw_reason(moves, rules_key, first):
    """Replay a game's moves; the draw reason for the final position, or None."""
    b, turn = initial(), first
    seen = {turn + b: 1}
    quiet = lone = 0
    for m in moves:
        piece = b[m["from"]]
        b = apply(b, m)
        turn = "b" if turn == "w" else "w"
        quiet = 0 if m["caps"] or not is_king(piece) else quiet + 1
        lone = lone + 1 if rules_key != "classic" and lone_king(b) else 0
        seen[turn + b] = seen.get(turn + b, 0) + 1
    if seen[turn + b] >= 3:
        return "same position three times"
    if rules_key != "classic" and equal_kings(b):
        return "only kings left, equal on both sides"
    if quiet >= QUIET_DRAW.get(rules_key, 30):
        return "40 moves each with no capture and no man moved" if rules_key == "classic" else "15 moves each with only kings moving"
    if lone >= LONE_KING_DRAW:
        return "three kings couldn't catch the lone king in 12 moves"
    return None


def find_move(b, s, rules, frm, path):
    """The legal move matching what the player sent, or None."""
    for m in legal_moves(b, s, rules):
        if m["from"] == frm and m["path"] == path:
            return m
    return None
