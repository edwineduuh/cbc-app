"use client";

import { useEffect, useState } from "react";
import { Loader2, X } from "lucide-react";
import { fetchWithAuth } from "@/lib/api";

const API = process.env.NEXT_PUBLIC_API_URL || "https://cbc-backend-production-c82c8087.up.railway.app/api";
const POLL_MS = 5000;
const POLL_FOR_MS = 180000;

/** Pay once with M-Pesa to print / download this one document. */
export default function BuyDocument({ item, onClose, onPaid }) {
  const price = item.pdf?.price_kes;
  const [phone, setPhone] = useState("");
  const [stage, setStage] = useState("form");      // form | sending | waiting | slow | failed
  const [msg, setMsg] = useState("");
  const [pid, setPid] = useState(null);

  const check = async (id) => {
    const r = await fetchWithAuth(`${API}/facilitator/output-purchases/${id}/`);
    const d = await r.json().catch(() => ({}));
    if (d.status === "paid") { onPaid(); return true; }
    if (d.status === "failed") { setStage("failed"); setMsg(d.failure_reason || "The payment didn't go through."); return true; }
    return false;
  };

  useEffect(() => {
    if (stage !== "waiting" || !pid) return undefined;
    const started = Date.now();
    const t = setInterval(async () => {
      try {
        if (await check(pid)) clearInterval(t);
        else if (Date.now() - started > POLL_FOR_MS) { clearInterval(t); setStage("slow"); }
      } catch { /* keep polling */ }
    }, POLL_MS);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, pid]);

  const pay = async (e) => {
    e.preventDefault();
    const digits = phone.replace(/\D/g, "").replace(/^(254|0)/, "");
    if (digits.length !== 9) { setMsg("Enter the 9 digits after +254."); return; }
    setStage("sending"); setMsg("");
    try {
      const r = await fetchWithAuth(`${API}/facilitator/library/${item.id}/buy/`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: `254${digits}` }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.status === 409) { onPaid(); return; }
      if (!r.ok) throw new Error(d.error || "M-Pesa couldn't be reached. Try again.");
      setPid(d.id); setStage("waiting");
    } catch (err) { setStage("form"); setMsg(err.message); }
  };

  const busy = stage === "sending" || stage === "waiting";
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 print:hidden" role="dialog" aria-modal="true"
      aria-label="Buy this document">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/50 cursor-default" onClick={() => !busy && onClose()} />
      <div className="relative w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl text-gray-900">
        {!busy && (
          <button type="button" onClick={onClose} aria-label="Close" className="absolute right-3 top-3 p-1.5 rounded-lg hover:bg-gray-100">
            <X className="w-4 h-4" />
          </button>
        )}
        <h2 className="text-lg font-bold">Print or download this document</h2>
        <p className="text-sm text-gray-600 mt-1">{item.title}</p>
        <p className="text-sm text-gray-600 mt-2">
          KES {price}, paid once. After that you can print it, save it as PDF or Word, and edit it as often as you like.
        </p>

        {(stage === "form" || stage === "sending") && (
          <form onSubmit={pay} className="mt-4">
            <label className="block text-xs font-semibold text-gray-500 mb-1.5" htmlFor="buy-phone">M-Pesa number</label>
            <div className="flex items-center rounded-xl border border-gray-300 focus-within:border-emerald-500 mb-3">
              <span className="pl-3 pr-1 text-sm text-gray-500">+254</span>
              <input id="buy-phone" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="numeric" autoFocus
                placeholder="712345678" className="bg-transparent outline-none text-sm flex-1 min-w-0 py-2.5 pr-3" />
            </div>
            <button type="submit" disabled={stage === "sending"}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">
              {stage === "sending" && <Loader2 className="w-4 h-4 animate-spin" />}
              {stage === "sending" ? "Sending prompt…" : `Pay KES ${price}`}
            </button>
          </form>
        )}
        {stage === "waiting" && (
          <p className="mt-4 text-sm rounded-xl bg-emerald-50 px-4 py-3 text-emerald-800">
            Check your phone and enter your M-Pesa PIN. This unlocks by itself once paid.
          </p>
        )}
        {stage === "slow" && (
          <button type="button" onClick={async () => { if (!(await check(pid))) setStage("waiting"); }}
            className="mt-4 w-full rounded-xl border border-gray-300 py-2.5 text-sm font-semibold hover:bg-gray-50">
            Still waiting for M-Pesa. Check again
          </button>
        )}
        {stage === "failed" && (
          <button type="button" onClick={() => setStage("form")}
            className="mt-4 w-full rounded-xl border border-gray-300 py-2.5 text-sm font-semibold hover:bg-gray-50">
            Try again
          </button>
        )}
        {msg && <p role="alert" className="mt-3 text-sm text-red-600">{msg}</p>}
      </div>
    </div>
  );
}

/** Shown instead of the document when someone prints a locked one (Ctrl+P). */
export function LockedPrintNotice({ price }) {
  return (
    <div className="ss-print-notice hidden print:block p-10 text-center text-gray-800">
      <p className="text-xl font-bold">This document hasn&apos;t been bought yet</p>
      <p className="mt-2">Open it on StadiSpace and tap Print / PDF to buy it for KES {price}. You can view it on screen for free.</p>
    </div>
  );
}
