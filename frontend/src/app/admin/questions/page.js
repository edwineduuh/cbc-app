"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter } from "next/navigation";
import { fetchWithAuth } from "@/lib/api";
import { motion, AnimatePresence } from "framer-motion";
import Toast from "@/components/ui/Toast";
import QuestionForm from "@/components/admin/QuestionForm";
import {
  Plus,
  Upload,
  Search,
  Edit,
  Copy,
  Trash2,
  FileDown,
  X,
  Check,
  ChevronDown,
  ChevronRight,
  BookOpen,
  Filter,
  Hash,
  BarChart3,
  Loader2,
  Image as ImageIcon,
  Eye,
  EyeOff,
} from "lucide-react";

const API =
  process.env.NEXT_PUBLIC_API_URL ||
  "https://cbc-backend-production-c82c8087.up.railway.app/api";
const ALLOWED_ROLES = ["teacher", "admin", "superadmin", "school_admin"];
const GRADES = [4, 5, 6, 7, 8, 9, 10, 11, 12];
const DIFFICULTIES = ["easy", "medium", "hard"];
const QUESTION_TYPES = [
  { value: "mcq", label: "Multiple Choice" },
  { value: "fill_blank", label: "Fill in Blank" },
  { value: "math", label: "Math" },
  { value: "structured", label: "Structured" },
  { value: "essay", label: "Essay" },
  { value: "table", label: "Table" },
  { value: "multipart", label: "Multipart" },
  { value: "financial_statement", label: "Financial Statement" },
];
const DIFFICULTY_COLORS = {
  easy: "bg-green-100 text-green-700 border-green-200",
  medium: "bg-amber-100 text-amber-700 border-amber-200",
  hard: "bg-red-100 text-red-700 border-red-200",
};
const TYPE_COLORS = {
  mcq: "bg-blue-100 text-blue-700",
  fill_blank: "bg-purple-100 text-purple-700",
  math: "bg-indigo-100 text-indigo-700",
  structured: "bg-teal-100 text-teal-700",
  essay: "bg-pink-100 text-pink-700",
  table: "bg-orange-100 text-orange-700",
};
const GRADE_COLORS = [
  "from-blue-500 to-blue-600",
  "from-emerald-500 to-emerald-600",
  "from-violet-500 to-violet-600",
  "from-amber-500 to-amber-600",
  "from-rose-500 to-rose-600",
  "from-cyan-500 to-cyan-600",
  "from-fuchsia-500 to-fuchsia-600",
  "from-lime-500 to-lime-600",
  "from-orange-500 to-orange-600",
];

export default function QuestionManagementPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [subjects, setSubjects] = useState([]);
  const [topics, setTopics] = useState([]);
  const [questions, setQuestions] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [expandedGrades, setExpandedGrades] = useState({});
  const [expandedSubjects, setExpandedSubjects] = useState({});
  const [showFilters, setShowFilters] = useState(false);
  const [showAnswers, setShowAnswers] = useState({});

  const [filters, setFilters] = useState({
    subject: "",
    grade: "",
    topic: "",
    type: "",
    search: "",
  });

  const [form, setForm] = useState(null); // {} = new, { question } = edit, { copyOf } = copy
  const [loadingMore, setLoadingMore] = useState(false);
  const [showBulkImport, setShowBulkImport] = useState(false);

  // ── Substrand manager modal state ──────────────────────────────
  const [showSubstrandModal, setShowSubstrandModal] = useState(false);
  const [sm, setSm] = useState({
    subject: "",
    grade: "",
    topic: "",
    substrands: [],
    loading: false,
    saving: false,
    newName: "",
    newOrder: "",
    editId: null,
    editName: "",
  });
  const smSet = (patch) => setSm((prev) => ({ ...prev, ...patch }));

  // ── Topic manager modal state ───────────────────────────────────
  const [showTopicModal, setShowTopicModal] = useState(false);
  const [tm, setTm] = useState({
    subject: "",
    grade: "",
    topicList: [],
    loading: false,
    saving: false,
    newName: "",
    newDesc: "",
    newOrder: "",
    editId: null,
    editName: "",
  });
  const tmSet = (patch) => setTm((prev) => ({ ...prev, ...patch }));
  const [csvFile, setCsvFile] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [toast, setToast] = useState({
    show: false,
    message: "",
    type: "success",
  });
  const [confirmModal, setConfirmModal] = useState({
    open: false,
    message: "",
    onConfirm: null,
  });

  useEffect(() => {
    if (authLoading) return;
    if (!user || !ALLOWED_ROLES.includes(user.role)) {
      router.push("/dashboard");
    }
  }, [user, authLoading, router]);

  useEffect(() => {
    if (authLoading || !user) return;
    const loadMeta = async () => {
      try {
        const [subRes, topRes] = await Promise.all([
          fetchWithAuth(`${API}/subjects/`),
          fetchWithAuth(`${API}/topics/`),
        ]);
        if (subRes.ok) {
          const data = await subRes.json();
          setSubjects(Array.isArray(data) ? data : data.results || []);
        }
        if (topRes.ok) {
          const data = await topRes.json();
          setTopics(Array.isArray(data) ? data : data.results || []);
        }
      } catch (err) {
        console.error("Failed to load metadata:", err);
      }
    };
    loadMeta();
  }, [authLoading, user]);

  // The server sends at most 500 at a time.
  const fetchPage = useCallback(
    async (page) => {
      const params = new URLSearchParams({ page_size: "500", page: String(page) });
      Object.entries(filters).forEach(([k, v]) => v && params.append(k, v));
      const res = await fetchWithAuth(
        `${API}/admin/questions/manage/?${params}`,
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const list = Array.isArray(data) ? data : data.results || [];
      return { list, count: data.count || list.length };
    },
    [filters],
  );

  const loadQuestions = useCallback(async () => {
    setLoading(true);
    try {
      const { list, count } = await fetchPage(1);
      setQuestions(list);
      setTotalCount(count);
    } catch (err) {
      console.error("Load questions failed:", err);
      setQuestions([]);
      setTotalCount(0);
    } finally {
      setLoading(false);
    }
  }, [fetchPage]);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const { list, count } = await fetchPage(
        Math.floor(questions.length / 500) + 1,
      );
      setQuestions((prev) => {
        const seen = new Set(prev.map((q) => q.id));
        return [...prev, ...list.filter((q) => !seen.has(q.id))];
      });
      setTotalCount(count);
    } catch {
      showToast("Could not load more. Try again.", "error");
    }
    setLoadingMore(false);
  };

  // Typing in the search box waits for a pause before asking the server.
  useEffect(() => {
    if (authLoading || !user) return undefined;
    const t = setTimeout(loadQuestions, filters.search ? 400 : 0);
    return () => clearTimeout(t);
  }, [authLoading, user, loadQuestions, filters.search]);

  // Put the saved question straight into the list: no waiting for 500 to reload.
  const onQuestionSaved = (saved, { isNew }) => {
    setQuestions((prev) =>
      isNew
        ? [saved, ...prev]
        : prev.map((q) => (q.id === saved.id ? { ...q, ...saved } : q)),
    );
    if (isNew) setTotalCount((n) => n + 1);
    showToast(isNew ? "Question added" : "Question saved");
  };

  const groupedQuestions = useMemo(() => {
    const grouped = {};
    questions.forEach((q) => {
      const grade = q.grade || "Unknown";
      const subject = q.subject_name || "Uncategorized";
      if (!grouped[grade]) grouped[grade] = {};
      if (!grouped[grade][subject]) grouped[grade][subject] = [];
      grouped[grade][subject].push(q);
    });
    return grouped;
  }, [questions]);

  const stats = useMemo(() => {
    const byDifficulty = { easy: 0, medium: 0, hard: 0 };
    questions.forEach((q) => {
      byDifficulty[q.difficulty] = (byDifficulty[q.difficulty] || 0) + 1;
    });
    return { byDifficulty };
  }, [questions]);

  const toggleGrade = (grade) =>
    setExpandedGrades((prev) => ({ ...prev, [grade]: !prev[grade] }));
  const toggleSubject = (key) =>
    setExpandedSubjects((prev) => ({ ...prev, [key]: !prev[key] }));
  const toggleAnswer = (id) =>
    setShowAnswers((prev) => ({ ...prev, [id]: !prev[id] }));

  useEffect(() => {
    if (questions.length > 0) {
      setExpandedGrades((prev) => {
        if (Object.keys(prev).length > 0) return prev;
        const grades = {};
        Object.keys(groupedQuestions).forEach((g) => {
          grades[g] = true;
        });
        return grades;
      });
    }
  }, [questions, groupedQuestions]);

  const showToast = (message, type = "success") => {
    setToast({ show: true, message, type });
    setTimeout(() => setToast((t) => ({ ...t, show: false })), 4000);
  };

  // ── Substrand manager helpers ───────────────────────────────────
  const loadSmSubstrands = async (topicId) => {
    if (!topicId) {
      smSet({ substrands: [] });
      return;
    }
    smSet({ loading: true });
    try {
      const r = await fetchWithAuth(
        `${API}/admin/substrands/?topic=${topicId}`,
      );
      const d = await r.json();
      smSet({
        substrands: Array.isArray(d) ? d : d.results || [],
        loading: false,
      });
    } catch {
      smSet({ loading: false });
    }
  };

  const handleSmCreate = async () => {
    if (!sm.newName.trim() || !sm.topic) return;
    smSet({ saving: true });
    try {
      const r = await fetchWithAuth(`${API}/admin/substrands/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: parseInt(sm.topic),
          name: sm.newName.trim(),
          order:
            sm.newOrder !== "" ? parseInt(sm.newOrder) : sm.substrands.length,
        }),
      });
      if (r.ok) {
        smSet({ newName: "", newOrder: "", saving: false });
        loadSmSubstrands(sm.topic);
      } else {
        const err = await r.json();
        showToast(
          err.name?.[0] || err.detail || "Could not create substrand",
          "error",
        );
        smSet({ saving: false });
      }
    } catch {
      smSet({ saving: false });
    }
  };

  const handleSmUpdate = async () => {
    if (!sm.editName.trim()) return;
    smSet({ saving: true });
    try {
      const r = await fetchWithAuth(`${API}/admin/substrands/${sm.editId}/`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: sm.editName.trim() }),
      });
      if (r.ok) {
        smSet({ editId: null, editName: "", saving: false });
        loadSmSubstrands(sm.topic);
      } else {
        showToast("Could not update substrand", "error");
        smSet({ saving: false });
      }
    } catch {
      smSet({ saving: false });
    }
  };

  const handleSmDelete = (id) => {
    setConfirmModal({
      open: true,
      message:
        "Delete this substrand? Questions tagged to it will be untagged.",
      onConfirm: async () => {
        await fetchWithAuth(`${API}/admin/substrands/${id}/`, {
          method: "DELETE",
        });
        loadSmSubstrands(sm.topic);
      },
    });
  };

  // ── Topic manager helpers ───────────────────────────────────────
  const loadTmTopics = async (subject, grade) => {
    tmSet({ loading: true, topicList: [] });
    try {
      const params = new URLSearchParams();
      if (subject) params.set("subject", subject);
      if (grade) params.set("grade", grade);
      const r = await fetchWithAuth(`${API}/admin/topics/?${params}`);
      if (!r.ok) {
        showToast(`Topics endpoint error: HTTP ${r.status}`, "error");
        tmSet({ loading: false });
        return;
      }
      const d = await r.json();
      tmSet({
        topicList: Array.isArray(d) ? d : d.results || [],
        loading: false,
      });
    } catch (e) {
      showToast(e?.message || "Failed to load topics", "error");
      tmSet({ loading: false });
    }
  };

  const reloadTopicsGlobal = async () => {
    const r = await fetchWithAuth(`${API}/topics/`);
    if (r.ok) {
      const d = await r.json();
      setTopics(Array.isArray(d) ? d : d.results || []);
    }
  };

  const handleTmCreate = async () => {
    if (!tm.newName.trim() || !tm.subject || !tm.grade) return;
    tmSet({ saving: true });
    try {
      const r = await fetchWithAuth(`${API}/admin/topics/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: parseInt(tm.subject),
          grade: parseInt(tm.grade),
          name: tm.newName.trim(),
          description: tm.newDesc.trim(),
          order:
            tm.newOrder !== "" ? parseInt(tm.newOrder) : tm.topicList.length,
        }),
      });
      if (r.ok) {
        tmSet({ newName: "", newDesc: "", newOrder: "", saving: false });
        loadTmTopics(tm.subject, tm.grade);
        reloadTopicsGlobal();
        showToast("Topic created!", "success");
      } else {
        const text = await r.text();
        let msg = `HTTP ${r.status}`;
        try {
          const err = JSON.parse(text);
          msg =
            err.name?.[0] ||
            err.detail ||
            Object.values(err).flat().join(" ") ||
            msg;
        } catch {
          /* non-JSON response */
        }
        showToast(msg, "error");
        tmSet({ saving: false });
      }
    } catch (e) {
      showToast(e?.message || "Network error", "error");
      tmSet({ saving: false });
    }
  };

  const handleTmUpdate = async () => {
    if (!tm.editName.trim()) return;
    tmSet({ saving: true });
    try {
      const r = await fetchWithAuth(`${API}/admin/topics/${tm.editId}/`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: tm.editName.trim() }),
      });
      if (r.ok) {
        tmSet({ editId: null, editName: "", saving: false });
        loadTmTopics(tm.subject, tm.grade);
        reloadTopicsGlobal();
      } else {
        showToast("Could not update topic", "error");
        tmSet({ saving: false });
      }
    } catch {
      tmSet({ saving: false });
    }
  };

  const handleTmDelete = (id) => {
    setConfirmModal({
      open: true,
      message:
        "Delete this topic? Sub-strands and question tags will be removed.",
      onConfirm: async () => {
        await fetchWithAuth(`${API}/admin/topics/${id}/`, { method: "DELETE" });
        loadTmTopics(tm.subject, tm.grade);
        reloadTopicsGlobal();
      },
    });
  };

  const handleDeleteQuestion = (questionId) => {
    setConfirmModal({
      open: true,
      message:
        "Are you sure you want to delete this question? This cannot be undone.",
      onConfirm: async () => {
        try {
          const res = await fetchWithAuth(
            `${API}/admin/questions/${questionId}/`,
            {
              method: "DELETE",
            },
          );
          if (res.ok) {
            showToast("Question deleted");
            setQuestions((prev) => prev.filter((q) => q.id !== questionId));
            setTotalCount((n) => n - 1);
          } else {
            showToast("Error deleting question", "error");
          }
        } catch (err) {
          showToast("Error deleting question", "error");
        }
      },
    });
  };

  const handleBulkImport = async (e) => {
    e.preventDefault();
    if (!csvFile) {
      showToast("Please select a CSV file", "error");
      return;
    }
    setActionLoading(true);
    const fd = new FormData();
    fd.append("file", csvFile);
    try {
      const res = await fetchWithAuth(`${API}/admin/questions/bulk-import/`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (res.ok) {
        showToast(data.message || "Questions imported!");
        setShowBulkImport(false);
        setCsvFile(null);
        loadQuestions();
      } else {
        showToast(data.error || "Import failed", "error");
      }
    } catch (err) {
      showToast("Error importing questions", "error");
    }
    setActionLoading(false);
  };

  const downloadTemplate = () => {
    const csv =
      "subject_name,topic_name,grade,question_text,option_a,option_b,option_c,option_d,correct_answer,explanation,difficulty\nMathematics,Numbers,8,What is 2+2?,2,3,4,5,C,Addition is combining numbers,easy";
    const blob = new Blob([csv], { type: "text/csv" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "question_template.csv";
    a.click();
    window.URL.revokeObjectURL(url);
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-emerald-600" />
      </div>
    );
  }
  if (!user || !ALLOWED_ROLES.includes(user.role)) return null;

  const sortedGrades = Object.keys(groupedQuestions).sort((a, b) => a - b);

  return (
    <>
      <Toast
        message={toast.message}
        type={toast.type}
        visible={toast.show}
        onClose={() => setToast((t) => ({ ...t, show: false }))}
      />
      <div className="min-h-screen bg-gray-50">
        {/* Header */}
        <div className="bg-white border-b sticky top-0 z-30">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-gray-900">
                  Question Bank
                </h1>
                <p className="text-sm text-gray-500 mt-0.5">
                  {totalCount} question{totalCount !== 1 ? "s" : ""} total
                  {filters.subject ||
                  filters.grade ||
                  filters.topic ||
                  filters.search
                    ? " (filtered)"
                    : ""}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => setShowFilters(!showFilters)}
                  className={`inline-flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg border transition-colors ${showFilters ? "bg-emerald-50 border-emerald-300 text-emerald-700" : "bg-white border-gray-300 text-gray-700 hover:bg-gray-50"}`}
                >
                  <Filter className="w-4 h-4" />
                  Filters
                </button>
                <button
                  onClick={() => setShowBulkImport(true)}
                  className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 transition-colors"
                >
                  <Upload className="w-4 h-4" />
                  Import CSV
                </button>
                <button
                  onClick={() => setShowTopicModal(true)}
                  className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-colors"
                >
                  Topics
                </button>
                <button
                  onClick={() => setShowSubstrandModal(true)}
                  className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-lg border border-indigo-300 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 transition-colors"
                >
                  Substrands
                </button>
                <button
                  onClick={() => setForm({})}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 transition-colors shadow-sm"
                >
                  <Plus className="w-4 h-4" />
                  New Question
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {/* Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
            <StatBox
              icon={<Hash className="w-5 h-5 text-emerald-600" />}
              bg="bg-emerald-100"
              value={totalCount}
              label="Total Questions"
            />
            <StatBox
              icon={<BarChart3 className="w-5 h-5 text-green-600" />}
              bg="bg-green-100"
              value={stats.byDifficulty.easy}
              label="Easy"
            />
            <StatBox
              icon={<BarChart3 className="w-5 h-5 text-amber-600" />}
              bg="bg-amber-100"
              value={stats.byDifficulty.medium}
              label="Medium"
            />
            <StatBox
              icon={<BarChart3 className="w-5 h-5 text-red-600" />}
              bg="bg-red-100"
              value={stats.byDifficulty.hard}
              label="Hard"
            />
          </div>

          {/* Filters */}
          <AnimatePresence>
            {showFilters && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden mb-6"
              >
                <div className="bg-white rounded-xl border p-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
                      <input
                        type="text"
                        placeholder="Search questions..."
                        value={filters.search}
                        onChange={(e) =>
                          setFilters({ ...filters, search: e.target.value })
                        }
                        className="w-full pl-10 pr-4 py-2.5 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                      />
                    </div>
                    <select
                      value={filters.subject}
                      onChange={(e) =>
                        setFilters({ ...filters, subject: e.target.value })
                      }
                      className="px-3 py-2.5 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                    >
                      <option value="">All Learning Areas</option>
                      {subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={filters.grade}
                      onChange={(e) =>
                        setFilters({ ...filters, grade: e.target.value })
                      }
                      className="px-3 py-2.5 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                    >
                      <option value="">All Grades</option>
                      {GRADES.map((g) => (
                        <option key={g} value={g}>
                          Grade {g}
                        </option>
                      ))}
                    </select>
                    <select
                      value={filters.topic}
                      onChange={(e) =>
                        setFilters({ ...filters, topic: e.target.value })
                      }
                      className="px-3 py-2.5 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                    >
                      <option value="">All Topics</option>
                      {topics
                        .filter(
                          (t) =>
                            (!filters.subject ||
                              t.subject == filters.subject) &&
                            (!filters.grade || t.grade == filters.grade),
                        )
                        .map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                    </select>
                    <select
                      value={filters.type}
                      onChange={(e) =>
                        setFilters({ ...filters, type: e.target.value })
                      }
                      className="px-3 py-2.5 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                    >
                      <option value="">All Types</option>
                      {QUESTION_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  {(filters.subject ||
                    filters.grade ||
                    filters.topic ||
                    filters.type ||
                    filters.search) && (
                    <div className="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t">
                      <span className="text-xs text-gray-500">Active:</span>
                      {filters.search && (
                        <FilterTag
                          label={`"${filters.search}"`}
                          color="bg-gray-100 text-gray-700"
                          onRemove={() =>
                            setFilters({ ...filters, search: "" })
                          }
                        />
                      )}
                      {filters.subject && (
                        <FilterTag
                          label={
                            subjects.find((s) => s.id == filters.subject)
                              ?.name || "Subject"
                          }
                          color="bg-blue-100 text-blue-700"
                          onRemove={() =>
                            setFilters({ ...filters, subject: "" })
                          }
                        />
                      )}
                      {filters.grade && (
                        <FilterTag
                          label={`Grade ${filters.grade}`}
                          color="bg-emerald-100 text-emerald-700"
                          onRemove={() => setFilters({ ...filters, grade: "" })}
                        />
                      )}
                      {filters.topic && (
                        <FilterTag
                          label={
                            topics.find((t) => t.id == filters.topic)?.name ||
                            "Topic"
                          }
                          color="bg-amber-100 text-amber-700"
                          onRemove={() => setFilters({ ...filters, topic: "" })}
                        />
                      )}
                      {filters.type && (
                        <FilterTag
                          label={
                            QUESTION_TYPES.find((t) => t.value === filters.type)
                              ?.label || filters.type
                          }
                          color="bg-purple-100 text-purple-700"
                          onRemove={() => setFilters({ ...filters, type: "" })}
                        />
                      )}
                      <button
                        onClick={() =>
                          setFilters({
                            subject: "",
                            grade: "",
                            topic: "",
                            type: "",
                            search: "",
                          })
                        }
                        className="text-xs text-red-600 hover:text-red-700 font-medium ml-2"
                      >
                        Clear all
                      </button>
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Loading */}
          {loading ? (
            <div className="space-y-4">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="bg-white rounded-xl border p-6 animate-pulse"
                >
                  <div className="flex items-center gap-3 mb-4">
                    <div className="w-24 h-8 bg-gray-200 rounded-lg" />
                    <div className="w-16 h-6 bg-gray-100 rounded" />
                  </div>
                  <div className="space-y-3">
                    {[1, 2, 3].map((j) => (
                      <div key={j} className="h-20 bg-gray-100 rounded-lg" />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : questions.length === 0 ? (
            <div className="bg-white rounded-xl border text-center py-16 px-6">
              <div className="w-20 h-20 bg-emerald-50 rounded-2xl flex items-center justify-center mx-auto mb-6">
                <BookOpen className="w-10 h-10 text-emerald-400" />
              </div>
              <h3 className="text-xl font-semibold text-gray-900 mb-2">
                No questions found
              </h3>
              <p className="text-gray-500 mb-8 max-w-md mx-auto">
                {filters.subject ||
                filters.grade ||
                filters.topic ||
                filters.search
                  ? "No questions match your current filters. Try adjusting your search criteria."
                  : "Start building your question bank by creating questions or importing from a CSV file."}
              </p>
              <div className="flex items-center justify-center gap-3">
                {(filters.subject ||
                  filters.grade ||
                  filters.topic ||
                  filters.search) && (
                  <button
                    onClick={() =>
                      setFilters({
                        subject: "",
                        grade: "",
                        topic: "",
                        type: "",
                        search: "",
                      })
                    }
                    className="px-4 py-2 text-sm font-medium border border-gray-300 rounded-lg hover:bg-gray-50"
                  >
                    Clear Filters
                  </button>
                )}
                <button
                  onClick={() => setForm({})}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-emerald-600 text-white rounded-lg hover:bg-emerald-700"
                >
                  <Plus className="w-4 h-4" />
                  Create Question
                </button>
                <button
                  onClick={() => setShowBulkImport(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium border border-gray-300 rounded-lg hover:bg-gray-50"
                >
                  <Upload className="w-4 h-4" />
                  Import CSV
                </button>
                <button
                  onClick={() => setShowSubstrandModal(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium border border-indigo-300 bg-indigo-50 text-indigo-700 rounded-lg hover:bg-indigo-100"
                >
                  Substrands
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {sortedGrades.map((grade, gi) => {
                const subjectsInGrade = groupedQuestions[grade];
                const gradeTotal = Object.values(subjectsInGrade).reduce(
                  (sum, qs) => sum + qs.length,
                  0,
                );
                const sortedSubjectNames = Object.keys(subjectsInGrade).sort();
                const isGradeExpanded = expandedGrades[grade] !== false;
                const colorClass = GRADE_COLORS[gi % GRADE_COLORS.length];
                return (
                  <div
                    key={grade}
                    className="bg-white rounded-xl border overflow-hidden"
                  >
                    <button
                      onClick={() => toggleGrade(grade)}
                      className="w-full flex items-center justify-between p-4 hover:bg-gray-50 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className={`bg-linear-to-r ${colorClass} text-white text-sm font-bold px-4 py-2 rounded-lg shadow-sm`}
                        >
                          Grade {grade}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm text-gray-600 font-medium">
                            {gradeTotal} question{gradeTotal !== 1 ? "s" : ""}
                          </span>
                          <span className="text-xs text-gray-400">&bull;</span>
                          <span className="text-sm text-gray-400">
                            {sortedSubjectNames.length} learning area
                            {sortedSubjectNames.length !== 1 ? "s" : ""}
                          </span>
                        </div>
                      </div>
                      {isGradeExpanded ? (
                        <ChevronDown className="w-5 h-5 text-gray-400" />
                      ) : (
                        <ChevronRight className="w-5 h-5 text-gray-400" />
                      )}
                    </button>
                    <AnimatePresence>
                      {isGradeExpanded && (
                        <motion.div
                          initial={{ height: 0 }}
                          animate={{ height: "auto" }}
                          exit={{ height: 0 }}
                          className="overflow-hidden"
                        >
                          <div className="border-t">
                            {sortedSubjectNames.map((subjectName) => {
                              const subjectQuestions =
                                subjectsInGrade[subjectName];
                              const subKey = `${grade}-${subjectName}`;
                              const isSubExpanded =
                                expandedSubjects[subKey] !== false;
                              const byStrand = {};
                              subjectQuestions.forEach((q) => {
                                const strand = q.topic_name || "General";
                                if (!byStrand[strand]) byStrand[strand] = [];
                                byStrand[strand].push(q);
                              });
                              return (
                                <div
                                  key={subjectName}
                                  className="border-b last:border-b-0"
                                >
                                  <button
                                    onClick={() => toggleSubject(subKey)}
                                    className="w-full flex items-center justify-between px-6 py-3 hover:bg-gray-50 transition-colors bg-gray-50/50"
                                  >
                                    <div className="flex items-center gap-3">
                                      <BookOpen className="w-4 h-4 text-blue-500" />
                                      <span className="font-semibold text-gray-800 text-sm">
                                        {subjectName}
                                      </span>
                                      <span className="text-xs bg-blue-50 text-blue-600 px-2 py-0.5 rounded-full font-medium">
                                        {subjectQuestions.length} question
                                        {subjectQuestions.length !== 1
                                          ? "s"
                                          : ""}
                                      </span>
                                      {Object.keys(byStrand).length > 1 && (
                                        <span className="text-xs text-gray-400">
                                          {Object.keys(byStrand).length} strands
                                        </span>
                                      )}
                                    </div>
                                    {isSubExpanded ? (
                                      <ChevronDown className="w-4 h-4 text-gray-400" />
                                    ) : (
                                      <ChevronRight className="w-4 h-4 text-gray-400" />
                                    )}
                                  </button>
                                  <AnimatePresence>
                                    {isSubExpanded && (
                                      <motion.div
                                        initial={{ height: 0 }}
                                        animate={{ height: "auto" }}
                                        exit={{ height: 0 }}
                                        className="overflow-hidden"
                                      >
                                        {Object.keys(byStrand)
                                          .sort()
                                          .map((strandName) => (
                                            <div key={strandName}>
                                              {Object.keys(byStrand).length >
                                                1 && (
                                                <div className="px-8 py-2 bg-gray-50 border-t">
                                                  <span className="text-xs font-medium text-purple-600 uppercase tracking-wider">
                                                    {strandName}
                                                  </span>
                                                  <span className="text-xs text-gray-400 ml-2">
                                                    (
                                                    {
                                                      byStrand[strandName]
                                                        .length
                                                    }
                                                    )
                                                  </span>
                                                </div>
                                              )}
                                              <div className="divide-y divide-gray-100">
                                                {byStrand[strandName].map(
                                                  (q, qi) => (
                                                    <QuestionCard
                                                      key={q.id}
                                                      question={q}
                                                      index={qi}
                                                      showAnswer={
                                                        showAnswers[q.id]
                                                      }
                                                      onToggleAnswer={() =>
                                                        toggleAnswer(q.id)
                                                      }
                                                      onEdit={() => setForm({ question: q })}
                                                      onCopy={() => setForm({ copyOf: q })}
                                                      onDelete={() =>
                                                        handleDeleteQuestion(
                                                          q.id,
                                                        )
                                                      }
                                                    />
                                                  ),
                                                )}
                                              </div>
                                            </div>
                                          ))}
                                      </motion.div>
                                    )}
                                  </AnimatePresence>
                                </div>
                              );
                            })}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          )}
          {!loading && questions.length < totalCount && (
            <div className="mt-6 text-center">
              <p className="text-sm text-gray-500 mb-3">
                Showing {questions.length} of {totalCount}. Use the filters to
                find one faster.
              </p>
              <button
                onClick={loadMore}
                disabled={loadingMore}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold border border-gray-300 rounded-lg text-gray-700 disabled:opacity-50"
              >
                {loadingMore && <Loader2 className="w-4 h-4 animate-spin" />}
                Load 500 more
              </button>
            </div>
          )}
        </div>

        {/* New, edit or copy a question */}
        {form && (
          <QuestionForm
            question={form.question}
            copyOf={form.copyOf}
            onClose={() => setForm(null)}
            onSaved={onQuestionSaved}
          />
        )}

        {/* Bulk Import Modal */}
        <AnimatePresence>
          {showBulkImport && (
            <ModalOverlay onClose={() => setShowBulkImport(false)}>
              <div className="flex justify-between items-center mb-6">
                <h2 className="text-xl font-bold text-gray-900">
                  Bulk Import Questions
                </h2>
                <button
                  onClick={() => setShowBulkImport(false)}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6">
                <p className="text-sm text-blue-800 mb-3">
                  Upload a CSV file with your questions. Download the template
                  to see the required format.
                </p>
                <button
                  onClick={downloadTemplate}
                  className="inline-flex items-center gap-2 px-3 py-1.5 text-sm font-medium bg-white border border-blue-300 rounded-lg text-blue-700 hover:bg-blue-50"
                >
                  <FileDown className="w-4 h-4" />
                  Download Template
                </button>
              </div>
              <form onSubmit={handleBulkImport} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    CSV File
                  </label>
                  <div className="border-2 border-dashed border-gray-300 rounded-lg p-6 text-center hover:border-emerald-400 transition-colors">
                    <Upload className="w-8 h-8 text-gray-400 mx-auto mb-2" />
                    <input
                      type="file"
                      accept=".csv"
                      onChange={(e) => setCsvFile(e.target.files[0])}
                      className="w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100"
                    />
                    {csvFile && (
                      <p className="mt-2 text-sm text-emerald-600 font-medium">
                        {csvFile.name}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={actionLoading}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 text-white text-sm font-medium rounded-lg hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {actionLoading && (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    )}
                    Import Questions
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowBulkImport(false);
                      setCsvFile(null);
                    }}
                    className="flex-1 px-4 py-2.5 text-sm font-medium border border-gray-300 rounded-lg hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </ModalOverlay>
          )}
        </AnimatePresence>

        {/* Manage Topics Modal */}
        <AnimatePresence>
          {showTopicModal && (
            <ModalOverlay onClose={() => setShowTopicModal(false)}>
              <div className="flex justify-between items-center mb-6">
                <div>
                  <h2 className="text-xl font-bold text-gray-900">
                    Manage Topics
                  </h2>
                  <p className="text-sm text-gray-500 mt-0.5">
                    Add, edit or delete curriculum topics
                  </p>
                </div>
                <button
                  onClick={() => setShowTopicModal(false)}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Subject + Grade filter */}
              <div className="grid grid-cols-2 gap-3 mb-6">
                <SelectField
                  label="Learning Area"
                  name="tm_subject"
                  value={tm.subject}
                  onChange={(e) => {
                    tmSet({
                      subject: e.target.value,
                      grade: tm.grade,
                      topicList: [],
                      editId: null,
                      newName: "",
                    });
                    if (e.target.value && tm.grade)
                      loadTmTopics(e.target.value, tm.grade);
                  }}
                  options={subjects.map((s) => ({
                    value: s.id,
                    label: s.name,
                  }))}
                  placeholder="Select area"
                />
                <SelectField
                  label="Grade"
                  name="tm_grade"
                  value={tm.grade}
                  onChange={(e) => {
                    tmSet({
                      grade: e.target.value,
                      topicList: [],
                      editId: null,
                      newName: "",
                    });
                    if (tm.subject && e.target.value)
                      loadTmTopics(tm.subject, e.target.value);
                  }}
                  options={GRADES.map((g) => ({
                    value: g,
                    label: `Grade ${g}`,
                  }))}
                  placeholder="Select grade"
                />
              </div>

              {/* Topic list */}
              {tm.subject && tm.grade ? (
                <div className="border border-gray-200 rounded-xl overflow-hidden mb-4">
                  {tm.loading ? (
                    <div className="p-6 text-center text-sm text-gray-500">
                      Loading…
                    </div>
                  ) : tm.topicList.length === 0 ? (
                    <div className="p-6 text-center text-sm text-gray-400">
                      No topics yet - add one below
                    </div>
                  ) : (
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50 border-b border-gray-200">
                        <tr>
                          <th className="text-left px-4 py-2.5 font-semibold text-gray-600">
                            Topic
                          </th>
                          <th className="text-center px-4 py-2.5 font-semibold text-gray-600 w-20">
                            Order
                          </th>
                          <th className="w-28" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {tm.topicList.map((t) => (
                          <tr key={t.id} className="hover:bg-gray-50">
                            <td className="px-4 py-2.5">
                              {tm.editId === t.id ? (
                                <input
                                  autoFocus
                                  value={tm.editName}
                                  onChange={(e) =>
                                    tmSet({ editName: e.target.value })
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") handleTmUpdate();
                                    if (e.key === "Escape")
                                      tmSet({ editId: null, editName: "" });
                                  }}
                                  className="w-full px-2 py-1 text-sm border border-emerald-400 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                                />
                              ) : (
                                <span className="font-medium text-gray-800">
                                  {t.name}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-center text-gray-500">
                              {t.order}
                            </td>
                            <td className="px-4 py-2.5">
                              {tm.editId === t.id ? (
                                <div className="flex gap-1 justify-end">
                                  <button
                                    onClick={handleTmUpdate}
                                    disabled={tm.saving}
                                    className="px-3 py-1 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50"
                                  >
                                    Save
                                  </button>
                                  <button
                                    onClick={() =>
                                      tmSet({ editId: null, editName: "" })
                                    }
                                    className="px-3 py-1 text-xs font-semibold border border-gray-300 rounded-lg hover:bg-gray-50"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <div className="flex gap-1 justify-end">
                                  <button
                                    onClick={() =>
                                      tmSet({ editId: t.id, editName: t.name })
                                    }
                                    className="px-3 py-1 text-xs font-medium border border-gray-300 rounded-lg hover:bg-gray-50"
                                  >
                                    Edit
                                  </button>
                                  <button
                                    onClick={() => handleTmDelete(t.id)}
                                    className="px-3 py-1 text-xs font-medium border border-red-200 text-red-600 rounded-lg hover:bg-red-50"
                                  >
                                    Delete
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              ) : (
                <div className="border-2 border-dashed border-gray-200 rounded-xl p-8 text-center text-sm text-gray-400 mb-4">
                  Select a learning area and grade to manage topics
                </div>
              )}

              {/* Add new topic */}
              {tm.subject && tm.grade && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4">
                  <p className="text-xs font-semibold text-emerald-700 uppercase tracking-wide mb-3">
                    Add Topic
                  </p>
                  <div className="flex gap-3 items-end">
                    <div className="flex-1">
                      <label className="block text-xs font-medium text-gray-700 mb-1">
                        Name <span className="text-red-500">*</span>
                      </label>
                      <input
                        value={tm.newName}
                        onChange={(e) => tmSet({ newName: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleTmCreate();
                        }}
                        placeholder="e.g. Algebra"
                        className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                      />
                    </div>
                    <div className="w-24">
                      <label className="block text-xs font-medium text-gray-700 mb-1">
                        Order
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={tm.newOrder}
                        onChange={(e) => tmSet({ newOrder: e.target.value })}
                        placeholder="auto"
                        className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                      />
                    </div>
                    <button
                      onClick={handleTmCreate}
                      disabled={tm.saving || !tm.newName.trim()}
                      className="px-5 py-2 text-sm font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50 transition-colors"
                    >
                      {tm.saving ? "Adding…" : "Add"}
                    </button>
                  </div>
                </div>
              )}
            </ModalOverlay>
          )}
        </AnimatePresence>

        {/* Manage Substrands Modal */}
        <AnimatePresence>
          {showSubstrandModal && (
            <ModalOverlay onClose={() => setShowSubstrandModal(false)}>
              <div className="flex justify-between items-center mb-6">
                <div>
                  <h2 className="text-xl font-bold text-gray-900">
                    Manage Substrands
                  </h2>
                  <p className="text-sm text-gray-500 mt-0.5">
                    Pick a strand to add, edit or delete its substrands
                  </p>
                </div>
                <button
                  onClick={() => setShowSubstrandModal(false)}
                  className="text-gray-400 hover:text-gray-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Filters: Subject → Grade → Strand */}
              <div className="grid grid-cols-3 gap-3 mb-6">
                <SelectField
                  label="Learning Area"
                  name="sm_subject"
                  value={sm.subject}
                  onChange={(e) => {
                    smSet({
                      subject: e.target.value,
                      grade: "",
                      topic: "",
                      substrands: [],
                      newName: "",
                      editId: null,
                    });
                  }}
                  options={subjects.map((s) => ({
                    value: s.id,
                    label: s.name,
                  }))}
                  placeholder="Select area"
                />
                <SelectField
                  label="Grade"
                  name="sm_grade"
                  value={sm.grade}
                  onChange={(e) => {
                    smSet({
                      grade: e.target.value,
                      topic: "",
                      substrands: [],
                      newName: "",
                      editId: null,
                    });
                  }}
                  options={GRADES.map((g) => ({
                    value: g,
                    label: `Grade ${g}`,
                  }))}
                  placeholder="Select grade"
                />
                <SelectField
                  label="Strand"
                  name="sm_topic"
                  value={sm.topic}
                  onChange={(e) => {
                    smSet({
                      topic: e.target.value,
                      substrands: [],
                      newName: "",
                      editId: null,
                    });
                    loadSmSubstrands(e.target.value);
                  }}
                  disabled={!sm.subject || !sm.grade}
                  options={topics
                    .filter(
                      (t) => t.subject == sm.subject && t.grade == sm.grade,
                    )
                    .map((t) => ({ value: t.id, label: t.name }))}
                  placeholder="Select strand"
                />
              </div>

              {/* Substrand list */}
              {sm.topic ? (
                <div className="border border-gray-200 rounded-xl overflow-hidden mb-4">
                  {sm.loading ? (
                    <div className="p-6 text-center text-sm text-gray-500">
                      Loading…
                    </div>
                  ) : sm.substrands.length === 0 ? (
                    <div className="p-6 text-center text-sm text-gray-400">
                      No substrands yet - add one below
                    </div>
                  ) : (
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50 border-b border-gray-200">
                        <tr>
                          <th className="text-left px-4 py-2.5 font-semibold text-gray-600">
                            Substrand
                          </th>
                          <th className="text-center px-4 py-2.5 font-semibold text-gray-600 w-20">
                            Order
                          </th>
                          <th className="w-28" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {sm.substrands.map((s) => (
                          <tr key={s.id} className="hover:bg-gray-50">
                            <td className="px-4 py-2.5">
                              {sm.editId === s.id ? (
                                <input
                                  autoFocus
                                  value={sm.editName}
                                  onChange={(e) =>
                                    smSet({ editName: e.target.value })
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") handleSmUpdate();
                                    if (e.key === "Escape")
                                      smSet({ editId: null, editName: "" });
                                  }}
                                  className="w-full px-2 py-1 text-sm border border-indigo-400 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                />
                              ) : (
                                <span className="font-medium text-gray-800">
                                  {s.name}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-center text-gray-500">
                              {s.order}
                            </td>
                            <td className="px-4 py-2.5">
                              {sm.editId === s.id ? (
                                <div className="flex gap-1 justify-end">
                                  <button
                                    onClick={handleSmUpdate}
                                    disabled={sm.saving}
                                    className="px-3 py-1 text-xs font-semibold bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50"
                                  >
                                    Save
                                  </button>
                                  <button
                                    onClick={() =>
                                      smSet({ editId: null, editName: "" })
                                    }
                                    className="px-3 py-1 text-xs font-semibold border border-gray-300 rounded-lg hover:bg-gray-50"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <div className="flex gap-1 justify-end">
                                  <button
                                    onClick={() =>
                                      smSet({ editId: s.id, editName: s.name })
                                    }
                                    className="px-3 py-1 text-xs font-medium border border-gray-300 rounded-lg hover:bg-gray-50"
                                  >
                                    Edit
                                  </button>
                                  <button
                                    onClick={() => handleSmDelete(s.id)}
                                    className="px-3 py-1 text-xs font-medium border border-red-200 text-red-600 rounded-lg hover:bg-red-50"
                                  >
                                    Delete
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              ) : (
                <div className="border-2 border-dashed border-gray-200 rounded-xl p-8 text-center text-sm text-gray-400 mb-4">
                  Select a strand above to manage its substrands
                </div>
              )}

              {/* Add new substrand */}
              {sm.topic && (
                <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4">
                  <p className="text-xs font-semibold text-indigo-700 uppercase tracking-wide mb-3">
                    Add Substrand
                  </p>
                  <div className="flex gap-3 items-end">
                    <div className="flex-1">
                      <label className="block text-xs font-medium text-gray-700 mb-1">
                        Name
                      </label>
                      <input
                        value={sm.newName}
                        onChange={(e) => smSet({ newName: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleSmCreate();
                        }}
                        placeholder="e.g. Fractions"
                        className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                      />
                    </div>
                    <div className="w-24">
                      <label className="block text-xs font-medium text-gray-700 mb-1">
                        Order
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={sm.newOrder}
                        onChange={(e) => smSet({ newOrder: e.target.value })}
                        placeholder="auto"
                        className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                      />
                    </div>
                    <button
                      onClick={handleSmCreate}
                      disabled={sm.saving || !sm.newName.trim()}
                      className="px-5 py-2 text-sm font-semibold bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 transition-colors"
                    >
                      {sm.saving ? "Adding…" : "Add"}
                    </button>
                  </div>
                </div>
              )}
            </ModalOverlay>
          )}
        </AnimatePresence>
      </div>

      {/* ── Confirm Modal ── */}
      {confirmModal.open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm px-4"
          onClick={() =>
            setConfirmModal({ open: false, message: "", onConfirm: null })
          }
        >
          <div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-gray-800 font-semibold text-center mb-6">
              {confirmModal.message}
            </p>
            <div className="flex gap-3">
              <button
                onClick={() =>
                  setConfirmModal({ open: false, message: "", onConfirm: null })
                }
                className="flex-1 py-2.5 rounded-xl border-2 border-gray-200 text-gray-700 font-semibold text-sm hover:bg-gray-50 transition"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  confirmModal.onConfirm();
                  setConfirmModal({
                    open: false,
                    message: "",
                    onConfirm: null,
                  });
                }}
                className="flex-1 py-2.5 rounded-xl bg-red-600 text-white font-semibold text-sm hover:bg-red-700 transition"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function QuestionCard({
  question: q,
  index,
  showAnswer,
  onToggleAnswer,
  onEdit,
  onCopy,
  onDelete,
}) {
  const typeLabel =
    QUESTION_TYPES.find((t) => t.value === q.question_type)?.label ||
    q.question_type ||
    "MCQ";
  return (
    <div className="px-4 sm:px-6 py-4 hover:bg-gray-50/50 transition-colors group">
      <div className="flex flex-col sm:flex-row items-start justify-between gap-2 sm:gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            {q.topic_name && (
              <span className="text-xs font-medium bg-purple-50 text-purple-600 px-2 py-0.5 rounded-full">
                {q.topic_name}
              </span>
            )}
            <span
              className={`text-xs font-medium px-2 py-0.5 rounded-full border ${DIFFICULTY_COLORS[q.difficulty] || "bg-gray-100 text-gray-600"}`}
            >
              {q.difficulty}
            </span>
            <span
              className={`text-xs font-medium px-2 py-0.5 rounded-full ${TYPE_COLORS[q.question_type] || "bg-gray-100 text-gray-600"}`}
            >
              {typeLabel}
            </span>
            {q.question_image_url && (
              <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-sky-50 text-sky-600">
                <ImageIcon className="w-3 h-3 inline mr-1" />
                Has Image
              </span>
            )}
          </div>
          <p className="text-sm font-medium text-gray-900 leading-relaxed">
            {/* Learners see this rendered; a list preview just drops the tags
                (<b>, <br>) instead of showing them as text. */}
            {String(q.question_text || "").replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "")}
          </p>
          {q.question_image_url && (
            <div className="mt-2">
              <img
                src={q.question_image_url}
                alt="Question diagram"
                className="max-h-32 rounded-lg border object-contain"
              />
            </div>
          )}
          {showAnswer && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="mt-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {["A", "B", "C", "D"].map((letter) => {
                  const optionText = q[`option_${letter.toLowerCase()}`];
                  if (!optionText) return null;
                  const isCorrect =
                    q.correct_answer &&
                    q.correct_answer.toUpperCase() === letter;
                  return (
                    <div
                      key={letter}
                      className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm ${isCorrect ? "bg-green-50 border border-green-200 text-green-800 font-medium" : "bg-gray-50 text-gray-700"}`}
                    >
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${isCorrect ? "bg-green-500 text-white" : "bg-gray-200 text-gray-600"}`}
                      >
                        {letter}
                      </span>
                      <span className="truncate">{optionText}</span>
                      {isCorrect && (
                        <Check className="w-4 h-4 text-green-600 shrink-0 ml-auto" />
                      )}
                    </div>
                  );
                })}
              </div>
              {q.explanation && (
                <div className="mt-2 p-3 bg-blue-50 rounded-lg text-sm text-blue-800 border border-blue-100">
                  <strong>Explanation:</strong> {q.explanation}
                </div>
              )}
            </motion.div>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0 self-end sm:self-auto md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100 transition-opacity">
          <button
            onClick={onToggleAnswer}
            className="p-2 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
            title={showAnswer ? "Hide answer" : "Show answer"}
          >
            {showAnswer ? (
              <EyeOff className="w-4 h-4" />
            ) : (
              <Eye className="w-4 h-4" />
            )}
          </button>
          <button
            onClick={onEdit}
            className="p-2 text-gray-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors"
            title="Edit"
          >
            <Edit className="w-4 h-4" />
          </button>
          <button
            onClick={onCopy}
            className="p-2 text-gray-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors"
            title="Make a copy"
            aria-label="Make a copy"
          >
            <Copy className="w-4 h-4" />
          </button>
          <button
            onClick={onDelete}
            className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
            title="Delete"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

function ModalOverlay({ children, onClose }) {
  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 10 }}
        className="bg-white rounded-2xl shadow-2xl p-6 max-w-3xl w-full max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </motion.div>
    </div>
  );
}

function StatBox({ icon, bg, value, label }) {
  return (
    <div className="bg-white rounded-xl border p-4">
      <div className="flex items-center gap-3">
        <div
          className={`w-10 h-10 rounded-lg flex items-center justify-center ${bg}`}
        >
          {icon}
        </div>
        <div>
          <p className="text-2xl font-bold text-gray-900">{value}</p>
          <p className="text-xs text-gray-500">{label}</p>
        </div>
      </div>
    </div>
  );
}

function FilterTag({ label, color, onRemove }) {
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-1 text-xs rounded-full ${color}`}
    >
      {label}
      <button onClick={onRemove}>
        <X className="w-3 h-3" />
      </button>
    </span>
  );
}

function SelectField({
  label,
  name,
  value,
  onChange,
  options = [],
  placeholder,
  required,
  disabled,
}) {
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">
        {label} {required && <span className="text-red-500">*</span>}
      </label>
      <select
        name={name}
        value={value}
        onChange={onChange}
        required={required}
        disabled={disabled}
        className="w-full px-3 py-2.5 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-transparent disabled:bg-gray-100 disabled:text-gray-500"
      >
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}
