"use client";
/* Web lessons: HTML / CSS / JS tabs, a live preview, and checks that run
   inside the sandboxed preview frame. */
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { motion } from "framer-motion";
import { CheckCircle2, Loader2, RotateCcw, XCircle } from "lucide-react";
import { buildPage, runChecks } from "./web";
import { Coach, Rich } from "./PythonPlayer";
import { T, cardStyle } from "./ui";

const Editor = dynamic(() => import("./Editor"), { ssr: false, loading: () => <div className="h-[260px] rounded-2xl animate-pulse" style={{ background: "#0D1117" }} /> });
const TABS = [["html", "index.html"], ["css", "style.css"], ["js", "script.js"]];

export default function WebPlayer({ lesson, color, onSubmit, onHint, saved, hints }) {
  const p = lesson.payload;
  const [files, setFiles] = useState(() => {
    try { const s = saved ? JSON.parse(saved) : null; if (s && typeof s === "object") return { html: "", css: "", js: "", ...s }; } catch { /* fresh */ }
    return { html: p.html || "", css: p.css || "", js: p.js || "" };
  });
  const [tab, setTab] = useState("html");
  const [doc, setDoc] = useState(() => buildPage(files));
  const [results, setResults] = useState(null);
  const [busy, setBusy] = useState(false);
  const [pageErr, setPageErr] = useState("");
  const frame = useRef(null);

  useEffect(() => { const t = setTimeout(() => { setDoc(buildPage(files)); setPageErr(""); }, 350); return () => clearTimeout(t); }, [files]);
  useEffect(() => {
    const h = (e) => { if (e.data?.type === "stadi-error") setPageErr(e.data.msg); };
    window.addEventListener("message", h);
    return () => window.removeEventListener("message", h);
  }, []);

  const check = async () => {
    setBusy(true);
    // Fresh page first, so clicks from earlier checks don't linger.
    const fresh = buildPage(files);
    await new Promise((resolve) => { const f = frame.current; f.onload = () => resolve(); setDoc(fresh + `<!-- ${Date.now()} -->`); });
    const res = await runChecks(frame.current, p.checks || []);
    setResults(res);
    const ok = res.length > 0 && res.every((r) => r.ok);
    await onSubmit({ passed: ok, code: JSON.stringify(files), reason: res.find((r) => !r.ok)?.msg || "" });
    setBusy(false);
  };
  const failed = (results || []).filter((r) => !r.ok).map((r) => r.msg).join("\n");

  return (
    <div className="grid lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] gap-4">
      <div className="space-y-3">
        <div className="rounded-3xl p-5" style={cardStyle}><div className="text-[15px]" style={{ color: T.text }}><Rich text={p.intro} /></div></div>
        <div className="rounded-3xl p-5" style={{ ...cardStyle, borderColor: color }}>
          <p className="text-xs font-bold tracking-widest mb-2" style={{ color }}>{p.label || "YOUR MISSION"}</p>
          <p className="font-semibold" style={{ color: T.text }}>{p.task}</p>
        </div>
        {results && (
          <div className="space-y-1.5">
            {results.map((r, i) => (
              <motion.p key={i} initial={{ x: -10, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: i * 0.06 }}
                className="rounded-xl px-3 py-2 text-sm font-semibold flex items-start gap-2"
                style={{ background: r.ok ? "rgba(63,185,80,0.10)" : "rgba(248,81,73,0.10)", color: r.ok ? "#56D364" : "#FFA198" }}>
                {r.ok ? <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> : <XCircle className="w-4 h-4 mt-0.5 shrink-0" />}{r.msg}
              </motion.p>
            ))}
          </div>
        )}
        <Coach hints={hints} onAsk={() => onHint(`<!-- HTML -->\n${files.html}\n/* CSS */\n${files.css}\n// JS\n${files.js}`, failed || pageErr)} />
      </div>

      <div className="grid md:grid-cols-2 gap-3">
        <div className="space-y-2 min-w-0">
          <div className="flex gap-1 p-1 rounded-xl w-fit" style={{ background: "#0D1528" }}>
            {TABS.map(([k, l]) => (
              <button key={k} onClick={() => setTab(k)} className="rounded-lg px-3 py-1.5 text-xs font-semibold"
                style={{ fontFamily: "var(--font-code), monospace", ...(tab === k ? { background: "#1E2A45", color: "#fff" } : { color: T.muted }) }}>{l}</button>
            ))}
          </div>
          <Editor key={tab} value={files[tab]} onChange={(v) => setFiles((f) => ({ ...f, [tab]: v }))} lang={tab === "js" ? "javascript" : tab} minHeight={320} label={`${tab} editor`} />
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <motion.button whileTap={{ scale: 0.97 }} onClick={check} disabled={busy}
              className="rounded-2xl py-3 text-lg font-bold flex items-center justify-center gap-2 text-white disabled:opacity-60" style={{ background: color, boxShadow: "0 4px 0 rgba(0,0,0,0.35)" }}>
              {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <CheckCircle2 className="w-5 h-5" />} Check my page
            </motion.button>
            <button aria-label="Start again" title="Start again" onClick={() => { setFiles({ html: p.html || "", css: p.css || "", js: p.js || "" }); setResults(null); }}
              className="rounded-2xl px-4" style={{ background: "#1E2A45" }}><RotateCcw className="w-5 h-5" /></button>
          </div>
        </div>
        <div className="min-w-0">
          <p className="text-xs font-semibold mb-2 flex items-center gap-2" style={{ color: T.muted }}><span className="w-2 h-2 rounded-full" style={{ background: T.ok }} /> Live preview</p>
          <div className="rounded-2xl overflow-hidden" style={{ border: `1px solid ${T.line}` }}>
            <div className="flex items-center gap-1.5 px-3 py-2" style={{ background: "#1B2333" }}>
              {["#FF5F57", "#FEBC2E", "#28C840"].map((c) => <span key={c} className="w-2.5 h-2.5 rounded-full" style={{ background: c }} />)}
              <span className="ml-2 text-[11px] rounded px-2 py-0.5 flex-1 truncate" style={{ background: "#0D1117", color: T.muted }}>my-site.stadispace.app</span>
            </div>
            <iframe ref={frame} title="Preview" sandbox="allow-scripts allow-modals" srcDoc={doc} className="w-full bg-white" style={{ height: 380, border: 0 }} />
          </div>
          {pageErr && <p className="text-xs mt-2 rounded-lg px-3 py-2" style={{ background: "rgba(248,81,73,0.1)", color: "#FFA198", fontFamily: "var(--font-code), monospace" }}>JS error: {pageErr}</p>}
        </div>
      </div>
    </div>
  );
}
