"use client";
import { fetchWithAuth } from "@/lib/api";

const API = process.env.NEXT_PUBLIC_API_URL || "https://cbc-backend-production-c82c8087.up.railway.app/api";

async function call(url, { method = "GET", body } = {}) {
  const r = await fetchWithAuth(url, { method, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  if (r.status === 204) return null;
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(d.error || d.detail || "Something went wrong. Please try again.");
    e.status = r.status; e.data = d;
    throw e;
  }
  return d;
}

export const codeApi = (path, opts) => call(`${API}/coding/${path}`, opts);
export const codeAdminApi = (path, opts) => call(`${API}/admin/coding/${path}`, opts);
export const publicShowcase = async (slug) => {
  const r = await fetch(`${API}/coding/showcase/${encodeURIComponent(slug)}/`);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "That project page doesn't exist.");
  return d;
};
export const publicCertificate = async (code) => {
  const r = await fetch(`${API}/coding/certificates/${encodeURIComponent(code)}/`);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "That certificate doesn't exist.");
  return d;
};
