"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { fetchWithAuth } from "@/lib/api";

const API = process.env.NEXT_PUBLIC_API_URL || "https://cbc-backend-production-c82c8087.up.railway.app/api";

/**
 * The free trial (full access for the first few quizzes). While it runs: how
 * many full quizzes are left. Once it ends: a results card the child can
 * hand to a parent - quizzes done, scores, strongest and weakest subject -
 * then the subscribe button.
 */
export default function TrialCard() {
  const [t, setT] = useState(null);
  useEffect(() => {
    fetchWithAuth(`${API}/auth/trial/`).then((r) => (r.ok ? r.json() : null)).then(setT).catch(() => {});
  }, []);
  if (!t || t.state === "none") return null;

  const left = Math.max(0, (t.quizzes_total || 0) - (t.quizzes_used || 0));
  const ends = t.ends_at ? new Date(t.ends_at).toLocaleDateString("en-KE", { day: "numeric", month: "short" }) : "";
  const s = t.summary || {};
  const box = { background: "var(--bg-card)", border: "1px solid var(--border)", borderRadius: 16, padding: 18, marginBottom: 20 };

  if (t.state === "active") {
    return (
      <div style={box}>
        <p style={{ fontSize: 15, fontWeight: 700, color: "var(--text)" }}>
          Free trial: {left} full {left === 1 ? "quiz" : "quizzes"} left
        </p>
        <p style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 4 }}>
          Everything is open until you finish {t.quizzes_total} quizzes{ends ? ` or until ${ends}` : ""}, whichever comes first.
        </p>
      </div>
    );
  }

  return (
    <div style={{ ...box, borderColor: "rgba(32,184,166,0.45)" }}>
      <p style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "#20B8A6" }}>
        Your free trial results
      </p>
      <p style={{ fontSize: 14, color: "var(--text-muted)", marginTop: 4, marginBottom: 14 }}>
        Show this to your parent or guardian.
      </p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(120px,1fr))", gap: 10, marginBottom: 14 }}>
        <Stat label="Quizzes done" value={s.quizzes ?? 0} />
        <Stat label="Average score" value={`${s.average ?? 0}%`} />
        {s.best_subject && <Stat label="Strongest" value={s.best_subject} />}
        {s.weakest_subject && <Stat label="Needs practice" value={s.weakest_subject} />}
      </div>
      {(s.results || []).length > 0 && (
        <div style={{ marginBottom: 14 }}>
          {s.results.map((r, i) => (
            <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 13,
                                  padding: "6px 0", borderTop: i ? "1px solid var(--border)" : "none" }}>
              <span style={{ color: "var(--text)" }}>{r.title}</span>
              <b style={{ color: r.score >= 50 ? "#3CCB8B" : "#E8B65B" }}>{r.score}%</b>
            </div>
          ))}
        </div>
      )}
      <p style={{ fontSize: 13, color: "var(--text)", marginBottom: 12 }}>
        Keep every quiz, the tutor, games and marking open with a subscription.
      </p>
      <Link href="/subscribe" className="inline-block rounded-xl px-5 py-2.5 text-sm font-bold"
            style={{ background: "#20B8A6", color: "#04201C" }}>
        Subscribe
      </Link>
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div style={{ background: "var(--bg-secondary)", borderRadius: 12, padding: "10px 12px" }}>
      <p style={{ fontSize: 11, color: "var(--text-muted)" }}>{label}</p>
      <p style={{ fontSize: 16, fontWeight: 800, color: "var(--text)", marginTop: 2 }}>{value}</p>
    </div>
  );
}
