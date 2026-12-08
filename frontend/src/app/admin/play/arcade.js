"use client";
/* Admin: StadiPlay games (Trivia included), their levels and the content behind them. */
import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Check, Loader2, Pencil, Plus, Search, Sparkles, Trash2, Upload, Wand2 } from "lucide-react";
import { GAMES } from "@/components/arcade/games";
import { C, ErrorLine, Field, Modal, api, input } from "./ui";

const META = Object.fromEntries(GAMES.map((g) => [g.key, g]));
const ok = { color: "#5EE6C1" };
const btn = "rounded-xl px-4 py-2.5 text-sm font-bold inline-flex items-center gap-2 disabled:opacity-50";
const primary = { background: "#20B8A6", color: "#080F1D" };

function Saved({ text }) {
  return text ? <p className="text-sm flex items-center gap-2" style={ok}><Check className="w-4 h-4" /> {text}</p> : null;
}

function passColor(r) {
  if (r == null) return C.muted.color;
  if (r < 30) return "#F07178";             // too hard
  if (r > 85) return "#E8B65B";             // too easy
  return "#3CCB8B";
}

/* ───────────── Games & levels ───────────── */
export function ArcadeGames({ goContent, only, openGame }) {
  const [d, setD] = useState(null);
  const [cfg, setCfg] = useState(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => Promise.all([api("arcade/insights/"), api("settings/")])
    .then(([i, s]) => { setD(i); setCfg(s.config.arcade); }).catch((e) => setErr(e.message)), []);
  useEffect(() => { load(); }, [load]);
  if (!d || !cfg) return err ? <ErrorLine text={err} /> : <Loader2 className="w-6 h-6 animate-spin" />;

  const disabled = new Set(cfg.disabled || []);
  const toggle = (k) => setCfg({ ...cfg, disabled: disabled.has(k) ? cfg.disabled.filter((x) => x !== k) : [...(cfg.disabled || []), k] });
  const setTarget = (k, i, v) => setCfg({ ...cfg, targets: { ...cfg.targets, [k]: (cfg.targets[k] || [1000, 4000]).map((x, j) => (j === i ? Number(v) : x)) } });
  const save = async () => {
    setErr(""); setMsg(""); setBusy(true);
    try {
      await api("settings/", { method: "PATCH", body: { arcade: { disabled: cfg.disabled, targets: cfg.targets, featured: cfg.featured } } });
      setMsg("Saved. Changes apply to the next round anyone starts."); await load();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const autotune = async () => {
    setErr(""); setMsg(""); setBusy(true);
    try {
      const r = await api("arcade/autotune/", { method: "POST", body: {} });
      setMsg(r.changed.length ? `Targets re-set from real scores for ${r.changed.length} game(s). ${r.skipped.length} need 30+ rounds first.`
        : "Not enough rounds yet: each game needs 30 finished rounds in the last 60 days.");
      await load();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      {!only && <div className="grid sm:grid-cols-4 gap-3">
        {[["Season", d.season.name], ["Ends in", `${d.season.days_left} days`], ["Levels per game", d.levels], ["Free players stop at", `Level ${d.free_cap}`]].map(([l, v]) => (
          <div key={l} className="rounded-2xl p-4" style={C.card}>
            <p className="text-xs uppercase tracking-wide font-semibold" style={C.muted}>{l}</p>
            <p className="text-xl font-bold mt-1">{v}</p>
          </div>
        ))}
      </div>}

      <div className="rounded-2xl p-4 flex flex-wrap items-center gap-3" style={C.card}>
        {!only && <Field label="Featured game (pinned on the StadiPlay home)" className="w-72">
          <select value={cfg.featured || ""} onChange={(e) => setCfg({ ...cfg, featured: e.target.value })} className={input} style={C.field}>
            <option value="">None</option>
            {GAMES.map((g) => <option key={g.key} value={g.key}>{g.emoji} {g.name}</option>)}
          </select>
        </Field>}
        <div className="flex-1" />
        <button onClick={autotune} disabled={busy} className={btn} style={C.field}><Wand2 className="w-4 h-4" /> Auto-tune targets</button>
        <button onClick={save} disabled={busy} className={btn} style={primary}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Save</button>
      </div>
      <ErrorLine text={err} /><Saved text={msg} />

      <p className="text-xs" style={C.muted}>
        <b>Pass rate</b> = rounds in the last 7 days that scored at least the level&apos;s target.
        <span style={{ color: "#F07178" }}> Red</span> = too hard (lower the targets), <span style={{ color: "#E8B65B" }}>gold</span> = too easy (raise them),
        <span style={{ color: "#3CCB8B" }}> green</span> = about right. Targets rise evenly from level 1 to level {d.levels}.
      </p>

      <div className={`grid gap-3 ${only ? "" : "lg:grid-cols-2"}`}>
        {d.games.filter((g) => !only || g.key === only).map((g) => {
          const m = META[g.key] || {};
          const t = cfg.targets[g.key] || [g.target_1, g.target_max];
          const on = !disabled.has(g.key);
          return (
            <div key={g.key} className="rounded-2xl p-4" style={{ ...C.card, opacity: on ? 1 : 0.6 }}>
              <div className="flex items-center gap-3 mb-3">
                <span className="w-11 h-11 rounded-xl flex items-center justify-center text-2xl" style={{ background: `linear-gradient(135deg, ${m.grad?.[0]}, ${m.grad?.[1]})` }}>{m.emoji}</span>
                <div className="flex-1 min-w-0">
                  {openGame && !only ? <button onClick={() => openGame(g.key)} className="font-bold hover:underline">{g.name}</button> : <p className="font-bold">{g.name}</p>}
                  <p className="text-xs" style={C.muted}>{g.plays_7d} rounds · {g.players_7d} players this week</p>
                </div>
                <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
                  <input type="checkbox" checked={on} onChange={() => toggle(g.key)} /> On
                </label>
              </div>
              <div className="grid grid-cols-4 gap-2 text-center mb-3">
                {[["Median", g.median.toLocaleString()], ["Top 10%", g.p90.toLocaleString()],
                  ["Pass rate", g.pass_rate == null ? "-" : `${g.pass_rate}%`], ["Climbing", g.climbers]].map(([l, v], i) => (
                  <div key={l} className="rounded-xl py-2" style={{ background: "#0F1F3D" }}>
                    <p className="text-base font-bold" style={i === 2 ? { color: passColor(g.pass_rate) } : {}}>{v}</p>
                    <p className="text-[10px] uppercase tracking-wide" style={C.muted}>{l}</p>
                  </div>
                ))}
              </div>
              <div className="flex items-end gap-2 mb-3">
                <Field label="Level 1 target" className="flex-1">
                  <input type="number" min={50} step={50} value={t[0]} onChange={(e) => setTarget(g.key, 0, e.target.value)} className={input} style={C.field} />
                </Field>
                <Field label={`Level ${d.levels} target`} className="flex-1">
                  <input type="number" min={50} step={50} value={t[1]} onChange={(e) => setTarget(g.key, 1, e.target.value)} className={input} style={C.field} />
                </Field>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" style={C.muted}>
                <span>Reached: {Object.entries(g.reached).map(([lv, n]) => `L${lv} ${n}`).join(" · ")}</span>
                <span>At free cap: <b style={{ color: "#E8B65B" }}>{g.stuck_at_free_cap}</b></span>
                {g.content && (
                  <button onClick={() => goContent(g.key)} className="inline-flex items-center gap-1 font-semibold" style={{ color: g.content.low ? "#F07178" : "#20B8A6" }}>
                    {g.content.low && <AlertTriangle className="w-3.5 h-3.5" />}
                    {g.content.live} live · {g.content.draft} drafts{g.content.low ? " · running low" : ""} →
                  </button>
                )}
                {g.trivia && <button onClick={() => goContent(g.key)} className="font-semibold" style={{ color: "#20B8A6" }}>{g.questions} published questions · Quick Play, Daily Challenge and Survival climb the levels →</button>}
                {!g.content && !g.trivia && <span>Rounds are generated - never runs out</span>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ───────────── Content ───────────── */
function preview(game, d) {
  switch (game) {
    case "riddles": return <><b>{d.q}</b><span className="block text-xs truncate" style={C.muted}>{d.a}{d.w?.length ? ` · not: ${d.w.join(", ")}` : ""}</span></>;
    case "emoji-riddle": return <><span className="text-xl mr-2">{d.e}</span>{d.a}</>;
    case "who-am-i": return <><b>{d.a}</b><span className="block text-xs truncate" style={C.muted}>{(d.c || []).join(" → ")}</span></>;
    case "closest-wins": return <>{d.q} <b style={{ color: "#20B8A6" }}>{Number(d.a).toLocaleString()}</b><span className="text-xs" style={C.muted}> ({d.min}-{d.max})</span></>;
    case "fuse": return <><b style={{ color: d.v ? "#3CCB8B" : "#F07178" }}>{d.v ? "TRUE" : "FALSE"}</b> {d.s}</>;
    case "higher-lower": return <><b>{d.m}</b> ({d.u}) <span className="block text-xs truncate" style={C.muted}>{(d.items || []).map(([n, v]) => `${n} ${v}`).join(" · ")}</span></>;
    case "grid-hunt": return <><b>{d.theme}</b> <span className="block text-xs truncate" style={C.muted}>{(d.words || []).join(", ")}</span></>;
    default: return JSON.stringify(d);
  }
}

function toForm(schema, item) {
  const d = item?.data || {};
  const f = { kind: item?.kind || schema.kinds[0] || "", min_grade: item?.min_grade ?? "", max_grade: item?.max_grade ?? "", status: item?.status || "live" };
  for (const fl of schema.fields) {
    const v = d[fl.k];
    f[fl.k] = fl.type === "list" ? (v || Array(fl.n || 0).fill("")).join(fl.n ? "\n" : ", ")
      : fl.type === "pairs" ? (v || []).map(([n, x]) => `${n} = ${x}`).join("\n")
        : fl.type === "bool" ? !!v : v ?? "";
  }
  return f;
}

function fromForm(schema, f) {
  const data = {};
  for (const fl of schema.fields) {
    const v = f[fl.k];
    data[fl.k] = fl.type === "list" ? String(v).split(fl.n ? "\n" : /[,\n]/).map((x) => x.trim()).filter(Boolean)
      : fl.type === "pairs" ? String(v).split("\n").map((l) => l.split("=")).filter((p) => p[0]?.trim()).map(([n, x]) => [n.trim(), Number(String(x).trim())])
        : fl.type === "number" ? Number(v) : v;
  }
  return { kind: f.kind, min_grade: f.min_grade, max_grade: f.max_grade, status: f.status, data };
}

function ItemEditor({ game, schema, item, onClose, onSaved }) {
  const [f, setF] = useState(() => toForm(schema, item));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setErr(""); setBusy(true);
    try {
      const body = { game, ...fromForm(schema, f) };
      if (item) await api(`arcade/items/${item.id}/`, { method: "PATCH", body }); else await api("arcade/items/", { method: "POST", body });
      onSaved();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal title={`${item ? "Edit" : "New"} ${schema.label} item`} onClose={onClose}>
      <p className="text-sm mb-4" style={C.muted}>{schema.help}</p>
      <div className="space-y-3">
        {schema.fields.map((fl) => (
          <Field key={fl.k} label={fl.label}>
            {fl.type === "bool" ? (
              <div className="flex gap-2">
                {[true, false].map((v) => (
                  <button key={String(v)} type="button" onClick={() => setF({ ...f, [fl.k]: v })} className="flex-1 rounded-xl py-2.5 text-sm font-bold"
                    style={f[fl.k] === v ? { background: v ? "#3CCB8B" : "#F07178", color: "#080F1D" } : C.field}>{v ? "True" : "False"}</button>
                ))}
              </div>
            ) : fl.type === "long" ? (
              <textarea rows={3} value={f[fl.k]} onChange={(e) => setF({ ...f, [fl.k]: e.target.value })} className={input} style={C.field} />
            ) : fl.type === "list" || fl.type === "pairs" ? (
              <textarea rows={fl.type === "pairs" ? 8 : fl.n || 3} value={f[fl.k]} onChange={(e) => setF({ ...f, [fl.k]: e.target.value })}
                placeholder={fl.type === "pairs" ? "Cheetah = 110\nLion = 80" : fl.k === "w" ? "One wrong option per line" : fl.n ? "One clue per line, vaguest first" : "Words, separated by commas"}
                className={input} style={C.field} />
            ) : (
              <input type={fl.type === "number" ? "number" : "text"} value={f[fl.k]} onChange={(e) => setF({ ...f, [fl.k]: e.target.value })} className={input} style={C.field} />
            )}
          </Field>
        ))}
        <div className="grid grid-cols-4 gap-2">
          {schema.kinds.length > 0 && (
            <Field label="Kind" className="col-span-2">
              <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} className={input} style={C.field}>
                {schema.kinds.map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
            </Field>
          )}
          <Field label="From grade"><input type="number" min={1} max={12} value={f.min_grade} onChange={(e) => setF({ ...f, min_grade: e.target.value })} className={input} style={C.field} placeholder="Any" /></Field>
          <Field label="To grade"><input type="number" min={1} max={12} value={f.max_grade} onChange={(e) => setF({ ...f, max_grade: e.target.value })} className={input} style={C.field} placeholder="Any" /></Field>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.status === "live"} onChange={(e) => setF({ ...f, status: e.target.checked ? "live" : "draft" })} /> Live (players get it)</label>
        <ErrorLine text={err} />
        <button onClick={save} disabled={busy} className={btn} style={primary}>{busy && <Loader2 className="w-4 h-4 animate-spin" />} Save</button>
      </div>
    </Modal>
  );
}

const CSV_HINT = {
  "riddles": "kind,q,a,w,h,x\nclassic,What has keys but can't open locks?,A piano,A map|A door|A diary,It makes music.,\nkitendawili,Popo mbili zavuka mto.,Macho,Mbawa|Miguu|Masikio,Unatumia kuona.,",
  "emoji-riddle": "kind,e,a\nmovie,🦁👑,The Lion King",
  "who-am-i": "kind,a,c\nanimal,Zebra,I graze|I live in herds|Lions hunt me|My stripes are black and white",
  "closest-wins": "q,a,min,max\nHow many legs do 9 spiders have?,72,0,150",
  "fuse": "s,v\nAn octopus has three hearts.,true",
  "higher-lower": "m,u,items\nTop speed,km/h,Cheetah=110|Lion=80|Zebra=64|Giraffe=60|Hippo=30|Chicken=14",
  "grid-hunt": "theme,words\nOcean,WHALE|SHARK|CORAL|WAVE|TIDE|REEF|SQUID|CRAB",
};

function ImportBox({ game, schema, onClose, onDone }) {
  const [text, setText] = useState("");
  const [publish, setPublish] = useState(false);
  const [res, setRes] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async (file) => {
    setErr(""); setRes(null); setBusy(true);
    try {
      let r;
      if (file) {
        const fd = new FormData(); fd.append("game", game); fd.append("file", file); fd.append("publish", publish ? "1" : "0");
        r = await api("arcade/items/import/", { method: "POST", form: fd });
      } else r = await api("arcade/items/import/", { method: "POST", body: { game, text, publish } });
      setRes(r); if (r.created) onDone();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal title={`Import ${schema.label} items`} onClose={onClose}>
      <p className="text-sm mb-2" style={C.muted}>Paste CSV (with a header row) or a JSON list. In CSV, separate list parts with <code>|</code> and write pairs as <code>name=value</code>.</p>
      <pre className="text-xs rounded-xl p-3 mb-3 overflow-x-auto" style={C.field}>{CSV_HINT[game]}</pre>
      <textarea rows={8} value={text} onChange={(e) => setText(e.target.value)} className={input} style={C.field} placeholder="Paste here" />
      <div className="flex flex-wrap items-center gap-3 mt-3">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} /> Publish straight away (otherwise drafts)</label>
        <div className="flex-1" />
        <label className={`${btn} cursor-pointer`} style={C.field}><Upload className="w-4 h-4" /> Upload file
          <input type="file" accept=".csv,.json,.txt" className="hidden" onChange={(e) => e.target.files[0] && go(e.target.files[0])} /></label>
        <button onClick={() => go()} disabled={busy || !text.trim()} className={btn} style={primary}>{busy && <Loader2 className="w-4 h-4 animate-spin" />} Import</button>
      </div>
      <ErrorLine text={err} />
      {res && (
        <div className="mt-3 text-sm">
          <Saved text={`${res.created} item(s) added.`} />
          {res.errors.length > 0 && <ul className="mt-2 space-y-1 text-xs" style={{ color: "#F7A1A7" }}>{res.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
        </div>
      )}
    </Modal>
  );
}

function AIDraft({ game, schema, onClose, onDone }) {
  const [f, setF] = useState({ n: 20, grade_from: "", grade_to: "", topic: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setErr(""); setBusy(true);
    try { const r = await api("arcade/items/draft/", { method: "POST", body: { game, ...f } }); onDone(r.created); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Modal title={`Write ${schema.label} items for me`} onClose={onClose}>
      <p className="text-sm mb-4" style={C.muted}>StadiSpace writes new items, skipping any you already have. They arrive as <b>drafts</b>: check them, then publish.</p>
      <div className="grid grid-cols-3 gap-3 mb-3">
        <Field label="How many"><input type="number" min={1} max={50} value={f.n} onChange={(e) => setF({ ...f, n: e.target.value })} className={input} style={C.field} /></Field>
        <Field label="From grade"><input type="number" min={1} max={12} value={f.grade_from} onChange={(e) => setF({ ...f, grade_from: e.target.value })} className={input} style={C.field} placeholder="Any" /></Field>
        <Field label="To grade"><input type="number" min={1} max={12} value={f.grade_to} onChange={(e) => setF({ ...f, grade_to: e.target.value })} className={input} style={C.field} placeholder="Any" /></Field>
      </div>
      <Field label="Topic (optional)" hint="e.g. space, African history, football, the human body"><input value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })} className={input} style={C.field} /></Field>
      <ErrorLine text={err} />
      <button onClick={go} disabled={busy} className={`${btn} mt-4`} style={primary}>{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />} {busy ? "Writing… (up to a minute)" : "Write drafts"}</button>
    </Modal>
  );
}

export function ArcadeContent({ initialGame, lockGame }) {
  const [game, setGame] = useState(initialGame || "emoji-riddle");
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [d, setD] = useState(null);
  const [sel, setSel] = useState([]);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [modal, setModal] = useState(null);       // {kind:"edit", item} | {kind:"import"} | {kind:"ai"}
  const load = useCallback(() => {
    const p = new URLSearchParams({ game, page: String(page) });
    if (status) p.set("status", status);
    if (q.trim()) p.set("q", q.trim());
    return api(`arcade/items/?${p}`).then((r) => { setD(r); setSel([]); }).catch((e) => setErr(e.message));
  }, [game, status, q, page]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  const schema = d?.schemas?.[game];
  const pick = (k) => { setGame(k); setPage(1); setSel([]); };
  const bulk = async (action) => {
    if (!sel.length) return;
    setErr(""); setMsg("");
    try { const r = await api("arcade/items/bulk/", { method: "POST", body: { ids: sel, action } }); setMsg(`${r.changed} item(s) ${action === "delete" ? "deleted" : action === "publish" ? "published" : "moved to drafts"}.`); load(); }
    catch (e) { setErr(e.message); }
  };
  const remove = async (it) => {
    setErr("");
    try { await api(`arcade/items/${it.id}/`, { method: "DELETE" }); load(); } catch (e) { setErr(e.message); }
  };
  const all = d?.items?.length && sel.length === d.items.length;

  return (
    <div className="space-y-4">
      {!lockGame && <div className="flex gap-2 overflow-x-auto pb-1">
        {Object.keys(d?.schemas || { [game]: 1 }).map((k) => {
          const c = d?.counts?.[k]; const m = META[k] || {};
          const low = c && d.schemas[k] && c.live < d.schemas[k].rounds * 6;
          return (
            <button key={k} onClick={() => pick(k)} className="shrink-0 rounded-2xl px-3 py-2 text-left"
              style={game === k ? { background: "#20B8A6", color: "#080F1D" } : C.card}>
              <span className="block text-sm font-bold">{m.emoji} {m.name || k}</span>
              {c && <span className="block text-[11px]" style={game === k ? {} : { color: low ? "#F07178" : C.muted.color }}>{c.live} live · {c.draft} drafts{low ? " · low" : ""}</span>}
            </button>
          );
        })}
      </div>}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2" style={C.muted} />
          <input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Search items" className={`${input} pl-9`} style={C.field} />
        </div>
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="rounded-xl px-3 py-2.5 text-sm" style={C.field}>
          <option value="">Live and drafts</option><option value="live">Live only</option><option value="draft">Drafts only</option>
        </select>
        <button onClick={() => setModal({ kind: "ai" })} disabled={!schema} className={btn} style={{ background: "#B48EF5", color: "#1B0F33" }}><Sparkles className="w-4 h-4" /> Write for me</button>
        <button onClick={() => setModal({ kind: "import" })} disabled={!schema} className={btn} style={C.field}><Upload className="w-4 h-4" /> Import</button>
        <button onClick={() => setModal({ kind: "edit", item: null })} disabled={!schema} className={btn} style={primary}><Plus className="w-4 h-4" /> New item</button>
      </div>

      {sel.length > 0 && (
        <div className="rounded-xl px-4 py-2.5 flex flex-wrap items-center gap-2 text-sm" style={{ background: "rgba(32,184,166,0.12)", border: "1px solid #20B8A6" }}>
          <b>{sel.length} selected</b><div className="flex-1" />
          <button onClick={() => bulk("publish")} className="rounded-lg px-3 py-1.5 font-semibold" style={primary}>Publish</button>
          <button onClick={() => bulk("draft")} className="rounded-lg px-3 py-1.5 font-semibold" style={C.field}>Move to drafts</button>
          <button onClick={() => bulk("delete")} className="rounded-lg px-3 py-1.5 font-semibold" style={{ background: "rgba(240,113,120,0.15)", color: "#F7A1A7" }}>Delete</button>
        </div>
      )}
      <ErrorLine text={err} /><Saved text={msg} />

      {!d ? <Loader2 className="w-6 h-6 animate-spin" /> : (
        <div className="rounded-2xl overflow-hidden" style={C.card}>
          <div className="flex items-center gap-3 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide" style={{ ...C.muted, borderBottom: "1px solid #1F3350" }}>
            <input type="checkbox" checked={!!all} onChange={() => setSel(all ? [] : d.items.map((i) => i.id))} aria-label="Select all" />
            <span className="flex-1">{d.total} item{d.total === 1 ? "" : "s"}</span>
            <span className="w-20 hidden sm:block">Grades</span><span className="w-16 hidden sm:block">Served</span><span className="w-20" />
          </div>
          {d.items.length === 0 && <p className="text-sm px-4 py-8 text-center" style={C.muted}>Nothing here yet. Add items, import a file or have some written for you.</p>}
          {d.items.map((it) => (
            <div key={it.id} className="flex items-center gap-3 px-4 py-3" style={{ borderTop: "1px solid #1F3350" }}>
              <input type="checkbox" checked={sel.includes(it.id)} onChange={() => setSel(sel.includes(it.id) ? sel.filter((x) => x !== it.id) : [...sel, it.id])} aria-label="Select" />
              <div className="flex-1 min-w-0 text-sm">
                <div className="flex items-center gap-2 mb-0.5">
                  {it.status === "draft" && <span className="rounded px-1.5 text-[10px] font-bold" style={{ background: "#E8B65B", color: "#080F1D" }}>DRAFT</span>}
                  {it.source === "ai" && <span className="rounded px-1.5 text-[10px] font-bold" style={{ background: "#B48EF5", color: "#1B0F33" }}>Drafted</span>}
                  {it.kind && <span className="text-[11px]" style={C.muted}>{it.kind}</span>}
                </div>
                <div className="truncate">{preview(game, it.data)}</div>
              </div>
              <span className="w-20 text-xs hidden sm:block" style={C.muted}>{it.min_grade || it.max_grade ? `${it.min_grade || "…"}-${it.max_grade || "…"}` : "All"}</span>
              <span className="w-16 text-xs hidden sm:block" style={C.muted}>{it.served}×</span>
              <span className="w-20 flex justify-end gap-1">
                <button onClick={() => setModal({ kind: "edit", item: it })} className="p-2 rounded-lg" style={C.field} aria-label="Edit"><Pencil className="w-3.5 h-3.5" /></button>
                <button onClick={() => remove(it)} className="p-2 rounded-lg" style={C.field} aria-label="Delete"><Trash2 className="w-3.5 h-3.5" style={{ color: "#F07178" }} /></button>
              </span>
            </div>
          ))}
          {d.pages > 1 && (
            <div className="flex items-center justify-center gap-3 py-3 text-sm" style={{ borderTop: "1px solid #1F3350" }}>
              <button disabled={page <= 1} onClick={() => setPage(page - 1)} className="rounded-lg px-3 py-1.5 disabled:opacity-40" style={C.field}>Back</button>
              <span style={C.muted}>Page {d.page} of {d.pages}</span>
              <button disabled={page >= d.pages} onClick={() => setPage(page + 1)} className="rounded-lg px-3 py-1.5 disabled:opacity-40" style={C.field}>Next</button>
            </div>
          )}
        </div>
      )}

      {modal?.kind === "edit" && schema && <ItemEditor game={game} schema={schema} item={modal.item} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} />}
      {modal?.kind === "import" && schema && <ImportBox game={game} schema={schema} onClose={() => setModal(null)} onDone={load} />}
      {modal?.kind === "ai" && schema && (
        <AIDraft game={game} schema={schema} onClose={() => setModal(null)}
          onDone={(n) => { setModal(null); setStatus("draft"); setPage(1); setMsg(`${n} draft(s) written. Check them, select the good ones and publish.`); }} />
      )}
    </div>
  );
}

/* ───────────── Arcade settings ───────────── */
export function ArcadeSettings() {
  const [a, setA] = useState(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => { api("settings/").then((d) => setA(d.config.arcade)).catch((e) => setErr(e.message)); }, []);
  if (!a) return err ? <ErrorLine text={err} /> : <Loader2 className="w-6 h-6 animate-spin" />;
  const set = (k, v) => setA({ ...a, [k]: v });
  const num = (k) => (e) => set(k, Number(e.target.value));
  const save = async () => {
    setErr(""); setMsg("");
    const { enabled, free_plays_per_game, premium_plays_per_game, xp_daily_cap, daily_mix_bonus, levels_per_season, free_level_cap, star_ratios } = a;
    try {
      const d = await api("settings/", { method: "PATCH", body: { arcade: { enabled, free_plays_per_game, premium_plays_per_game, xp_daily_cap, daily_mix_bonus, levels_per_season, free_level_cap, star_ratios } } });
      setA(d.config.arcade); setMsg("Saved.");
    } catch (e) { setErr(e.message); }
  };
  return (
    <div className="space-y-4 max-w-3xl">
      <label className="rounded-2xl p-4 flex items-center gap-3 text-sm font-semibold cursor-pointer" style={C.card}>
        <input type="checkbox" checked={a.enabled !== false} onChange={(e) => set("enabled", e.target.checked)} /> Brain games are open (switch single games, Trivia included, off on their own page)
      </label>
      <div className="rounded-2xl p-4" style={C.card}>
        <p className="font-semibold mb-1">Daily rounds of each brain game</p><p className="text-xs mb-3" style={C.muted}>Trivia counts questions instead: its daily allowance is in Trivia → Game settings.</p>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Free students" hint="Rounds of each game a day"><input type="number" min={1} value={a.free_plays_per_game} onChange={num("free_plays_per_game")} className={input} style={C.field} /></Field>
          <Field label="Premium students" hint="Rounds of each game a day"><input type="number" min={1} value={a.premium_plays_per_game} onChange={num("premium_plays_per_game")} className={input} style={C.field} /></Field>
        </div>
      </div>
      <div className="rounded-2xl p-4" style={C.card}>
        <p className="font-semibold mb-3">Levels and seasons</p>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Levels per game" hint="A season is a calendar month; everyone starts again on the 1st"><input type="number" min={3} max={100} value={a.levels_per_season} onChange={num("levels_per_season")} className={input} style={C.field} /></Field>
          <Field label="Free students stop at level" hint="Higher levels need Premium"><input type="number" min={1} value={a.free_level_cap} onChange={num("free_level_cap")} className={input} style={C.field} /></Field>
        </div>
        <p className="text-xs font-semibold uppercase tracking-wide mt-4 mb-2" style={C.muted}>Stars: score needed, as a multiple of the level&apos;s target</p>
        <div className="grid grid-cols-3 gap-3">
          {[0, 1, 2].map((i) => (
            <Field key={i} label={`${"★".repeat(i + 1)}`}>
              <input type="number" min={0.5} max={5} step={0.1} value={a.star_ratios?.[i] ?? [1, 1.4, 1.9][i]}
                onChange={(e) => set("star_ratios", [0, 1, 2].map((j) => (j === i ? Number(e.target.value) : a.star_ratios?.[j] ?? [1, 1.4, 1.9][j])))} className={input} style={C.field} />
            </Field>
          ))}
        </div>
      </div>
      <div className="rounded-2xl p-4" style={C.card}>
        <p className="font-semibold mb-3">XP</p>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Most Arcade XP a day"><input type="number" min={0} value={a.xp_daily_cap} onChange={num("xp_daily_cap")} className={input} style={C.field} /></Field>
          <Field label="Daily Mix bonus XP"><input type="number" min={0} value={a.daily_mix_bonus} onChange={num("daily_mix_bonus")} className={input} style={C.field} /></Field>
        </div>
      </div>
      <ErrorLine text={err} /><Saved text={msg} />
      <button onClick={save} className={btn} style={primary}>Save settings</button>
    </div>
  );
}
