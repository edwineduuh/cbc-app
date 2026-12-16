"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { fetchWithAuth } from "@/lib/api";

const API = process.env.NEXT_PUBLIC_API_URL || "https://cbc-backend-production-c82c8087.up.railway.app/api";
const C = {
  text: "#F5F7FA", muted: "#A9B9CC",
  card: { background: "#14243A", border: "1px solid #1F3350" },
  field: { background: "#0F1D30", border: "1px solid #24384F", color: "#F5F7FA" },
};
const main = "inline-flex min-h-[46px] items-center justify-center rounded-xl px-5 text-sm font-bold text-white";

export default function ReferPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const [code, setCode] = useState("");
  const [say, setSay] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (loading) return;
    if (!user) { router.replace("/login?next=/refer"); return; }
    fetchWithAuth(`${API}/referrals/`).then((r) => (r.ok ? r.json() : Promise.reject())).then(setD)
      .catch(() => setErr("This page could not load. Refresh to try again."));
  }, [loading, user, router]);

  const copy = async () => {
    try { await navigator.clipboard.writeText(d.link); setCopied(true); setTimeout(() => setCopied(false), 2500); }
    catch { setCopied(false); }
  };
  const claim = async (e) => {
    e.preventDefault();
    setBusy(true); setSay(null);
    try {
      const r = await fetchWithAuth(`${API}/referrals/claim/`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }),
      });
      const x = await r.json().catch(() => ({}));
      setSay({ ok: r.ok, text: x.message || x.error || "That didn't work. Try again." });
      if (r.ok) setD(x);
    } catch { setSay({ ok: false, text: "No network. Try again." }); } finally { setBusy(false); }
  };

  if (!d) {
    return (
      <div className="mx-auto max-w-xl px-4 py-10" style={{ color: C.muted }}>
        {err || <Loader2 className="h-5 w-5 animate-spin" />}
      </div>
    );
  }
  const text = encodeURIComponent(`I'm learning on StadiSpace. Join with my link and get ${d.percent}% off your first payment: ${d.link}`);
  return (
    <div className="mx-auto max-w-xl px-4 py-8" style={{ color: C.text }}>
      <h1 className="font-display mb-1 text-4xl">Refer a friend</h1>
      <p className="mb-6 text-sm" style={{ color: C.muted }}>
        {d.enabled ? `You both get ${d.percent}% off.` : "Invites are closed for now. Discounts you've already earned are still yours."}
      </p>

      {d.enabled && (
        <section className="mb-4 rounded-2xl p-5" style={C.card}>
          <p className="text-sm" style={{ color: C.muted }}>Your code</p>
          <p className="mb-3 font-mono text-3xl font-bold tracking-widest">{d.code}</p>
          <p className="mb-4 break-all rounded-lg px-3 py-2 text-sm" style={C.field}>{d.link}</p>
          <div className="flex flex-wrap gap-2">
            <a href={`https://wa.me/?text=${text}`} target="_blank" rel="noopener noreferrer" className={main} style={{ background: "#0f766e" }}>
              Share on WhatsApp
            </a>
            <button type="button" onClick={copy} className={main} style={C.field}>{copied ? "Copied" : "Copy link"}</button>
          </div>
        </section>
      )}

      <section className="mb-4 rounded-2xl p-5" style={C.card}>
        <dl className="grid grid-cols-3 gap-3 text-center">
          {[["Joined", d.joined], ["Paid", d.paid], ["Discounts saved", d.rewards_ready]].map(([k, v]) => (
            <div key={k}><dd className="text-2xl font-bold tabular-nums">{v}</dd><dt className="text-xs" style={{ color: C.muted }}>{k}</dt></div>
          ))}
        </dl>
        {d.rewards_ready > 0 && (
          <p className="mt-4 text-sm">Your next payment is {d.percent}% off. It comes off by itself when you pay.</p>
        )}
      </section>

      {d.can_enter_code && (
        <form onSubmit={claim} className="mb-4 rounded-2xl p-5" style={C.card}>
          <label htmlFor="friend-code" className="mb-2 block text-sm font-semibold">Did a friend invite you? Enter their code</label>
          <div className="flex gap-2">
            <input id="friend-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={12} autoComplete="off"
              className="min-h-[46px] min-w-0 flex-1 rounded-xl px-3 text-base tracking-widest" style={C.field} />
            <button disabled={busy || code.trim().length < 4} className={`${main} disabled:opacity-50`} style={{ background: "#0f766e" }}>Add</button>
          </div>
        </form>
      )}
      {say && <p role="status" className="mb-4 text-sm" style={{ color: say.ok ? "#3CCB8B" : "#F7A1A7" }}>{say.text}</p>}

      <section className="text-sm leading-relaxed" style={{ color: C.muted }}>
        <h2 className="mb-1 font-semibold" style={{ color: C.text }}>How it works</h2>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Your friend opens your link and makes an account, or types your code here.</li>
          <li>They get {d.percent}% off their first payment.</li>
          <li>Once they pay, you get {d.percent}% off your next payment.</li>
        </ol>
        <p className="mt-3">
          One discount for each payment, and up to {d.monthly_limit} a month. It is for new learners only: an M-Pesa number
          that has already paid for another account doesn&rsquo;t count.
        </p>
      </section>
    </div>
  );
}
