"use client";
/* Top of the learner's home page. Hidden when invites are switched off in admin. */
import { useEffect, useState } from "react";
import Link from "next/link";
import { Gift } from "lucide-react";
import { fetchWithAuth } from "@/lib/api";

const API = process.env.NEXT_PUBLIC_API_URL || "https://cbc-backend-production-c82c8087.up.railway.app/api";

export default function ReferCard() {
  const [d, setD] = useState(null);
  useEffect(() => {
    fetchWithAuth(`${API}/referrals/`).then((r) => (r.ok ? r.json() : null)).then(setD).catch(() => {});
  }, []);
  if (!d?.enabled) return null;
  return (
    <Link href="/refer" className="mt-4 flex min-h-[56px] items-center gap-3 rounded-2xl px-4 py-3"
      style={{ background: "#14243A", border: "1px solid #0f766e", color: "#F5F7FA" }}>
      <Gift className="h-5 w-5 shrink-0" style={{ color: "#2DD4BF" }} />
      <span className="min-w-0 flex-1">
        <span className="block font-bold">Refer a friend</span>
        <span className="block text-sm" style={{ color: "#A9B9CC" }}>
          {d.rewards_ready > 0 ? `You have ${d.percent}% off your next payment` : `When they pay, you both get ${d.percent}% off`}
        </span>
      </span>
      <span className="shrink-0 rounded-xl px-4 py-2 text-sm font-bold text-white" style={{ background: "#0f766e" }}>Invite</span>
    </Link>
  );
}
