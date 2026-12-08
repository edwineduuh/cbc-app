"use client";
/* Quizzes and "predict the output": one question at a time, graded by the
   server, then a review that explains every answer. */
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, Loader2, RotateCcw, XCircle } from "lucide-react";
import { Rich } from "./PythonPlayer";
import { T, cardStyle } from "./ui";

const LETTERS = "ABCDEF";
const mono = { fontFamily: "var(--font-code), monospace" };

function Code({ text }) {
  return <pre className="rounded-2xl p-4 text-[15px] overflow-x-auto leading-relaxed" style={{ ...mono, background: "#0D1117", color: "#E6EDF3", border: `1px solid ${T.line}` }}>{text}</pre>;
}

export default function QuizPlayer({ questions, intro, color, onSubmit, label = "QUIZ" }) {
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState([]);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  const n = questions.length;

  const pick = (k) => {
    if (busy || res) return;
    const next = [...answers]; next[i] = k; setAnswers(next);
    if (i < n - 1) setTimeout(() => setI(i + 1), 260);
  };
  const submit = async () => {
    setBusy(true);
    const r = await onSubmit(answers);
    setBusy(false);
    if (r?.results) setRes(r);
  };
  const again = () => { setRes(null); setAnswers([]); setI(0); };

  if (res) {
    const right = res.results.filter((x) => x.ok).length;
    const ok = res.passed || res.step_passed;
    return (
      <div className="max-w-2xl mx-auto space-y-3">
        <div className="rounded-3xl p-5 text-center" style={{ ...cardStyle, borderColor: ok ? T.ok : T.bad }}>
          <p className="text-4xl font-bold">{right}/{n}</p>
          <p className="font-semibold mt-1" style={{ color: ok ? "#56D364" : "#FFA198" }}>{ok ? "Nice work!" : res.reason || "Not quite - read the explanations and try again."}</p>
        </div>
        {questions.map((q, k) => {
          const r = res.results[k];
          return (
            <motion.div key={k} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: k * 0.06 }} className="rounded-2xl p-4" style={cardStyle}>
              <p className="font-semibold flex items-start gap-2">
                {r.ok ? <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" color="#56D364" /> : <XCircle className="w-5 h-5 shrink-0 mt-0.5" color="#FFA198" />}{q.q}
              </p>
              {!r.ok && (
                <p className="text-sm mt-2" style={{ color: T.muted }}>
                  You picked <b style={{ color: "#FFA198" }}>{r.picked != null ? q.options[r.picked] : "nothing"}</b> · Answer: <b style={{ color: "#56D364" }}>{q.options[r.answer]}</b>
                </p>
              )}
              {r.explain && <p className="text-sm mt-1.5" style={{ color: T.text }}>💡 {r.explain}</p>}
            </motion.div>
          );
        })}
        {!ok && <button onClick={again} className="w-full rounded-2xl py-3.5 font-bold flex items-center justify-center gap-2 text-white" style={{ background: color }}><RotateCcw className="w-5 h-5" /> Try again</button>}
      </div>
    );
  }

  const q = questions[i];
  const ready = answers.filter((a) => a != null).length === n;
  return (
    <div className="max-w-2xl mx-auto">
      {intro && i === 0 && !answers.length && <div className="rounded-2xl p-4 mb-3 text-sm" style={{ ...cardStyle, color: T.muted }}><Rich text={intro} /></div>}
      <div className="flex items-center gap-1.5 mb-4" aria-label={`Question ${i + 1} of ${n}`}>
        {questions.map((_, k) => (
          <button key={k} onClick={() => setI(k)} aria-label={`Question ${k + 1}`} className="h-2 flex-1 rounded-full transition-colors"
            style={{ background: k === i ? color : answers[k] != null ? `${color}88` : "#1E2A45" }} />
        ))}
      </div>
      <AnimatePresence mode="wait">
        <motion.div key={i} initial={{ x: 30, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -30, opacity: 0 }} transition={{ duration: 0.18 }}>
          <p className="text-xs font-bold tracking-widest mb-2" style={{ color }}>{label} · {i + 1} OF {n}</p>
          <h2 className="text-xl sm:text-2xl font-bold mb-3">{q.q}</h2>
          {q.code && <Code text={q.code} />}
          <div className="grid sm:grid-cols-2 gap-2 mt-4">
            {q.options.map((o, k) => {
              const on = answers[i] === k;
              return (
                <motion.button key={k} whileTap={{ scale: 0.97 }} onClick={() => pick(k)}
                  className="text-left rounded-2xl px-4 py-3.5 flex items-start gap-3 transition-colors"
                  style={{ background: on ? `${color}26` : T.card, border: `2px solid ${on ? color : T.line}` }}>
                  <span className="w-7 h-7 rounded-lg flex items-center justify-center text-sm font-bold shrink-0" style={{ background: on ? color : "#1E2A45", color: "#fff" }}>{LETTERS[k]}</span>
                  <span className="whitespace-pre-wrap font-semibold pt-0.5" style={/[<{(=]|^\d|\n/.test(o) ? mono : undefined}>{o}</span>
                </motion.button>
              );
            })}
          </div>
        </motion.div>
      </AnimatePresence>
      <div className="flex gap-2 mt-5">
        <button onClick={() => setI(Math.max(0, i - 1))} disabled={i === 0} className="rounded-2xl px-4 py-3 font-semibold disabled:opacity-30" style={{ background: "#1E2A45" }}>Back</button>
        {i < n - 1 ? (
          <button onClick={() => setI(i + 1)} className="flex-1 rounded-2xl py-3 font-semibold" style={{ background: "#1E2A45" }}>Next</button>
        ) : (
          <motion.button whileTap={{ scale: 0.97 }} onClick={submit} disabled={!ready || busy}
            className="flex-1 rounded-2xl py-3 text-lg font-bold text-white flex items-center justify-center gap-2 disabled:opacity-40" style={{ background: color, boxShadow: "0 4px 0 rgba(0,0,0,0.35)" }}>
            {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <CheckCircle2 className="w-5 h-5" />} Check answers
          </motion.button>
        )}
      </div>
    </div>
  );
}
