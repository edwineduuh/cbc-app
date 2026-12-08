"use client";
/* Capstone projects: several steps building ONE program. Each step reuses the
   Python / web / quiz players; your code carries from step to step. At the end:
   a teacher-style review and a project page you can share. */
import { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { Users, Check, ChevronRight, ExternalLink, Lock, Share2, Sparkles, Trophy } from "lucide-react";
import PythonPlayer, { Rich } from "./PythonPlayer";
import WebPlayer from "./WebPlayer";
import QuizPlayer from "./QuizPlayer";
import { buildPage } from "./web";
import { T, cardStyle } from "./ui";

export function Review({ review, color }) {
  if (!review) return null;
  const block = (title, items, tone) => (
    <div className="rounded-2xl p-3" style={{ background: "#0D1528" }}>
      <p className="text-[11px] font-bold tracking-widest mb-1.5" style={{ color: tone }}>{title}</p>
      <ul className="space-y-1 text-sm">{items.map((x, i) => <li key={i} className="flex gap-2"><span style={{ color: tone }}>•</span><span>{x}</span></li>)}</ul>
    </div>
  );
  return (
    <div className="space-y-2 text-left">
      <p className="text-sm font-bold flex items-center gap-2" style={{ color }}><Sparkles className="w-4 h-4" /> Teacher&apos;s review</p>
      {block("WHAT WORKS", review.works || [], "#56D364")}
      {block("MAKE IT BETTER", review.better || [], "#E3B341")}
      {review.stretch && block("STRETCH GOAL", [review.stretch], "#D2A8FF")}
    </div>
  );
}

export function ShareProject({ slug, title }) {
  if (!slug) return null;
  const path = `/code/p?s=${slug}`;
  const share = () => {
    const url = `${window.location.origin}${path}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(`I built "${title}" on StadiSpace Code - try it: ${url}`)}`, "_blank", "noopener");
  };
  return (
    <div className="grid grid-cols-2 gap-2">
      <Link href={path} target="_blank" className="rounded-2xl py-3 font-bold flex items-center justify-center gap-2" style={{ background: "#1E2A45" }}><ExternalLink className="w-4 h-4" /> Project page</Link>
      <button onClick={share} className="rounded-2xl py-3 font-bold flex items-center justify-center gap-2" style={{ background: "#25D366", color: "#062B14" }}><Share2 className="w-4 h-4" /> WhatsApp</button>
    </div>
  );
}

const asText = (v) => (typeof v === "string" ? v : JSON.stringify(v || { html: "", css: "", js: "" }));

export default function ProjectPlayer({ lesson, color, onSubmit, onHint, hints }) {
  const p = lesson.payload;
  const steps = p.steps || [];
  const meta = lesson.progress?.meta || {};
  const [done, setDone] = useState(Math.min(meta.done || 0, steps.length));
  const [cur, setCur] = useState(Math.min(meta.done || 0, steps.length - 1));
  const [code, setCode] = useState(lesson.progress?.code || asText(p.starter));
  const [flash, setFlash] = useState(null);           // step just completed
  const [review, setReview] = useState(meta.review || null);
  const [slug, setSlug] = useState(meta.showcase || null);
  const st = steps[cur];
  const finished = done >= steps.length;
  const title = lesson.title.replace("Capstone: ", "");

  const submitStep = async (body) => {
    const r = await onSubmit({ ...body, step: cur });
    if (body.code) setCode(body.code);
    if (r?.step_passed) {
      setDone(r.steps_done);
      if (r.review) setReview(r.review);
      if (r.showcase) setSlug(r.showcase);
      if (cur < steps.length - 1) setFlash(cur);
    }
    return r;
  };
  const go = (k) => { setFlash(null); setCur(k); };

  let files = {};
  try { files = p.lang === "web" ? JSON.parse(code) : {}; } catch { files = {}; }
  const stepLesson = {
    ...lesson,
    payload: p.lang === "python"
      ? { intro: cur === 0 ? p.brief : `Step ${cur + 1}: ${st.title}`, task: st.task, tests: st.tests, hints: st.hints, starter: code, label: `STEP ${cur + 1} OF ${steps.length}` }
      : { intro: cur === 0 ? p.brief : `Step ${cur + 1}: ${st.title}`, task: st.task, checks: st.checks, hints: st.hints,
          html: files.html || "", css: files.css || "", js: files.js || "", label: `STEP ${cur + 1} OF ${steps.length}` },
  };

  return (
    <div className="space-y-4">
      {/* Brief + stepper */}
      <div className="rounded-3xl p-4 sm:p-5 relative overflow-hidden" style={{ ...cardStyle, borderColor: `${color}66` }}>
        <div className="absolute -right-10 -top-10 w-40 h-40 rounded-full blur-3xl opacity-25" style={{ background: color }} />
        <div className="relative flex flex-wrap items-center gap-2 mb-2">
          <span className="text-[11px] font-bold tracking-widest rounded-full px-2.5 py-1 flex items-center gap-1" style={{ background: "#F5C04422", color: T.gold }}><Trophy className="w-3.5 h-3.5" /> CAPSTONE</span>
          {p.ai && <span className="text-[11px] font-bold tracking-widest rounded-full px-2.5 py-1 flex items-center gap-1" style={{ background: "#A371F722", color: "#D2A8FF" }}><Users className="w-3.5 h-3.5" /> BUILD WITH A HELPER</span>}
          <span className="text-xs ml-auto" style={{ color: T.muted }}>{Math.min(done, steps.length)}/{steps.length} steps</span>
        </div>
        <p className="relative text-sm max-w-3xl" style={{ color: T.text }}>{p.brief}</p>
        <div className="relative mt-4 flex gap-2 overflow-x-auto pb-1">
          {steps.map((s, k) => {
            const isDone = k < done, isCur = k === cur, open = k <= done && k < steps.length;
            return (
              <button key={k} onClick={() => open && go(k)} disabled={!open}
                className="shrink-0 flex items-center gap-2 rounded-2xl pl-1.5 pr-3 py-1.5 text-sm font-semibold disabled:opacity-40"
                style={{ background: isCur ? `${color}26` : "#0D1528", border: `1.5px solid ${isCur ? color : isDone ? "#2EA04366" : T.line}` }}>
                <span className="w-6 h-6 rounded-lg flex items-center justify-center text-xs" style={{ background: isDone ? T.ok : isCur ? color : "#1E2A45", color: "#fff" }}>
                  {isDone ? <Check className="w-3.5 h-3.5" strokeWidth={3} /> : !open ? <Lock className="w-3 h-3" /> : k + 1}
                </span>
                {s.title}
              </button>
            );
          })}
        </div>
      </div>

      {finished && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="rounded-3xl p-5 grid md:grid-cols-[1fr_320px] gap-4" style={{ ...cardStyle, borderColor: T.gold }}>
          <div>
            <p className="text-lg font-bold mb-2">🏆 Project complete</p>
            {review ? <Review review={review} color={color} /> : <p className="text-sm" style={{ color: T.muted }}>Your review appears here when you finish the last step.</p>}
          </div>
          <div className="space-y-2">
            <p className="text-sm" style={{ color: T.muted }}>Your project has its own page. Share it with family and friends - only people with the link can see it.</p>
            <ShareProject slug={slug} title={title} />
            <p className="text-xs" style={{ color: T.muted }}>Keep improving: open any step, change your code and check it again - your page updates when you re-check the last step.</p>
          </div>
        </motion.div>
      )}

      <AnimatePresence>
        {flash != null && (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className="rounded-2xl p-3 flex flex-wrap items-center gap-3" style={{ background: "rgba(63,185,80,0.12)", border: "1px solid #2EA04388" }}>
            <span className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: T.ok }}><Check className="w-5 h-5" strokeWidth={3} /></span>
            <p className="font-bold flex-1">Step {flash + 1} done! <span className="font-normal" style={{ color: T.muted }}>Next: {steps[flash + 1]?.title}</span></p>
            <motion.button whileTap={{ scale: 0.96 }} animate={{ scale: [1, 1.04, 1] }} transition={{ repeat: Infinity, duration: 1.4 }}
              onClick={() => go(flash + 1)} className="rounded-xl px-4 py-2 font-bold flex items-center gap-1 text-white" style={{ background: color }}>
              Next step <ChevronRight className="w-4 h-4" />
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>

      {st.type === "quiz" ? (
        <div className="rounded-3xl p-4 sm:p-6" style={cardStyle}>
          <p className="text-xs font-bold tracking-widest mb-1" style={{ color }}>STEP {cur + 1} OF {steps.length} · {st.title.toUpperCase()}</p>
          {st.task && <div className="text-sm mb-4" style={{ color: T.muted }}><Rich text={st.task} /></div>}
          {p.lang === "web" && cur === 0 && (
            <div className="mb-4 rounded-2xl overflow-hidden" style={{ border: `1px solid ${T.line}` }}>
              <WebPreview files={files} />
            </div>
          )}
          {p.lang === "python" && cur === 0 && (
            <pre className="mb-4 rounded-2xl p-4 text-[13px] overflow-x-auto max-h-80" style={{ background: "#0D1117", color: "#E6EDF3", fontFamily: "var(--font-code), monospace" }}>{code}</pre>
          )}
          <QuizPlayer key={`q${cur}`} questions={st.questions} color={color} label="QUESTION" onSubmit={(answers) => submitStep({ answers })} />
        </div>
      ) : p.lang === "python" ? (
        <PythonPlayer key={`s${cur}`} lesson={stepLesson} color={color} onSubmit={submitStep} onHint={(c, e) => onHint(c, e, cur)} saved={code} hints={hints} />
      ) : (
        <WebPlayer key={`s${cur}`} lesson={stepLesson} color={color} onSubmit={submitStep} onHint={(c, e) => onHint(c, e, cur)} saved={code} hints={hints} />
      )}
    </div>
  );
}

function WebPreview({ files }) {
  return <iframe title="The helper's site" sandbox="allow-scripts" srcDoc={buildPage(files)} className="w-full bg-white" style={{ height: 260, border: 0 }} />;
}
