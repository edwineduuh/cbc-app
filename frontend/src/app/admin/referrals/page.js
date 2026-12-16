"use client";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { fetchWithAuth } from "@/lib/api";

const API = process.env.NEXT_PUBLIC_API_URL || "https://cbc-backend-production-c82c8087.up.railway.app/api";
const C = {
  text: "#F5F7FA", muted: "#A9B9CC",
  card: { background: "#14243A", border: "1px solid #1F3350" },
  field: { background: "#0F1D30", border: "1px solid #24384F", color: "#F5F7FA" },
};
async function call(body) {
  const r = await fetchWithAuth(`${API}/admin/referrals/`, body ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  } : undefined);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || d.detail || "Could not save. Try again.");
  return d;
}
const kes = (n) => `KES ${Number(n || 0).toLocaleString("en-KE")}`;

function stateOf(r) {
  if (r.status === "cancelled") return "Cancelled";
  if (r.status === "joined") return "Joined, not paid yet";
  if (!r.rewarded) return `Paid, no reward: ${r.note}`;
  return r.used ? "Paid, reward used" : "Paid, reward waiting";
}

export default function ReferralsAdmin() {
  const [d, setD] = useState(null);
  const [f, setF] = useState({ percent: "", monthly_limit: "" });
  const [msg, setMsg] = useState("");
  const show = (x) => { setD(x); setF({ percent: x.percent, monthly_limit: x.monthly_limit }); };
  useEffect(() => { call().then(show).catch((e) => setMsg(e.message)); }, []);
  const save = (body, done) => call(body).then((x) => { show(x); setMsg(done); }).catch((e) => setMsg(e.message));

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6" style={{ color: C.text }}>
      <h1 className="font-display mb-1 text-4xl">Refer a friend</h1>
      <p className="mb-6 text-sm" style={{ color: C.muted }}>
        The friend gets the discount on their first payment. The person who invited them gets it on their next one, after the friend has paid.
      </p>
      {msg && <p role="status" className="mb-4 text-sm font-medium">{msg}</p>}
      {!d ? !msg && <Loader2 className="h-5 w-5 animate-spin" /> : (
        <>
          <section className="mb-4 rounded-2xl p-5" style={C.card}>
            <button type="button" role="switch" aria-checked={d.enabled} className="flex min-h-[44px] w-full items-center justify-between gap-3 text-left"
              onClick={() => save({ enabled: !d.enabled }, d.enabled ? "Switched off." : "Switched on.")}>
              <span>
                <span className="block font-semibold">{d.enabled ? "On" : "Off"}</span>
                <span className="block text-xs" style={{ color: C.muted }}>
                  Off stops new invites and friend discounts. Rewards already earned still count.
                </span>
              </span>
              <span aria-hidden="true" className="relative h-6 w-11 shrink-0 rounded-full" style={{ background: d.enabled ? "#0f766e" : "#4B5F78" }}>
                <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform ${d.enabled ? "translate-x-5" : ""}`} />
              </span>
            </button>
            <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); save(f, "Saved."); }}>
              {[["percent", `Discount % (1 to ${d.max_percent})`, 1, d.max_percent], ["monthly_limit", "Rewards per person a month", 0, 100]].map(([k, label, lo, hi]) => (
                <label key={k} className="text-sm">
                  <span className="mb-1 block" style={{ color: C.muted }}>{label}</span>
                  <input type="number" required min={lo} max={hi} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}
                    className="min-h-[44px] w-40 rounded-xl px-3 text-base" style={C.field} />
                </label>
              ))}
              <button className="min-h-[44px] rounded-xl px-5 text-sm font-bold text-white" style={{ background: "#0f766e" }}>Save</button>
            </form>
          </section>

          <dl className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[["Friends joined", d.joined], ["Friends paid", d.paid], ["They paid", kes(d.earned_kes)], ["Discounts given", kes(d.discount_kes)]].map(([k, v]) => (
              <div key={k} className="rounded-2xl p-4" style={C.card}>
                <dt className="text-xs" style={{ color: C.muted }}>{k}</dt><dd className="text-xl font-bold tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>

          <h2 className="mb-3 font-semibold">Who invited whom</h2>
          <div className="overflow-hidden rounded-2xl" style={C.card}>
            {!d.rows.length && <p className="p-5 text-sm" style={{ color: C.muted }}>Nobody yet.</p>}
            {d.rows.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm" style={{ borderBottom: "1px solid #1F3350" }}>
                <div className="min-w-0 flex-1 basis-60">
                  <p><strong>{r.referrer}</strong> invited <strong>{r.friend}</strong></p>
                  <p className="text-xs" style={{ color: C.muted }}>
                    {stateOf(r)}{r.amount ? `, ${kes(r.amount)}` : ""} · {new Date(r.date).toLocaleDateString("en-KE")}
                  </p>
                </div>
                {r.status !== "cancelled" && !r.used && (
                  <button type="button" className="min-h-[40px] rounded-lg px-3 text-xs font-semibold" style={C.field}
                    onClick={() => { if (window.confirm(`Cancel this invite? ${r.referrer} loses any reward not used yet.`)) save({ cancel: r.id }, "Cancelled."); }}>
                    Cancel
                  </button>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
