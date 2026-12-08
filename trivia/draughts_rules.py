"""Draughts rules on the server, for online matches (the same rules as
frontend/src/components/board/draughts.js). A board is a 64-character string,
index = row * 8 + col, row 0 at the top: "." empty, "w"/"b" men, "W"/"B" kings.
White starts at the bottom and moves up."""

RULES = {
    "street": {"flying": True, "men_back": True},
    "classic": {"flying": False, "men_back": False},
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


def _on(r, c):
    return 0 <= r < 8 and 0 <= c < 8


def _jumps(b, frm, piece, rules, captured, path, out):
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
            lr, lc = r + dr, c + dc
            while _on(lr, lc) and b[lr * 8 + lc] == ".":
                land = lr * 8 + lc
                nb = list(b)
                nb[land], nb[frm] = piece, "."
                extended = True
                _jumps(nb, land, piece, rules, captured + [mid], path + [land], out)
                lr, lc = lr + dr, lc + dc
        else:
            mr, mc, lr, lc = r0 + dr, c0 + dc, r0 + 2 * dr, c0 + 2 * dc
            if not _on(lr, lc):
                continue
            mid, land = mr * 8 + mc, lr * 8 + lc
            if b[mid] == "." or side(b[mid]) == s or mid in captured or b[land] != ".":
                continue
            extended = True
            crowns = not is_king(piece) and lr in (0, 7) and lr != (7 if s == "w" else 0)
            if crowns:                                  # crowning ends the move
                out.append({"path": path + [land], "caps": captured + [mid]})
                continue
            nb = list(b)
            nb[land], nb[frm] = piece, "."
            _jumps(nb, land, piece, rules, captured + [mid], path + [land], out)
    if not extended and captured:
        out.append({"path": path, "caps": captured})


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
                simple.append({"from": i, "path": [r * 8 + c], "caps": []})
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
    nb[to] = "W" if p == "w" and row == 0 else "B" if p == "b" and row == 7 else p
    return "".join(nb)


def find_move(b, s, rules, frm, path):
    """The legal move matching what the player sent, or None."""
    for m in legal_moves(b, s, rules):
        if m["from"] == frm and m["path"] == path:
            return m
    return None
