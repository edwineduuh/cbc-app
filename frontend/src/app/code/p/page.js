"use client";
/* A student's finished capstone, on its own shareable page. Web projects run
   live; Python projects run in the browser. Unlisted: only people with the link. */
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Loader2, Play, Share2 } from "lucide-react";
import { publicShowcase } from "@/components/code/api";
import { buildPage } from "@/components/code/web";
import { T, cardStyle } from "@/components/code/ui";

const mono = { fontFamily: "var(--font-code), monospace" };

function PythonRun({ code }) {
  const [stdin, setStdin] = useState("");
  const [out, setOut] = useState(null);
  const [busy, setBusy] = useState(false);
  const needsInput = /input\s*\(/.test(code);
  const run = async () => {
    setBusy(true);
    const { runPython } = await import("@/components/code/python");
    setOut(await runPython(code, { stdin }));
    setBusy(false);
  };
  return (
    <div className="space-y-3">
      {needsInput && (
        <label className="block">
          <span className="text-xs font-semibold" style={{ color: T.muted }}>This program asks questions - type the answers, one per line</span>
          <textarea rows={3} value={stdin} onChange={(e) => setStdin(e.target.value)} className="w-full rounded-xl px-3 py-2 text-sm mt-1"
            style={{ ...mono, background: "#0D1117", color: T.text, border: `1px solid ${T.line}` }} />
        </label>
      )}
      <button onClick={run} disabled={busy} className="rounded-2xl px-5 py-3 font-bold flex items-center gap-2 text-white disabled:opacity-60" style={{ background: "#2563EB" }}>
        {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Play className="w-5 h-5" />} Run it
      </button>
      {busy && !out && <p className="text-xs" style={{ color: T.muted }}>Starting Python in your browser - the first run takes a moment.</p>}
      {out && (
        <pre className="rounded-2xl p-4 text-sm whitespace-pre-wrap" style={{ ...mono, background: "#0D1117", color: out.error ? "#FFA198" : "#E6EDF3", border: `1px solid ${T.line}` }}>
          {out.stdout}{out.error ? `\n${out.error.msg}` : ""}{!out.stdout && !out.error ? "(nothing printed)" : ""}
        </pre>
      )}
    </div>
  );
}

function Showcase({ slug }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState("html");
  useEffect(() => { publicShowcase(slug).then(setD).catch((e) => setErr(e.message)); }, [slug]);

  if (err) return <div className="px-4 py-24 text-center"><p className="text-5xl mb-3">🔍</p><p className="mb-4">{err}</p><Link href="/code" className="underline">Explore StadiSpace Code</Link></div>;
  if (!d) return <div className="flex justify-center py-24"><Loader2 className="w-8 h-8 animate-spin" /></div>;

  let files = {};
  try { files = d.lang === "web" ? JSON.parse(d.code) : {}; } catch { files = {}; }
  const share = () => window.open(`https://wa.me/?text=${encodeURIComponent(`Check out "${d.title}" - built by ${d.by} on StadiSpace Code: ${window.location.href}`)}`, "_blank", "noopener");

  return (
    <div className="min-h-screen pb-16" style={{ background: `radial-gradient(70% 45% at 50% -10%, ${d.track.color}33 0%, transparent 70%), ${T.bg}` }}>
      <div className="max-w-5xl mx-auto px-4 pt-8 sm:pt-12">
        <p className="text-xs font-bold tracking-[0.3em] mb-2" style={{ color: d.track.color }}>{d.track.emoji} STADISPACE CODE · {d.track.title.toUpperCase()}</p>
        <h1 className="text-3xl sm:text-5xl font-bold">{d.title}</h1>
        <p className="mt-2 text-lg" style={{ color: T.muted }}>Built by <b style={{ color: T.text }}>{d.by}</b>{d.grade ? ` · Grade ${d.grade}` : ""}</p>
        {d.brief && <p className="mt-3 max-w-2xl text-sm" style={{ color: T.muted }}>{d.brief}</p>}

        <div className="mt-6 rounded-3xl overflow-hidden" style={{ border: `1px solid ${T.line}` }}>
          {d.lang === "web" ? (
            <>
              <div className="flex items-center gap-1.5 px-3 py-2" style={{ background: "#1B2333" }}>
                {["#FF5F57", "#FEBC2E", "#28C840"].map((c) => <span key={c} className="w-2.5 h-2.5 rounded-full" style={{ background: c }} />)}
                <span className="ml-2 text-[11px] rounded px-2 py-0.5 flex-1 truncate" style={{ background: "#0D1117", color: T.muted }}>{d.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.stadispace.app</span>
              </div>
              <iframe title={d.title} sandbox="allow-scripts allow-modals" srcDoc={buildPage(files)} className="w-full bg-white" style={{ height: 520, border: 0 }} />
            </>
          ) : (
            <div className="p-4 sm:p-6" style={{ background: T.card }}><PythonRun code={d.code} /></div>
          )}
        </div>

        <div className="mt-6 rounded-3xl p-4" style={cardStyle}>
          <div className="flex items-center justify-between mb-3">
            <p className="font-bold">The code</p>
            {d.lang === "web" && (
              <div className="flex gap-1 p-1 rounded-xl" style={{ background: "#0D1528" }}>
                {[["html", "HTML"], ["css", "CSS"], ["js", "JS"]].map(([k, l]) => (
                  <button key={k} onClick={() => setTab(k)} className="rounded-lg px-3 py-1 text-xs font-semibold" style={tab === k ? { background: "#1E2A45", color: "#fff" } : { color: T.muted }}>{l}</button>
                ))}
              </div>
            )}
          </div>
          <pre className="rounded-2xl p-4 text-[13px] overflow-x-auto max-h-[420px]" style={{ ...mono, background: "#0D1117", color: "#E6EDF3" }}>
            {d.lang === "web" ? (files[tab] || "(empty)") : d.code}
          </pre>
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <button onClick={share} className="rounded-2xl px-5 py-3 font-bold flex items-center gap-2" style={{ background: "#25D366", color: "#062B14" }}><Share2 className="w-4 h-4" /> Share on WhatsApp</button>
          <Link href="/code" className="rounded-2xl px-5 py-3 font-bold" style={{ background: T.gold, color: "#1A1300" }}>Build your own on StadiSpace Code →</Link>
        </div>
      </div>
    </div>
  );
}

function Page() {
  const slug = useSearchParams().get("s");
  return slug ? <Showcase slug={slug} /> : <p className="px-4 py-24 text-center">No project given.</p>;
}

export default function ShowcasePage() {
  return <Suspense fallback={null}><Page /></Suspense>;
}
