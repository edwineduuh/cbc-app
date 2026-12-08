"use client";
/* Playing one crossword: the grid fills the screen, a clue bar with arrows,
   an on-screen keyboard (a real keyboard works too), progress saved as you go.
   A finished word that's right turns gold and locks; the app knows from a
   short hash of each answer, and the server checks again before paying XP. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ChevronLeft, ChevronRight, Delete, Lightbulb, List, Loader2, X } from "lucide-react";
import { triviaApi } from "@/components/trivia/shared";
import { IconButton, ResultModal, SoundButton } from "@/components/board/ui";
import { INK } from "@/components/board/pieces";
import { sfx } from "@/components/board/sound";

export const CW = { bg: "#11202B", tile: "#F7EDD6", word: "#BFE8CB", cell: "#5CCB8A", gold: "#F2C14E", line: INK };
const ROWS = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];
const key = (r, c) => `${r},${c}`;

async function hashOf(text) {
  if (typeof crypto === "undefined" || !crypto.subtle) return null;
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
}

function cellsOf(w) {
  return Array.from({ length: w.len }, (_, i) => (w.d === "a" ? key(w.r, w.col + i) : key(w.r + i, w.col)));
}

export default function CrosswordPlayer({ id, onBack, onOpen, packName }) {
  const [P, setP] = useState(null);
  const [err, setErr] = useState("");
  const [letters, setLetters] = useState({});
  const [correct, setCorrect] = useState(() => new Set());
  const [revealed, setRevealed] = useState(() => new Set());
  const [sel, setSel] = useState(null);                 // { cell, dir }
  const [shake, setShake] = useState(null);             // { w, k }
  const [list, setList] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);               // { xp }
  const saveT = useRef(null);
  const lettersRef = useRef(letters);
  useEffect(() => { lettersRef.current = letters; }, [letters]);

  useEffect(() => {
    let live = true;
    triviaApi(`crosswords/${id}/`).then((d) => {
      if (!live) return;
      setP(d); setLetters(d.letters || {}); setCorrect(new Set(d.correct || []));
      const first = d.words.find((_, i) => !(d.correct || []).includes(i)) || d.words[0];
      setSel({ cell: key(first.r, first.col), dir: first.d });
    }).catch((e) => setErr(e.message));
    return () => { live = false; clearTimeout(saveT.current); };
  }, [id]);

  const words = useMemo(() => P?.words || [], [P]);
  const cells = useMemo(() => {
    const m = {};
    words.forEach((w, i) => cellsOf(w).forEach((k, j) => {
      m[k] = m[k] || { words: {} };
      m[k].words[w.d] = i;
      if (j === 0) m[k].n = w.n;
    }));
    return m;
  }, [words]);
  const locked = useCallback((k) => Object.values(cells[k]?.words || {}).some((i) => correct.has(i)), [cells, correct]);
  const order = useMemo(() => [...words.keys()].sort((a, b) => (words[a].d === words[b].d ? words[a].n - words[b].n : words[a].d === "a" ? -1 : 1)), [words]);

  const wi = sel && cells[sel.cell] ? (cells[sel.cell].words[sel.dir] ?? Object.values(cells[sel.cell].words)[0]) : null;
  const W = wi != null ? words[wi] : null;
  const wordCells = useMemo(() => (W ? cellsOf(W) : []), [W]);

  const save = useCallback((now) => {
    clearTimeout(saveT.current);
    const go = () => triviaApi(`crosswords/${id}/save/`, { method: "POST", body: { letters: lettersRef.current } })
      .then((r) => {
        setCorrect(new Set(r.correct));
        if (r.solved) setDone((d) => d || { xp: r.xp });
      }).catch(() => {});
    if (now) go(); else saveT.current = setTimeout(go, 1200);
  }, [id]);

  const goWord = useCallback((i, from = correct) => {
    const w = words[i];
    const cs = cellsOf(w);
    const empty = cs.find((k) => !lettersRef.current[k]) || cs[0];
    setSel({ cell: empty, dir: w.d });
    if (from.has(i)) setNote("");
  }, [words, correct]);

  const nextUnsolved = useCallback((after, sol) => {
    const pos = order.indexOf(after);
    for (let s = 1; s <= order.length; s++) {
      const i = order[(pos + s) % order.length];
      if (!sol.has(i)) return i;
    }
    return null;
  }, [order]);

  // A word is complete: is it right?
  const checkWords = useCallback(async (idxs, L) => {
    let sol = new Set(correct);
    let wrong = null;
    for (const i of idxs) {
      if (sol.has(i)) continue;
      const w = words[i];
      const guess = cellsOf(w).map((k) => L[k] || "").join("");
      if (guess.length !== w.len) continue;
      const h = await hashOf(`${P.id}:${i}:${guess}`);
      if (h == null) continue;                     // no hashing here: the server decides on save
      if (h === w.h) sol = new Set([...sol, i]);
      else wrong = i;
    }
    if (sol.size > correct.size) {
      setCorrect(sol);
      sfx(sol.size === words.length ? "win" : "star");
      if (sol.size === words.length) { save(true); return; }
      const n = nextUnsolved(idxs.find((i) => sol.has(i)), sol);
      if (n != null) setTimeout(() => goWord(n, sol), 650);
    } else if (wrong != null) {
      sfx("wrong");
      setShake({ w: wrong, k: Date.now() });
      setTimeout(() => setShake(null), 600);
    }
  }, [correct, words, P, save, nextUnsolved, goWord]);

  const type = useCallback((ch) => {
    if (!sel || !W || done) return;
    // Solved squares can't change. Typing the letter that's already there just
    // steps over it (people type whole words); any other letter goes into the
    // next square that is still open.
    let at = wordCells.indexOf(sel.cell);
    while (at < wordCells.length && locked(wordCells[at])) {
      if (lettersRef.current[wordCells[at]] === ch) {
        if (wordCells[at + 1]) setSel({ cell: wordCells[at + 1], dir: W.d });
        return;
      }
      at += 1;
    }
    if (at >= wordCells.length) return;
    const cell = wordCells[at];
    const L = { ...lettersRef.current, [cell]: ch };
    setLetters(L); lettersRef.current = L;
    sfx("select");
    const nxt = wordCells[at + 1];
    if (nxt) setSel({ cell: nxt, dir: W.d });
    else setSel({ cell, dir: W.d });
    checkWords(Object.values(cells[cell].words), L);
    save();
  }, [sel, W, wordCells, locked, cells, checkWords, save, done]);

  const back = useCallback(() => {
    if (!sel || !W || done) return;
    const L = { ...lettersRef.current };
    let k = sel.cell;
    if (!L[k] || locked(k)) {
      const at = wordCells.indexOf(k);
      const prev = wordCells.slice(0, at).reverse().find((x) => !locked(x));
      if (!prev) return;
      k = prev;
      setSel({ cell: k, dir: W.d });
    }
    if (locked(k)) return;
    delete L[k];
    setLetters(L); lettersRef.current = L;
    save();
  }, [sel, W, wordCells, locked, save, done]);

  const step = useCallback((d) => {
    if (wi == null) return;
    const pos = order.indexOf(wi);
    goWord(order[(pos + d + order.length) % order.length]);
  }, [wi, order, goWord]);

  const tapCell = (k) => {
    const ws = cells[k]?.words;
    if (!ws) return;
    if (sel?.cell === k && ws.a != null && ws.d != null) setSel({ cell: k, dir: sel.dir === "a" ? "d" : "a" });
    else setSel({ cell: k, dir: ws[sel?.dir] != null ? sel.dir : ws.a != null ? "a" : "d" });
    sfx("select");
  };

  useEffect(() => {
    const h = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || list) return;
      if (/^[a-zA-Z]$/.test(e.key)) { e.preventDefault(); type(e.key.toUpperCase()); }
      else if (e.key === "Backspace") { e.preventDefault(); back(); }
      else if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); step(e.shiftKey ? -1 : 1); }
      else if (e.key.startsWith("Arrow") && sel) {
        e.preventDefault();
        const [r, c] = sel.cell.split(",").map(Number);
        const [dr, dc] = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
        for (let s = 1; s < 15; s++) {
          const k = key(r + dr * s, c + dc * s);
          if (cells[k]) { setSel({ cell: k, dir: cells[k].words[dr ? "d" : "a"] != null ? (dr ? "d" : "a") : sel.dir }); break; }
        }
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [type, back, step, sel, cells, list]);

  const reveal = async () => {
    if (!sel || busy || locked(sel.cell)) return;
    setBusy(true); setNote("");
    try {
      const r = await triviaApi(`crosswords/${id}/reveal/`, { method: "POST", body: { cell: sel.cell } });
      const L = { ...lettersRef.current, [sel.cell]: r.letter };
      setLetters(L); lettersRef.current = L;
      setRevealed((s) => new Set([...s, sel.cell]));
      sfx("pop");
      checkWords(Object.values(cells[sel.cell].words), L);
      save();
    } catch (e) { setNote(e.message); sfx("wrong"); } finally { setBusy(false); }
  };

  if (err) return <Shell onBack={onBack} title="Crossword"><p className="m-auto font-bold opacity-80 px-6 text-center">{err}</p></Shell>;
  if (!P) return <Shell onBack={onBack} title="Crossword"><Loader2 className="m-auto w-8 h-8 animate-spin" /></Shell>;

  const solvedCount = correct.size;
  const clue = W ? `${W.n} ${W.d === "a" ? "Across" : "Down"}` : "";
  return (
    <Shell onBack={onBack} title={`${packName} · ${P.number}`} sub={`${P.title} · ${solvedCount}/${words.length} words`}
      actions={<IconButton onClick={() => setList(true)} label="All clues"><List className="w-5 h-5" /></IconButton>}>
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row lg:gap-6 lg:px-6 lg:pb-6">
        {/* grid */}
        <div className="flex-1 min-h-0 flex items-center justify-center p-2 sm:p-4" style={{ containerType: "size" }}>
          <div className="grid" style={{ width: `min(100cqw, calc(100cqh * ${P.width} / ${P.height}))`, aspectRatio: `${P.width} / ${P.height}`,
            gridTemplateColumns: `repeat(${P.width}, 1fr)`, gridTemplateRows: `repeat(${P.height}, 1fr)`, gap: "3px" }}>
            {Array.from({ length: P.width * P.height }, (_, n) => {
              const r = Math.floor(n / P.width), c = n % P.width, k = key(r, c), cell = cells[k];
              if (!cell) return <span key={k} />;
              const gold = locked(k), inWord = wordCells.includes(k), here = sel?.cell === k;
              const shaking = shake && wordCells.length && cellsOf(words[shake.w]).includes(k);
              return (
                <motion.button key={k} onClick={() => tapCell(k)} aria-label={`square ${k}`}
                  initial={{ scale: 0.4, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1, rotateX: gold ? [0, 90, 0] : 0, x: shaking ? [0, -5, 5, -3, 0] : 0 }}
                  transition={{ delay: shaking ? 0 : gold ? 0 : (r + c) * 0.025, duration: gold ? 0.5 : 0.4 }}
                  className="relative rounded-[18%] flex items-center justify-center select-none"
                  style={{ background: gold ? CW.gold : here ? CW.cell : inWord ? CW.word : CW.tile, border: `2px solid ${CW.line}`,
                    boxShadow: `0 2px 0 ${CW.line}`, color: INK, containerType: "inline-size" }}>
                  {cell.n && <span className="absolute left-[7%] top-[2%] font-black leading-none" style={{ fontSize: "24cqw" }}>{cell.n}</span>}
                  <span className="font-black leading-none" style={{ fontSize: "58cqw" }}>{letters[k] || ""}</span>
                  {revealed.has(k) && <span className="absolute right-0 top-0 w-[28%] h-[28%]" style={{ background: "#E5484D", clipPath: "polygon(0 0,100% 0,100% 100%)", borderTopRightRadius: "30%" }} />}
                </motion.button>
              );
            })}
          </div>
        </div>

        {/* clue + keyboard */}
        <aside className="shrink-0 lg:w-[400px] flex flex-col gap-2 px-2 sm:px-4 lg:px-0 pb-3 lg:justify-center">
          <div className="flex items-stretch gap-2">
            <button onClick={() => step(-1)} className="w-12 rounded-2xl flex items-center justify-center shrink-0" style={{ background: "rgba(255,255,255,0.1)" }} aria-label="Previous clue"><ChevronLeft className="w-6 h-6" /></button>
            <button onClick={() => setList(true)} className="flex-1 min-w-0 rounded-2xl px-3 py-2.5 text-left" style={{ background: "#26407A" }}>
              <span className="block text-[11px] font-black tracking-widest opacity-75">{clue}{W && correct.has(wi) ? " · SOLVED" : ""}</span>
              <span className="block font-bold leading-snug">{W?.c} <span className="opacity-70">({W?.e})</span></span>
            </button>
            <button onClick={() => step(1)} className="w-12 rounded-2xl flex items-center justify-center shrink-0" style={{ background: "rgba(255,255,255,0.1)" }} aria-label="Next clue"><ChevronRight className="w-6 h-6" /></button>
          </div>
          <div className="flex items-center gap-2 min-h-[28px]">
            <button onClick={reveal} disabled={busy || !sel || locked(sel?.cell)} className="rounded-xl px-3 py-1.5 text-sm font-black flex items-center gap-1.5 disabled:opacity-40" style={{ background: "rgba(255,255,255,0.1)" }}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lightbulb className="w-4 h-4" />} Reveal letter <span className="opacity-70">{P.reveal_xp} XP</span>
            </button>
            {note && <span className="text-xs font-bold" style={{ color: "#FFB4B4" }}>{note}</span>}
          </div>
          <div className="flex flex-col gap-1.5 select-none">
            {ROWS.map((row, ri) => (
              <div key={row} className="flex gap-1 justify-center">
                {[...row].map((ch) => (
                  <motion.button key={ch} whileTap={{ y: 3, boxShadow: `0 0 0 ${INK}` }} onClick={() => type(ch)}
                    className="flex-1 max-w-[46px] h-12 sm:h-[52px] rounded-xl text-xl font-black" style={{ background: CW.tile, color: INK, border: `2px solid ${INK}`, boxShadow: `0 3px 0 ${INK}` }}>{ch}</motion.button>
                ))}
                {ri === 2 && (
                  <motion.button whileTap={{ y: 3 }} onClick={back} aria-label="Delete"
                    className="flex-[1.6] max-w-[72px] h-12 sm:h-[52px] rounded-xl flex items-center justify-center" style={{ background: "#3A4A63", border: `2px solid ${INK}`, boxShadow: `0 3px 0 ${INK}` }}><Delete className="w-6 h-6" /></motion.button>
                )}
              </div>
            ))}
          </div>
        </aside>
      </div>

      <AnimatePresence>
        {list && (
          <motion.div className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center" style={{ background: "rgba(5,10,20,0.6)" }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setList(false)}>
            <motion.div onClick={(e) => e.stopPropagation()} initial={{ y: 40 }} animate={{ y: 0 }} exit={{ y: 40 }}
              className="w-full sm:max-w-lg max-h-[80vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5" style={{ background: "#16293A" }}>
              <div className="flex items-center mb-3">
                <h2 className="text-xl font-black flex-1">Clues</h2>
                <IconButton onClick={() => setList(false)} label="Close"><X className="w-5 h-5" /></IconButton>
              </div>
              {["a", "d"].map((d) => (
                <div key={d} className="mb-4">
                  <p className="text-xs font-black tracking-widest opacity-60 mb-1.5">{d === "a" ? "ACROSS" : "DOWN"}</p>
                  {order.filter((i) => words[i].d === d).map((i) => (
                    <button key={i} onClick={() => { goWord(i); setList(false); }} className="w-full text-left flex gap-2 py-1.5 px-2 rounded-lg"
                      style={{ background: i === wi ? "rgba(92,203,138,0.18)" : "transparent", opacity: correct.has(i) ? 0.5 : 1 }}>
                      <b className="w-7 shrink-0">{words[i].n}</b>
                      <span className={correct.has(i) ? "line-through" : ""}>{words[i].c} <span className="opacity-60">({words[i].e})</span></span>
                    </button>
                  ))}
                </div>
              ))}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {done && (
        <ResultModal kind="win" title="Crossword solved!" xp={done.xp}
          sub={done.xp ? `${words.length} words. ${P.setter ? `Set by ${P.setter}.` : ""}` : "You've solved this one before, so no XP this time."}
          say={P.next ? "Ready for the next one?" : "That's the whole pack. Try a harder pack!"}
          onNext={P.next ? () => onOpen(P.next) : null} nextLabel="Next crossword" onMenu={onBack}
          />
      )}
    </Shell>
  );
}

export function Shell({ onBack, title, sub, actions, children }) {
  return (
    <motion.div className="fixed inset-0 z-[90] flex flex-col text-white overflow-hidden" style={{ background: CW.bg }} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <header className="flex items-center gap-2 px-3 sm:px-5 pt-3 pb-1 shrink-0">
        <IconButton onClick={onBack} label="Back"><ArrowLeft className="w-5 h-5" /></IconButton>
        <div className="flex-1 min-w-0 px-1">
          <h1 className="text-lg sm:text-xl font-black truncate leading-tight">{title}</h1>
          {sub && <p className="text-xs font-bold opacity-60 truncate">{sub}</p>}
        </div>
        <SoundButton />
        {actions}
      </header>
      {children}
    </motion.div>
  );
}
