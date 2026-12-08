"use client";
/* One paywall for everything. Any API answer with {paywall: true} opens it
   (see triviaApi), or call showPaywall(reason) directly. It says plainly what
   the full package includes and what it costs. */
import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, X } from "lucide-react";

export function showPaywall(reason) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("stadi-paywall", { detail: { reason } }));
}

const INCLUDED = [
  "Unlimited quizzes, exams and past papers in every learning area",
  "Teacher-style marking with clear explanations",
  "Premium revision notes, books and videos",
  "StadiSpace Code: every lesson, project and certificate",
  "StadiPlay unlimited: every Sudoku and Crossword level, all Chess and Draughts computer levels, online games with friends, unlimited lesson hearts, Riddles, Trivia and more",
  "Hints in every game",
  "Progress tracking and parent reports",
];

export default function PaywallHost() {
  const [reason, setReason] = useState(null);
  useEffect(() => {
    const on = (e) => setReason(e.detail?.reason || "This is part of the full package.");
    window.addEventListener("stadi-paywall", on);
    return () => window.removeEventListener("stadi-paywall", on);
  }, []);
  if (!reason) return null;
  return (
    <div className="fixed inset-0 z-[300] flex items-end sm:items-center justify-center p-0 sm:p-6" style={{ background: "rgba(4,10,20,0.8)" }} role="dialog" aria-modal="true">
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-6 max-h-[92vh] overflow-y-auto" style={{ background: "#FFF8EC", color: "#1B1530" }}>
        <div className="flex items-start gap-3 mb-3">
          <div className="flex-1">
            <p className="text-xs font-black tracking-widest opacity-60">STADISPACE FULL PACKAGE</p>
            <h2 className="text-2xl font-black leading-tight mt-1">{reason}</h2>
          </div>
          <button onClick={() => setReason(null)} aria-label="Close" className="p-2 rounded-xl" style={{ background: "rgba(27,21,48,0.08)" }}><X className="w-5 h-5" /></button>
        </div>
        <p className="text-sm font-bold mb-2">One subscription unlocks everything:</p>
        <ul className="space-y-2 mb-5">
          {INCLUDED.map((t) => (
            <li key={t} className="flex gap-2 text-sm leading-snug"><Check className="w-4 h-4 mt-0.5 shrink-0" color="#2F9E6B" strokeWidth={3} />{t}</li>
          ))}
        </ul>
        <div className="grid grid-cols-2 gap-2 mb-4">
          <div className="rounded-2xl p-3 text-center" style={{ border: "2px solid #1B1530" }}>
            <p className="text-xs font-bold opacity-60">MONTHLY</p>
            <p className="text-xl font-black">KES 750</p>
            <p className="text-xs opacity-60">about KES 25 a day</p>
          </div>
          <div className="rounded-2xl p-3 text-center" style={{ border: "2px solid #1B1530", background: "#FFE8A3" }}>
            <p className="text-xs font-bold opacity-60">TERMLY · BEST VALUE</p>
            <p className="text-xl font-black">KES 1,850</p>
            <p className="text-xs opacity-60">save KES 400</p>
          </div>
        </div>
        <Link href="/subscribe" onClick={() => setReason(null)} className="block w-full text-center rounded-2xl py-4 text-lg font-black" style={{ background: "#1B1530", color: "#FFF8EC" }}>
          Get the full package
        </Link>
        <p className="text-xs text-center mt-3 opacity-60">Pay with M-Pesa. Your free daily games are still here tomorrow.</p>
      </div>
    </div>
  );
}
