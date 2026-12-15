"use client";

import { useEffect, useState } from "react";
import { fetchWithAuth } from "@/lib/api";

const API = process.env.NEXT_PUBLIC_API_URL || "https://cbc-backend-production-c82c8087.up.railway.app/api";
const URGENT = ["openrouter_empty", "openrouter_down", "openrouter_low"];

/* Admin: is marking healthy, and how much backup money is left. */
export default function MarkerStatus() {
  const [s, setS] = useState(null);
  useEffect(() => {
    let live = true;
    const load = () =>
      fetchWithAuth(`${API}/admin/marker-status/`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => live && d && setS(d))
        .catch(() => {});
    load();
    const t = setInterval(load, 120000);
    return () => { live = false; clearInterval(t); };
  }, []);
  if (!s) return null;
  return (
    <div style={{ display: "grid", gap: 10, marginBottom: 20 }}>
      {s.alerts.map((a) => {
        const red = URGENT.includes(a.event) || a.event.endsWith("_down");
        return (
          <div key={a.event} role="alert" style={{
            padding: "14px 16px", borderRadius: 12, color: "var(--text)",
            background: red ? "rgba(240,113,120,0.14)" : "rgba(232,182,91,0.12)",
            border: `1.5px solid ${red ? "#F07178" : "#E8B65B"}`,
          }}>
            <p style={{ fontWeight: 800, fontSize: 15 }}>{a.subject}</p>
            <p style={{ fontSize: 14, marginTop: 4, whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{a.body}</p>
          </div>
        );
      })}
      {s.balance != null && (
        <p style={{ fontSize: 14, color: "var(--text-muted)" }}>
          Backup marking balance: <b style={{ color: "var(--text)" }}>${s.balance.toFixed(2)}</b>, about {s.answers_left} written answers.
        </p>
      )}
    </div>
  );
}
