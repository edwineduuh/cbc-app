"use client";
/* One lesson: header with where you are in the track, the right player for
   the lesson kind, and the win screen that pulls you into the next one. */
import { Suspense, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { codeApi } from "@/components/code/api";
import { LockedLesson, Stars, T, Win } from "@/components/code/ui";

const Spin = () => <div className="flex justify-center py-24"><Loader2 className="w-8 h-8 animate-spin" color="#79C0FF" /></div>;
const MazePlayer = dynamic(() => import("@/components/code/MazePlayer"), { ssr: false, loading: Spin });
const PythonPlayer = dynamic(() => import("@/components/code/PythonPlayer"), { ssr: false, loading: Spin });
const WebPlayer = dynamic(() => import("@/components/code/WebPlayer"), { ssr: false, loading: Spin });
const QuizPlayer = dynamic(() => import("@/components/code/QuizPlayer"), { ssr: false, loading: Spin });
const ParsonsPlayer = dynamic(() => import("@/components/code/ParsonsPlayer"), { ssr: false, loading: Spin });
const ProjectPlayer = dynamic(() => import("@/components/code/ProjectPlayer"), { ssr: false, loading: Spin });
const KIND = { maze: "Code Quest maze", python: "Python", web: "Web page", quiz: "Checkpoint quiz", parsons: "Code puzzle", project: "Capstone project" };

function Lesson({ id }) {
  const router = useRouter();
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [win, setWin] = useState(null);
  const [toast, setToast] = useState("");
  const [hints, setHints] = useState(0);
  const [best, setBest] = useState(0);

  useEffect(() => {
    let live = true;
    codeApi(`lessons/${id}/`).then((d) => {
      if (!live) return;
      setData(d); setHints(d.progress?.hints || 0); setBest(d.progress?.stars || 0);
    }).catch((e) => live && setErr(e));
    return () => { live = false; };
  }, [id]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(""), 3800); return () => clearTimeout(t); }, [toast]);

  if (err?.status === 402) return <LockedLesson lesson={err.data?.lesson} />;
  if (err?.status === 423) {
    const need = err.data?.need;
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center">
        <div className="mx-auto w-20 h-20 rounded-3xl flex items-center justify-center mb-4 text-4xl" style={{ background: "#111A2E", border: "1px solid #1E2A45" }}>🧗</div>
        <h1 className="text-2xl font-bold mb-2">Not so fast!</h1>
        <p className="mb-6" style={{ color: T.muted }}>
          <b style={{ color: T.text }}>{err.data?.lesson?.title}</b> builds on the lessons before it. Coders level up one step at a time -
          finish the next lesson on your path first. Already know this unit? Pass its checkpoint quiz to test out.
        </p>
        {need && <Link href={`/code/lesson?id=${need.id}`} className="block rounded-2xl py-4 text-lg font-bold mb-3 text-white" style={{ background: "#2563EB" }}>Go to: {need.title} →</Link>}
        <Link href="/code" className="text-sm font-semibold" style={{ color: T.muted }}>Back to your path</Link>
      </div>
    );
  }
  if (err) return <div className="px-4 py-20 text-center"><p className="text-5xl mb-3">🛰️</p><p className="mb-4">{err.message}</p><Link href="/code" className="underline">Back to tracks</Link></div>;
  if (!data) return <Spin />;

  const color = data.track.color;
  const submit = async (body) => {
    try {
      const res = await codeApi(`lessons/${id}/submit/`, { method: "POST", body });
      if (res.passed) { setWin(res); setBest(res.best_stars); }
      else if (data.kind === "maze" && res.reason) setToast(res.reason);
      return res;
    } catch (e) { setToast(e.message); return null; }
  };
  const hint = async (code, error, step) => {
    const r = await codeApi(`lessons/${id}/hint/`, { method: "POST", body: { code, error, step } });
    setHints((h) => h + 1);
    return r.hint;
  };
  const saved = data.progress?.code || "";
  const pct = Math.round((data.position / data.count) * 100);
  const props = { lesson: data, color, onSubmit: submit, onHint: hint, saved, hints };

  return (
    <div className="min-h-screen pb-16" style={{ background: `radial-gradient(70% 40% at 50% -5%, ${color}26 0%, transparent 70%), ${T.bg}` }}>
      <header className="sticky top-0 z-30 backdrop-blur-md" style={{ background: "rgba(10,15,30,0.82)", borderBottom: `1px solid ${T.line}` }}>
        <div className="max-w-7xl mx-auto px-4 py-2.5 flex items-center gap-3">
          <Link href="/code" aria-label="Back to tracks" className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0" style={{ background: "#16213B" }}><ArrowLeft className="w-4 h-4" /></Link>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold tracking-widest truncate" style={{ color }}>{data.track.emoji} {data.track.title.toUpperCase()} · {data.position}/{data.count}</p>
            <div className="h-1.5 mt-1 rounded-full overflow-hidden" style={{ background: "#1A2440" }}>
              <motion.div className="h-full rounded-full" style={{ background: color }} initial={{ width: 0 }} animate={{ width: `${pct}%` }} />
            </div>
          </div>
          {best > 0 && <span className="hidden sm:block"><Stars n={best} size={16} /></span>}
          <div className="flex gap-1">
            <button disabled={!data.prev} onClick={() => router.push(`/code/lesson?id=${data.prev}`)} aria-label="Previous lesson" className="w-9 h-9 rounded-xl flex items-center justify-center disabled:opacity-30" style={{ background: "#16213B" }}><ChevronLeft className="w-4 h-4" /></button>
            <button disabled={!data.next} onClick={() => router.push(`/code/lesson?id=${data.next}`)} aria-label="Next lesson" className="w-9 h-9 rounded-xl flex items-center justify-center disabled:opacity-30" style={{ background: "#16213B" }}><ChevronRight className="w-4 h-4" /></button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 pt-5">
        <div className="mb-4">
          <p className="text-xs font-semibold" style={{ color: T.muted }}>{data.unit ? `${data.unit} · ` : ""}{KIND[data.kind] || data.kind} · {data.xp} XP + up to 15 for stars</p>
          <h1 className="text-2xl sm:text-3xl font-bold">{data.title}</h1>
        </div>
        {data.kind === "maze" && <MazePlayer {...props} />}
        {data.kind === "python" && <PythonPlayer {...props} />}
        {data.kind === "web" && <WebPlayer {...props} />}
        {data.testout && (
          <div className="max-w-2xl mx-auto mb-4 rounded-2xl p-4 flex items-start gap-3" style={{ background: "rgba(245,192,68,0.10)", border: "1px solid rgba(245,192,68,0.4)" }}>
            <span className="text-2xl">⚡</span>
            <div><p className="font-bold" style={{ color: T.gold }}>Test out</p>
              <p className="text-sm" style={{ color: T.muted }}>Already know this unit? Pass this checkpoint and the whole unit opens - plus the first lesson of the next one. Fail and you just carry on with the lessons.</p></div>
          </div>
        )}
        {data.kind === "quiz" && <QuizPlayer questions={data.payload.questions} intro={data.payload.intro} color={color} onSubmit={(answers) => submit({ answers })} label="QUESTION" />}
        {data.kind === "parsons" && <ParsonsPlayer {...props} />}
        {data.kind === "project" && <ProjectPlayer {...props} />}
      </main>

      <AnimatePresence>
        {toast && (
          <motion.div initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 30, opacity: 0 }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[100] rounded-2xl px-5 py-3 text-sm font-semibold max-w-[90vw]"
            style={{ background: "#2A1215", color: "#FFA198", border: "1px solid #5C2329" }}>{toast}</motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {win && <Win res={win} color={color} onStay={() => setWin(null)} onNext={() => { setWin(null); router.push(`/code/lesson?id=${win.next.id}`); }} />}
      </AnimatePresence>
    </div>
  );
}

function Page() {
  const id = useSearchParams().get("id");
  if (!id) return <div className="px-4 py-20 text-center"><Link href="/code" className="underline">Pick a lesson</Link></div>;
  return <Lesson key={id} id={id} />;
}

export default function LessonPage() {
  return <Suspense fallback={<Spin />}><Page /></Suspense>;
}
