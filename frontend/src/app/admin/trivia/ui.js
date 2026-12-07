"use client";
/* Shared bits for the admin Trivia panel: API calls, colours, form fields, modals. */
import { X } from "lucide-react";
import { fetchWithAuth } from "@/lib/api";

export const API = process.env.NEXT_PUBLIC_API_URL || "https://cbc-backend-production-c82c8087.up.railway.app/api";
export const C = {
  card: { background: "#14243A", border: "1px solid #1F3350" },
  field: { background: "#0F1F3D", color: "#F5F7FA", border: "1px solid #2B4058" },
  muted: { color: "#A9B9CC" },
};
export async function api(path, { method = "GET", body, form } = {}) {
  const r = await fetchWithAuth(`${API}/admin/trivia/${path}`, {
    method, ...(form ? { body: form } : body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  if (r.status === 204) return null;
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || d.detail || "Request failed.");
  return d;
}

export function Field({ label, children, hint, className = "" }) {
  return (
    <label className={`block ${className}`}>
      <span className="block text-xs font-semibold uppercase tracking-wide mb-1.5" style={C.muted}>{label}</span>
      {children}
      {hint && <span className="block text-xs mt-1" style={{ color: "#7F93AB" }}>{hint}</span>}
    </label>
  );
}
export const input = "w-full rounded-xl px-3 py-2.5 text-sm";

export function Modal({ title, onClose, children, wide }) {
  return (
    <div className="fixed inset-0 z-[90] flex items-start justify-center overflow-y-auto p-4 sm:p-8" style={{ background: "rgba(4,10,20,0.8)" }} role="dialog" aria-modal="true">
      <div className={`w-full ${wide ? "max-w-5xl" : "max-w-xl"} rounded-2xl p-5 sm:p-6`} style={{ background: "#0F1F3D", border: "1px solid #26384F" }}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="p-2 rounded-lg" style={C.card}><X className="w-4 h-4" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ErrorLine({ text }) {
  return text ? <p role="alert" className="text-sm rounded-xl px-4 py-3 my-3" style={{ color: "#F7A1A7", background: "rgba(240,113,120,0.10)" }}>{text}</p> : null;
}


