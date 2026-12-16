"use client";
import { fetchWithAuth } from "@/lib/api";
import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useRouteParams } from "@/lib/routeParams";
import { useAuth } from "@/contexts/AuthContext";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  CheckCircle,
  XCircle,
  Award,
  ArrowLeft,
  Trophy,
  Star,
  Sparkles,
  Share2,
  Download,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import katex from "katex";
import "katex/dist/katex.min.css";
import { renderMathHtml, tidyFeedback, answerHtml } from "@/lib/math";
import { PartFeedbackDropdown, partResultsOf, tipLabel, stripTipPrefix } from "@/components/quiz/WorkedFeedback";
import ExplanationVideos from "@/components/quiz/ExplanationVideos";
import ClozeReview, { isCloze } from "@/components/quiz/ClozeReview";
import TrialCard from "@/components/TrialCard";
import BreakCard from "@/components/quiz/BreakCard";
import { celebrateXp } from "@/components/xp/XpChip";
import FinancialStatementInput from "@/components/FinancialStatementInput";
import { notify } from "@/lib/notify";
import { getGradeBand } from "@/lib/gradeBand";
const API =
  process.env.NEXT_PUBLIC_API_URL ||
  "https://cbc-backend-production-0fd4.up.railway.app/api";
// Turn LaTeX into readable plain text - used when KaTeX can't render it,
// so users never see raw "\mathrm{\text{...}}" or red KaTeX error messages.
function _latexToText(s) {
  return String(s)
    .replace(/\\times/g, " × ")
    .replace(/\\div/g, " ÷ ")
    .replace(/\\cdot/g, " · ")
    .replace(/\\pm/g, " ± ")
    .replace(/\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, "$1/$2")
    .replace(/\\sqrt\s*\{([^{}]*)\}/g, "√($1)")
    .replace(/\\(?:text|mathrm|mathbf|mathit|operatorname)\s*\{([^{}]*)\}/g, "$1")
    .replace(/\^\s*\{([^{}]*)\}/g, "^$1")
    .replace(/_\s*\{([^{}]*)\}/g, "_$1")
    .replace(/\\[a-zA-Z]+/g, "") // strip any remaining commands
    .replace(/[{}$]/g, "") // strip braces and stray dollars
    .replace(/&#x9;|\t/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}
function _katex(expr, display) {
  const clean = expr.trim();
  try {
    return katex.renderToString(clean, {
        displayMode: display,
        throwOnError: true, // throw → fall back to readable text below
      });
  } catch {
    return _latexToText(clean);
  }
}
function _mdTableToHtml(text) {
  // Convert markdown table blocks to HTML tables.
  // Handles both \n and <br/> as row separators (the caller may have already
  // converted newlines to <br/> before reaching renderMath).
  const NL = /\s*(?:\n|<br\s*\/?>)\s*/;
  const tableRe = /(\|.+\|(?:\s*(?:\n|<br\s*\/?>))\|[-| :]+\|(?:\s*(?:\n|<br\s*\/?>))(?:\|.+\|(?:\s*(?:\n|<br\s*\/?>))?)*)/g;
  return text.replace(tableRe, (block) => {
    const rows = block.trim().split(/\n|<br\s*\/?>/).map(r => r.trim()).filter(Boolean);
    if (rows.length < 3) return block;
    const header = rows[0].split("|")
      .filter((_,i,a) => i > 0 && i < a.length-1)
      .map((c, ci) => `<th style="padding:6px 10px;border:1px solid var(--border);background:var(--bg-secondary);font-weight:700;text-align:center;color:var(--text);${ci === 0 ? "font-size:12px" : ""}">${c.trim()}</th>`)
      .join("");
    const body = rows.slice(2).map(r => {
      const cells = r.split("|")
        .filter((_,i,a) => i > 0 && i < a.length-1)
        .map((c, ci) => `<td style="padding:6px 10px;border:1px solid var(--border);text-align:center;color:var(--text);${ci === 0 ? "font-weight:700;background:var(--bg-secondary)" : ""}">${c.trim()}</td>`)
        .join("");
      return `<tr>${cells}</tr>`;
    }).join("");
    return `<table style="border-collapse:collapse;font-size:14px;margin:10px 0;font-family:monospace"><thead><tr>${header}</tr></thead><tbody>${body}</tbody></table>`;
  });
}

function renderMath(text) {
  if (!text) return "";
  return renderMathHtml(_mdTableToHtml(text));
}
// Keep the author's paragraphs and line breaks exactly as pasted. Math is
// already rendered to KaTeX and tables to HTML, so the only newlines left here
// are prose - a blank line becomes a paragraph gap, a single newline a line
// break. Also normalises literal "\n" that arrives from AI JSON feedback. Used
// ONLY for explanation/feedback text, never question text (which may carry
// incidental hard-wraps that should keep collapsing).
function _preserveBreaks(html) {
  if (!html) return "";
  return html
    .replace(/\\r\\n|\\n/g, "\n")
    .replace(/\r\n/g, "\n")
    .replace(/\n{2,}/g, "<br/><br/>")
    .replace(/\n/g, "<br/>");
}
function renderRich(text) {
  return _preserveBreaks(renderMath(text || ""));
}
function getMessage(score) {
  if (score >= 90)
    return {
      emoji: "🏆",
      title: "Outstanding!",
      body: "You absolutely crushed this. Your understanding is exceptional - keep pushing these boundaries!",
    };
  if (score >= 75)
    return {
      emoji: "",
      title: "Excellent Work!",
      body: "You are performing at a really high level. A bit more focus on the tricky areas and you will be hitting perfect scores!",
    };
  if (score >= 50)
    return {
      emoji: "",
      title: "Good Progress!",
      body: "You are building solid foundations. Review the questions you found tricky and you will see real improvement.",
    };
  if (score >= 30)
    return {
      emoji: "",
      title: "Keep Building!",
      body: "You are making progress and that counts. Go back through the material and try again - each attempt makes you stronger.",
    };
  return {
    emoji: "💡",
    title: "Every Journey Starts Somewhere",
    body: "This shows you exactly what to work on. Start with one concept at a time, ask for help, and keep going.",
  };
}

// ─── Professional Report Card (rendered off-screen for PDF export) ───────
function ReportCard({
  studentName,
  studentGrade,
  studentId,
  quizTitle,
  score,
  gradeBand,
  marks,
  total,
  correctAnswers,
  timeTaken,
  message,
  date,
  feedbackItems,
  quizType,
  totalQuestions,
  reportRef,
}) {
  const scoreColor =
    score >= 75
      ? "#0F766E"
      : score >= 50
        ? "#1D4ED8"
        : score >= 30
          ? "#B45309"
          : "#B91C1C";

  return (
    <div
      ref={reportRef}
      className="ss-report-paper"
      style={{
        // Paper colours: the app is dark, a printed report is not.
        "--bg-card": "#ffffff",
        "--bg-secondary": "#F8FAFC",
        "--text": "#111827",
        "--text-muted": "#4B5563",
        "--border": "#D1D5DB",
        colorScheme: "light",
        position: "fixed",
        left: -9999,
        top: 0,
        width: 800,
        background: "#ffffff",
        color: "var(--text)",
        fontFamily: "var(--font-sans)",
      }}
    >
      <div
        style={{
          background: "var(--bg-card)",
        }}
      >
        <div
          data-pdf-block=""
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 24,
            marginBottom: 32,
          }}
        >
          <div>
            <p
              style={{
                margin: 0,
                fontSize: 12,
                letterSpacing: "0.22em",
                textTransform: "uppercase",
                color: "var(--text)",
                fontWeight: 700,
              }}
            >
              Academic Performance Report
            </p>
            <h1
              style={{
                margin: "16px 0 0",
                fontSize: 38,
                lineHeight: 1.05,
                fontWeight: 900,
              }}
            >
              StadiSpace Report Card
            </h1>
          </div>
          <div style={{ textAlign: "right" }}>
            <p
              style={{
                margin: 0,
                fontSize: 12,
                color: "var(--text)",
                textTransform: "uppercase",
                letterSpacing: "0.18em",
              }}
            >
              Report date
            </p>
            <p
              style={{
                margin: "10px 0 0",
                fontSize: 16,
                fontWeight: 700,
                color: "var(--text)",
              }}
            >
              {date}
            </p>
            <p style={{ margin: "8px 0 0", fontSize: 13, color: "var(--text)" }}>
              {quizTitle || quizType || "Quiz"}{quizTitle && quizType && quizType !== quizTitle ? ` · ${quizType}` : ""}
            </p>
          </div>
        </div>

        <div
          data-pdf-block=""
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 24,
            marginBottom: 32,
          }}
        >
          <div
            style={{
              padding: 26,
              borderRadius: 20,
              border: "1px solid var(--border)",
              background: "var(--bg-secondary)",
            }}
          >
            <p
              style={{
                margin: 0,
                fontSize: 11,
                textTransform: "uppercase",
                letterSpacing: "0.18em",
                color: "var(--text)",
                fontWeight: 700,
              }}
            >
              Student
            </p>
            <p
              style={{
                margin: "12px 0 0",
                fontSize: 22,
                fontWeight: 800,
                color: "var(--text)",
              }}
            >
              {studentName || "Student Name"}
            </p>
            <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--text)" }}>
              {studentGrade || "Grade N/A"}
            </p>
            {studentId && (
              <p style={{ margin: "10px 0 0", fontSize: 12, color: "var(--text)" }}>
                Student ID: {studentId}
              </p>
            )}
          </div>

          <div
            style={{
              padding: 26,
              borderRadius: 20,
              border: "1px solid var(--border)",
              background: "var(--bg-secondary)",
            }}
          >
            <p
              style={{
                margin: 0,
                fontSize: 11,
                textTransform: "uppercase",
                letterSpacing: "0.18em",
                color: "var(--text)",
                fontWeight: 700,
              }}
            >
              Performance Summary
            </p>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                gap: 14,
                marginTop: 18,
              }}
            >
              {[
                { label: "Score", value: `${score}%`, color: scoreColor },
                {
                  label: "Grade Band",
                  value: gradeBand
                    ? `${gradeBand.grade} - ${gradeBand.label}`
                    : "N/A",
                  color: gradeBand ? scoreColor : "var(--text)",
                },
                {
                  label: "Marks",
                  value: `${marks} / ${total}`,
                  color: "var(--text)",
                },
                {
                  label: "Correct",
                  value: `${correctAnswers} / ${totalQuestions || "N/A"}`,
                  color: "var(--text)",
                },
              ].map((item) => (
                <div
                  key={item.label}
                  style={{
                    padding: 18,
                    borderRadius: 16,
                    background: "var(--bg-card)",
                    border: "1px solid var(--border)",
                  }}
                >
                  <p
                    style={{
                      margin: 0,
                      fontSize: 11,
                      textTransform: "uppercase",
                      letterSpacing: "0.16em",
                      color: "var(--text)",
                      fontWeight: 700,
                    }}
                  >
                    {item.label}
                  </p>
                  <p
                    style={{
                      margin: "10px 0 0",
                      fontSize: 19,
                      fontWeight: 800,
                      color: item.color,
                    }}
                  >
                    {item.value}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div
          data-pdf-block=""
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 24,
            marginBottom: 32,
          }}
        >
          <div
            style={{
              borderRadius: 20,
              border: "1px solid var(--border)",
              background: "var(--bg-card)",
              padding: 24,
            }}
          >
            <p
              style={{
                margin: 0,
                fontSize: 11,
                textTransform: "uppercase",
                letterSpacing: "0.18em",
                color: "var(--text)",
                fontWeight: 700,
              }}
            >
              Highlights
            </p>
            <p
              style={{
                margin: "14px 0 0",
                fontSize: 15,
                lineHeight: 1.75,
                color: "var(--text)",
              }}
            >
              {message.body}
            </p>
          </div>
          <div
            style={{
              borderRadius: 20,
              border: "1px solid var(--border)",
              background: "var(--bg-card)",
              padding: 24,
            }}
          >
            <p
              style={{
                margin: 0,
                fontSize: 11,
                textTransform: "uppercase",
                letterSpacing: "0.18em",
                color: "var(--text)",
                fontWeight: 700,
              }}
            >
              Teacher note
            </p>
            <p
              style={{
                margin: "14px 0 0",
                fontSize: 19,
                fontWeight: 800,
                color: scoreColor,
              }}
            >
              {message.emoji} {message.title}
            </p>
            <p
              style={{
                margin: "12px 0 0",
                fontSize: 14,
                lineHeight: 1.75,
                color: "var(--text)",
              }}
            >
              {message.body}
            </p>
          </div>
        </div>

        <div>
          <h2
            data-pdf-block="heading"
            style={{
              margin: 0,
              fontSize: 22,
              fontWeight: 800,
              color: "var(--text)",
              marginBottom: 18,
            }}
          >
            Detailed Question Feedback
          </h2>
          <div style={{ display: "grid", gap: 18 }}>
            {feedbackItems.map((item) => (
              <div
                key={item.index}
                data-pdf-block=""
                style={{
                  borderRadius: 20,
                  border: "1px solid var(--border)",
                  background: "var(--bg-secondary)",
                  padding: 22,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 12,
                    alignItems: "flex-start",
                  }}
                >
                  <div>
                    <p
                      style={{
                        margin: 0,
                        fontSize: 13,
                        fontWeight: 700,
                        color: "var(--text)",
                      }}
                    >
                      Question {item.index}
                    </p>
                    <p
                      style={{
                        margin: "8px 0 0",
                        fontSize: 13,
                        color: "var(--text)",
                        lineHeight: 1.65,
                      }}
                      dangerouslySetInnerHTML={{
                        __html: item.question_text,
                      }}
                    />
                  </div>
                  <div
                    style={{
                      padding: "8px 14px",
                      borderRadius: 999,
                      background: item.correct ? "rgba(60,203,139,0.14)" : "rgba(240,113,120,0.14)",
                      color: item.correct ? "#0F766E" : "#B91C1C",
                      whiteSpace: "nowrap",
                      fontWeight: 700,
                      fontSize: 12,
                    }}
                  >
                    {item.correct ? "Correct" : "Needs review"}
                  </div>
                </div>

                <div
                  style={{
                    marginTop: 16,
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: 16,
                  }}
                >
                  <div>
                    <p
                      style={{
                        margin: 0,
                        fontSize: 11,
                        fontWeight: 700,
                        textTransform: "uppercase",
                        letterSpacing: "0.16em",
                        color: "var(--text)",
                      }}
                    >
                      Student answer
                    </p>
                    <p
                      style={{
                        margin: "10px 0 0",
                        fontSize: 14,
                        color: "var(--text)",
                        lineHeight: 1.7,
                      }}
                      dangerouslySetInnerHTML={{
                        __html: item.student_answer,
                      }}
                    />
                  </div>
                  {!item.correct && item.correct_answer && (
                    <div>
                      <p
                        style={{
                          margin: 0,
                          fontSize: 11,
                          fontWeight: 700,
                          textTransform: "uppercase",
                          letterSpacing: "0.16em",
                          color: "var(--text)",
                        }}
                      >
                        Correct answer
                      </p>
                      <p
                        style={{
                          margin: "10px 0 0",
                          fontSize: 14,
                          color: "var(--text)",
                          lineHeight: 1.7,
                        }}
                        dangerouslySetInnerHTML={{
                          __html: item.correct_answer || "",
                        }}
                      />
                    </div>
                  )}
                </div>

                {item.feedback && (
                  <div
                    style={{
                      marginTop: 16,
                      borderTop: "1px solid var(--border)",
                      paddingTop: 16,
                    }}
                  >
                    <p
                      style={{
                        margin: 0,
                        fontSize: 11,
                        fontWeight: 700,
                        textTransform: "uppercase",
                        letterSpacing: "0.16em",
                        color: "var(--text)",
                      }}
                    >
                      Feedback
                    </p>
                    <p
                      style={{
                        margin: "10px 0 0",
                        fontSize: 14,
                        color: "var(--text)",
                        lineHeight: 1.8,
                      }}
                      dangerouslySetInnerHTML={{
                        __html: renderRich(item.feedback),
                      }}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div
          data-pdf-block=""
          style={{
            marginTop: 40,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div>
            <p
              style={{
                margin: 0,
                fontSize: 11,
                color: "var(--text)",
                letterSpacing: "0.18em",
                textTransform: "uppercase",
                fontWeight: 700,
              }}
            >
              Prepared by
            </p>
            <p
              style={{
                margin: "10px 0 0",
                fontSize: 16,
                fontWeight: 700,
                color: "var(--text)",
              }}
            >
              StadiSpace Academic Team
            </p>
          </div>
          <div style={{ textAlign: "right", color: "var(--text-muted)", fontSize: 12 }}>
            <p style={{ margin: 0 }}>www.stadispace.co.ke</p>
            <p style={{ margin: "8px 0 0" }}>Official student report</p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AttemptResultsPage() {
  const params = useRouteParams("/attempts/:id");
  const router = useRouter();
  const { user } = useAuth();
  const reportCardRef = useRef(null);

  const [results, setResults] = useState(null);
  // XP earned on this quiz floats out of the XP chip and counts up - once per attempt.
  useEffect(() => {
    const xp = results?.xp_earned;
    if (!xp || !results?.id) return;
    const k = `ss-xp-shown-${results.id}`;
    try { if (sessionStorage.getItem(k) || localStorage.getItem(k)) return; localStorage.setItem(k, "1"); } catch {}
    const t = setTimeout(() => celebrateXp(xp, { label: "this quiz" }), 600);
    return () => clearTimeout(t);
  }, [results?.id, results?.xp_earned]);
  const [quizGrade, setQuizGrade] = useState(null);
  // The learner's last finished try at this same quiz, to show how they moved.
  const [lastTry, setLastTry] = useState(null);
  const quizId = results?.quiz?.id;
  useEffect(() => {
    if (!quizId || !results?.completed_at) return;
    let on = true;
    fetchWithAuth(`${API}/attempts/?status=completed`)
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => {
        const before = (Array.isArray(d) ? d : d.results || [])
          .filter((a) => a.quiz === quizId && a.id !== results.id && a.score != null &&
            a.completed_at && new Date(a.completed_at) < new Date(results.completed_at))
          .sort((a, b) => new Date(b.completed_at) - new Date(a.completed_at));
        if (on) setLastTry(before.length ? Math.round(before[0].score) : null);
      })
      .catch(() => {});
    return () => { on = false; };
  }, [quizId, results?.id, results?.completed_at]);
  const [credits, setCredits] = useState(0);
  const [isPremium, setIsPremium] = useState(false);
  const [loading, setLoading] = useState(true);
  const [grading, setGrading] = useState(false);
  const [gradingFailed, setGradingFailed] = useState(false);
  const [expanded, setExpanded] = useState({});
  const [downloading, setDownloading] = useState(false);
  const pollRef = useRef(null);

  const fetchCreditsStatus = useCallback(async () => {
    try {
      const res = await fetchWithAuth(`${API}/credits/status/`);
      if (res.ok) {
        const data = await res.json();
        setCredits(
          data.quiz_credits === "unlimited" ? 999 : data.quiz_credits || 0,
        );
        setIsPremium(
          data.has_subscription === true || data.quiz_credits === "unlimited",
        );
      }
    } catch (e) {
      console.error(e);
    }
  }, []);

  const fetchResults = useCallback(async (retryCount = 0) => {
    const MAX_RETRIES = 10;
    const RETRY_DELAY = 2000;
    const token = localStorage.getItem("accessToken");
    try {
      const res = await fetchWithAuth(`${API}/attempts/${params.id}/`);
      if (res.ok) {
        const data = await res.json();
        if (data.status === "grading_failed") {
          setGradingFailed(true);
          setLoading(false);
          return;
        }
        // detailed_feedback not ready yet - keep spinner and retry
        if (!data.detailed_feedback && retryCount < MAX_RETRIES) {
          setTimeout(() => fetchResults(retryCount + 1), RETRY_DELAY);
          return;
        }
        setResults(data);
        const quizRes = await fetch(
          `${API}/quizzes/${data.quiz?.id || data.quiz_id}/`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (quizRes.ok) {
          const qd = await quizRes.json();
          setQuizGrade(qd.grade);
        }
        setLoading(false);
      } else if (retryCount < MAX_RETRIES) {
        setTimeout(() => fetchResults(retryCount + 1), RETRY_DELAY);
      } else {
        setGradingFailed(true);
        setLoading(false);
      }
    } catch (e) {
      console.error(e);
      if (retryCount < MAX_RETRIES) {
        setTimeout(() => fetchResults(retryCount + 1), RETRY_DELAY);
      } else {
        setLoading(false);
      }
    }
  }, [params.id]);

  // Poll the lightweight status endpoint until grading completes.
  const startPolling = useCallback(() => {
    setGrading(true);
    setLoading(false);
    let attempts = 0;
    const MAX_POLLS = 60; // 2 min max
    pollRef.current = setInterval(async () => {
      attempts++;
      try {
        const res = await fetchWithAuth(
          `${API}/attempts/${params.id}/grading-status/`,
        );
        if (!res.ok) return;
        const data = await res.json();
        if (data.status === "completed") {
          clearInterval(pollRef.current);
          setGrading(false);
          fetchResults();
          fetchCreditsStatus();
        } else if (data.status === "grading_failed" || attempts >= MAX_POLLS) {
          clearInterval(pollRef.current);
          setGrading(false);
          setGradingFailed(true);
          setLoading(false);
        }
      } catch {
        /* network blip - keep polling */
      }
    }, 2000);
  }, [params.id, fetchResults, fetchCreditsStatus]);

  useEffect(() => {
    if (!user) {
      router.push("/login");
      return;
    }
    // Check status first - if the attempt is still grading, start polling.
    (async () => {
      try {
        const res = await fetchWithAuth(
          `${API}/attempts/${params.id}/grading-status/`,
        );
        if (res.ok) {
          const data = await res.json();
          if (data.status === "grading") {
            startPolling();
            return;
          }
          if (data.status === "grading_failed") {
            setGradingFailed(true);
            setLoading(false);
            return;
          }
        }
      } catch {
        /* fall through to full fetch */
      }
      fetchResults();
      fetchCreditsStatus();
    })();
    return () => clearInterval(pollRef.current);
  }, [params.id, user, router, fetchResults, fetchCreditsStatus, startPolling]);

  // Preload EVERY image the results page will show the instant results arrive,
  // so the student never waits on an image while scrolling their feedback. Uses
  // the raw URL - the exact one rendered below (this page doesn't cldOptimize).
  useEffect(() => {
    if (!results || typeof window === "undefined") return;
    const fb = results.detailed_feedback || {};
    const preloaded = [];
    Object.values(fb).forEach((item) => {
      const url = item && item.question_image_url;
      if (url) {
        const im = new window.Image();
        im.decoding = "async";
        im.src = url;
        preloaded.push(im);
      }
    });
    return () => preloaded.forEach((im) => (im.src = ""));
  }, [results]);

  useEffect(() => {
    const currentPath = window.location.pathname;
    window.history.replaceState(null, "", currentPath);
    const handler = () => window.history.pushState(null, "", currentPath);
    window.addEventListener("popstate", handler);
    return () => window.removeEventListener("popstate", handler);
  }, []);

  const handleDownload = async () => {
    setDownloading(true);
    try {
      const { jsPDF } = await import("jspdf");
      const { reportPages } = await import("@/lib/reportPages");
      const pageElement = reportCardRef.current;
      if (!pageElement) throw new Error("Download element not available");

      const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait", compress: true });
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();
      const FOOT = 22;                                  // mm kept for the branded footer
      const HEAD = 17;                                  // mm above the content, for the header line
      const pageWidth = pdfWidth - 20;
      const mmPerPx = pageWidth / pageElement.offsetWidth;
      const pages = await reportPages(pageElement, (pdfHeight - HEAD - 2 - FOOT) / mmPerPx);
      pages.forEach((pg, i) => {
        if (i) pdf.addPage();
        pdf.addImage(pg.data, "JPEG", 10, HEAD, pageWidth, pg.height * mmPerPx);
      });

      // StadiSpace branding on every page: one faint watermark, a header line and a footer.
      const svgToPng = (src, px) => new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          const c = document.createElement("canvas");
          c.width = px; c.height = px;
          c.getContext("2d").drawImage(img, 0, 0, px, px);
          resolve(c.toDataURL("image/png"));
        };
        img.onerror = () => resolve(null);
        img.src = src;
      });
      const [logo, qr] = await Promise.all([
        svgToPng("/brand/symbol.svg", 160),
        svgToPng("/brand/qr-stadispace.svg", 320),
      ]);
      const mark = await (async () => {
        const c = document.createElement("canvas");
        c.width = 1200; c.height = 900;
        const g = c.getContext("2d");
        g.translate(600, 450);
        g.rotate(-Math.PI / 6);
        g.globalAlpha = 0.06;
        g.font = "800 170px Helvetica, Arial, sans-serif";
        g.fillStyle = "#111827";
        g.textBaseline = "middle";
        const w = g.measureText("StadiSpace").width;
        const x = -(w + 210) / 2;
        if (logo) {
          const im = new Image();
          im.src = logo;
          await im.decode();
          g.drawImage(im, x, -90, 180, 180);
        }
        g.fillText("StadiSpace", x + 210, 0);
        return c.toDataURL("image/png");
      })();
      const pageCount = pdf.getNumberOfPages();
      for (let page = 1; page <= pageCount; page += 1) {
        pdf.setPage(page);
        // One watermark across the page
        pdf.addImage(mark, "PNG", (pdfWidth - 170) / 2, (pdfHeight - 127.5) / 2, 170, 127.5, "mark", "FAST");

        // Header line
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(9);
        pdf.setTextColor("#111827");
        if (logo) pdf.addImage(logo, "PNG", 10, 5.5, 6, 6, "logo", "FAST");
        pdf.text("StadiSpace", 18, 9.8);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(8);
        pdf.setTextColor("#4b5563");
        const title = String(results?.quiz_title || results?.quiz?.title || "Quiz report");
        pdf.text(title.length > 80 ? `${title.slice(0, 79)}...` : title, pdfWidth - 10, 9.8, { align: "right" });
        pdf.setDrawColor("#d1d5db");
        pdf.setLineWidth(0.2);
        pdf.line(10, 13, pdfWidth - 10, 13);

        // Footer band
        const top = pdfHeight - FOOT;
        pdf.setFillColor("#ffffff");
        pdf.rect(0, top, pdfWidth, FOOT, "F");
        pdf.setDrawColor("#d1d5db");
        pdf.setLineWidth(0.2);
        pdf.line(10, top + 2, pdfWidth - 10, top + 2);
        if (logo) pdf.addImage(logo, "PNG", 10, top + 5, 9, 9);
        if (qr) pdf.addImage(qr, "PNG", pdfWidth - 26, top + 3.5, 16, 16);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(9);
        pdf.setTextColor("#111827");
        pdf.text("StadiSpace · stadispace.co.ke", 22, top + 8.5);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(7);
        pdf.setTextColor("#4b5563");
        pdf.text("CBE practice quizzes marked instantly · Interactive lessons · Trivia & flash cards · Books & videos", 22, top + 12.5);
        pdf.text(`Grades 4 - 11 · Call or WhatsApp 0704 699683 / 0717 946 924 · Page ${page} of ${pageCount}`, 22, top + 16.5);
      }

      pdf.save(`stadispace-result-${Math.round(results?.score ?? 0)}pct.pdf`);
    } catch (e) {
      console.error(e);
      notify("We couldn't make the PDF. Please try again.", "error");
    }
    setDownloading(false);
  };

  const handleShare = async () => {
    const score = Math.round(results?.score ?? 0);
    // A results page is private to the learner, so the link is to the quiz:
    // whoever gets it can sit the same quiz. It goes in once - share sheets
    // add `url` to the text themselves.
    const quizId = results?.quiz?.id;
    const url = quizId ? `${window.location.origin}/quizzes/${quizId}` : window.location.origin;
    const text = `I scored ${score}% in ${results?.quiz?.title || "a quiz"} on StadiSpace. Can you beat it?`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "My StadiSpace result", text, url });
      } catch (e) {
        console.error(e);
      }
    } else {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      notify("Link copied - paste it anywhere to share.", "success");
    }
  };

  const toggleExpand = (id) =>
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));

  if (grading)
    return (
      <div
        style={{
          minHeight: "100vh",
          background: "var(--bg-secondary)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 20,
          fontFamily: "var(--font-sans)",
        }}
      >
        <div
          style={{
            width: 56,
            height: 56,
            borderRadius: "50%",
            border: "4px solid var(--border)",
            borderTopColor: "#20B8A6",
            animation: "spin 0.9s linear infinite",
          }}
        />
        <div style={{ textAlign: "center" }}>
          <p
            style={{
              fontSize: 18,
              fontWeight: 700,
              color: "var(--text)",
              margin: 0,
            }}
          >
            Marking your quiz…
          </p>
          <p style={{ fontSize: 14, color: "var(--text)", marginTop: 6 }}>
            We&apos;re checking each answer carefully. This usually takes 15-30 seconds.
          </p>
        </div>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );

  if (loading)
    return (
      <div
        style={{
          minHeight: "100vh",
          background: "var(--bg-secondary)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div
          style={{
            width: 40,
            height: 40,
            borderRadius: "50%",
            border: "3px solid var(--border)",
            borderTopColor: "#20B8A6",
            animation: "spin 0.8s linear infinite",
          }}
        />
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );

  if (gradingFailed)
    return (
      <div style={{ minHeight: "100vh", background: "var(--bg-secondary)", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ textAlign: "center", padding: "0 24px", maxWidth: 340 }}>
          <p style={{ color: "#F07178", fontWeight: 700, fontSize: 16, marginBottom: 8 }}>
            We couldn&apos;t mark this quiz
          </p>
          <p style={{ color: "var(--text)", fontSize: 13, marginBottom: 20, lineHeight: 1.6 }}>
            Something went wrong while marking. It hasn&apos;t used up any of your free quizzes. Please try it again.
          </p>
          <Link href="/explore" style={{ display: "block", background: "#0E7490", color: "#fff", borderRadius: 8, padding: "10px 20px", fontSize: 14, fontWeight: 600, textDecoration: "none" }}>
            Back to quizzes
          </Link>
        </div>
      </div>
    );

  if (!results)
    return (
      <div style={{ minHeight: "100vh", background: "var(--bg-secondary)", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ textAlign: "center", padding: "0 24px" }}>
          <div style={{ width: 40, height: 40, borderRadius: "50%", border: "3px solid var(--border)", borderTopColor: "#20B8A6", animation: "spin 0.8s linear infinite", margin: "0 auto 16px" }} />
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
          <p style={{ color: "#7FB0EA", fontWeight: 600, fontSize: 15, marginBottom: 4 }}>Loading results…</p>
          <p style={{ color: "var(--text-muted)", fontSize: 13 }}>Please wait</p>
        </div>
      </div>
    );

  const feedback = results.detailed_feedback || {};
  // Same order the student saw them in the quiz - the feedback object's keys
  // come back sorted by question id, which reversed some quizzes.
  const quizOrder = (results.quiz?.questions || []).map((q) => String(q.id));
  const questionIds = [
    ...quizOrder.filter((id) => feedback[id]),
    ...Object.keys(feedback).filter((id) => !quizOrder.includes(id)),
  ];
  const score = Math.round(results.score);
  const gradeBand = getGradeBand(score, quizGrade);
  const message = getMessage(score);
  // What to revise: the sub-strands where the most marks were lost.
  const lost = {};
  (results.quiz?.questions || []).forEach((q) => {
    const f = feedback[q.id];
    const name = q.substrand_name || q.topic_name;
    const gap = f && !f.is_correct ? Number(f.max_marks || 0) - Number(f.marks_awarded || 0) : 0;
    if (name && gap > 0) lost[name] = (lost[name] || 0) + gap;
  });
  const revise = Object.keys(lost).sort((a, b) => lost[b] - lost[a]).slice(0, 3);
  const scoreColor =
    score >= 75
      ? "#3CCB8B"
      : score >= 50
        ? "#7FB0EA"
        : score >= 30
          ? "#E8B65B"
          : "#F07178";
  const scoreBg =
    score >= 75
      ? "rgba(60,203,139,0.14)"
      : score >= 50
        ? "rgba(77,141,218,0.14)"
        : score >= 30
          ? "rgba(232,182,91,0.14)"
          : "rgba(240,113,120,0.14)";
  const timeTaken =
    results.completed_at && results.started_at
      ? Math.round(
          (new Date(results.completed_at) - new Date(results.started_at)) /
            60000,
        )
      : null;

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "var(--bg-secondary)",
        fontFamily: "var(--font-sans)",
      }}
    >
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Kalam:wght@300;400;700&display=swap');
        .kalam { font-family: 'Kalam', cursive; }
        .mark-tick {
          font-family: 'Kalam', cursive;
          font-weight: 700;
          font-size: 22px;
          color: #16a34a;
          display: inline-block;
          transform: rotate(-8deg);
          line-height: 1;
        }
        .mark-cross {
          font-family: 'Kalam', cursive;
          font-weight: 700;
          font-size: 20px;
          color: #dc2626;
          display: inline-block;
          transform: rotate(5deg);
          line-height: 1;
        }
        .mark-partial {
          font-family: 'Kalam', cursive;
          font-weight: 700;
          font-size: 18px;
          color: #d97706;
          display: inline-block;
          line-height: 1;
        }
      `}</style>
      <style>{`
        * { box-sizing: border-box; }
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes fadeUp { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }
        .fade-up { animation: fadeUp 0.4s ease forwards; }
      `}</style>

      {/* Hidden report card used only for PDF generation */}
      <ReportCard
        studentName={`${user?.first_name || user?.username || "Student"} ${user?.last_name || ""}`.trim()}
        studentGrade={`Grade ${quizGrade || results.quiz?.grade || user?.grade || "N/A"}`}
        studentId={user?.id}
        quizTitle={results.quiz_title || results.quiz?.title || "Quiz"}
        score={score}
        gradeBand={gradeBand}
        marks={results.total_marks_awarded || 0}
        total={results.total_max_marks || 0}
        correctAnswers={results.correct_answers ?? 0}
        timeTaken={timeTaken}
        message={message}
        date={new Date(results.completed_at || Date.now()).toLocaleDateString(
          "en-GB",
          {
            day: "2-digit",
            month: "short",
            year: "numeric",
          },
        )}
        feedbackItems={questionIds.map((qId, index) => {
          const item = feedback[qId];
          return {
            index: index + 1,
            correct: item.is_correct,
            question_text: renderMath(item.question_text || ""),
            student_answer: Array.isArray(item.part_results) && item.part_results.length
              ? item.part_results
                  .map((p, i) => `<strong>(${p.part_label || String.fromCharCode(97 + i)})</strong> ${
                    p.student_answer ? answerHtml(String(p.student_answer)) : "<em>No answer</em>"} - ${p.marks_awarded}/${p.max_marks}`)
                  .join("<br/>")
              : item.student_answer
              ? typeof item.student_answer === "object"
                ? Object.entries(item.student_answer)
                    .map(([partId, ans], i) => {
                      const qq = results.quiz?.questions?.find((q) => String(q.id) === String(qId));
                      const part = (qq?.parts || []).find((pp) => String(pp.id) === String(partId));
                      const label = part?.part_label || String.fromCharCode(97 + i);
                      return `<strong>(${label})</strong> ${answerHtml(String(ans ?? ""))}`;
                    })
                    .join("<br/>")
                : renderMath(
                    item.question_type === "math"
                      ? `$${item.student_answer}$`
                      : item.student_answer,
                  )
              : "<em>No answer provided</em>",
            // Maths first, line breaks after - a <br/> inside a formula breaks it.
            correct_answer: item.correct_answer
              ? answerHtml(String(item.correct_answer).replace(/\\n/g, "\n")).replace(/\n/g, "<br/>")
              : "",
            feedback: renderMath(
              tidyFeedback(item.feedback || "", { hasWorkedSolution: !!(item.study_tip || "").trim() })
                // The verdict and the correct answer have their own columns.
                .replace(/^\s*(✓\s*)?(Correct!?|Not quite\.?|Partially correct\.?)\s*/i, "")
                .replace(/^\s*The correct answer is[^\n]*?\.(?=\s|$)\s*/i, "")
                .replace(/(^|\n)\s*\(([a-z])\)\s*/g, "$1<strong>Part ($2):</strong> "),
            )
              .replace(/\n{2,}/g, "<br/><br/>")
              .replace(/\n/g, "<br/>"),
          };
        })}
        quizType={results.quiz?.subject_name || ""}
        totalQuestions={results.total_questions}
        reportRef={reportCardRef}
      />

      <div
        style={{ maxWidth: 760, margin: "0 auto", padding: "24px 16px 80px" }}
      >
        {/* Back */}
        <button
          onClick={() => router.push("/explore")}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            color: "var(--text)",
            background: "none",
            border: "none",
            cursor: "pointer",
            fontSize: 14,
            fontWeight: 500,
            marginBottom: 24,
          }}
        >
          <ArrowLeft size={16} /> Back to Explore
        </button>

        {/* Hero Score Card */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          style={{
            background: "var(--bg-card)",
            borderRadius: 24,
            padding: "40px 32px",
            marginBottom: 16,
            boxShadow: "0 4px 24px rgba(0,0,0,0.08)",
            border: "1px solid var(--border)",
            textAlign: "center",
            position: "relative",
            overflow: "hidden",
          }}
        >
          {/* Decorative top bar */}
          <div
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              height: 4,
              background: `linear-gradient(90deg, ${scoreColor}, ${scoreColor}88)`,
            }}
          />

          {score >= 90 && (
            <Trophy
              size={48}
              color={scoreColor}
              style={{ margin: "0 auto 16px" }}
            />
          )}
          {score >= 75 && score < 90 && (
            <Award
              size={48}
              color={scoreColor}
              style={{ margin: "0 auto 16px" }}
            />
          )}

          <p
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: "var(--text-muted)",
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              marginBottom: 8,
            }}
          >
            {results.quiz?.title || "Quiz Results"}
          </p>

          {/* Big score */}
          <div
            style={{
              fontSize: 88,
              fontWeight: 900,
              color: scoreColor,
              lineHeight: 1,
              marginBottom: 8,
              fontFamily: "var(--font-display)",
            }}
          >
            {score}%
          </div>

          {/* Grade band */}
          {gradeBand && (
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "6px 18px",
                borderRadius: 40,
                background: gradeBand.bg,
                marginBottom: 24,
              }}
            >
              <span
                style={{
                  fontSize: 18,
                  fontWeight: 900,
                  color: gradeBand.color,
                }}
              >
                {gradeBand.grade}
              </span>
              <span
                style={{
                  fontSize: 13,
                  fontWeight: 600,
                  color: gradeBand.color,
                }}
              >
                {gradeBand.label}
              </span>
            </div>
          )}

          {lastTry !== null && (
            <p style={{ fontSize: 14, fontWeight: 600, color: "var(--text)", margin: "-8px 0 24px" }}>
              {score > lastTry
                ? `Up from ${lastTry}% on your last try`
                : score === lastTry
                  ? "Same score as your last try"
                  : `Your last try was ${lastTry}%`}
            </p>
          )}

          {/* Stats row */}
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              gap: 32,
              marginBottom: 28,
              flexWrap: "wrap",
            }}
          >
            {[
              {
                label: "Marks",
                value: `${results.total_marks_awarded ?? 0} / ${results.total_max_marks ?? 0}`,
              },
              timeTaken ? { label: "Time", value: `${timeTaken} min` } : null,
              results.xp_earned > 0 ? { label: "XP earned", value: `+${results.xp_earned}` } : null,
            ]
              .filter(Boolean)
              .map(({ label, value }) => (
                <div key={label} style={{ textAlign: "center" }}>
                  <div
                    style={{ fontSize: 22, fontWeight: 800, color: "var(--text)" }}
                  >
                    {value}
                  </div>
                  <div
                    style={{
                      fontSize: 12,
                      color: "var(--text-muted)",
                      fontWeight: 500,
                      marginTop: 2,
                    }}
                  >
                    {label}
                  </div>
                </div>
              ))}
          </div>

          {/* Share + Download */}
          <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
            <button
              onClick={handleShare}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                padding: "10px 20px",
                borderRadius: 12,
                background: "var(--bg-secondary)",
                border: "none",
                color: "var(--text)",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <Share2 size={15} /> Share Result
            </button>
            <button
              onClick={handleDownload}
              disabled={downloading}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                padding: "10px 20px",
                borderRadius: 12,
                background: "#0E7490",
                border: "none",
                color: "#fff",
                fontSize: 13,
                fontWeight: 600,
                cursor: "pointer",
                opacity: downloading ? 0.7 : 1,
              }}
            >
              <Download size={15} />{" "}
              {downloading ? "Generating…" : "Download Report"}
            </button>
          </div>
        </motion.div>

        {/* Encouraging message */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          style={{
            background: "var(--bg-card)",
            borderRadius: 20,
            padding: "20px 24px",
            marginBottom: 32,
            border: "1px solid var(--border)",
            boxShadow: "0 2px 12px rgba(0,0,0,0.04)",
            display: "flex",
            alignItems: "flex-start",
            gap: 16,
          }}
        >
          <span style={{ fontSize: 32, flexShrink: 0 }}>{message.emoji}</span>
          <div>
            <p
              style={{
                fontSize: 15,
                fontWeight: 700,
                color: "var(--text)",
                marginBottom: 4,
              }}
            >
              {message.title}
            </p>
            <p style={{ fontSize: 14, color: "var(--text)", lineHeight: 1.6 }}>
              {message.body}
            </p>
            {revise.length > 0 && (
              <p style={{ fontSize: 14, color: "var(--text)", lineHeight: 1.6, marginTop: 10 }}>
                <strong>Revise next:</strong> {revise.join(", ")}
              </p>
            )}
          </div>
        </motion.div>

        {/* Free trial: how many full quizzes are left, or the results to show a parent */}
        <TrialCard />
        <BreakCard userId={user?.id} attemptId={results.id} />
        {/* Detailed Feedback */}
        <h2
          style={{
            fontSize: 20,
            fontWeight: 800,
            color: "var(--text)",
            marginBottom: 16,
          }}
        >
          Question Feedback
        </h2>

        {questionIds.some((qId) => feedback[qId] && !feedback[qId].is_correct) && (
          <div
            style={{
              marginBottom: 16,
              padding: "14px 16px",
              borderRadius: 14,
              border: "1px solid rgba(232,182,91,0.35)",
              background: "rgba(232,182,91,0.08)",
            }}
          >
            <p style={{ fontSize: 15, fontWeight: 700, color: "var(--text)", marginBottom: 4 }}>
              Get your exercise book
            </p>
            <p style={{ fontSize: 14, color: "var(--text)", lineHeight: 1.6 }}>
              For every question you lost marks on below, write the question and the points you missed.
              Writing it down in your own hand is how you remember it in the exam.
            </p>
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {questionIds.map((qId, index) => {
            const item = feedback[qId];
            const isOpen = expanded[qId] !== false; // default open
            const correct = item.is_correct;
            const partial = !correct && item.marks_awarded > 0;
            const cardColor = correct
              ? "rgba(60,203,139,0.14)"
              : partial
                ? "rgba(232,182,91,0.35)"
                : "rgba(240,113,120,0.14)";
            const cardBg = correct
              ? "rgba(60,203,139,0.10)"
              : partial
                ? "rgba(232,182,91,0.10)"
                : "rgba(240,113,120,0.10)";
            const textColor = correct
              ? "#3CCB8B"
              : partial
                ? "#F2C978"
                : "#F07178";

            return (
              <motion.div
                key={qId}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.04 }}
                style={{
                  background: "var(--bg-card)",
                  borderRadius: 18,
                  border: `1px solid ${cardColor}`,
                  overflow: "hidden",
                  boxShadow: "0 2px 8px rgba(0,0,0,0.04)",
                }}
              >
                {/* Question header - always visible */}
                <button
                  onClick={() => toggleExpand(qId)}
                  style={{
                    width: "100%",
                    padding: "16px 20px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    background: cardBg,
                    border: "none",
                    cursor: "pointer",
                    textAlign: "left",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      flex: 1,
                    }}
                  >
                    <div
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 10,
                        flexShrink: 0,
                        background: cardColor,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {correct ? (
                        <span className="mark-tick">✓</span>
                      ) : partial ? (
                        <span className="mark-partial">~</span>
                      ) : (
                        <span className="mark-cross">✗</span>
                      )}
                    </div>
                    <div style={{ flex: 1 }}>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                        }}
                      >
                        <span
                          style={{
                            fontSize: 14,
                            fontWeight: 700,
                            color: "var(--text)",
                          }}
                        >
                          Question {index + 1}

                        </span>
                        <span
                          style={{
                            fontSize: 13,
                            fontWeight: 700,
                            padding: "3px 10px",
                            borderRadius: 20,
                            background: cardColor,
                            color: textColor,
                            flexShrink: 0,
                          }}
                        >
                          {item.marks_awarded} / {item.max_marks} mark{Number(item.max_marks) === 1 ? "" : "s"}
                        </span>
                      </div>
                      <p
                        style={{
                          fontSize: 13,
                          color: "var(--text)",
                          marginTop: 2,
                          lineHeight: 1.5,
                        }}
                        dangerouslySetInnerHTML={{
                          __html: renderMath(item.question_text || ""),
                        }}
                      />
                      {item.question_image_url && (
                        <img
                          src={item.question_image_url}
                          alt="Question"
                          style={{ maxWidth: "100%", borderRadius: 8, marginTop: 8, display: "block" }}
                        />
                      )}
                    </div>
                  </div>
                  {isOpen ? (
                    <ChevronUp size={16} color="#94a3b8" />
                  ) : (
                    <ChevronDown size={16} color="#94a3b8" />
                  )}
                </button>

                {/* Expanded content */}
                {isOpen && (
                  <div style={{ padding: "0 20px 20px" }}>
                    {/* ── PASSAGE WITH BLANKS: reviewed as one passage ── */}
                    {item.question_type === "multipart" &&
                      isCloze(results.quiz?.questions?.find((q) => String(q.id) === String(qId)), item.part_results) && (
                        <ClozeReview
                          quizQ={results.quiz.questions.find((q) => String(q.id) === String(qId))}
                          partResults={item.part_results}
                        />
                      )}
                    {/* ── MULTIPART: each part as a full independent card ── */}
                    {item.question_type === "multipart" &&
                      item.part_results?.length > 0 &&
                      !isCloze(results.quiz?.questions?.find((q) => String(q.id) === String(qId)), item.part_results) && (
                        <div
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: 16,
                            paddingTop: 16,
                          }}
                        >
                          {item.part_results.map((part, pi) => {
                            const pCorrect = part.is_correct;
                            const pPartial =
                              !pCorrect && part.marks_awarded > 0;
                            const pColor = pCorrect
                              ? "#3CCB8B"
                              : pPartial
                                ? "#E8B65B"
                                : "#F07178";
                            const pBg = pCorrect
                              ? "rgba(60,203,139,0.10)"
                              : pPartial
                                ? "rgba(232,182,91,0.10)"
                                : "rgba(240,113,120,0.10)";
                            const pBorder = pCorrect
                              ? "rgba(60,203,139,0.35)"
                              : pPartial
                                ? "rgba(232,182,91,0.35)"
                                : "rgba(240,113,120,0.35)";
                            const pChipBg = pCorrect
                              ? "rgba(60,203,139,0.14)"
                              : pPartial
                                ? "rgba(232,182,91,0.35)"
                                : "rgba(240,113,120,0.14)";
                            // Resolve letter → full option text using quiz question parts
                            const quizQ = results.quiz?.questions?.find(
                              (q) => String(q.id) === String(qId),
                            );
                            const quizPart = quizQ?.parts?.find(
                              (p) => p.id === part.part_id,
                            );
                            const sLetter = String(
                              part.student_answer || "",
                            ).toUpperCase();
                            const studentAnswerText =
                              quizPart && sLetter
                                ? quizPart[`option_${sLetter.toLowerCase()}`] ||
                                  part.student_answer ||
                                  "No answer"
                                : part.student_answer || "No answer";
                            const cLetter = String(
                              part.correct_answer || "",
                            ).toUpperCase();
                            const correctAnswerText =
                              quizPart && cLetter
                                ? quizPart[`option_${cLetter.toLowerCase()}`] ||
                                  part.correct_answer ||
                                  ""
                                : part.correct_answer || "";
                            return (
                              <div
                                key={part.part_id ?? pi}
                                style={{
                                  borderLeft: `3px solid ${pColor}`,
                                  paddingLeft: 14,
                                }}
                              >
                                {/* Part header */}
                                <div
                                  style={{
                                    display: "flex",
                                    alignItems: "flex-start",
                                    gap: 10,
                                    marginBottom: 10,
                                  }}
                                >
                                  {/* Label badge */}
                                  <span
                                    style={{
                                      flexShrink: 0,
                                      fontWeight: 800,
                                      fontSize: 14,
                                      color: pColor,
                                      lineHeight: 1.5,
                                    }}
                                  >
                                    ({part.part_label || String.fromCharCode(97 + pi)})
                                  </span>
                                  <div style={{ flex: 1 }}>
                                    <p
                                      style={{
                                        fontSize: 14,
                                        fontWeight: 600,
                                        color: "var(--text)",
                                        lineHeight: 1.5,
                                        margin: 0,
                                      }}
                                      dangerouslySetInnerHTML={{
                                        __html: renderMath(
                                          part.question_text || "",
                                        ),
                                      }}
                                    />
                                  </div>
                                  {/* Marks chip */}
                                  <div
                                    style={{
                                      flexShrink: 0,
                                      display: "flex",
                                      flexDirection: "column",
                                      alignItems: "flex-end",
                                      gap: 4,
                                    }}
                                  >
                                    <span
                                      style={{
                                        fontSize: 13,
                                        fontWeight: 800,
                                        padding: "4px 12px",
                                        borderRadius: 20,
                                        background: pChipBg,
                                        color: pColor,
                                        whiteSpace: "nowrap",
                                      }}
                                    >
                                      {part.marks_awarded} / {part.max_marks}{" "}
                                      marks
                                    </span>

                                  </div>
                                </div>

                                {/* Part body */}
                                <div
                                  style={{
                                    display: "flex",
                                    flexDirection: "column",
                                    gap: 0,
                                  }}
                                >
                                  {/* Your answer */}
                                  <div
                                    style={{
                                      background: "rgba(77,141,218,0.10)",
                                      borderRadius: 10,
                                      padding: "10px 14px",
                                    }}
                                  >
                                    <p
                                      style={{
                                        fontSize: 11,
                                        fontWeight: 700,
                                        color: "#7FB0EA",
                                        textTransform: "uppercase",
                                        letterSpacing: "0.06em",
                                        marginBottom: 5,
                                      }}
                                    >
                                      Your Answer
                                    </p>
                                    <div
                                      style={{
                                        fontSize: 13,
                                        color: "var(--text)",
                                        lineHeight: 1.6,
                                      }}
                                    >
                                      {studentAnswerText &&
                                      studentAnswerText !== "No answer" ? (
                                        <span
                                          style={{ whiteSpace: "pre-wrap" }}
                                          dangerouslySetInnerHTML={{
                                            __html:
                                              renderMath(studentAnswerText),
                                          }}
                                        />
                                      ) : (
                                        <span
                                          style={{
                                            color: "var(--text-muted)",
                                            fontStyle: "italic",
                                          }}
                                        >
                                          (No answer provided)
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  {/* Feedback + worked solution for this part, as a dropdown */}
                                  {(part.feedback || part.study_tip) && (
                                    <PartFeedbackDropdown result={part} showCorrect={false} />
                                  )}

                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                    {/* ── OLD MULTIPART FORMAT: student_answer is object, no part_results stored ── */}
                    {item.question_type !== "multipart" &&
                      typeof item.student_answer === "object" &&
                      item.student_answer !== null &&
                      (() => {
                        const quizQ = results.quiz?.questions?.find(
                          (q) => String(q.id) === String(qId),
                        );
                        const parts = quizQ?.parts || [];
                        // One result per part, split from the combined "(a) … (b) …" text.
                        const partResults = partResultsOf({ feedback: item.feedback }, parts);
                        return (
                          <div
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              gap: 14,
                              paddingTop: 16,
                            }}
                          >
                            {parts.map((part, pi) => {
                              const raw = String(item.student_answer[part.id] ?? "").trim();
                              // MCQ part: show the option's text, not just its letter.
                              const fullText =
                                part.question_type === "mcq" && /^[A-Da-d]$/.test(raw)
                                  ? part[`option_${raw.toLowerCase()}`] || raw.toUpperCase()
                                  : raw;
                              const pr = partResults.find(
                                (r) => String(r.part_id) === String(part.id) ||
                                       String(r.part_label) === String(part.part_label),
                              ) || partResults[pi];
                              const isCorrect = pr ? pr.is_correct : false;
                              const pColor = isCorrect ? "#3CCB8B" : "#F07178";
                              const pBg = isCorrect ? "rgba(60,203,139,0.10)" : "rgba(240,113,120,0.10)";
                              const pBorder = isCorrect ? "rgba(60,203,139,0.35)" : "rgba(240,113,120,0.35)";
                              // Correct answer: if stored as single letter look up option text, else use as-is
                              const ca = String(part.correct_answer || "");
                              const correctText =
                                ca.length === 1 && /^[A-Da-d]$/.test(ca)
                                  ? part[`option_${ca.toLowerCase()}`] || ca
                                  : ca;
                              return (
                                <div
                                  key={part.id}
                                  style={{
                                    borderRadius: 14,
                                    border: `2px solid ${pBorder}`,
                                    overflow: "hidden",
                                    boxShadow: "0 1px 4px rgba(0,0,0,0.06)",
                                  }}
                                >
                                  <div
                                    style={{
                                      background: pBg,
                                      padding: "12px 16px",
                                      display: "flex",
                                      alignItems: "flex-start",
                                      gap: 12,
                                      borderBottom: `1px solid ${pBorder}`,
                                    }}
                                  >
                                    <div
                                      style={{
                                        width: 34,
                                        height: 34,
                                        borderRadius: 9,
                                        flexShrink: 0,
                                        background: pColor,
                                        color: "#fff",
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        fontWeight: 800,
                                        fontSize: 14,
                                      }}
                                    >
                                      {part.part_label || pi + 1}
                                    </div>
                                    <p
                                      style={{
                                        fontSize: 14,
                                        fontWeight: 600,
                                        color: "var(--text)",
                                        lineHeight: 1.5,
                                        margin: 0,
                                        flex: 1,
                                      }}
                                      dangerouslySetInnerHTML={{
                                        __html:
                                          renderMath(part.question_text || "") ||
                                          `<span style="color:var(--text-muted);font-weight:500">Part (${part.part_label || pi + 1})</span>`,
                                      }}
                                    />
                                  </div>
                                  <div
                                    style={{
                                      background: "var(--bg-card)",
                                      padding: "14px 16px",
                                      display: "flex",
                                      flexDirection: "column",
                                      gap: 10,
                                    }}
                                  >
                                    <div
                                      style={{
                                        background: "rgba(77,141,218,0.10)",
                                        borderRadius: 10,
                                        padding: "10px 14px",
                                      }}
                                    >
                                      <p
                                        style={{
                                          fontSize: 11,
                                          fontWeight: 700,
                                          color: "#7FB0EA",
                                          textTransform: "uppercase",
                                          letterSpacing: "0.06em",
                                          marginBottom: 4,
                                        }}
                                      >
                                        Your Answer
                                      </p>
                                      <p
                                        style={{
                                          fontSize: 13,
                                          color: "var(--text)",
                                          margin: 0,
                                        }}
                                      >
                                        {fullText ? (
                                          <span dangerouslySetInnerHTML={{ __html: answerHtml(fullText) }} />
                                        ) : (
                                          <span
                                            style={{
                                              color: "var(--text-muted)",
                                              fontStyle: "italic",
                                            }}
                                          >
                                            (No answer)
                                          </span>
                                        )}
                                      </p>
                                    </div>
                                    {pr && (
                                      <PartFeedbackDropdown
                                        result={{
                                          ...pr,
                                          correct_answer: pr.correct_answer || part.correct_answer || "",
                                        }}
                                        showCorrect={part.question_type !== "mcq"}
                                      />
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}

                    {/* ── FINANCIAL STATEMENT block ── */}
                    {item.question_type === "financial_statement" && (
                      <div style={{ paddingTop: 12, display: "flex", flexDirection: "column", gap: 12 }}>
                        {/* Readonly statement with student fill-in */}
                        {(() => {
                          const sa = typeof item.student_answer === "object" ? item.student_answer : null;
                          const isBlank = sa?._blank === true;
                          const ms = item.marking_scheme;
                          return (
                            <FinancialStatementInput
                              schema={isBlank ? null : (ms || null)}
                              schemaHeadings={isBlank && ms ? {
                                leftHeading: ms.left?.heading,
                                rightHeading: ms.right?.heading,
                                sectionNames: ms.sections?.map(s => s.name),
                              } : null}
                              subtype={ms?.subtype || ""}
                              value={sa}
                              readonly={true}
                            />
                          );
                        })()}

                        {/* Feedback */}
                        {item.feedback && (
                          <div style={{ background: correct ? "var(--bg-secondary)" : "rgba(232,182,91,0.10)", border: `1px solid ${correct ? "rgba(60,203,139,0.35)" : "rgba(232,182,91,0.35)"}`, borderRadius: 12, padding: "14px 16px" }}>
                            <p style={{ fontSize: 11, fontWeight: 700, color: correct ? "#3CCB8B" : "#F2C978", letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: 8 }}>
                              {correct ? "✓ Feedback" : "Feedback"}
                            </p>
                            <p style={{ fontSize: 14, color: "var(--text)", lineHeight: 1.7, margin: 0 }}
                              dangerouslySetInnerHTML={{ __html: renderRich(tidyFeedback(item.feedback, { hasWorkedSolution: !!(item.study_tip || "").trim() })) }}
                            />
                          </div>
                        )}

                        {/* Points missed */}
                        {!correct && item.points_missed?.length > 0 && (
                          <div style={{ background: "var(--bg-secondary)", border: "1px solid #fecaca", borderRadius: 12, padding: "12px 16px" }}>
                            <p style={{ fontSize: 11, fontWeight: 700, color: "#F07178", letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: 8 }}>
                              Items to Review
                            </p>
                            <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 4 }}>
                              {item.points_missed.map((pt, i) => (
                                <li key={i} style={{ fontSize: 13, color: "#7f1d1d", lineHeight: 1.5 }}>{pt}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {/* Points earned */}
                        {item.points_earned?.length > 0 && (
                          <div style={{ background: "var(--bg-secondary)", border: "1px solid #bbf7d0", borderRadius: 12, padding: "12px 16px" }}>
                            <p style={{ fontSize: 11, fontWeight: 700, color: "#3CCB8B", letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: 8 }}>
                              Correct Entries
                            </p>
                            <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 4 }}>
                              {item.points_earned.map((pt, i) => (
                                <li key={i} style={{ fontSize: 13, color: "#14532d", lineHeight: 1.5 }}>✓ {pt}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}

                    {/* ── TABLE question: render filled table ── */}
                    {item.question_type === "table" && item.table_data && (
                      <div style={{ background: "rgba(77,141,218,0.10)", borderRadius: 12, padding: "12px 16px", marginBottom: 12 }}>
                        <p style={{ fontSize: 11, fontWeight: 700, color: "#7FB0EA", letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: 8 }}>Your Answer</p>
                        <div style={{ overflowX: "auto" }}>
                          <table style={{ borderCollapse: "collapse", fontSize: 13, width: "100%" }}>
                            <tbody>
                              {(item.table_data.rows || []).map((row, rIdx) => (
                                <tr key={rIdx}>
                                  {row.map((cell, cIdx) => {
                                    const isEditable = cell.e;
                                    const key = `${rIdx}_${cIdx}`;
                                    const rawStudent = isEditable
                                      ? (typeof item.student_answer === "object" ? item.student_answer : {})[key]
                                      : null;
                                    const studentArr = Array.isArray(rawStudent)
                                      ? rawStudent
                                      : rawStudent
                                        ? [rawStudent]
                                        : [];
                                    const studentVal = studentArr.join(", ");
                                    const correctVal = cell.a || cell.v || "";
                                    // set comparison (handles multiple chips per cell)
                                    const norm = (s) => String(s).trim().toLowerCase();
                                    const expSet = new Set(String(correctVal).split(",").map(norm).filter(Boolean));
                                    const studSet = new Set(studentArr.map(norm).filter(Boolean));
                                    const isCorrect = isEditable && studSet.size > 0 && expSet.size === studSet.size && [...expSet].every((t) => studSet.has(t));
                                    const isWrong = isEditable && studentArr.length > 0 && !isCorrect;
                                    return (
                                      <td key={cIdx} style={{
                                        border: "1px solid #cbd5e1",
                                        padding: "6px 10px",
                                        background: isEditable
                                          ? (isCorrect ? "var(--bg-secondary)" : isWrong ? "var(--bg-secondary)" : "var(--bg-secondary)")
                                          : "var(--bg-secondary)",
                                        fontWeight: isEditable ? 600 : 400,
                                        color: isEditable
                                          ? (isCorrect ? "#6EE7A8" : isWrong ? "#F07178" : "var(--text)")
                                          : "var(--text)",
                                        textAlign: "center",
                                        minWidth: 80,
                                      }}>
                                        {isEditable ? (studentVal || <span style={{ color: "var(--text-muted)", fontStyle: "italic" }}>blank</span>) : (cell.v || "")}
                                      </td>
                                    );
                                  })}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {/* ── REGULAR (non-multipart) blocks below ── */}
                    {item.question_type !== "multipart" &&
                      item.question_type !== "financial_statement" &&
                      item.question_type !== "table" &&
                      typeof item.student_answer !== "object" && (
                        <>
                          {/* Your answer */}
                          <div
                            style={{
                              background: "rgba(77,141,218,0.10)",
                              borderRadius: 12,
                              padding: "12px 16px",
                              marginBottom: 12,
                            }}
                          >
                            <p
                              style={{
                                fontSize: 11,
                                fontWeight: 700,
                                color: "#7FB0EA",
                                letterSpacing: "0.06em",
                                textTransform: "uppercase",
                                marginBottom: 6,
                              }}
                            >
                              Your Answer
                            </p>
                            <div
                              style={{
                                fontSize: 14,
                                color: "var(--text)",
                                lineHeight: 1.6,
                              }}
                            >
                              {!item.student_answer ? (
                                <span
                                  style={{
                                    color: "var(--text-muted)",
                                    fontStyle: "italic",
                                  }}
                                >
                                  (No answer provided)
                                </span>
                              ) : typeof item.student_answer === "object" ? (
                                (() => {
                                  const quizQ = results.quiz?.questions?.find(
                                    (q) => String(q.id) === String(qId),
                                  );
                                  return Object.entries(
                                    item.student_answer,
                                  ).map(([partId, ans]) => {
                                    const answerPart = quizQ?.parts?.find(
                                      (p) => String(p.id) === String(partId),
                                    );
                                    const letter = String(
                                      ans || "",
                                    ).toUpperCase();
                                    const fullText =
                                      answerPart && letter
                                        ? answerPart[
                                            `option_${letter.toLowerCase()}`
                                          ] || String(ans)
                                        : String(ans);
                                    return (
                                      <div
                                        key={partId}
                                        style={{
                                          display: "flex",
                                          gap: 6,
                                          marginBottom: 4,
                                        }}
                                      >
                                        <span style={{ color: "#7FB0EA" }}>
                                          •
                                        </span>
                                        <span>{fullText || "(No answer)"}</span>
                                      </div>
                                    );
                                  });
                                })()
                              ) : (
                                (() => {
                                  const raw = String(item.student_answer || "");
                                  // Detect list answers and show vertically
                                  // Exactly as the student wrote it: their own line breaks
                                  // only - commas inside a sentence are not list items.
                                  return (
                                    <span
                                      style={{ whiteSpace: "pre-wrap" }}
                                      dangerouslySetInnerHTML={{
                                        __html: renderMath(
                                          item.question_type === "math"
                                            ? `$${raw}$`
                                            : raw,
                                        ),
                                      }}
                                    />
                                  );
                                })()
                              )}
                            </div>
                          </div>
                        </>
                      )}

                    {typeof item.student_answer === "object" && item.student_answer !== null &&
                      (results.quiz?.questions?.find((q) => String(q.id) === String(qId))?.parts || []).length > 0 && (
                        <ExplanationVideos ids={item.videos} />
                      )}

                    {/* ── Feedback + study tip + points - shown for all non-multipart types ── */}
                    {item.question_type !== "multipart" &&
                      // Questions with parts show each part's feedback above - not again here.
                      !(typeof item.student_answer === "object" && item.student_answer !== null &&
                        (results.quiz?.questions?.find((q) => String(q.id) === String(qId))?.parts || []).length > 0) && (
                      <>
                          {/* Feedback: one calm card. The marks chip above already says
                              right / partly / wrong, so the text doesn't repeat it. */}
                          {(() => {
                            const accent = correct ? "#3CCB8B" : "#E8B65B";
                            const body = tidyFeedback(item.feedback || "", { hasWorkedSolution: !!(item.study_tip || "").trim() })
                              .replace(/^\s*(✓\s*)?(Correct!?|Not quite\.?|Partially correct\.?)\s*/i, "")
                              .replace(/^\s*The correct answer is[^\n]*?\.(?=\s|$)\s*/i, "");
                            const note = "";
                            const tip = stripTipPrefix(tidyFeedback(item.study_tip || "").trim());
                            const mcqCorrect = !correct && item.question_type === "mcq" && item.correct_answer
                              ? (() => {
                                  const quizQ = results.quiz?.questions?.find((q) => String(q.id) === String(qId));
                                  const L = String(item.correct_answer).trim().toUpperCase().slice(0, 1);
                                  const txt = quizQ?.[`option_${L.toLowerCase()}`];
                                  return txt ? `${L}: ${txt}` : String(item.correct_answer);
                                })()
                              : "";
                            const showTip = tip && !(item.feedback || "").includes(tip.slice(0, 80));
                            // "The answer needed: B" only repeats the correct-answer line.
                            const text = mcqCorrect
                              ? body.replace(/^\s*(The answer needed|Jibu lililohitajika):[^\n]*\n?/i, "").trim()
                              : body.trim();
                            // Nothing to say (e.g. no explanation was written): no empty card.
                            if (!text && !showTip && !mcqCorrect) return null;
                            return (
                              <div
                                style={{
                                  background: "var(--bg-secondary)",
                                  borderLeft: `3px solid ${accent}`,
                                  borderRadius: 10,
                                  padding: "12px 16px",
                                  marginBottom: 12,
                                }}
                              >
                                {mcqCorrect && (
                                  <p style={{ fontSize: 14, color: "var(--text)", margin: "0 0 10px" }}>
                                    <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.06em",
                                                   textTransform: "uppercase", color: "#3CCB8B", marginRight: 8 }}>Correct answer</span>
                                    <span dangerouslySetInnerHTML={{ __html: renderMath(mcqCorrect) }} />
                                  </p>
                                )}
                                {text && (
                                <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.06em",
                                            textTransform: "uppercase", color: accent, marginBottom: 6 }}>
                                  {correct ? "Feedback" : "Explanation"}
                                </p>
                                )}
                                {text && (
                                  <div
                                    style={{ fontSize: 14.5, color: "var(--text)", lineHeight: 1.7 }}
                                    dangerouslySetInnerHTML={{
                                      __html: renderMath(
                                        text
                                          .replace(/\(([a-z])\)\s*/g, "<br/><strong>Part ($1):</strong> ")
                                          .replace(/^<br\/>/, "")
                                          .replace(/\\n|\n/g, "<br/>"),
                                      ),
                                    }}
                                  />
                                )}
                                {note && (
                                  <p style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 8 }}
                                     dangerouslySetInnerHTML={{ __html: renderMath(note) }} />
                                )}
                                {showTip && (
                                  <div style={{ display: "flex", gap: 8, marginTop: 10, paddingTop: 10,
                                                borderTop: "1px solid var(--border)" }}>
                                    <span aria-hidden="true">💡</span>
                                    <div style={{ fontSize: 13.5, color: "var(--text-muted)", lineHeight: 1.65 }}>
                                      <strong style={{ color: "var(--text)", fontWeight: 600 }}>{tipLabel(tip)}: </strong>
                                      <span dangerouslySetInnerHTML={{ __html: renderRich(tip) }} />
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })()}

                          <ExplanationVideos ids={item.videos} />

                          {/* Explanation diagram (optional, set by the teacher) */}
                          {item.explanation_image_url && (
                            <div
                              style={{
                                background: "var(--bg-secondary)",
                                border: "1px solid var(--border)",
                                borderRadius: 12,
                                padding: 12,
                                marginBottom: 12,
                              }}
                            >
                              <p
                                style={{
                                  fontSize: 11,
                                  fontWeight: 700,
                                  color: "var(--text-muted)",
                                  letterSpacing: "0.06em",
                                  textTransform: "uppercase",
                                  marginBottom: 8,
                                }}
                              >
                                Explanation diagram
                              </p>
                              <img
                                src={item.explanation_image_url}
                                alt="Explanation diagram"
                                style={{
                                  maxWidth: "100%",
                                  borderRadius: 8,
                                  display: "block",
                                }}
                              />
                            </div>
                          )}

                          {/* Points missed */}
                          {(() => {
                            const missed = (Array.isArray(item.points_missed)
                              ? item.points_missed
                              : item.points_missed ? [String(item.points_missed)] : [])
                              .filter((p) => !/^\s*correct answer\s*:/i.test(String(p)));
                            if (!missed.length || item.question_type === "mcq") return null;
                            return (
                              <div
                                style={{
                                  background: "var(--bg-secondary)",
                                  borderLeft: "3px solid #F07178",
                                  borderRadius: 10,
                                  padding: "12px 16px",
                                  marginBottom: 12,
                                }}
                              >
                                <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.06em",
                                            textTransform: "uppercase", color: "#F07178", marginBottom: 6 }}>
                                  Points you missed
                                </p>
                                <ul style={{ margin: 0, paddingLeft: 18 }}>
                                  {missed.map((point, i) => (
                                    <li key={i}
                                        style={{ fontSize: 14, color: "var(--text)", lineHeight: 1.65, marginBottom: 2 }}
                                        dangerouslySetInnerHTML={{ __html: renderMath(point) }} />
                                  ))}
                                </ul>
                              </div>
                            );
                          })()}
                      </>
                    )}
                  </div>
                )}
              </motion.div>
            );
          })}
        </div>

        {/* Action buttons */}
        <div
          style={{
            marginTop: 32,
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          {/* Upgrade banner - only shown when no credits left */}
          {!isPremium && credits === 0 && (
            <div
              style={{
                padding: "16px 20px",
                borderRadius: 16,
                background: "rgba(77,141,218,0.10)",
                border: "1px solid #bfdbfe",
              }}
            >
              <p
                style={{
                  fontSize: 14,
                  fontWeight: 700,
                  color: "#7FB0EA",
                  marginBottom: 4,
                }}
              >
                You&apos;ve used today&apos;s free quiz
              </p>
              <p style={{ fontSize: 13, color: "#7FB0EA", lineHeight: 1.5 }}>
                Come back tomorrow for another free quiz, or subscribe from KES 750/month
                for unlimited quizzes in every learning area.
              </p>
            </div>
          )}

          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            {isPremium || credits > 0 ? (
              <>
                <button
                  onClick={() => router.push("/explore")}
                  style={{
                    flex: 1,
                    minWidth: 140,
                    padding: "14px 0",
                    borderRadius: 14,
                    background: "#0E7490",
                    color: "#fff",
                    fontSize: 14,
                    fontWeight: 700,
                    border: "none",
                    cursor: "pointer",
                  }}
                >
                  {credits > 0 && !isPremium
                    ? `Continue learning (${credits} free left)`
                    : "Continue learning"}
                </button>
                <button
                  onClick={() => router.push("/dashboard")}
                  style={{
                    flex: 1,
                    minWidth: 140,
                    padding: "14px 0",
                    borderRadius: 14,
                    background: "var(--bg-card)",
                    color: "var(--text)",
                    fontSize: 14,
                    fontWeight: 600,
                    border: "2px solid var(--border)",
                    cursor: "pointer",
                  }}
                >
                  Dashboard
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={() => router.push("/subscribe")}
                  style={{
                    flex: 2,
                    minWidth: 180,
                    padding: "14px 0",
                    borderRadius: 14,
                    background: "linear-gradient(135deg, #f59e0b, #d97706)",
                    color: "#fff",
                    fontSize: 14,
                    fontWeight: 700,
                    border: "none",
                    cursor: "pointer",
                  }}
                >
                  Unlock unlimited access - from KES 750/month
                </button>
                <button
                  onClick={() => router.push(`/quizzes/${results.quiz?.id}`)}
                  style={{
                    flex: 1,
                    minWidth: 120,
                    padding: "14px 0",
                    borderRadius: 14,
                    background: "var(--bg-card)",
                    color: "var(--text)",
                    fontSize: 14,
                    fontWeight: 600,
                    border: "2px solid var(--border)",
                    cursor: "pointer",
                  }}
                >
                  Try again
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
