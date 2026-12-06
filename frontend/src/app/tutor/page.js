"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { fetchWithAuth } from "@/lib/api";
import Markdown from "@/components/Markdown";
import SubstrandPicker from "@/components/SubstrandPicker";
import {
  GraduationCap,
  Send,
  Loader2,
  BookOpen,
  Lightbulb,
  CheckCircle2,
  Plus,
  X,
  FileText,
  ArrowLeft,
  RefreshCw,
} from "lucide-react";
import { notify } from "@/lib/notify";

const API =
  process.env.NEXT_PUBLIC_API_URL ||
  "https://cbc-backend-production-c82c8087.up.railway.app/api";

const STAFF_ROLES = ["admin", "superadmin", "teacher", "school_admin"];

// Diagram URLs are "/api/diagrams/<key>.png" on the backend's origin.
const BACKEND_ORIGIN = API.replace(/\/api\/?$/, "");

/* A diagram that may still be being drawn: retry until it arrives. */
function Figure({ url, alt, pending }) {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  if (pending || !url) {
    return (
      <div className="mt-3 flex h-40 items-center justify-center gap-2 rounded-xl border border-dashed border-gray-300 text-sm text-gray-500 dark:border-gray-600 dark:text-gray-400">
        <Loader2 className="h-4 w-4 animate-spin" /> Drawing the diagram…
      </div>
    );
  }
  if (failed) return null;
  const src = `${BACKEND_ORIGIN}${url}${attempt ? `?try=${attempt}` : ""}`;
  return (
    <figure className="mt-3 overflow-hidden rounded-xl bg-white p-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt || "Diagram"}
        className="mx-auto max-h-96 w-auto"
        onError={() => {
          // Not drawn yet (chat diagrams start drawing as the reply arrives).
          if (attempt < 30) setTimeout(() => setAttempt((a) => a + 1), 3000);
          else setFailed(true);
        }}
      />
      {alt && <figcaption className="mt-1 text-center text-xs text-gray-500">{alt}</figcaption>}
    </figure>
  );
}

const MAX_UPLOAD_MB = 6;
const ACCEPTED_UPLOAD = "image/png,image/jpeg,image/webp,image/gif,application/pdf";

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/* ── One lesson's body ───────────────────────────────────────── */
function LessonBody({ lesson }) {
  return (
    <article className="space-y-6">
      {lesson.intro && (
        <Markdown className="text-lg text-gray-600 dark:text-gray-300">{lesson.intro}</Markdown>
      )}

      {(lesson.sections || []).map((s, i) => (
        <section key={i} className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800">
          <h3 className="mb-2 flex items-center gap-2 text-xl font-semibold text-gray-900 dark:text-white">
            <BookOpen className="h-5 w-5 text-emerald-500" />
            {s.title}
          </h3>
          <Markdown className="text-gray-700 dark:text-gray-200">{s.body}</Markdown>
          {s.diagram && <Figure url={s.diagram.url} alt={s.diagram.alt} pending={s.diagram.pending} />}
          {s.example && (
            <div className="mt-3 rounded-xl bg-emerald-50 p-3 text-gray-800 dark:bg-emerald-900/20 dark:text-gray-100">
              <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-emerald-600">Example</span>
              <Markdown>{s.example}</Markdown>
            </div>
          )}
        </section>
      ))}

      {(lesson.key_terms || []).length > 0 && (
        <section className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800">
          <h3 className="mb-3 flex items-center gap-2 text-lg font-semibold text-gray-900 dark:text-white">
            <Lightbulb className="h-5 w-5 text-amber-500" /> Key terms
          </h3>
          <dl className="space-y-2">
            {lesson.key_terms.map((kt, i) => (
              <div key={i}>
                <dt className="font-semibold text-gray-900 dark:text-white">{kt.term}</dt>
                <dd className="text-gray-600 dark:text-gray-300">{kt.definition}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {(lesson.summary_points || []).length > 0 && (
        <section className="rounded-2xl bg-emerald-600 p-5 text-white">
          <h3 className="mb-3 text-lg font-semibold">In a nutshell</h3>
          <ul className="space-y-2">
            {lesson.summary_points.map((p, i) => (
              <li key={i} className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
                <span>{p}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}

/* ── Lesson series + chat ────────────────────────────────────── */
function LessonSeries({ selection, onBack }) {
  const { user } = useAuth();
  const router = useRouter();
  const isStaff = STAFF_ROLES.includes(user?.role) || user?.is_staff;

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [paywalled, setPaywalled] = useState(false);
  const [active, setActive] = useState(0);
  const [regenerating, setRegenerating] = useState(false);

  // chat
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [file, setFile] = useState(null);
  const fileInputRef = useRef(null);
  const textareaRef = useRef(null);
  const mounted = useRef(true);
  // Set true on (re)mount too: React's dev double-mount runs the cleanup once,
  // and a flag left false made every result get ignored - stuck spinner.
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  // Lessons not written yet are written on the server in the background; we
  // poll every few seconds and show each lesson the moment it is ready.
  const pollTimer = useRef(null);
  const pollStarted = useRef(0);
  const pollAgain = useRef(null); // the latest fetchLessons, for the poll timer
  useEffect(() => () => clearTimeout(pollTimer.current), []);

  const fetchLessons = useCallback((force, retry) => {
    clearTimeout(pollTimer.current);
    if (force || retry || !pollStarted.current) pollStarted.current = Date.now();
    const params = [];
    if (selection.substrandIds.length) params.push(`substrands=${selection.substrandIds.join(",")}`);
    if (force) params.push("refresh=1");
    if (retry) params.push("retry=1");
    const url = `${API}/tutor/topics/${selection.topicId}/lesson/${params.length ? `?${params.join("&")}` : ""}`;
    return fetchWithAuth(url)
      .then(async (r) => {
        if (!r.ok) {
          const body = await r.json().catch(() => ({}));
          const err = new Error(body.error || "Could not load lesson");
          err.paywall = r.status === 402 || body.paywall;
          throw err;
        }
        return r.json();
      })
      .then((d) => {
        if (!mounted.current) return;
        setData(d);
        setError("");
        // Keep polling while anything is being written (give up after 4 min).
        if (d.pending && Date.now() - pollStarted.current < 4 * 60 * 1000) {
          pollTimer.current = setTimeout(() => pollAgain.current?.(), 3000);
        }
      })
      .catch((e) => {
        if (!mounted.current) return;
        setError(e.message);
        setPaywalled(!!e.paywall);
      })
      .finally(() => mounted.current && setLoading(false));
  }, [selection]);

  useEffect(() => {
    pollAgain.current = () => fetchLessons(false);
    fetchLessons(false);
  }, [fetchLessons]);

  const regenerate = () => {
    setRegenerating(true);
    setError("");
    fetchLessons(true).finally(() => mounted.current && setRegenerating(false));
  };

  const retryFailed = () => fetchLessons(false, true);

  const onPickFile = (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (f.size > MAX_UPLOAD_MB * 1024 * 1024) {
      notify(`That file is too big. The limit is ${MAX_UPLOAD_MB} MB.`, "error");
      return;
    }
    setFile(f);
  };

  const send = useCallback(async () => {
    const text = input.trim();
    if ((!text && !file) || sending) return;
    const pending = file;
    const userMsg = {
      role: "user",
      content: text || (pending ? `(sent ${pending.name})` : ""),
      ...(pending ? { attachment: pending.name } : {}),
    };
    const next = [...messages, userMsg];
    setMessages(next);
    setInput("");
    setFile(null);
    if (textareaRef.current) textareaRef.current.style.height = "auto";
    setSending(true);
    try {
      let attachment = null;
      if (pending) {
        attachment = { name: pending.name, media_type: pending.type, data: await fileToBase64(pending) };
      }
      const apiMessages = next.map(({ role, content }) => ({ role, content }));
      const res = await fetchWithAuth(`${API}/tutor/chat/`, {
        method: "POST",
        // A full answer (or one about an attached photo) can take longer than
        // the site-wide 25s request limit.
        signal: AbortSignal.timeout(60000),
        body: JSON.stringify({ topic_id: selection.topicId, messages: apiMessages, attachment }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Tutor unavailable");
      setMessages((m) => [...m, { role: "assistant", content: d.reply, diagrams: d.diagrams || [] }]);
    } catch (e) {
      setMessages((m) => [...m, { role: "assistant", content: `⚠️ ${e.message}` }]);
    } finally {
      setSending(false);
    }
  }, [input, messages, sending, file, selection.topicId]);

  if (loading) {
    return (
      <div className="flex h-[60vh] flex-col items-center justify-center gap-3 text-gray-500">
        <Loader2 className="h-8 w-8 animate-spin text-emerald-600" />
        <p>Preparing your lesson…</p>
      </div>
    );
  }
  if (paywalled) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 dark:bg-emerald-900/40">
          <GraduationCap className="h-7 w-7 text-emerald-600 dark:text-emerald-400" />
        </div>
        <h2 className="mb-2 text-xl font-bold text-gray-900 dark:text-white">
          Unlock the Tutor &amp; Flash Cards
        </h2>
        <p className="mb-6 text-gray-600 dark:text-gray-300">
          {error || "These are part of a StadiSpace plan. Subscribe to learn with your tutor."}
        </p>
        <div className="flex items-center justify-center gap-3">
          <button onClick={() => router.push("/subscribe")} className="rounded-full bg-emerald-600 px-6 py-2.5 font-semibold text-white hover:bg-emerald-700">
            Subscribe now
          </button>
          <button onClick={onBack} className="rounded-full border border-gray-300 px-6 py-2.5 font-semibold text-gray-700 dark:border-gray-700 dark:text-gray-200">
            Back
          </button>
        </div>
      </div>
    );
  }
  if (error) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <p className="mb-4 text-gray-700 dark:text-gray-200">{error}</p>
        <button onClick={onBack} className="rounded-full bg-emerald-600 px-6 py-2 font-semibold text-white">Back</button>
      </div>
    );
  }

  const topic = data?.topic || {};
  const lessons = data?.lessons || [];
  const currentEntry = lessons[active] || {};
  const current = currentEntry.lesson || {};
  const readyCount = lessons.filter((l) => l.lesson).length;
  const stillWriting = !!data?.pending;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <div className="mb-4 flex items-center justify-between">
        <button onClick={onBack} className="flex items-center gap-1 text-sm font-medium text-emerald-600 hover:underline">
          <ArrowLeft className="h-4 w-4" /> Change selection
        </button>
        {isStaff && (
          <button
            onClick={regenerate}
            disabled={regenerating}
            title="Regenerate this lesson on the current model (admin only)"
            className="flex items-center gap-1.5 rounded-full border border-amber-300 px-3 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-50 disabled:opacity-50 dark:border-amber-700 dark:text-amber-400"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${regenerating ? "animate-spin" : ""}`} />
            {regenerating ? "Regenerating…" : "Regenerate (admin)"}
          </button>
        )}
      </div>

      <div className="mb-1 text-sm font-medium text-emerald-600">
        {topic.subject} • Grade {topic.grade} • {topic.name}
      </div>
      <h1 className="mb-4 text-3xl font-bold text-gray-900 dark:text-white">
        {current.heading || topic.name}
      </h1>

      {/* Series tabs (only when more than one lesson) */}
      {lessons.length > 1 && (
        <div className="mb-5 flex flex-wrap gap-2">
          {lessons.map((l, idx) => (
            <button
              key={idx}
              onClick={() => setActive(idx)}
              className={`rounded-full px-4 py-1.5 text-sm font-semibold transition ${
                idx === active
                  ? "bg-emerald-600 text-white"
                  : "bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300"
              }`}
            >
              {!l.lesson && l.status === "writing" && (
                <Loader2 className="mr-1.5 inline h-3.5 w-3.5 animate-spin" />
              )}
              {l.substrand?.name || "Whole strand"}
            </button>
          ))}
        </div>
      )}

      {stillWriting && lessons.length > 1 && (
        <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">
          {readyCount} of {lessons.length} lessons ready - the rest will appear here as soon as they&apos;re written.
        </p>
      )}

      {currentEntry.lesson ? (
        <LessonBody lesson={current} />
      ) : currentEntry.status === "failed" ? (
        <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center dark:border-gray-700 dark:bg-gray-800">
          <p className="mb-4 text-gray-700 dark:text-gray-200">
            We couldn&apos;t write this lesson just now.
          </p>
          <button onClick={retryFailed} className="rounded-full bg-emerald-600 px-6 py-2 font-semibold text-white">
            Try again
          </button>
        </div>
      ) : stillWriting ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-gray-200 bg-white p-10 text-center dark:border-gray-700 dark:bg-gray-800">
          <Loader2 className="h-8 w-8 animate-spin text-emerald-600" />
          <p className="font-semibold text-gray-900 dark:text-white">
            Writing your lesson on {currentEntry.substrand?.name || topic.name}…
          </p>
          <p className="max-w-sm text-sm text-gray-500 dark:text-gray-400">
            The first time a lesson is opened it takes about a minute to write. After that it opens instantly,
            for you and everyone else.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-gray-200 bg-white p-8 text-center dark:border-gray-700 dark:bg-gray-800">
          <p className="mb-4 text-gray-700 dark:text-gray-200">This lesson is taking longer than usual.</p>
          <button onClick={retryFailed} className="rounded-full bg-emerald-600 px-6 py-2 font-semibold text-white">
            Check again
          </button>
        </div>
      )}

      {/* Chat */}
      <div className="mt-10">
        <h2 className="mb-3 text-lg font-semibold text-gray-900 dark:text-white">
          Still stuck? Ask me anything about {topic.name}
        </h2>

        <div className="space-y-3">
          {messages.map((m, i) => (
            <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 ${
                m.role === "user" ? "bg-emerald-600 text-white" : "bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-100"
              }`}>
                {m.attachment && (
                  <div className="mb-1.5 flex items-center gap-1.5 rounded-lg bg-black/10 px-2 py-1 text-xs">
                    <FileText className="h-3.5 w-3.5" />
                    <span className="truncate">{m.attachment}</span>
                  </div>
                )}
                {m.role === "assistant" ? <Markdown>{m.content}</Markdown> : <span className="whitespace-pre-line">{m.content}</span>}
                {(m.diagrams || []).map((dg) => <Figure key={dg.url} url={dg.url} alt={dg.alt} />)}
              </div>
            </div>
          ))}
          {sending && (
            <div className="flex justify-start">
              <div className="rounded-2xl bg-gray-100 px-4 py-2.5 text-gray-500 dark:bg-gray-800">
                <Loader2 className="h-4 w-4 animate-spin" />
              </div>
            </div>
          )}
        </div>

        {file && (
          <div className="mt-3 inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-gray-50 px-3 py-1.5 text-sm dark:border-gray-700 dark:bg-gray-800">
            <FileText className="h-4 w-4 text-emerald-600" />
            <span className="max-w-[200px] truncate">{file.name}</span>
            <button onClick={() => setFile(null)} className="text-gray-400 hover:text-gray-700"><X className="h-4 w-4" /></button>
          </div>
        )}

        <div className="mt-3 flex items-end gap-2">
          <input ref={fileInputRef} type="file" accept={ACCEPTED_UPLOAD} className="hidden" onChange={onPickFile} />
          <button
            onClick={() => fileInputRef.current?.click()}
            title="Attach an image or PDF"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-gray-300 text-gray-500 hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800"
          >
            <Plus className="h-5 w-5" />
          </button>
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            rows={1}
            placeholder="Type your question…  (Shift+Enter for a new line)"
            className="max-h-40 flex-1 resize-none rounded-2xl border border-gray-300 px-4 py-3 text-gray-900 focus:border-emerald-500 focus:outline-none dark:border-gray-700 dark:bg-gray-800 dark:text-white"
          />
          <button
            onClick={send}
            disabled={sending || (!input.trim() && !file)}
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white disabled:opacity-50"
          >
            <Send className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
}

export default function TutorPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const [selection, setSelection] = useState(null);

  useEffect(() => {
    if (!authLoading && !user) router.replace("/login");
  }, [authLoading, user, router]);

  if (authLoading) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-emerald-600" />
      </div>
    );
  }
  if (!user) return null;

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
      {selection ? (
        <LessonSeries key={JSON.stringify(selection)} selection={selection} onBack={() => setSelection(null)} />
      ) : (
        <div className="mx-auto max-w-2xl px-4 py-10">
          <div className="mb-6 flex items-center gap-3">
            <div className="rounded-xl bg-emerald-100 p-2 dark:bg-emerald-900/40">
              <GraduationCap className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Tutor</h1>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                Pick a strand and sub-strands - I’ll teach them before your quiz.
              </p>
            </div>
          </div>
          <SubstrandPicker accent="emerald" startLabel="Teach me" onStart={setSelection} />
        </div>
      )}
    </div>
  );
}
