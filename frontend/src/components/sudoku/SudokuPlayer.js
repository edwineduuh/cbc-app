"use client";
/* Playing one sudoku: the grid fills the screen, a number pad, notes, undo,
   erase, and hints that explain the step (they cost XP). A wrong number shows
   red straight away; right numbers lock. Progress is saved as you go. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Eraser, Lightbulb, Loader2, Pause, Pencil, Play, Undo2, X } from "lucide-react";
import { triviaApi } from "@/components/trivia/shared";
import { IconButton, ResultModal } from "@/components/board/ui";
import { INK } from "@/components/board/pieces";
import { sfx } from "@/components/board/sound";
import { CW, Shell } from "@/components/crossword/CrosswordPlayer";

export const SD = { ...CW, mine: "#2B5F9E", wrong: "#E5484D", same: "#BFD7F2", area: "#E8D5A6" };
const row = (i) => Math.floor(i / 9), col = (i) => i % 9;
const box = (i) => Math.floor(row(i) / 3) * 3 + Math.floor(col(i) / 3);
const sees = (a, b) => a !== b && (row(a) === row(b) || col(a) === col(b) || box(a) === box(b));
const PEERS = Array.from({ length: 81 }, (_, i) => Array.from({ length: 81 }, (_, j) => j).filter((j) => sees(i, j)));
const UNITS = [
  ...Array.from({ length: 9 }, (_, r) => Array.from({ length: 9 }, (_, c) => r * 9 + c)),
  ...Array.from({ length: 9 }, (_, c) => Array.from({ length: 9 }, (_, r) => r * 9 + c)),
  ...Array.from({ length: 9 }, (_, b) => Array.from({ length: 9 }, (_, k) => (Math.floor(b / 3) * 3 + Math.floor(k / 3)) * 9 + (b % 3) * 3 + (k % 3))),
];

function decode(id, key) {
  const raw = atob(key);
  return Array.from(raw, (ch, k) => (((ch.charCodeAt(0) - 48 - ((id * 7 + k * 13) % 10)) % 10) + 10) % 10);
}

export const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export default function SudokuPlayer({ id, levelName, onBack, onOpen }) {
  const [P, setP] = useState(null);
  const [err, setErr] = useState("");
  const [grid, setGrid] = useState([]);
  const [notes, setNotes] = useState({});              // { cell: "128" }
  const [sel, setSel] = useState(null);
  const [pencil, setPencil] = useState(false);
  const [mistakes, setMistakes] = useState(0);
  const [paused, setPaused] = useState(false);
  const [over, setOver] = useState(false);            // 3rd mistake: game over
  const [hintsUsed, setHintsUsed] = useState(0);
  const [revived, setRevived] = useState(false);
  const [secs, setSecs] = useState(0);
  const [history, setHistory] = useState([]);
  const [hint, setHint] = useState(null);              // { cell, text, focus, wrong }
  const [hinted, setHinted] = useState(() => new Set());
  const [flash, setFlash] = useState(null);            // { cells, k }
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [done, setDone] = useState(null);
  const saveT = useRef(null);
  const stateRef = useRef({});

  useEffect(() => {
    let live = true;
    triviaApi(`sudoku/${id}/`).then((d) => {
      if (!live) return;
      const sol = decode(d.id, d.key);
      setP({ ...d, sol, given: Array.from(d.givens, (c) => c !== "0") });
      setGrid(Array.from(d.grid, Number)); setNotes(d.notes || {});
      setMistakes(d.mistakes || 0); setSecs(d.seconds || 0); setHintsUsed(d.hints || 0); setRevived(!!d.revived);
      if ((d.mistakes || 0) >= (d.max_mistakes || 3) && !d.solved) setOver(true);
      setSel(Array.from(d.grid).findIndex((c) => c === "0"));
    }).catch((e) => setErr(e.message));
    return () => { live = false; };
  }, [id]);

  useEffect(() => { stateRef.current = { grid, notes, mistakes, secs }; }, [grid, notes, mistakes, secs]);

  const solved = !!P && grid.length === 81 && grid.every((v, i) => v === P.sol[i]);
  const running = !!P && !solved && !done && !paused && !over;
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => { if (!document.hidden) setSecs((s) => s + 1); }, 1000);
    return () => clearInterval(t);
  }, [running]);

  const save = useCallback((now) => {
    clearTimeout(saveT.current);
    const go = () => {
      const s = stateRef.current;
      return triviaApi(`sudoku/${id}/save/`, { method: "POST", body: { grid: s.grid.join(""), notes: s.notes, mistakes: s.mistakes, seconds: s.secs } })
        .then((r) => { if (r.solved && r.xp !== undefined) setDone((d) => d || { xp: r.xp }); })
        .catch(() => {});
    };
    if (now) go(); else saveT.current = setTimeout(go, 1500);
  }, [id]);
  useEffect(() => () => { clearTimeout(saveT.current); }, []);

  const locked = useCallback((i) => !P || P.given[i] || grid[i] === P.sol[i], [P, grid]);
  const remaining = useMemo(() => {
    const n = Array(10).fill(9);
    if (P) grid.forEach((v, i) => { if (v && v === P.sol[i]) n[v] -= 1; });
    return n;
  }, [grid, P]);

  const remember = useCallback((at) => setHistory((h) => [...h.slice(-200), { grid, notes, at }]), [grid, notes]);

  const put = useCallback((d, at = sel, fromHint = false) => {
    if (!P || at == null || at < 0 || done || paused || over || locked(at)) return;
    if (pencil && !fromHint) {
      remember(at);
      const cur = notes[at] || "";
      const nx = cur.includes(d) ? cur.replace(String(d), "") : [...cur, String(d)].sort().join("");
      setNotes((n) => { const o = { ...n }; if (nx) o[at] = nx; else delete o[at]; return o; });
      setGrid((g) => { if (!g[at]) return g; const o = [...g]; o[at] = 0; return o; });
      sfx("select"); save();
      return;
    }
    remember(at);
    const g = [...grid]; g[at] = d;
    const n = { ...notes }; delete n[at];
    if (d === P.sol[at]) {
      PEERS[at].forEach((p) => { if (n[p]?.includes(d)) { const s = n[p].replace(String(d), ""); if (s) n[p] = s; else delete n[p]; } });
      const full = UNITS.filter((u) => u.includes(at) && u.every((i) => g[i] === P.sol[i])).flat();
      if (full.length) setFlash({ cells: new Set(full), k: Date.now() });
      if (g.every((v, i) => v === P.sol[i])) { sfx("win"); setTimeout(() => save(true), 0); }
      else sfx(full.length ? "star" : "pop");
    } else {
      const m = mistakes + 1;
      setMistakes(m); sfx("wrong");
      stateRef.current = { ...stateRef.current, mistakes: m };
      if (m >= (P.max_mistakes || 3)) { setOver(true); setTimeout(() => save(true), 0); }
    }
    setGrid(g); setNotes(n);
    if (!fromHint) setHint(null);
    save();
  }, [P, sel, done, paused, over, mistakes, locked, pencil, notes, grid, remember, save]);

  const erase = useCallback(() => {
    if (sel == null || locked(sel) || (!grid[sel] && !notes[sel])) return;
    remember(sel);
    setGrid((g) => { const o = [...g]; o[sel] = 0; return o; });
    setNotes((n) => { const o = { ...n }; delete o[sel]; return o; });
    sfx("select"); save();
  }, [sel, locked, grid, notes, remember, save]);

  const undo = useCallback(() => {
    const last = history[history.length - 1];
    if (!last || done) return;
    setHistory((h) => h.slice(0, -1));
    // takes back exactly the last move: a number (right or wrong), a note or an erase
    setGrid(last.grid);
    setNotes(last.notes);
    if (last.at != null) setSel(last.at);
    setFlash(null);
    sfx("select"); save();
  }, [history, done, save]);

  const restart = async () => {
    setBusy(true); setNote("");
    try {
      await triviaApi(`sudoku/${id}/restart/`, { method: "POST" });
      const g = Array.from(P.givens, Number);
      setGrid(g); setNotes({}); setMistakes(0); setSecs(0); setHistory([]); setHinted(new Set()); setHint(null);
      setOver(false); setRevived(false); setFlash(null);
      stateRef.current = { grid: g, notes: {}, mistakes: 0, secs: 0 };
      sfx("pop");
    } catch (e) { setNote(e.message); } finally { setBusy(false); }
  };
  const revive = async () => {
    setBusy(true); setNote("");
    try {
      const r = await triviaApi(`sudoku/${id}/revive/`, { method: "POST" });
      setMistakes(r.mistakes); stateRef.current = { ...stateRef.current, mistakes: r.mistakes };
      setRevived(true); setOver(false); setP((p) => ({ ...p, xp: r.xp })); sfx("star");
    } catch (e) { setNote(e.message); } finally { setBusy(false); }
  };

  const askHint = async () => {
    if (busy || done || paused || over) return;
    setBusy(true); setNote("");
    try {
      const h = await triviaApi(`sudoku/${id}/hint/`, { method: "POST", body: { grid: grid.join("") } });
      setHint(h); setSel(h.cell);
      if (h.hints_used != null) setHintsUsed(h.hints_used);
      setP((p) => ({ ...p, xp: h.xp }));
      if (!h.wrong) { setHinted((s) => new Set([...s, h.cell])); put(h.digit, h.cell, true); }
      else sfx("wrong");
    } catch (e) { setNote(e.message); sfx("wrong"); } finally { setBusy(false); }
  };

  useEffect(() => {
    const h = (e) => {
      if (e.altKey || done || paused || over) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); return; }
      if (e.ctrlKey || e.metaKey) return;
      if (/^[1-9]$/.test(e.key)) { e.preventDefault(); put(Number(e.key)); }
      else if (["Backspace", "Delete", "0"].includes(e.key)) { e.preventDefault(); erase(); }
      else if (e.key.toLowerCase() === "n") setPencil((p) => !p);
      else if (e.key.startsWith("Arrow")) {
        e.preventDefault();
        const [dr, dc] = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key] || [0, 0];
        setSel((s) => { const at = s == null || s < 0 ? 40 : s; return ((row(at) + dr + 9) % 9) * 9 + ((col(at) + dc + 9) % 9); });
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [put, erase, undo, done, paused, over]);

  const leave = () => { save(true); onBack(); };

  if (err) return <Shell onBack={onBack} title="Sudoku"><p className="m-auto font-bold opacity-80 px-6 text-center">{err}</p></Shell>;
  if (!P) return <Shell onBack={onBack} title="Sudoku"><Loader2 className="m-auto w-8 h-8 animate-spin" /></Shell>;

  const selVal = sel != null && sel >= 0 ? grid[sel] : 0;
  const focus = hint ? new Set(hint.focus) : null;

  return (
    <Shell onBack={leave} title={`${levelName} · ${P.number}`} sub={`${clock(secs)} · Mistakes ${mistakes}/${P.max_mistakes || 3}`}
      actions={!done && !over && <IconButton onClick={() => setPaused((x) => !x)} label={paused ? "Resume" : "Pause"}>{paused ? <Play className="w-5 h-5" /> : <Pause className="w-5 h-5" />}</IconButton>}>
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row lg:gap-8 lg:px-6 lg:pb-6">
        {/* grid */}
        <div className="relative flex-1 min-h-0 flex items-center justify-center p-2 sm:p-4" style={{ containerType: "size" }}>
          {paused && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4" style={{ background: SD.bg }}>
              <p className="text-3xl font-black">Paused</p>
              <p className="font-bold opacity-70">{clock(secs)} · Mistakes {mistakes}/{P.max_mistakes || 3}</p>
              <button onClick={() => setPaused(false)} className="rounded-2xl px-8 py-3 font-black text-lg flex items-center gap-2" style={{ background: SD.cell, color: INK }}><Play className="w-5 h-5" /> Resume</button>
            </div>
          )}
          <div className="grid grid-cols-3 rounded-2xl" style={{ width: "min(100cqw, 100cqh)", aspectRatio: "1", gap: "5px", padding: "5px", background: INK }}>
            {Array.from({ length: 9 }, (_, b) => (
              <div key={b} className="grid grid-cols-3 grid-rows-3" style={{ gap: "2px" }}>
                {Array.from({ length: 9 }, (_, k) => {
                  const i = (Math.floor(b / 3) * 3 + Math.floor(k / 3)) * 9 + (b % 3) * 3 + (k % 3);
                  const v = grid[i], given = P.given[i], wrong = v && v !== P.sol[i];
                  const here = sel === i, area = sel != null && sel >= 0 && sees(sel, i), same = selVal && v === selVal && !wrong;
                  const lit = flash?.cells.has(i), hintCell = hint?.cell === i, inFocus = focus?.has(i);
                  const bg = here ? SD.cell : hintCell ? SD.gold : same ? SD.same : inFocus ? "#F5D98E" : area ? SD.area : SD.tile;
                  return (
                    <motion.button key={`${i}-${lit ? flash.k : 0}`} onClick={() => { setSel(i); sfx("select"); }} aria-label={`row ${row(i) + 1} column ${col(i) + 1}`}
                      initial={lit ? { scale: 1 } : { scale: 0.5, opacity: 0 }}
                      animate={lit ? { scale: [1, 1.12, 1], backgroundColor: [bg, SD.gold, bg] } : { scale: 1, opacity: 1, x: wrong && here ? [0, -4, 4, -2, 0] : 0 }}
                      transition={lit ? { duration: 0.6, delay: (row(i) + col(i)) * 0.02 } : { duration: 0.3, delay: lit ? 0 : (row(i) + col(i)) * 0.012 }}
                      className="relative rounded-[14%] flex items-center justify-center select-none"
                      style={{ background: bg, color: wrong ? SD.wrong : given ? INK : SD.mine, containerType: "inline-size" }}>
                      {v ? <span className={given ? "font-black" : "font-bold"} style={{ fontSize: "62cqw", lineHeight: 1 }}>{v}</span>
                        : notes[i] ? (
                          <span className="grid grid-cols-3 grid-rows-3 w-full h-full p-[6%]">
                            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                              <span key={n} className="flex items-center justify-center font-bold leading-none"
                                style={{ fontSize: "26cqw", color: selVal === n ? SD.mine : "#6B6352" }}>{notes[i].includes(n) ? n : ""}</span>
                            ))}
                          </span>
                        ) : null}
                      {hinted.has(i) && <span className="absolute right-0 top-0 w-[24%] h-[24%]" style={{ background: SD.gold, clipPath: "polygon(0 0,100% 0,100% 100%)", borderTopRightRadius: "30%" }} />}
                    </motion.button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        {/* tools + pad */}
        <aside className="shrink-0 lg:w-[380px] flex flex-col gap-2.5 px-2 sm:px-4 lg:px-0 pb-3 lg:justify-center">
          <AnimatePresence>
            {hint && (
              <motion.div initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }}
                className="rounded-2xl px-3 py-2.5 flex gap-2 items-start" style={{ background: hint.wrong ? "#5A2630" : "#26407A" }}>
                <Lightbulb className="w-4 h-4 mt-0.5 shrink-0" color={SD.gold} />
                <p className="text-sm font-bold leading-snug flex-1">{hint.text}</p>
                <button onClick={() => setHint(null)} aria-label="Close hint" className="opacity-70 shrink-0"><X className="w-4 h-4" /></button>
              </motion.div>
            )}
          </AnimatePresence>
          <div className="grid grid-cols-4 gap-2">
            <Tool label="Undo" icon={Undo2} onClick={undo} off={!history.length} />
            <Tool label="Erase" icon={Eraser} onClick={erase} off={sel == null || locked(sel)} />
            <Tool label={pencil ? "Notes on" : "Notes"} icon={Pencil} on={pencil} onClick={() => { setPencil((p) => !p); sfx("select"); }} />
            <Tool label={P.premium ? `Hint · ${Math.max(0, (P.max_hints || 3) - hintsUsed)} left` : "Hint · 1 free a day"} icon={busy ? Loader2 : Lightbulb} spin={busy} onClick={askHint}
              off={busy || (P.premium && hintsUsed >= (P.max_hints || 3))} />
          </div>
          {note && <p className="text-xs font-bold text-center" style={{ color: "#FFB4B4" }}>{note}</p>}
          <div className="grid grid-cols-9 lg:grid-cols-3 gap-1.5 lg:gap-2.5 select-none">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => {
              const left = remaining[d];
              return (
                <motion.button key={d} whileTap={{ y: 3, boxShadow: `0 0 0 ${INK}` }} onClick={() => put(d)} disabled={!left}
                  className="relative h-14 sm:h-16 lg:h-20 rounded-xl lg:rounded-2xl flex flex-col items-center justify-center disabled:opacity-25"
                  style={{ background: pencil ? "#DCE8F7" : SD.tile, color: INK, border: `2px solid ${INK}`, boxShadow: `0 3px 0 ${INK}` }}>
                  <span className={`font-black leading-none ${pencil ? "text-xl lg:text-2xl" : "text-2xl sm:text-3xl lg:text-4xl"}`}>{d}</span>
                  <span className="text-[10px] font-bold opacity-55 leading-none mt-0.5">{left || ""}</span>
                </motion.button>
              );
            })}
          </div>
        </aside>
      </div>

      {over && !done && (
        <ResultModal kind="loss" title="Game over"
          sub={`That was mistake number ${P.max_mistakes || 3}. Start the puzzle again from the beginning${revived ? "." : `, or use a second chance for ${P.revive_xp || 20} XP and keep going.`}`}
          say={note || (revived ? "You've used your second chance on this one." : "One more chance: one more mistake ends it.")}
          onAgain={restart} againLabel="Start again"
          onNext={revived ? null : revive} nextLabel={`Second chance · ${P.revive_xp || 20} XP`} onMenu={leave} />
      )}
      {done && (
        <ResultModal kind="win" title="Sudoku solved!" xp={done.xp}
          sub={done.xp ? `${clock(secs)} · ${mistakes} mistake${mistakes === 1 ? "" : "s"} · ${hinted.size} hint${hinted.size === 1 ? "" : "s"}` : "You've solved this one before, so no XP this time."}
          say={mistakes === 0 && hinted.size === 0 ? "Not a single mistake. Sharp!" : P.next ? "Ready for the next one?" : "That's the whole level. Try a harder one!"}
          onNext={P.next ? () => onOpen(P.next) : null} nextLabel="Next sudoku" onMenu={leave} />
      )}
    </Shell>
  );
}

function Tool({ label, icon: Icon, on, off, spin, onClick }) {
  return (
    <motion.button whileTap={{ y: 2 }} onClick={onClick} disabled={off}
      className="rounded-2xl py-2 flex flex-col items-center gap-0.5 text-[11px] sm:text-xs font-black disabled:opacity-40"
      style={{ background: on ? SD.cell : "rgba(255,255,255,0.1)", color: on ? INK : "#fff" }}>
      <Icon className={`w-5 h-5 ${spin ? "animate-spin" : ""}`} />{label}
    </motion.button>
  );
}
