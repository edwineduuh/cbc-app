"use client";

import { Suspense, useState, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { ChevronRight, Loader2, ArrowLeft } from "lucide-react";

const API =
  process.env.NEXT_PUBLIC_API_URL ||
  "https://cbc-backend-production-c82c8087.up.railway.app/api";

const QUIZ_TYPE_TABS = [
  { id: "all", label: "All" },
  { id: "strand", label: "Strand quizzes" },
  { id: "mixed", label: "Mixed exercises" },
  { id: "exam", label: "Integrated assessments" },
];

const KIND_STYLE = {
  strand: { label: "Strand quiz", bg: "rgba(32,184,166,0.14)", color: "#20B8A6" },
  mixed: { label: "Mixed exercise", bg: "rgba(245,166,35,0.16)", color: "#F5A623" },
  exam: { label: "Integrated assessment", bg: "rgba(155,140,255,0.16)", color: "#B4A9FF" },
};
const KIND_ORDER = { strand: 0, mixed: 1, exam: 2 };

// Older API responses have no "kind": fall back to the stored type.
const kindOf = (q) => q.kind || (q.quiz_type === "exam" ? "exam" : "strand");
const norm = (s) => (s || "").trim().toLowerCase();
// A quiz is in a strand when any of its questions is - matched by id, or by
// name for questions filed under the same strand of another grade.
const inStrand = (q, strand) =>
  (q.strands || []).some((s) => s.id === strand.id || norm(s.name) === norm(strand.name)) ||
  q.topic === strand.id;

const WHATSAPP_NUMBER = "254717946924";

function QuizzesContent() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const grade = searchParams.get("grade");
  const subjectId = searchParams.get("subject");
  const subjectName = searchParams.get("name") || "Learning area";
  const subjectIcon = searchParams.get("icon") || "📚";

  const [selectedTab, setSelectedTab] = useState("all");
  const [selectedStrand, setSelectedStrand] = useState(null);

  const [strands, setStrands] = useState([]);
  const [quizzes, setQuizzes] = useState([]);
  const [attempts, setAttempts] = useState({});

  const [loadingQuizzes, setLoadingQuizzes] = useState(true);
  const [loadingQuizId, setLoadingQuizId] = useState(null);

  const [freeAttemptsLeft, setFreeAttemptsLeft] = useState(2);
  const [isSubscribed, setIsSubscribed] = useState(false);

  // Guard: no params → back to explore
  useEffect(() => {
    if (!grade || !subjectId) router.replace("/explore");
  }, [grade, subjectId, router]);

  // Credits
  useEffect(() => {
    if (!user) {
      const deviceUsed = parseInt(localStorage.getItem("device_quizzes_used") || "0");
      setFreeAttemptsLeft(Math.max(0, 2 - deviceUsed));
      return;
    }
    const token = localStorage.getItem("accessToken");
    fetch(`${API}/credits/status/`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((data) => {
        setIsSubscribed(!!data.has_subscription);
        setFreeAttemptsLeft(data.quiz_credits ?? 0);
      })
      .catch(() => {});
  }, [user]);

  // Attempts map (for last-score display)
  useEffect(() => {
    if (!user) return;
    const token = localStorage.getItem("accessToken");
    fetch(`${API}/attempts/`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((data) => {
        const map = {};
        const list = Array.isArray(data) ? data : data.results || [];
        list.forEach((a) => {
          if (!map[a.quiz] || a.score > map[a.quiz].score) map[a.quiz] = a;
        });
        setAttempts(map);
      })
      .catch(() => {});
  }, [user]);

  // Unfinished quizzes (saved on the server) - for the "Continue" badges.
  const [serverDrafts, setServerDrafts] = useState({});
  const [openedAt] = useState(() => Date.now()); // render stays pure
  useEffect(() => {
    if (!user) return;
    const token = localStorage.getItem("accessToken");
    fetch(`${API}/quizzes/drafts/`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => {
        const map = {};
        (Array.isArray(list) ? list : []).forEach((d) => { map[d.quiz_id] = d; });
        setServerDrafts(map);
      })
      .catch(() => {});
  }, [user]);

  // The newer of this device's copy and the server's (same rules as the quiz
  // page: under 30 days old, at least one answer, quiz not changed since).
  const draftFor = (quiz) => {
    let local = null;
    try {
      local = JSON.parse(localStorage.getItem(`ss_quiz_draft_${user?.id ?? "guest"}_${quiz.id}`) || "null");
    } catch {}
    const fromLocal =
      local && openedAt - (local.savedAt || 0) < 30 * 864e5 && Object.keys(local.answers || {}).length
        ? {
            answered: Object.keys(local.answers).length,
            total: (local.qids || []).length,
            current: (local.currentIdx || 0) + 1,
            at: local.savedAt,
          }
        : null;
    const s = serverDrafts[quiz.id];
    const fromServer = s ? { ...s, at: Date.parse(s.updated_at) } : null;
    const d = [fromLocal, fromServer].filter(Boolean).sort((a, b) => b.at - a.at)[0];
    if (!d) return null;
    if (quiz.total_questions && d.total && d.total !== quiz.total_questions) return null;
    return d;
  };

  // Load strands + quizzes
  useEffect(() => {
    if (!grade || !subjectId) return;
    const token = localStorage.getItem("accessToken");
    const headers = token ? { Authorization: `Bearer ${token}` } : {};

    fetch(`${API}/topics/?subject=${subjectId}&grade=${grade}`, { headers })
      .then((r) => r.json())
      .then((data) => setStrands(Array.isArray(data) ? data : []))
      .catch(() => {});

    setLoadingQuizzes(true);
    fetch(`${API}/quizzes/?grade=${grade}&subject=${subjectId}`, { headers })
      .then((r) => r.json())
      .then((data) => setQuizzes(Array.isArray(data) ? data : data.results || []))
      .catch(() => {})
      .finally(() => setLoadingQuizzes(false));
  }, [grade, subjectId]);

  const ofTab = quizzes.filter((q) => selectedTab === "all" || kindOf(q) === selectedTab);
  const countFor = (strand) => ofTab.filter((q) => inStrand(q, strand)).length;
  // A strand shows its own quizzes first, then the mixed exercises and
  // assessments that include it.
  const filteredQuizzes = ofTab
    .filter((q) => !selectedStrand || inStrand(q, selectedStrand))
    .map((q, i) => ({ q, i }))
    .sort((a, b) => (selectedStrand ? KIND_ORDER[kindOf(a.q)] - KIND_ORDER[kindOf(b.q)] : 0) || a.i - b.i)
    .map(({ q }) => q);

  const handleQuizClick = (quiz) => {
    if (loadingQuizId) return;
    if (!user && !authLoading) {
      const deviceUsed = parseInt(localStorage.getItem("device_quizzes_used") || "0");
      if (deviceUsed >= 2) { router.push("/register?reason=quota"); return; }
    }
    if (user && !isSubscribed && freeAttemptsLeft <= 0) { router.push("/subscribe"); return; }
    setLoadingQuizId(quiz.id);
    router.push(`/quizzes/${quiz.id}`);
  };

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg)", fontFamily: "var(--font-sans)", paddingBottom: 60, paddingTop: 24 }}>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      <div style={{ maxWidth: 800, margin: "0 auto", padding: "0 16px" }}>

        {/* Header with back button */}
        <button
          onClick={() => router.push(`/explore?grade=${grade}`)}
          style={{
            display: "inline-flex", alignItems: "center", gap: 6,
            background: "transparent", border: "none", color: "#20B8A6",
            fontSize: 14, fontWeight: 700, padding: "4px 0", marginBottom: 14, cursor: "pointer",
          }}
        >
          <ArrowLeft size={18} /> Back to learning areas
        </button>

        <div style={{
          background: "var(--sidebar)",
          borderRadius: 20, padding: "22px 24px", marginBottom: 16, color: "#fff",
          display: "flex", alignItems: "center", gap: 14,
        }}>
          <span style={{ fontSize: 34 }}>{subjectIcon}</span>
          <div>
            <p style={{ fontSize: 12, fontWeight: 600, color: "rgba(255,255,255,0.7)", margin: "0 0 4px", letterSpacing: "0.04em", textTransform: "uppercase" }}>
              Grade {grade}
            </p>
            <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0, lineHeight: 1.2 }}>{subjectName}</h1>
          </div>
        </div>

        {/* Quizzes panel */}
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
          style={{ background: "var(--bg-card)", borderRadius: 20, border: "1px solid var(--border)", padding: 20 }}>
          {/* Tabs */}
          <div style={{ display: "flex", gap: 6, marginBottom: 14, paddingBottom: 14, borderBottom: "1px solid var(--border)", overflowX: "auto" }}>
            {QUIZ_TYPE_TABS.map((tab) => (
              <button key={tab.id} onClick={() => setSelectedTab(tab.id)}
                style={{
                  padding: "6px 14px", borderRadius: 20, whiteSpace: "nowrap", border: "none",
                  background: selectedTab === tab.id ? "#0E7490" : "var(--bg-secondary)",
                  color: selectedTab === tab.id ? "#fff" : "var(--text)",
                  fontSize: 13, fontWeight: selectedTab === tab.id ? 700 : 500, transition: "all 0.15s",
                }}>
                {tab.label}
              </button>
            ))}
          </div>

          {/* Strand chips */}
          {strands.length > 0 && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 16 }}>
              <button onClick={() => setSelectedStrand(null)}
                style={{
                  padding: "4px 12px", borderRadius: 20, fontSize: 12,
                  border: `1px solid ${!selectedStrand ? "rgba(32,184,166,0.45)" : "var(--border)"}`,
                  background: !selectedStrand ? "rgba(32,184,166,0.14)" : "var(--bg-secondary)",
                  color: !selectedStrand ? "#20B8A6" : "var(--text)",
                  fontWeight: !selectedStrand ? 700 : 400,
                }}>
                All strands
              </button>
              {strands.map((strand) => (
                <button key={strand.id} onClick={() => setSelectedStrand(strand)}
                  style={{
                    padding: "4px 12px", borderRadius: 20, fontSize: 12,
                    border: `1px solid ${selectedStrand?.id === strand.id ? "rgba(32,184,166,0.45)" : "var(--border)"}`,
                    background: selectedStrand?.id === strand.id ? "rgba(32,184,166,0.14)" : "var(--bg-secondary)",
                    color: selectedStrand?.id === strand.id ? "#20B8A6" : "var(--text)",
                    fontWeight: selectedStrand?.id === strand.id ? 700 : 400,
                  }}>
                  {strand.name}
                  <span style={{ marginLeft: 5, opacity: 0.6 }}>{countFor(strand)}</span>
                </button>
              ))}
            </div>
          )}

          {/* Quiz list */}
          {loadingQuizzes ? (
            <div style={{ display: "flex", justifyContent: "center", padding: "32px 0" }}>
              <div style={{ width: 32, height: 32, border: "3px solid var(--border)", borderTopColor: "#20B8A6", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
            </div>
          ) : filteredQuizzes.length === 0 ? (
            <div style={{ textAlign: "center", padding: "40px 16px" }}>
              <div style={{ fontSize: 44, marginBottom: 6 }}>🚧</div>
              <p style={{ fontSize: 15, fontWeight: 700, color: "var(--text)", margin: "0 0 6px" }}>
                This corner&apos;s still cooking!
              </p>
              <p style={{ fontSize: 13.5, color: "var(--text-muted)", lineHeight: 1.6, maxWidth: 360, margin: "0 auto 16px" }}>
                Our teachers hand-write every question (no robots here 🤖🚫), so good
                things take a day or two. Your {subjectName}
                {selectedStrand ? ` - ${selectedStrand.name}` : ""} {selectedStrand ? "strand" : "quizzes"} are
                on the way - pop back soon!
              </p>
              <a
                href={`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
                  `Hi StadiSpace! Please add ${subjectName} (Grade ${grade})${selectedStrand ? ` - ${selectedStrand.name} strand` : ""} quizzes`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: "inline-flex", alignItems: "center", gap: 6,
                  background: "#25D366", color: "#fff", fontSize: 13, fontWeight: 700,
                  padding: "9px 18px", borderRadius: 22, textDecoration: "none",
                }}
              >
                💬 Ask us to add it faster
              </a>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {filteredQuizzes.map((quiz) => {
                const attempt = attempts[quiz.id];
                const draft = draftFor(quiz);
                const score = attempt ? Math.round(attempt.score) : null;
                const kind = KIND_STYLE[kindOf(quiz)];
                const covers = (quiz.strands || []).map((s) => s.name).filter((n, i, a) => n && a.indexOf(n) === i);
                const scoreColor = score >= 75 ? "#1d8f57" : score >= 50 ? "#d4900a" : "#c0334a";

                const isThisLoading = loadingQuizId === quiz.id;
                return (
                  <button key={quiz.id} onClick={() => handleQuizClick(quiz)}
                    disabled={!!loadingQuizId}
                    style={{
                      padding: "14px 16px", borderRadius: 16,
                      border: `1.5px solid ${isThisLoading ? "#20B8A6" : "var(--border)"}`,
                      background: isThisLoading ? "rgba(32,184,166,0.10)" : "var(--bg-card)",
                      display: "flex", alignItems: "center", justifyContent: "space-between",
                      gap: 12, textAlign: "left", transition: "all 0.15s",
                      opacity: loadingQuizId && !isThisLoading ? 0.5 : 1,
                      cursor: loadingQuizId ? "default" : "pointer",
                    }}
                    onMouseEnter={(e) => { if (!loadingQuizId) { e.currentTarget.style.borderColor = "rgba(32,184,166,0.45)"; e.currentTarget.style.boxShadow = "0 2px 12px rgba(0,0,0,0.25)"; }}}
                    onMouseLeave={(e) => { if (!loadingQuizId) { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.boxShadow = "none"; }}}>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 5, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 14, fontWeight: 600, color: "var(--text)" }}>{quiz.title}</span>
                        <span style={{
                          fontSize: 11, padding: "2px 8px", borderRadius: 20,
                          background: kind.bg, color: kind.color, fontWeight: 600,
                        }}>
                          {kind.label}
                        </span>
                      </div>
                      {covers.length > 0 && (
                        <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 4 }}>
                          {covers.length === 1 ? covers[0] : `Covers: ${covers.slice(0, 4).join(", ")}${covers.length > 4 ? "…" : ""}`}
                        </div>
                      )}
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                          {quiz.total_questions || 0} questions
                        </span>
                        {draft && (
                          <span style={{
                            fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 20,
                            background: "rgba(32,184,166,0.14)", color: "#20B8A6",
                          }}>
                            In progress · {draft.answered}/{draft.total || quiz.total_questions} answered
                          </span>
                        )}
                        {score !== null && (
                          <span style={{ fontSize: 12, fontWeight: 700, color: scoreColor }}>Best: {score}%</span>
                        )}
                      </div>
                      {draft ? (
                        <div style={{ height: 3, background: "var(--bg)", borderRadius: 99, marginTop: 8, overflow: "hidden" }}>
                          <div style={{
                            height: "100%", borderRadius: 99, background: "#20B8A6",
                            width: `${Math.min(100, (draft.answered / (draft.total || quiz.total_questions || 1)) * 100)}%`,
                          }} />
                        </div>
                      ) : score !== null && (
                        <div style={{ height: 3, background: "var(--bg)", borderRadius: 99, marginTop: 8, overflow: "hidden" }}>
                          <div style={{ height: "100%", width: `${score}%`, background: scoreColor, borderRadius: 99, transition: "width 0.6s ease" }} />
                        </div>
                      )}
                    </div>
                    {isThisLoading
                      ? <Loader2 size={18} color="#20B8A6" style={{ flexShrink: 0, animation: "spin 0.8s linear infinite" }} />
                      : draft
                        ? (
                          <span style={{
                            flexShrink: 0, fontSize: 12.5, fontWeight: 800, color: "#fff",
                            background: "#0E7490", padding: "7px 12px", borderRadius: 12,
                          }}>
                            Continue
                          </span>
                        )
                        : <ChevronRight size={18} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                    }
                  </button>
                );
              })}
            </div>
          )}
        </motion.div>
      </div>
    </div>
  );
}

export default function QuizzesPage() {
  return (
    <Suspense fallback={null}>
      <QuizzesContent />
    </Suspense>
  );
}
