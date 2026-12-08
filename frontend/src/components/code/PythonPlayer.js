"use client";
/* Python lessons: learn -> try -> check. Code runs in the browser (Pyodide in
   a worker), checks run the lesson's tests, the coach gives hints not answers. */
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { AnimatePresence, motion } from "framer-motion";
import { Bug, CheckCircle2, Lightbulb, Loader2, Play, RotateCcw, Sparkles, XCircle } from "lucide-react";
import { checkPython, pythonStatus, runPython, startPython } from "./python";
import { T, cardStyle } from "./ui";

const Editor = dynamic(() => import("./Editor"), { ssr: false, loading: () => <div className="h-[280px] rounded-2xl animate-pulse" style={{ background: "#0D1117" }} /> });

export function Rich({ text }) {
  // `code` spans and line breaks - enough for lesson text without a markdown library.
  return (
    <>
      {String(text || "").split("\n").map((line, i) => (
        <p key={i} className="mb-1.5 leading-relaxed">
          {line.split(/(`[^`]+`)/g).map((part, j) => part.startsWith("`") && part.endsWith("`")
            ? <code key={j} className="px-1.5 py-0.5 rounded-md text-[0.92em]" style={{ background: "#0D1117", color: "#79C0FF", fontFamily: "var(--font-code), monospace" }}>{part.slice(1, -1)}</code>
            : <span key={j}>{part}</span>)}
        </p>
      ))}
    </>
  );
}

export function Coach({ onAsk, hints }) {
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const ask = async () => {
    setBusy(true); setErr("");
    try { setText(await onAsk()); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="rounded-2xl p-3" style={{ background: "rgba(163,113,247,0.08)", border: "1px solid rgba(163,113,247,0.3)" }}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold flex items-center gap-2" style={{ color: "#D2A8FF" }}><Sparkles className="w-4 h-4" /> Stuck? Ask the coach</p>
        <button onClick={ask} disabled={busy} className="rounded-xl px-3 py-1.5 text-sm font-bold disabled:opacity-60" style={{ background: "#A371F7", color: "#130A24" }}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : "Get a hint"}
        </button>
      </div>
      <AnimatePresence>
        {text && <motion.p initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="text-sm mt-2" style={{ color: T.text }}>💡 {text}</motion.p>}
      </AnimatePresence>
      {err && <p className="text-xs mt-2" style={{ color: "#FFA198" }}>{err}</p>}
      {hints > 0 && <p className="text-[11px] mt-1.5" style={{ color: T.muted }}>Hints used here: {hints}. Fewer hints = more stars.</p>}
    </div>
  );
}

function Results({ results }) {
  if (!results) return null;
  return (
    <div className="space-y-1.5">
      {results.map((r, i) => (
        <motion.div key={i} initial={{ x: -10, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: i * 0.06 }}
          className="rounded-xl px-3 py-2 text-sm" style={{ background: r.ok ? "rgba(63,185,80,0.10)" : "rgba(248,81,73,0.10)" }}>
          <p className="flex items-start gap-2 font-semibold" style={{ color: r.ok ? "#56D364" : "#FFA198" }}>
            {r.ok ? <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> : <XCircle className="w-4 h-4 mt-0.5 shrink-0" />}
            <span>{r.msg}{r.line ? ` (line ${r.line})` : ""}</span>
          </p>
          {!r.ok && r.expected != null && (
            <div className="grid sm:grid-cols-2 gap-2 mt-2 text-xs" style={{ fontFamily: "var(--font-code), monospace" }}>
              <div><p style={{ color: T.muted }}>Expected</p><pre className="whitespace-pre-wrap rounded-lg p-2" style={{ background: "#0D1117" }}>{r.expected}</pre></div>
              <div><p style={{ color: T.muted }}>Your program printed</p><pre className="whitespace-pre-wrap rounded-lg p-2" style={{ background: "#0D1117" }}>{r.got || "(nothing)"}</pre></div>
            </div>
          )}
        </motion.div>
      ))}
    </div>
  );
}

export default function PythonPlayer({ lesson, color, onSubmit, onHint, saved, hints }) {
  const p = lesson.payload;
  const [code, setCode] = useState(saved || p.starter || "");
  const [stdin, setStdin] = useState("");
  const [out, setOut] = useState(null);           // {stdout, error}
  const [results, setResults] = useState(null);
  const [busy, setBusy] = useState("");
  const [ready, setReady] = useState(false);
  const [bootErr, setBootErr] = useState("");
  const needsInput = /input\s*\(/.test(code);

  useEffect(() => {
    const off = pythonStatus((s) => s === "ready" && setReady(true));
    startPython().then(() => setReady(true)).catch((e) => setBootErr(e.message));
    return off;
  }, []);

  const run = async () => {
    setBusy("run"); setResults(null);
    setOut(await runPython(code, { stdin }));
    setBusy("");
  };
  const check = async () => {
    setBusy("check"); setOut(null);
    const res = await checkPython(code, p.tests || []);
    setResults(res);
    const ok = res.length > 0 && res.every((r) => r.ok);
    const firstBad = res.find((r) => !r.ok);
    await onSubmit({ passed: ok, code, reason: firstBad?.msg || "" });
    setBusy("");
  };
  const errLine = out?.error?.line || results?.find((r) => !r.ok && r.line)?.line;
  const lastError = out?.error?.msg || results?.filter((r) => !r.ok).map((r) => `${r.msg}${r.got != null ? ` - printed: ${r.got}` : ""}`).join("\n") || "";

  return (
    <div className="grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-4">
      <div className="space-y-3">
        <div className="rounded-3xl p-5" style={cardStyle}>
          <div className="text-[15px]" style={{ color: T.text }}><Rich text={p.intro} /></div>
          {p.example && (
            <pre className="mt-3 rounded-2xl p-4 text-sm overflow-x-auto" style={{ background: "#0D1117", color: "#E6EDF3", fontFamily: "var(--font-code), monospace" }}>{p.example}</pre>
          )}
        </div>
        <div className="rounded-3xl p-5" style={{ ...cardStyle, borderColor: color }}>
          <p className="text-xs font-bold tracking-widest mb-2 flex items-center gap-1.5" style={{ color }}>
            {p.debug && <Bug className="w-3.5 h-3.5" />}{p.label || (p.debug ? "FIX THE BUG" : "YOUR MISSION")}
          </p>
          <div className="font-semibold whitespace-pre-line" style={{ color: T.text }}>{p.task}</div>
        </div>
        <Coach hints={hints} onAsk={() => onHint(code, lastError)} />
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between text-xs" style={{ color: T.muted }}>
          <span className="font-semibold" style={{ fontFamily: "var(--font-code), monospace" }}>main.py</span>
          <span className="flex items-center gap-1.5">
            {bootErr ? <span style={{ color: "#FFA198" }}>{bootErr}</span> : ready ? <><span className="w-2 h-2 rounded-full" style={{ background: T.ok }} /> Python ready</>
              : <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Starting Python (first time takes a moment)…</>}
          </span>
        </div>
        <Editor value={code} onChange={setCode} lang="python" errorLine={errLine} minHeight={280} label="Python code" />
        {needsInput && (
          <label className="block">
            <span className="text-xs font-semibold" style={{ color: T.muted }}>Input for Run (one answer per line)</span>
            <textarea rows={2} value={stdin} onChange={(e) => setStdin(e.target.value)} className="w-full rounded-xl px-3 py-2 text-sm mt-1"
              style={{ background: "#0D1117", color: T.text, border: `1px solid ${T.line}`, fontFamily: "var(--font-code), monospace" }} placeholder="e.g. Wanjiru" />
          </label>
        )}
        <div className="grid grid-cols-[1fr_1.4fr_auto] gap-2">
          <button onClick={run} disabled={!ready || !!busy} className="rounded-2xl py-3 font-bold flex items-center justify-center gap-2 disabled:opacity-50" style={{ background: "#1E2A45" }}>
            {busy === "run" ? <Loader2 className="w-5 h-5 animate-spin" /> : <Play className="w-5 h-5" />} Run
          </button>
          <motion.button whileTap={{ scale: 0.97 }} onClick={check} disabled={!ready || !!busy}
            className="rounded-2xl py-3 text-lg font-bold flex items-center justify-center gap-2 text-white disabled:opacity-50" style={{ background: color, boxShadow: "0 4px 0 rgba(0,0,0,0.35)" }}>
            {busy === "check" ? <Loader2 className="w-5 h-5 animate-spin" /> : <CheckCircle2 className="w-5 h-5" />} Check my code
          </motion.button>
          <button aria-label="Start again" title="Start again" onClick={() => { setCode(p.starter || ""); setOut(null); setResults(null); }} className="rounded-2xl px-4" style={{ background: "#1E2A45" }}>
            <RotateCcw className="w-5 h-5" />
          </button>
        </div>
        {out && (
          <div className="rounded-2xl p-3" style={{ background: "#0D1117", border: `1px solid ${T.line}` }}>
            <p className="text-xs font-bold mb-1" style={{ color: T.muted }}>OUTPUT</p>
            <pre className="text-sm whitespace-pre-wrap" style={{ fontFamily: "var(--font-code), monospace", color: "#E6EDF3" }}>{out.stdout || (out.error ? "" : "(nothing printed)")}</pre>
            {out.error && <pre className="text-sm whitespace-pre-wrap mt-1" style={{ fontFamily: "var(--font-code), monospace", color: "#FFA198" }}>{out.error.msg}{out.error.line ? `  (line ${out.error.line})` : ""}</pre>}
          </div>
        )}
        <Results results={results} />
        {p.hints?.length > 0 && (
          <details className="rounded-2xl px-4 py-3 text-sm" style={cardStyle}>
            <summary className="cursor-pointer font-semibold flex items-center gap-2" style={{ color: T.muted }}><Lightbulb className="w-4 h-4" /> Lesson tips</summary>
            <ul className="mt-2 space-y-1">{p.hints.map((h, i) => <li key={i} style={{ fontFamily: "var(--font-code), monospace", color: "#C9D1D9" }}>• {h}</li>)}</ul>
          </details>
        )}
      </div>
    </div>
  );
}
