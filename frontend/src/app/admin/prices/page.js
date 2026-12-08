"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Loader2 } from "lucide-react";
import { fetchWithAuth } from "@/lib/api";

const API = process.env.NEXT_PUBLIC_API_URL || "https://cbc-backend-production-c82c8087.up.railway.app/api";

const C = {
  text: "#F5F7FA", muted: "#A9B9CC", faint: "#7F93AB",
  card: { background: "#14243A", border: "1px solid #1F3350" },
  field: { background: "#0F1D30", border: "1px solid #24384F", color: "#F5F7FA" },
};
const ACCESS = { paid: "Sold per copy", premium: "Premium", free: "Free", "": "Not classified" };

async function call(body) {
  const r = await fetchWithAuth(`${API}/admin/prices/`, body ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  } : undefined);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Could not save. Try again.");
  return d;
}

export default function PricesPage() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => { call().then(setData).catch((e) => setErr(e.message)); }, []);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8" style={{ color: C.text }}>
      <h1 className="font-display text-4xl mb-1">Prices</h1>
      <p className="text-sm mb-6" style={{ color: C.muted }}>
        What teachers pay to print or download one document. Viewing and editing on screen stays free.
        Nothing has a price until you set one; a type with no price prints free, as now.
      </p>
      {err && <p className="text-sm mb-4" style={{ color: "#F7A1A7" }}>{err}</p>}
      {!data ? (
        !err && <Loader2 className="w-5 h-5 animate-spin" style={{ color: C.muted }} />
      ) : (
        <>
          <h2 className="font-semibold mb-3">Documents teachers make</h2>
          <div className="rounded-2xl overflow-hidden mb-8" style={C.card}>
            {data.tools.map((t, i) => (
              <ToolRow key={t.tool} row={t} first={!i} onSaved={setData} />
            ))}
          </div>

          <h2 className="font-semibold mb-1">PDFs you upload</h2>
          <p className="text-sm mb-3" style={{ color: C.muted }}>
            Set these on each document in the Library: choose &ldquo;Paid (sold per document)&rdquo; and give it a price.
            Teachers buy Revision Notes; learners buy the rest.
          </p>
          <div className="rounded-2xl overflow-hidden" style={C.card}>
            {!data.documents.length ? (
              <p className="p-5 text-sm" style={{ color: C.muted }}>No PDFs uploaded yet.</p>
            ) : data.documents.map((d, i) => (
              <Link key={d.id} href={`/admin/library/${d.id}`}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 sm:px-5 py-3 hover:bg-white/5"
                style={{ borderTop: i ? "1px solid #1F3350" : "none" }}>
                <span className="flex-1 min-w-[180px]">
                  <span className="block text-sm font-medium">{d.title}</span>
                  <span className="block text-xs" style={{ color: C.faint }}>
                    {d.category} · {d.status === "published" ? "Published" : "Draft"}
                  </span>
                </span>
                <span className="text-sm" style={{ color: d.access === "paid" ? C.text : C.muted }}>
                  {d.access === "paid" && d.price_kes ? `KES ${d.price_kes}` : ACCESS[d.access] || d.access}
                </span>
                {d.sold > 0 && <span className="text-xs" style={{ color: C.faint }}>{d.sold} sold</span>}
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function ToolRow({ row, first, onSaved }) {
  const [value, setValue] = useState(row.price_kes ?? "");
  const [state, setState] = useState("");        // "" | saving | saved | error text
  const changed = String(value) !== String(row.price_kes ?? "");
  const save = async (price) => {
    setState("saving");
    try {
      onSaved(await call({ tool: row.tool, price_kes: price === "" ? null : Number(price) }));
      setState("saved");
      setTimeout(() => setState(""), 1500);
    } catch (e) { setState(e.message); }
  };
  return (
    <div className="flex flex-wrap items-center gap-3 px-4 sm:px-5 py-3.5" style={{ borderTop: first ? "none" : "1px solid #1F3350" }}>
      <span className="flex-1 min-w-[160px]">
        <span className="block text-sm font-medium">{row.label}</span>
        <span className="block text-xs" style={{ color: C.faint }}>
          {row.price_kes ? `KES ${row.price_kes} per document` : "No price: prints free"}
          {row.sold ? ` · ${row.sold} sold` : ""}
        </span>
      </span>
      <label className="flex items-center rounded-xl" style={C.field}>
        <span className="pl-3 text-sm" style={{ color: C.muted }}>KES</span>
        <input value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, ""))} inputMode="numeric"
          aria-label={`${row.label} price`} placeholder="none"
          className="w-24 bg-transparent outline-none text-sm px-2 py-2" style={{ color: C.text }} />
      </label>
      <button type="button" onClick={() => save(value)} disabled={!changed || state === "saving"}
        className="rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-40"
        style={{ background: "#20B8A6", color: "#080F1D" }}>
        {state === "saving" ? <Loader2 className="w-4 h-4 animate-spin" /> : state === "saved" ? <Check className="w-4 h-4" /> : "Save"}
      </button>
      {row.price_kes ? (
        <button type="button" onClick={() => { setValue(""); save(""); }} className="text-xs underline" style={{ color: C.muted }}>
          Make free
        </button>
      ) : null}
      {state && !["saving", "saved"].includes(state) && (
        <p className="w-full text-xs" style={{ color: "#F7A1A7" }}>{state}</p>
      )}
    </div>
  );
}
