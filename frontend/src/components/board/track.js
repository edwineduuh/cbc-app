/* Gives every piece on the board a lasting id, so the board can slide a piece
   from square to square instead of making it vanish and reappear. Works for any
   game: a board is 64 cells of piece codes (or null). */
import { useCallback, useState } from "react";

const dist = (a, b) => Math.abs((a >> 3) - (b >> 3)) + Math.abs((a & 7) - (b & 7));

/** prev: [{id, sq, code}] -> { list, gone: pieces that left the board, next } */
export function track(prev, board, sideOf, next = 0) {
  const kept = [], loose = [];
  for (const p of prev) (board[p.sq] === p.code ? kept : loose).push(p);
  const taken = new Set(kept.map((p) => p.sq));
  const list = [...kept];
  const arrivals = [];
  board.forEach((code, sq) => { if (code && !taken.has(sq)) arrivals.push(sq); });
  // Same piece first (a move), then same side (a promotion or a crowning).
  for (const pass of ["code", "side"]) {
    for (let k = arrivals.length - 1; k >= 0; k--) {
      const sq = arrivals[k], code = board[sq];
      let best = -1;
      loose.forEach((p, j) => {
        const ok = pass === "code" ? p.code === code : sideOf(p.code) === sideOf(code);
        if (ok && (best < 0 || dist(p.sq, sq) < dist(loose[best].sq, sq))) best = j;
      });
      if (best >= 0) {
        list.push({ id: loose[best].id, sq, code });
        loose.splice(best, 1);
        arrivals.splice(k, 1);
      }
    }
  }
  for (const sq of arrivals) list.push({ id: `n${next++}`, sq, code: board[sq] });
  return { list, gone: loose, next };
}

/** Pieces with ids plus the capture effects to play. setBoard(cells) after every change. */
export function usePieces(cells, sideOf) {
  const [st, setSt] = useState(() => ({ ...track([], cells, sideOf), fx: [] }));
  const setBoard = useCallback((board) => setSt((s) => {
    const t = track(s.list, board, sideOf, s.next);
    const fx = [...s.fx, ...t.gone.map((g) => ({ key: g.id, sq: g.sq, code: g.code }))].slice(-8);
    return { list: t.list, next: t.next, fx };
  }), [sideOf]);
  return [st.list, st.fx, setBoard];
}
