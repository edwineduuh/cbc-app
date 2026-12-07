"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { WORDS5 } from "../data";
import { Hud, pick, sfx, PANEL } from "../kit";

const ROWS = 6;
const WORDS_PER_RUN = 3;
const KEYS = ["QWERTYUIOP", "ASDFGHJKL", "⏎ZXCVBNM⌫"];

function grade(guess, answer) {
  const res = Array(5).fill("miss");
  const left = {};
  for (let i = 0; i < 5; i++) {
    if (guess[i] === answer[i]) res[i] = "hit";
    else left[answer[i]] = (left[answer[i]] || 0) + 1;
  }
  for (let i = 0; i < 5; i++) {
    if (res[i] !== "hit" && left[guess[i]]) { res[i] = "near"; left[guess[i]]--; }
  }
  return res;
}
const COL = { hit: "#1d8f57", near: "#C99A2E", miss: "#2A3B52" };

/* Find the hidden 5-letter word in six tries. Green = right spot, gold = in
   the word but somewhere else. Solve three in a row for the big score. */
export default function SecretWord({ fx, onEnd }) {
  const [answer, setAnswer] = useState(() => pick(WORDS5).toUpperCase());
  const [rows, setRows] = useState([]);
  const [cur, setCur] = useState("");
  const [solved, setSolved] = useState(0);
  const [score, setScore] = useState(0);
  const [reveal, setReveal] = useState(null);
  const [badRow, setBadRow] = useState(0);
  const used = useRef(new Set());
  const ended = useRef(false);
  const started = useRef(0);
  useEffect(() => { started.current = Date.now(); }, []);

  const keyState = {};
  rows.forEach(({ g, r }) => g.split("").forEach((ch, i) => {
    const rank = { miss: 1, near: 2, hit: 3 };
    if (!keyState[ch] || rank[r[i]] > rank[keyState[ch]]) keyState[ch] = r[i];
  }));

  const submit = useCallback(() => {
    if (ended.current || reveal) return;
    if (cur.length !== 5) { setBadRow((n) => n + 1); sfx.miss(); return; }
    const r = grade(cur, answer);
    const next = [...rows, { g: cur, r }];
    setRows(next); setCur("");
    if (cur === answer) {
      const secs = (Date.now() - started.current) / 1000;
      const pts = (ROWS + 1 - next.length) * 400 + Math.max(0, Math.round(300 - secs * 3)) + solved * 300;
      setScore((s) => s + pts);
      fx.right(pts, solved + 1); fx.shout(next.length <= 2 ? "GENIUS!" : next.length <= 4 ? "BRILLIANT!" : "PHEW!", "#3CCB8B");
      const ns = solved + 1;
      setSolved(ns);
      if (ns >= WORDS_PER_RUN) {
        ended.current = true;
        setTimeout(() => onEnd({ score: score + pts, level: ns, stats: { solved: ns } }), 1300);
      } else {
        setTimeout(() => {
          used.current.add(answer);
          let w;
          do { w = pick(WORDS5).toUpperCase(); } while (used.current.has(w));
          setAnswer(w); setRows([]); started.current = Date.now();
        }, 1300);
      }
    } else if (next.length >= ROWS) {
      fx.wrong(); setReveal(answer); ended.current = true;
      setTimeout(() => onEnd({ score, level: solved, stats: { solved } }), 2200);
    } else sfx.flip();
  }, [cur, answer, rows, solved, score, fx, onEnd, reveal]);

  const press = useCallback((k) => {
    if (ended.current) return;
    if (k === "⏎") return submit();
    if (k === "⌫") return setCur((c) => c.slice(0, -1));
    if (/^[A-Z]$/.test(k)) { sfx.tap(); setCur((c) => (c.length < 5 ? c + k : c)); }
  }, [submit]);

  useEffect(() => {
    const h = (e) => {
      if (e.key === "Enter") press("⏎");
      else if (e.key === "Backspace") press("⌫");
      else if (/^[a-zA-Z]$/.test(e.key)) press(e.key.toUpperCase());
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [press]);

  return (
    <div>
      <Hud score={score} label={`Word ${Math.min(solved + 1, WORDS_PER_RUN)}/${WORDS_PER_RUN}`} />
      <div className="grid gap-1.5 mx-auto mb-4" style={{ maxWidth: 300 }}>
        {Array.from({ length: ROWS }, (_, ri) => {
          const done = rows[ri];
          const text = done ? done.g : ri === rows.length ? cur : "";
          return (
            <motion.div key={ri === rows.length ? `${answer}-${ri}-${badRow}` : `${answer}-${ri}`} className="grid grid-cols-5 gap-1.5"
              animate={ri === rows.length && badRow ? { x: [0, -8, 8, -4, 0] } : {}} transition={{ duration: 0.3 }}>
              {Array.from({ length: 5 }, (_, ci) => (
                <motion.div key={ci}
                  initial={done ? { rotateX: 90 } : false} animate={{ rotateX: 0 }} transition={{ delay: ci * 0.12, duration: 0.25 }}
                  className="aspect-square rounded-lg flex items-center justify-center text-2xl font-bold"
                  style={{ background: done ? COL[done.r[ci]] : PANEL, border: `2px solid ${text[ci] && !done ? "#4D8DDA" : "#1F3350"}` }}>
                  {text[ci] || ""}
                </motion.div>
              ))}
            </motion.div>
          );
        })}
      </div>
      {reveal && <p className="text-center font-bold text-lg mb-3" style={{ color: "#FFE07A" }}>It was {reveal}</p>}
      <div className="space-y-1.5">
        {KEYS.map((row) => (
          <div key={row} className="flex justify-center gap-1">
            {row.split("").map((k) => (
              <motion.button key={k} whileTap={{ scale: 0.9 }} onClick={() => press(k)}
                className={`rounded-lg py-3.5 font-semibold text-sm ${k === "⏎" || k === "⌫" ? "px-3 flex-[1.5]" : "flex-1"}`}
                style={{ maxWidth: k === "⏎" || k === "⌫" ? 64 : 42, background: keyState[k] ? COL[keyState[k]] : "rgba(255,255,255,0.22)", color: "#fff" }}>
                {k}
              </motion.button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
