"use client";

import { useState } from "react";
import { Eye, Loader2, X } from "lucide-react";
import { setStudentView } from "@/lib/studentView";

const API = process.env.NEXT_PUBLIC_API_URL || "https://cbc-backend-production-c82c8087.up.railway.app/api";
const GRADES = [4, 5, 6, 7, 8, 9, 10, 11, 12];

/** Pick a grade, then open the student side as a free student would see it. */
export async function enterStudentView(grade) {
  const token = localStorage.getItem("accessToken");
  await fetch(`${API}/auth/auth/me/`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ grade }),
  });
  try {
    const u = JSON.parse(localStorage.getItem("user") || "{}");
    localStorage.setItem("user", JSON.stringify({ ...u, grade }));
  } catch {}
  setStudentView(true);
  window.location.href = "/dashboard";      // full load so every page sees the grade
}

export function GradePicker({ user, onClose }) {
  const [grade, setGrade] = useState(Number(user?.grade) || null);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!grade) return;
    setBusy(true);
    try { await enterStudentView(grade); } catch { setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4" role="dialog" aria-modal="true"
      aria-label="Switch to student view">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/50 cursor-default" onClick={onClose} />
      <div className="relative w-full max-w-md rounded-2xl bg-white p-5 shadow-xl text-gray-900">
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-3 top-3 p-1.5 rounded-lg hover:bg-gray-100">
          <X className="w-4 h-4" />
        </button>
        <h2 className="text-lg font-bold">See StadiSpace as a learner</h2>
        <p className="text-sm text-gray-600 mt-1">
          You get what a free learner gets. Anything more asks for the same subscription a parent would pay.
        </p>
        <p className="text-xs font-semibold text-gray-500 mt-4 mb-2">Which grade?</p>
        <div className="grid grid-cols-5 gap-1.5">
          {GRADES.map((g) => (
            <button key={g} type="button" onClick={() => setGrade(g)}
              className={`rounded-lg border px-2 py-2 text-sm font-semibold ${grade === g
                ? "border-emerald-600 bg-emerald-600 text-white" : "border-gray-200 hover:border-emerald-300"}`}>
              {g}
            </button>
          ))}
        </div>
        <button type="button" onClick={go} disabled={!grade || busy}
          className="mt-5 w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />}
          Open student view
        </button>
      </div>
    </div>
  );
}

/** The big card on the teacher home. */
export default function StudentViewCard({ user }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        className="w-full mb-6 flex items-center gap-4 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-left hover:bg-emerald-100">
        <span className="w-10 h-10 shrink-0 rounded-xl bg-emerald-600 flex items-center justify-center">
          <Eye className="w-5 h-5 text-white" />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-semibold text-gray-900">Switch to student view</span>
          <span className="block text-xs text-gray-600">
            See what your learners see: lessons, the tutor, quizzes and StadiPlay. For your own child too.
          </span>
        </span>
        <span className="hidden sm:inline text-xs font-semibold text-emerald-700">Open</span>
      </button>
      {open && <GradePicker user={user} onClose={() => setOpen(false)} />}
    </>
  );
}
