"use client";
/* A friend's invite link (?ref=CODE) is remembered on this device and added to
   the account once there is one, however they sign up. */
import { useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { fetchWithAuth } from "@/lib/api";
import { notify } from "@/lib/notify";

const API = process.env.NEXT_PUBLIC_API_URL || "https://cbc-backend-production-c82c8087.up.railway.app/api";
const KEY = "ss-ref";

export default function RefCapture() {
  const { user } = useAuth();
  useEffect(() => {
    try {
      const code = new URLSearchParams(window.location.search).get("ref");
      if (code && /^[A-Za-z0-9]{4,12}$/.test(code)) localStorage.setItem(KEY, code.toUpperCase());
    } catch {}
  }, []);
  useEffect(() => {
    let code = null;
    try { code = localStorage.getItem(KEY); } catch {}
    if (!user?.id || !code) return;
    fetchWithAuth(`${API}/referrals/claim/`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }),
    }).then(async (r) => {
      if (r.status >= 500 || r.status === 401 || r.status === 429) return;      // tried again on the next visit
      try { localStorage.removeItem(KEY); } catch {}
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.message) notify(d.message, "success", 6000);
    }).catch(() => {});
  }, [user?.id]);
  return null;
}
