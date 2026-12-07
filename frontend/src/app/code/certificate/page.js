"use client";
/* Public, printable certificate. Anyone with the code can check it's real. */
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Loader2, Printer, Share2 } from "lucide-react";
import { publicCertificate } from "@/components/code/api";

function Cert({ code }) {
  const [c, setC] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => { publicCertificate(code).then(setC).catch((e) => setErr(e.message)); }, [code]);

  if (err) return <div className="px-4 py-24 text-center"><p className="text-5xl mb-3">🔍</p><p>{err}</p></div>;
  if (!c) return <div className="flex justify-center py-24"><Loader2 className="w-8 h-8 animate-spin" /></div>;

  const url = typeof window !== "undefined" ? window.location.href : "";
  const share = `I just earned my ${c.track} certificate on StadiSpace Code! 🎓 ${url}`;
  const date = new Date(c.issued).toLocaleDateString("en-KE", { day: "numeric", month: "long", year: "numeric" });

  return (
    <div className="min-h-screen px-4 py-8 sm:py-14 print:p-0 print:bg-white">
      <style>{"@media print { nav, header, .no-print { display: none !important; } body { background: #fff !important; } @page { size: landscape; margin: 0; } }"}</style>
      <div className="max-w-4xl mx-auto">
        <div className="relative rounded-[22px] p-2 print:rounded-none" style={{ background: `linear-gradient(135deg, ${c.color}, #F5C044 50%, ${c.color})` }}>
          <div className="relative rounded-[16px] bg-[#FFFDF7] text-[#14182B] px-6 sm:px-14 py-10 sm:py-14 text-center overflow-hidden">
            <div className="absolute inset-3 rounded-xl pointer-events-none" style={{ border: "1.5px solid rgba(20,24,43,0.15)" }} />
            <div className="absolute -right-16 -bottom-16 text-[220px] opacity-[0.06] select-none">{c.emoji}</div>
            <p className="text-xs font-bold tracking-[0.4em]" style={{ color: c.color }}>STADISPACE CODE</p>
            <p className="mt-6 text-sm tracking-[0.25em] uppercase text-[#5A6077]">Certificate of completion</p>
            <p className="mt-6 text-sm text-[#5A6077]">This certifies that</p>
            <h1 className="mt-2 text-4xl sm:text-6xl font-bold" style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}>{c.name}</h1>
            <div className="mx-auto mt-4 h-px w-2/3" style={{ background: "rgba(20,24,43,0.2)" }} />
            <p className="mt-5 text-base sm:text-lg text-[#3A4058]">
              completed all {c.lessons} lessons of <b style={{ color: c.color }}>{c.emoji} {c.track}</b>
            </p>
            <div className="mt-10 grid grid-cols-3 items-end gap-4 text-xs text-[#5A6077]">
              <div><p className="text-sm font-semibold text-[#14182B]">{date}</p><div className="h-px bg-[#14182B]/20 my-1" />Date issued</div>
              <div className="flex justify-center">
                <div className="w-20 h-20 rounded-full flex items-center justify-center text-3xl" style={{ background: "#F5C044", boxShadow: `0 0 0 4px #FFFDF7, 0 0 0 6px ${c.color}` }}>🎓</div>
              </div>
              <div><p className="text-sm font-semibold text-[#14182B]" style={{ fontFamily: "var(--font-code), monospace" }}>{c.code}</p><div className="h-px bg-[#14182B]/20 my-1" />Verification code</div>
            </div>
          </div>
        </div>
        <div className="no-print mt-6 flex flex-wrap justify-center gap-3">
          <a href={`https://wa.me/?text=${encodeURIComponent(share)}`} target="_blank" rel="noreferrer"
            className="rounded-2xl px-5 py-3 font-bold flex items-center gap-2" style={{ background: "#25D366", color: "#062B14" }}><Share2 className="w-4 h-4" /> Share on WhatsApp</a>
          <button onClick={() => window.print()} className="rounded-2xl px-5 py-3 font-bold flex items-center gap-2" style={{ background: "#16213B" }}><Printer className="w-4 h-4" /> Print or save PDF</button>
          <Link href="/code" className="rounded-2xl px-5 py-3 font-bold" style={{ background: "#16213B" }}>Keep coding</Link>
        </div>
      </div>
    </div>
  );
}

function Page() {
  const code = useSearchParams().get("c");
  return code ? <Cert code={code} /> : <p className="px-4 py-24 text-center">No certificate code given.</p>;
}

export default function CertificatePage() {
  return <Suspense fallback={null}><Page /></Suspense>;
}
