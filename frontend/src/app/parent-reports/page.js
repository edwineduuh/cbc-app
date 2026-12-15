"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";

const API = process.env.NEXT_PUBLIC_API_URL || "https://cbc-backend-production-c82c8087.up.railway.app/api";

const WORDS = {
  yes: {
    title: "Weekly progress reports",
    body: "Get one short email every Sunday showing how your child's week went. You can stop it at any time.",
    button: "Yes, send me the reports",
    done: "Thank you. The first report comes on Sunday evening.",
  },
  stop: {
    title: "Stop messages about this learner",
    body: "You will no longer get progress reports or trial messages about this learner.",
    button: "Stop the messages",
    done: "Done. You won't get any more of these messages.",
  },
};

function Answer() {
  const params = useSearchParams();
  const action = params.get("yes") ? "yes" : params.get("stop") ? "stop" : null;
  const [state, setState] = useState("ask");        // ask | busy | done
  const [error, setError] = useState("");
  const w = WORDS[action];

  const press = async () => {
    setState("busy"); setError("");
    try {
      const r = await fetch(`${API}/auth/parent-reports/answer/`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [action]: params.get(action) }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { setState("done"); return; }
      setError(d.error || "That didn't work. Try again.");
    } catch { setError("Couldn't reach StadiSpace. Check your connection and try again."); }
    setState("ask");
  };

  return (
    <div className="w-full max-w-md rounded-2xl p-6 sm:p-8" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <p className="font-bold mb-4" style={{ color: "#20B8A6" }}>StadiSpace</p>
      <h1 className="text-xl font-bold mb-2" style={{ color: "var(--text)" }}>{w ? w.title : "Open the link from your message"}</h1>
      <p className="text-sm leading-relaxed" role={state === "done" ? "status" : undefined} style={{ color: "var(--text-muted)" }}>
        {!w ? "This page works from the button or link in a message we sent to a parent." : state === "done" ? w.done : w.body}
      </p>
      {w && state !== "done" && (
        <button type="button" onClick={press} disabled={state === "busy"}
          className="mt-5 rounded-xl px-5 py-3 text-sm font-bold disabled:opacity-60"
          style={{ background: "#20B8A6", color: "#04201C" }}>
          {state === "busy" ? "One moment" : w.button}
        </button>
      )}
      {error && <p role="alert" className="mt-4 text-sm" style={{ color: "#E5686B" }}>{error}</p>}
    </div>
  );
}

export default function ParentReportsPage() {
  return (
    <main className="min-h-screen flex items-center justify-center p-4" style={{ background: "var(--bg)" }}>
      <Suspense fallback={null}><Answer /></Suspense>
    </main>
  );
}
