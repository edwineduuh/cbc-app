"use client";
import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/hooks/useTheme";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import Link from "next/link";
import { fetchWithAuth } from "@/lib/api";
import QuestionForm from "@/components/admin/QuestionForm";
import {
  BarChart2,
  BookOpen,
  Users,
  TrendingUp,
  Plus,
  Upload,
  Search,
  Edit,
  Trash2,
  X,
  CheckCircle,
  AlertCircle,
  Download,
  ChevronRight,
  FileText,
  Layers,
  FileQuestion,
  ClipboardList,
  BarChart3,
  Settings,
} from "lucide-react";
import Button from "@/components/ui/Button";
import Toast from "@/components/ui/Toast";
import AdminPaymentsPanel from "@/components/AdminPaymentsPanel";
import MarkerStatus from "@/components/MarkerStatus";
import AdminGradingPanel from "@/components/AdminGradingPanel";
import AdminNavigation from "@/components/AdminNavigation";
const API = process.env.NEXT_PUBLIC_API_URL || "https://cbc-backend-production-c82c8087.up.railway.app/api";
// ─── Stat Card ────────────────────────────────────────────────────────────────
function StatCard({ label, value, icon: Icon, gradient, delay = 0 }) {
  // Navy card; the accent colour lives only in the icon chip.
  const accents = {
    emerald: "#20B8A6",
    blue: "#4D8DDA",
    amber: "#E8B65B",
    rose: "#F07178",
  };
  const accent = accents[gradient] || accents.emerald;
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.4, ease: "easeOut" }}
    >
      <div
        className="rounded-xl p-5"
        style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}
      >
        <div>
          <div className="w-10 h-10 rounded-lg flex items-center justify-center mb-4"
            style={{ background: `${accent}1F` }}>
            <Icon className="w-5 h-5" style={{ color: accent }} />
          </div>
          <p className="text-3xl font-bold tracking-tight" style={{ color: "var(--text)" }}>{value ?? "-"}</p>
          <p className="text-sm mt-1 font-medium" style={{ color: "var(--text-muted)" }}>{label}</p>
        </div>
      </div>
    </motion.div>
  );
}

// ─── Type Badge ───────────────────────────────────────────────────────────────
function TypeBadge({ type }) {
  const map = {
    mcq: { label: "MCQ", cls: "bg-blue-100 text-blue-700" },
    structured: { label: "Structured", cls: "bg-violet-100 text-violet-700" },
    fill_blank: { label: "Fill Blank", cls: "bg-cyan-100 text-cyan-700" },
    math: { label: "Math", cls: "bg-amber-100 text-amber-700" },
    essay: { label: "Essay", cls: "bg-rose-100 text-rose-700" },
  };
  const { label, cls } = map[type] || {
    label: type,
    cls: "bg-gray-100 text-gray-600",
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${cls}`}
    >
      {label}
    </span>
  );
}

// ─── Difficulty Badge ─────────────────────────────────────────────────────────
function DifficultyBadge({ difficulty }) {
  const map = {
    easy: { label: "Easy", cls: "bg-emerald-100 text-emerald-700" },
    medium: { label: "Medium", cls: "bg-amber-100 text-amber-700" },
    hard: { label: "Hard", cls: "bg-red-100 text-red-700" },
  };
  const { label, cls } = map[difficulty] || {
    label: difficulty,
    cls: "bg-gray-100 text-gray-600",
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${cls}`}
    >
      {label}
    </span>
  );
}

// ─── Bulk Import Modal ────────────────────────────────────────────────────────
function BulkImportModal({ open, onClose, onDone }) {
  const [file, setFile] = useState(null);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleImport = async () => {
    if (!file) return;
    setLoading(true);
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await fetchWithAuth(`${API}/admin/questions/bulk-import/`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      setResult(data);
      if (res.ok && data.created > 0) onDone();
    } catch {
      setResult({ error: "Network error. Try again." });
    }
    setLoading(false);
  };

  const downloadTemplate = () => {
    const headers =
      "subject_name,topic_name,grade,difficulty,question_text,option_a,option_b,option_c,option_d,correct_answer,explanation";
    const example =
      'Mathematics,Algebra,8,medium,"Solve for x: 2x + 5 = 13","x = 2","x = 4","x = 6","x = 8",B,"Subtract 5 from both sides: 2x = 8, then divide by 2"';
    const blob = new Blob([headers + "\n" + example], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "questions_template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!open) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4"
        onClick={(e) => e.target === e.currentTarget && onClose()}
      >
        <motion.div
          initial={{ scale: 0.96, y: 16, opacity: 0 }}
          animate={{ scale: 1, y: 0, opacity: 1 }}
          transition={{ duration: 0.2 }}
          className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
        >
          <div className="flex items-center justify-between px-7 py-5 border-b border-gray-100">
            <div>
              <h2 className="text-xl font-bold text-gray-900">Bulk Import</h2>
              <p className="text-xs text-gray-400 mt-0.5">
                Upload questions via CSV
              </p>
            </div>
            <button
              onClick={onClose}
              className="w-9 h-9 flex items-center justify-center hover:bg-gray-100 rounded-xl transition"
            >
              <X className="w-5 h-5 text-gray-500" />
            </button>
          </div>

          <div className="px-7 py-6 space-y-5">
            <button
              onClick={downloadTemplate}
              className="w-full flex items-center gap-4 p-4 border-2 border-dashed border-emerald-200 rounded-2xl hover:bg-emerald-50 hover:border-emerald-300 transition group"
            >
              <div className="w-10 h-10 rounded-xl bg-emerald-100 flex items-center justify-center flex-shrink-0 group-hover:bg-emerald-200 transition">
                <Download className="w-5 h-5 text-emerald-600" />
              </div>
              <div className="text-left">
                <p className="font-semibold text-gray-800 text-sm">
                  Download CSV Template
                </p>
                <p className="text-xs text-gray-400 mt-0.5">
                  Use this exact format for bulk upload
                </p>
              </div>
              <ChevronRight className="w-4 h-4 text-gray-400 ml-auto" />
            </button>

            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
                Upload CSV File
              </label>
              <div
                className={`relative border-2 rounded-xl transition-all ${file ? "border-emerald-300 bg-emerald-50" : "border-gray-200 bg-gray-50"}`}
              >
                <input
                  type="file"
                  accept=".csv"
                  onChange={(e) => {
                    setFile(e.target.files[0]);
                    setResult(null);
                  }}
                  className="w-full p-4 text-sm cursor-pointer opacity-0 absolute inset-0"
                />
                <div className="p-4 flex items-center gap-3">
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center ${file ? "bg-emerald-100" : "bg-gray-200"}`}
                  >
                    <FileText
                      className={`w-4 h-4 ${file ? "text-emerald-600" : "text-gray-400"}`}
                    />
                  </div>
                  <span
                    className={`text-sm ${file ? "text-emerald-700 font-medium" : "text-gray-400"}`}
                  >
                    {file ? file.name : "Choose a .csv file…"}
                  </span>
                </div>
              </div>
            </div>

            {result && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className={`p-4 rounded-xl border ${result.error ? "bg-red-50 border-red-200" : "bg-emerald-50 border-emerald-200"}`}
              >
                {result.error ? (
                  <div className="flex items-center gap-3 text-red-700">
                    <AlertCircle className="w-5 h-5 flex-shrink-0" />
                    <p className="text-sm">{result.error}</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center gap-3 text-emerald-700">
                      <CheckCircle className="w-5 h-5 flex-shrink-0" />
                      <p className="text-sm font-semibold">
                        {result.created} questions imported successfully
                      </p>
                    </div>
                    {result.errors?.length > 0 && (
                      <div className="mt-2">
                        <p className="text-xs font-semibold text-orange-700 mb-1">
                          {result.errors.length} rows had issues:
                        </p>
                        <ul className="text-xs text-orange-600 space-y-0.5 max-h-32 overflow-y-auto">
                          {result.errors.map((e, i) => (
                            <li key={i}>
                              Row {e.row}: {e.error}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </motion.div>
            )}
          </div>

          <div className="flex gap-3 px-7 py-5 border-t border-gray-100 bg-gray-50/50">
            <Button variant="outline" onClick={onClose} className="flex-1">
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={handleImport}
              loading={loading}
              disabled={!file || loading}
              className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {loading ? "Importing…" : "Import CSV"}
            </Button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

// ─── Grouped Stats Panel ──────────────────────────────────────────────────────
function GroupedStatsPanel({ onFilter }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState("subjects");

  useEffect(() => {
    fetchWithAuth(`${API}/admin/questions/stats/`)
      .then((r) => r.json())
      .then((d) => {
        setData(d);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm flex justify-center py-10">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-500" />
      </div>
    );
  }

  if (!data) return null;

  const recent = data.recent ?? {};
  const recentItems = [
    {
      label: "Today",
      value: recent.today ?? 0,
      cls: "bg-emerald-50 text-emerald-700",
    },
    {
      label: "Last 7 days",
      value: recent.last_7_days ?? 0,
      cls: "bg-blue-50 text-blue-700",
    },
    {
      label: "Last 30 days",
      value: recent.last_30_days ?? 0,
      cls: "bg-violet-50 text-violet-700",
    },
    {
      label: "All time",
      value: recent.total ?? 0,
      cls: "bg-gray-50 text-gray-700",
    },
  ];

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6">
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-2">
          <Layers className="w-5 h-5 text-emerald-500" />
          <h2 className="text-base font-bold text-gray-900">
            Question Library
          </h2>
        </div>
        <div className="flex gap-1 bg-gray-100 p-1 rounded-lg">
          {[
            ["subjects", "By Learning Area"],
            ["recent", "Recent Activity"],
          ].map(([v, label]) => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all ${view === v ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-700"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {view === "subjects" && (
        <div className="space-y-5">
          {(data.by_subject ?? []).length === 0 && (
            <p className="text-center text-gray-400 py-4 text-sm">
              No questions yet
            </p>
          )}
          {(data.by_subject ?? []).map((subject) => (
            <div key={subject.id}>
              <div className="flex items-center gap-2 mb-2.5">
                <span className="text-base">{subject.icon || "📚"}</span>
                <span className="text-sm font-bold text-gray-800">
                  {subject.name}
                </span>
                <span className="text-xs text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">
                  {subject.grades.reduce((s, g) => s + g.count, 0)}
                </span>
              </div>
              <div className="space-y-1.5 pl-7">
                {subject.grades.map((g) => {
                  const max = Math.max(...subject.grades.map((x) => x.count));
                  const pct = Math.round((g.count / max) * 100);
                  return (
                    <button
                      key={g.grade}
                      onClick={() => onFilter(subject.id, g.grade)}
                      className="w-full flex items-center gap-3 group"
                    >
                      <span className="text-xs text-gray-400 w-14 text-right flex-shrink-0">
                        Grade {g.grade}
                      </span>
                      <div className="flex-1 bg-gray-100 rounded-full h-4 overflow-hidden">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${pct}%` }}
                          transition={{ duration: 0.7, ease: "easeOut" }}
                          className="h-full bg-emerald-400 group-hover:from-emerald-500 group-hover:to-teal-600 rounded-full transition-colors"
                        />
                      </div>
                      <span className="text-xs font-bold text-gray-700 w-8 text-right flex-shrink-0">
                        {g.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {view === "recent" && (
        <div className="grid grid-cols-2 gap-3">
          {recentItems.map((item) => (
            <div key={item.label} className={`${item.cls} rounded-xl p-4`}>
              <p className="text-3xl font-bold">{item.value}</p>
              <p className="text-xs mt-1 opacity-70 font-medium">
                {item.label}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Main Admin Page ──────────────────────────────────────────────────────────
export default function AdminPage() {
  useTheme(); // Force re-render when theme changes
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [stats, setStats] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [topics, setTopics] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [editQuestion, setEditQuestion] = useState(null);
  const [toast, setToast] = useState({
    visible: false,
    message: "",
    type: "success",
  });
  const [confirmModal, setConfirmModal] = useState({ open: false, message: "", onConfirm: null });
  const [search, setSearch] = useState("");
  const [filterSubject, setFilterSubject] = useState("");
  const [filterGrade, setFilterGrade] = useState("");

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    const adminRoles = ["admin", "superadmin", "school_admin"];
    const isAdmin =
      adminRoles.includes(user.role) || user.is_staff || user.is_superuser;
    if (!isAdmin) {
      router.replace("/dashboard");
    }
  }, [user, authLoading, router]);

  const fetchAll = useCallback(async () => {
    if (authLoading || !user) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        ...(filterSubject && { subject: filterSubject }),
        ...(filterGrade && { grade: filterGrade }),
        ...(search && { search }),
      }).toString();

      const [qRes, sRes, tRes, stRes] = await Promise.all([
        fetchWithAuth(`${API}/admin/questions/?${params}`),
        fetchWithAuth(`${API}/subjects/`),
        fetchWithAuth(`${API}/topics/`),
        fetchWithAuth(`${API}/admin/stats/`),
      ]);

      const [qData, sData, tData, stData] = await Promise.all([
        qRes.json(),
        sRes.json(),
        tRes.json(),
        stRes.json(),
      ]);

      setQuestions(Array.isArray(qData) ? qData : (qData.results ?? []));
      setSubjects(Array.isArray(sData) ? sData : []);
      setTopics(Array.isArray(tData) ? tData : []);
      setStats(stData);
    } catch (err) {
      console.error("Fetch error:", err);
      setToast({
        visible: true,
        message: "Failed to load data",
        type: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [authLoading, user, filterSubject, filterGrade, search]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  useEffect(() => {
    if (user?.role?.includes("admin")) {
      // Make sure history entry is clean
      window.history.replaceState(null, "", "/admin");
    } else {
      window.history.replaceState(null, "", "/dashboard");
    }
  }, [user]);

  const handleDelete = (id) => {
    setConfirmModal({
      open: true,
      message: "Delete this question permanently?",
      onConfirm: async () => {
        try {
          const res = await fetchWithAuth(`${API}/admin/questions/${id}/`, {
            method: "DELETE",
          });
          if (res.ok) {
            setToast({ visible: true, message: "Question deleted", type: "success" });
            fetchAll();
          } else {
            setToast({ visible: true, message: "Delete failed", type: "error" });
          }
        } catch {
          setToast({ visible: true, message: "Network error", type: "error" });
        }
      },
    });
  };

  const showToast = (msg, type = "success") => {
    setToast({ visible: true, message: msg, type });
    setTimeout(() => setToast((t) => ({ ...t, visible: false })), 3500);
  };

  if (authLoading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-600" />
      </div>
    );
  }

  const selectCls =
    "px-4 py-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none transition bg-white text-gray-700 text-sm";

  return (
    <div className="min-h-screen bg-gray-50">
      <Toast
        {...toast}
        onClose={() => setToast((t) => ({ ...t, visible: false }))}
      />
      {(showCreate || editQuestion) && (
        <QuestionForm
          question={editQuestion}
          onClose={() => {
            setShowCreate(false);
            setEditQuestion(null);
          }}
          onSaved={(_, { isNew }) => {
            fetchAll();
            showToast(isNew ? "Question added" : "Question saved");
          }}
        />
      )}
      <BulkImportModal
        open={showImport}
        onClose={() => setShowImport(false)}
        onDone={() => {
          fetchAll();
          showToast("Bulk import completed!");
        }}
      />
      {/* ── Header ── */}
      <header className="bg-[#14243A] border-b border-[#26384F] sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex items-center">
              <h1 className="text-lg font-semibold" style={{ color: "var(--text)" }}>Overview</h1>
              <span className="text-[#A9B9CC] text-xs ml-3 font-medium hidden sm:inline">
                Admin Panel
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowImport(true)}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-sm font-medium transition-all"
            >
              <Upload className="w-4 h-4" />
              <span className="hidden sm:inline">Import CSV</span>
            </button>
            <button
              onClick={() => setShowCreate(true)}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white text-emerald-700 hover:bg-emerald-50 text-sm font-semibold transition-all shadow-sm"
            >
              <Plus className="w-4 h-4" />
              New Question
            </button>
          </div>
        </div>
      </header>
      <AdminNavigation />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        <MarkerStatus />
        {/* ── Stats ── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label="Total Questions"
            value={stats?.total_questions}
            icon={BookOpen}
            gradient="emerald"
            delay={0}
          />
          {(user?.role === "superadmin" || user?.is_superuser) && (
            <>
              <StatCard
                label="Total Students"
                value={stats?.total_students}
                icon={Users}
                gradient="blue"
                delay={0.08}
              />
              <StatCard
                label="Subscribers"
                value={stats?.subscribed_students}
                icon={TrendingUp}
                gradient="amber"
                delay={0.16}
              />
            </>
          )}
          <StatCard
            label="Average Score"
            value={
              stats?.average_score ? `${Math.round(stats.average_score)}%` : "-"
            }
            icon={BarChart2}
            gradient="rose"
            delay={0.24}
          />
        </div>

        {/* ── Quick Actions ── */}
        <div>
          <h2 className="text-lg font-bold text-gray-900 mb-4">
            Quick Actions
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <Link href="/admin/questions">
              <div className="bg-white p-5 rounded-xl border border-gray-200 hover:shadow-lg hover:border-emerald-200 transition-all cursor-pointer group">
                <FileQuestion className="w-7 h-7 text-emerald-600 mb-3" />
                <h3 className="font-bold text-gray-900 mb-1">
                  Manage Questions
                </h3>
                <p className="text-sm text-gray-500">
                  View, edit, and create questions
                </p>
              </div>
            </Link>

            <Link href="/admin/bulk-upload">
              <div className="bg-white p-5 rounded-xl border border-gray-200 hover:shadow-lg hover:border-blue-200 transition-all cursor-pointer group">
                <Upload className="w-7 h-7 text-blue-600 mb-3" />
                <h3 className="font-bold text-gray-900 mb-1">Bulk Upload</h3>
                <p className="text-sm text-gray-500">
                  Upload PDFs with questions
                </p>
              </div>
            </Link>

            <Link href="/admin/quizzes">
              <div className="bg-white p-5 rounded-xl border border-gray-200 hover:shadow-lg hover:border-purple-200 transition-all cursor-pointer group">
                <ClipboardList className="w-7 h-7 text-purple-600 mb-3" />
                <h3 className="font-bold text-gray-900 mb-1">Manage Quizzes</h3>
                <p className="text-sm text-gray-500">
                  Create and organize quiz sets
                </p>
              </div>
            </Link>

            <Link href="/admin/passages">
              <div className="bg-white p-5 rounded-xl border border-gray-200 hover:shadow-lg hover:border-teal-200 transition-all cursor-pointer group">
                <BookOpen className="w-7 h-7 text-teal-600 mb-3" />
                <h3 className="font-bold text-gray-900 mb-1">Passages</h3>
                <p className="text-sm text-gray-500">
                  Reading passages for comprehension questions
                </p>
              </div>
            </Link>

            <Link href="/admin/topics">
              <div className="bg-white p-5 rounded-xl border border-gray-200 hover:shadow-lg hover:border-emerald-200 transition-all cursor-pointer group">
                <Layers className="w-7 h-7 text-emerald-600 mb-3" />
                <h3 className="font-bold text-gray-900 mb-1">Topics &amp; Sub-strands</h3>
                <p className="text-sm text-gray-500">
                  Manage curriculum topics and sub-strands
                </p>
              </div>
            </Link>

            <Link href="/admin/analytics">
              <div className="bg-white p-5 rounded-xl border border-gray-200 hover:shadow-lg hover:border-orange-200 transition-all cursor-pointer group">
                <BarChart3 className="w-7 h-7 text-orange-600 mb-3" />
                <h3 className="font-bold text-gray-900 mb-1">Analytics</h3>
                <p className="text-sm text-gray-500">
                  View performance reports
                </p>
              </div>
            </Link>
          </div>
        </div>

        {/* ── AI Grading health + cost ── */}
        <div className="mt-6">
          <AdminGradingPanel />
        </div>

        {/* ── Payments (superadmin only) ── */}
        {(user?.role === "superadmin" || user?.is_superuser) && (
          <AdminPaymentsPanel />
        )}

        {/* ── Library Stats ── */}
        <GroupedStatsPanel
          onFilter={(subjectId, grade) => {
            setFilterSubject(String(subjectId));
            setFilterGrade(String(grade));
            document
              .querySelector("table")
              ?.scrollIntoView({ behavior: "smooth" });
          }}
        />

        {/* ── Questions Table ── */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-gray-100 flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
            <h2 className="text-base font-bold text-gray-900">Questions</h2>
            <div className="flex flex-wrap gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:flex-none min-w-[200px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
                <input
                  type="text"
                  placeholder="Search questions…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2.5 border border-gray-200 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none transition text-gray-700 text-sm"
                />
              </div>
              <select
                value={filterSubject}
                onChange={(e) => setFilterSubject(e.target.value)}
                className={`${selectCls} min-w-[140px]`}
              >
                <option value="">All Learning Areas</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <select
                value={filterGrade}
                onChange={(e) => setFilterGrade(e.target.value)}
                className={`${selectCls} min-w-[120px]`}
              >
                <option value="">All Grades</option>
                {[4, 5, 6, 7, 8, 9, 10, 11, 12].map((g) => (
                  <option key={g} value={g}>
                    Grade {g}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loading ? (
            <div className="flex justify-center items-center py-28">
              <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-emerald-500" />
            </div>
          ) : questions.length === 0 ? (
            <div className="text-center py-28 px-8">
              <div className="w-16 h-16 rounded-2xl bg-gray-100 flex items-center justify-center mx-auto mb-5">
                <BookOpen className="w-8 h-8 text-gray-300" />
              </div>
              <h3 className="text-lg font-bold text-gray-700 mb-2">
                No questions yet
              </h3>
              <p className="text-gray-400 text-sm mb-7 max-w-xs mx-auto">
                Start building your question library - create questions or
                import from CSV
              </p>
              <div className="flex flex-col sm:flex-row gap-3 justify-center">
                <button
                  onClick={() => setShowCreate(true)}
                  className="flex items-center justify-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold transition-all"
                >
                  <Plus className="w-4 h-4" /> Create Question
                </button>
                <button
                  onClick={() => setShowImport(true)}
                  className="flex items-center justify-center gap-2 px-5 py-2.5 border border-gray-200 hover:bg-gray-50 text-gray-700 rounded-xl text-sm font-semibold transition-all"
                >
                  <Upload className="w-4 h-4" /> Import CSV
                </button>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="bg-gray-50">
                    <th className="text-left px-6 py-3.5 text-xs font-semibold text-gray-500 uppercase tracking-wide w-16">
                      Image
                    </th>
                    <th className="text-left px-6 py-3.5 text-xs font-semibold text-gray-500 uppercase tracking-wide">
                      Question
                    </th>
                    <th className="text-left px-6 py-3.5 text-xs font-semibold text-gray-500 uppercase tracking-wide">
                      Learning Area / Strand
                    </th>
                    <th className="text-left px-6 py-3.5 text-xs font-semibold text-gray-500 uppercase tracking-wide">
                      Grade
                    </th>
                    <th className="text-left px-6 py-3.5 text-xs font-semibold text-gray-500 uppercase tracking-wide">
                      Type
                    </th>
                    <th className="text-left px-6 py-3.5 text-xs font-semibold text-gray-500 uppercase tracking-wide">
                      Difficulty
                    </th>
                    <th className="text-right px-6 py-3.5 text-xs font-semibold text-gray-500 uppercase tracking-wide">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {questions.map((q, i) => (
                    <motion.tr
                      key={q.id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: i * 0.02 }}
                      className="hover:bg-gray-50/70 transition-colors group"
                    >
                      <td className="px-6 py-4">
                        {q.question_image_url ? (
                          <img
                            src={q.question_image_url}
                            alt="Q"
                            className="w-16 h-16 object-cover rounded-lg border border-gray-200"
                          />
                        ) : (
                          <div className="w-16 h-16 bg-gray-100 rounded-lg flex items-center justify-center text-gray-400 text-xs">
                            No image
                          </div>
                        )}
                      </td>
                      <td className="px-6 py-4 max-w-xs">
                        <p className="text-sm font-medium text-gray-900 line-clamp-2 leading-snug">
                          {q.question_text}
                        </p>
                      </td>

                      <td className="px-6 py-4">
                        <div>
                          <span className="text-sm font-semibold text-gray-800">
                            {q.subject_name}
                          </span>
                          {q.topic_name && (
                            <p className="text-xs text-gray-400 mt-0.5">
                              {q.topic_name}
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
                          Grade {q.grade}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <TypeBadge type={q.question_type || "mcq"} />
                      </td>
                      <td className="px-6 py-4">
                        <DifficultyBadge difficulty={q.difficulty} />
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-1 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100 transition-opacity">
                          <button
                            onClick={() => setEditQuestion(q)}
                            className="w-8 h-8 flex items-center justify-center text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition"
                          >
                            <Edit className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDelete(q.id)}
                            className="w-8 h-8 flex items-center justify-center text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </motion.tr>
                  ))}
                </tbody>
              </table>

              <div className="px-6 py-4 border-t border-gray-50 bg-gray-50/30 flex items-center justify-between">
                <p className="text-xs text-gray-400">
                  Showing{" "}
                  <span className="font-semibold text-gray-600">
                    {questions.length}
                  </span>{" "}
                  question{questions.length !== 1 ? "s" : ""}
                </p>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* ── Confirm Modal ── */}
      {confirmModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm px-4" onClick={() => setConfirmModal({ open: false, message: "", onConfirm: null })}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6" onClick={e => e.stopPropagation()}>
            <p className="text-gray-800 font-semibold text-center mb-6">{confirmModal.message}</p>
            <div className="flex gap-3">
              <button onClick={() => setConfirmModal({ open: false, message: "", onConfirm: null })} className="flex-1 py-2.5 rounded-xl border-2 border-gray-200 text-gray-700 font-semibold text-sm hover:bg-gray-50 transition">Cancel</button>
              <button onClick={() => { confirmModal.onConfirm(); setConfirmModal({ open: false, message: "", onConfirm: null }); }} className="flex-1 py-2.5 rounded-xl bg-red-600 text-white font-semibold text-sm hover:bg-red-700 transition">Confirm</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
