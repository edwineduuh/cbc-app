"use client";
/* On the results page after a long sitting: rest, play a game, or carry on.
   It never blocks anything. */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { fetchWithAuth } from "@/lib/api";
import { BREAK_AFTER_QUIZZES, breakAnswered, breakDue } from "@/lib/sitting";

const API = process.env.NEXT_PUBLIC_API_URL || "https://cbc-backend-production-c82c8087.up.railway.app/api";
const button = { minHeight: 44, padding: "10px 18px", borderRadius: 12, fontSize: 15, fontWeight: 700, cursor: "pointer" };

export default function BreakCard({ userId, attemptId }) {
  const router = useRouter();
  const [due, setDue] = useState(null);
  const [games, setGames] = useState(false);      // rounds left in StadiPlay today

  useEffect(() => {
    const d = breakDue(userId, attemptId);
    setDue(d);
    if (!d) return undefined;
    let on = true;
    fetchWithAuth(`${API}/trivia/arcade/`)
      .then((r) => (r.ok ? r.json() : null))
      .then((h) => { if (on) setGames(!!h && h.enabled !== false && h.rounds_left > 0); })
      .catch(() => {});
    return () => { on = false; };
  }, [userId, attemptId]);

  if (!due) return null;
  const answer = (play) => { breakAnswered(userId); setDue(null); if (play) router.push("/play"); };
  const title = due.quizzes >= BREAK_AFTER_QUIZZES
    ? `That's ${due.quizzes} quizzes done. Take a short break?`
    : `You've been at it for ${due.minutes} minutes. Take a short break?`;
  return (
    <section aria-label="Take a break" style={{
      marginBottom: 24, padding: "18px 20px", borderRadius: 16, background: "var(--bg-card)", border: "1px solid var(--border)",
    }}>
      <p style={{ fontSize: 17, fontWeight: 800, color: "var(--text)", marginBottom: 4 }}>{title}</p>
      <p style={{ fontSize: 14, color: "var(--text)", lineHeight: 1.6, marginBottom: 14 }}>
        {games ? "Stretch, drink some water, or play a quick game, then come back fresh."
          : "Stretch, drink some water and rest your eyes, then come back fresh."}
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
        {games && (
          <button type="button" onClick={() => answer(true)} style={{ ...button, border: "none", background: "#0f766e", color: "#fff" }}>
            Play a game
          </button>
        )}
        <button type="button" onClick={() => answer(false)}
          style={{ ...button, border: "1px solid var(--border)", background: "transparent", color: "var(--text)" }}>
          Keep going
        </button>
      </div>
    </section>
  );
}
