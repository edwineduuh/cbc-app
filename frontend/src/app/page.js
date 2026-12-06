"use client";
import { useEffect, useState } from "react";
import { useTheme } from "@/hooks/useTheme";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import Link from "next/link";
import Logo from "@/components/brand/Logo";
import { notify } from "@/lib/notify";
import {
  BookOpen,
  Trophy,
  TrendingUp,
  Zap,
  CheckCircle,
  Star,
  ArrowRight,
  ChevronDown,
  Award,
  Target,
  Sparkles,
  Phone,
  Menu,
  X,
  Flame,
  Brain,
  BarChart3,
  Clock,
  ShieldCheck,
  Users,
} from "lucide-react";

function FadeIn({ children, delay = 0, direction = "up", className = "" }) {
  const dirs = {
    up: { y: 40, x: 0 },
    down: { y: -40, x: 0 },
    left: { x: 50, y: 0 },
    right: { x: -50, y: 0 },
  };
  return (
    <motion.div
      initial={{ opacity: 0, ...dirs[direction] }}
      whileInView={{ opacity: 1, x: 0, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.7, delay, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

function FAQItem({ q, a }) {
  const [open, setOpen] = useState(false);
  return (
    <div
      style={{ borderBottom: "1px solid var(--border)" }}
      className="last:border-0"
    >
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between py-5 text-left gap-4 group"
      >
        <span
          style={{
            fontFamily: "var(--font-display)",
            fontSize: 17,
            fontWeight: 600,
            color: "var(--text)",
          }}
          className="group-hover:text-teal-600 transition-colors"
        >
          {q}
        </span>
        <ChevronDown
          className={`w-5 h-5 flex-shrink-0 transition-transform duration-300 ${open ? "rotate-180" : ""}`}
          style={{ color: "var(--accent)" }}
        />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="overflow-hidden"
          >
            <p
              className="pb-5 leading-relaxed text-sm"
              style={{ color: "var(--text)", fontFamily: "var(--font-sans)" }}
            >
              {a}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const token = localStorage.getItem("accessToken");
    if (token) router.replace("/dashboard");
    // Arrived here straight after deleting an account in Settings.
    if (new URLSearchParams(window.location.search).get("deleted") === "1") {
      notify("Your account has been deleted. Thank you for learning with StadiSpace.", "success", 6000);
      window.history.replaceState(null, "", "/");
    }
  }, []);

  const features = [
    {
      icon: ShieldCheck,
      title: "Expert-Crafted Questions",
      desc: "Every question is designed by qualified educators who understand Kenya's CBE framework. Not imported. Not generic. Built here, for here, by people who know what Kenyan students need.",
      accent: "#20B8A6",
      bg: "rgba(32,184,166,0.12)",
    },
    {
      icon: Brain,
      title: "Feedback That Teaches",
      desc: "Not just right or wrong. Every answer comes with a clear explanation of why - so the next attempt is always smarter than the last.",
      accent: "#4D8DDA",
      bg: "rgba(77,141,218,0.12)",
    },
    {
      icon: BarChart3,
      title: "Track What Matters",
      desc: "See exactly where your child is strong and where they need more work - by learning area, by strand. Real data. Real insight.",
      accent: "#3CCB8B",
      bg: "rgba(60,203,139,0.12)",
    },
    {
      icon: Clock,
      title: "Practice on Their Time",
      desc: "Morning, evening, weekends. StadiSpace is always there whenever your child is ready to put in the work. No scheduling. No waiting.",
      accent: "#E8B65B",
      bg: "rgba(232,182,91,0.12)",
    },
  ];

  const steps = [
    {
      n: "01",
      title: "Sign up. It's free.",
      desc: "Create your account in under a minute. No card required. You get a free quiz every day, from day one.",
    },
    {
      n: "02",
      title: "Answer. Understand. Grow.",
      desc: "Submit an answer and get detailed feedback instantly. See what you got right, what you missed, and exactly why.",
    },
    {
      n: "03",
      title: "Subscribe when ready.",
      desc: "When you want more than one quiz a day, unlock unlimited practice for less than the cost of a single tutor session.",
    },
  ];

  const faqs = [
    {
      q: "Can I try before subscribing?",
      a: "Yes. Sign up for free and get 5 full quizzes - no card required. When you're ready for more, subscribe.",
    },
    {
      q: "Who creates the questions?",
      a: "Every question on StadiSpace is crafted by qualified Kenyan educators with deep knowledge of the CBE curriculum. These are not auto-generated or imported questions - they are purpose-built, by hand, for Kenyan learners.",
    },
    {
      q: "Which grades are covered?",
      a: "StadiSpace currently covers Grade 4 through Grade 10 across core CBE learning areas. Grades 11 and 12 are coming.",
    },
    {
      q: "How does payment work?",
      a: "M-Pesa. Simple as that. No international cards, no hidden fees. Subscribe monthly or termly and cancel anytime.",
    },
    {
      q: "Is this aligned to the current curriculum?",
      a: "Yes. Every question on StadiSpace is built around the Competency Based Education framework as designed by KICD.",
    },
    {
      q: "Does one subscription cover one student?",
      a: "Yes. Each subscription is for one student profile so progress tracking stays accurate and personal.",
    },
  ];


  return (
    <div
      className="min-h-screen"
      style={{ background: "var(--bg)", fontFamily: "var(--font-sans)" }}
    >
      <style>{`
        .font-display { font-family: var(--font-display); }
        .teal-text { color: #20B8A6; }
        .card-lift { transition: all 0.3s ease; }
        .card-lift:hover { transform: translateY(-6px); box-shadow: 0 20px 50px rgba(0,0,0,0.1); }
        .float { animation: float 5s ease-in-out infinite; }
        @keyframes float { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-10px); } }
        ::-webkit-scrollbar { width: 5px; }
        ::-webkit-scrollbar-track { background: #080F1D; }
        ::-webkit-scrollbar-thumb { background: #26384F; border-radius: 3px; }
      `}</style>

      {/* ── NAVBAR ── */}
      <nav
        style={{
          background: "rgba(8,15,29,0.92)",
          borderBottom: "1px solid var(--border)",
        }}
        className="fixed top-0 left-0 right-0 z-50 backdrop-blur-md"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <Link href="/" aria-label="StadiSpace home">
              <Logo size={22} />
            </Link>

            <div className="hidden md:flex items-center gap-8">
              {[
                ["#features", "Why StadiSpace"],
                ["#how-it-works", "How It Works"],
                ["#pricing", "Pricing"],
                ["#faq", "FAQ"],
              ].map(([href, label]) => (
                <a
                  key={href}
                  href={href}
                  style={{ color: "var(--text)", fontSize: 14, fontWeight: 500 }}
                  className="hover:text-teal-600 transition-colors"
                >
                  {label}
                </a>
              ))}
            </div>

            <div className="hidden md:flex items-center gap-3">
              <Link href="/login">
                <button
                  style={{ color: "var(--text)", fontSize: 14, fontWeight: 600 }}
                  className="hover:text-teal-600 transition-colors px-4 py-2"
                >
                  Sign in
                </button>
              </Link>
              <Link href="/register">
                <button
                  style={{
                    background: "#0E7490",
                    color: "white",
                    fontSize: 14,
                    fontWeight: 700,
                    padding: "10px 22px",
                    borderRadius: 12,
                    boxShadow: "0 4px 18px rgba(14,116,144,0.3)",
                    border: "none",
                  }}
                  className="hover:opacity-90 transition-all hover:scale-[1.02]"
                >
                  Get started
                </button>
              </Link>
            </div>

            <button
              onClick={() => setMenuOpen(!menuOpen)}
              style={{ color: "var(--text)" }}
              className="md:hidden p-2"
            >
              {menuOpen ? (
                <X className="w-5 h-5" />
              ) : (
                <Menu className="w-5 h-5" />
              )}
            </button>
          </div>
        </div>

        <AnimatePresence>
          {menuOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              style={{ borderTop: "1px solid var(--border)", background: "var(--bg-card)" }}
              className="md:hidden overflow-hidden"
            >
              <div className="px-4 py-4 space-y-1">
                {[
                  ["#features", "Why StadiSpace"],
                  ["#how-it-works", "How It Works"],
                  ["#pricing", "Pricing"],
                  ["#faq", "FAQ"],
                ].map(([href, label]) => (
                  <a
                    key={href}
                    href={href}
                    onClick={() => setMenuOpen(false)}
                    style={{ color: "var(--text)", fontSize: 14 }}
                    className="block py-3 px-3 rounded-lg hover:text-teal-600 transition-colors font-medium"
                  >
                    {label}
                  </a>
                ))}
                <div
                  className="pt-3 flex flex-col gap-2"
                  style={{ borderTop: "1px solid var(--border)" }}
                >
                  <Link href="/login">
                    <button
                      style={{
                        color: "var(--text)",
                        border: "1px solid var(--border)",
                        borderRadius: 12,
                        padding: "11px 0",
                        fontSize: 14,
                        fontWeight: 600,
                        width: "100%",
                        background: "transparent",
                      }}
                    >
                      Sign in
                    </button>
                  </Link>
                  <Link href="/register">
                    <button
                      style={{
                        background: "#0E7490",
                        color: "white",
                        borderRadius: 12,
                        padding: "11px 0",
                        fontSize: 14,
                        fontWeight: 700,
                        width: "100%",
                        border: "none",
                      }}
                    >
                      Get started
                    </button>
                  </Link>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </nav>

      {/* ── HERO ── */}
      <section
        className="pt-28 pb-20 relative overflow-hidden"
        style={{
          background:
            "linear-gradient(160deg, #0E1A2C 0%, #080F1D 70%)",
        }}
      >
        <div
          className="absolute top-0 right-0 w-[400px] h-[400px] rounded-full opacity-8"
          style={{
            background: "radial-gradient(circle, #0e7490, transparent)",
            filter: "blur(130px)",
            transform: "translate(30%, -30%)",
          }}
        />
        <div
          className="absolute bottom-0 left-0 w-[300px] h-[300px] rounded-full opacity-8"
          style={{
            background: "radial-gradient(circle, #0f1f3d, transparent)",
            filter: "blur(100px)",
            transform: "translate(-30%, 30%)",
          }}
        />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-16 items-center">
            <div>
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5 }}
                style={{
                  border: "1px solid rgba(14,116,144,0.3)",
                  background: "rgba(14,116,144,0.06)",
                  borderRadius: 100,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "7px 16px",
                  marginBottom: 28,
                }}
              >
                <ShieldCheck
                  className="w-3.5 h-3.5"
                  style={{ color: "var(--accent)" }}
                />
                <span
                  style={{
                    color: "var(--accent)",
                    fontSize: 12,
                    fontWeight: 600,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                  }}
                >
                  Learn · Practise · Play
                </span>
              </motion.div>

              <motion.h1
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.7, delay: 0.1 }}
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: "clamp(34px, 5vw, 58px)",
                  lineHeight: 1.12,
                  color: "var(--text)",
                  marginBottom: 24,
                  fontWeight: 700,
                }}
              >
                Where focused practice builds{" "}
                <span className="teal-text">lasting understanding.</span>
              </motion.h1>

              <motion.p
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 0.25 }}
                style={{
                  color: "var(--text)",
                  fontSize: 17,
                  lineHeight: 1.8,
                  marginBottom: 36,
                  maxWidth: 520,
                }}
              >
                Curriculum practice for Grades 4 to 10, set by Kenyan teachers,
                with instant marking and clear explanations. Plus revision resources
                and StadiSpace Trivia - quick, fun rounds to challenge your brain.
              </motion.p>

              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 0.35 }}
                className="flex flex-col items-start gap-4 mb-8"
              >
                <Link href="/register">
                  <button
                    style={{
                      background: "#0E7490",
                      color: "white",
                      fontWeight: 700,
                      fontSize: 15,
                      padding: "15px 30px",
                      borderRadius: 14,
                      border: "none",
                      boxShadow: "0 8px 28px rgba(14,116,144,0.3)",
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                    }}
                    className="hover:scale-[1.02] transition-all duration-200 group"
                  >
                    Create your free account
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                  </button>
                </Link>
                <p style={{ color: "var(--text-muted)", fontSize: 15 }}>
                  Already have an account?{" "}
                  <Link href="/login" style={{ color: "var(--accent)", fontWeight: 600 }}>
                    Sign in
                  </Link>
                </p>
              </motion.div>

              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.6 }}
                className="flex items-center gap-4"
              >
                <p style={{ color: "var(--text-muted)", fontSize: 13 }}>
                  <span style={{ color: "var(--text)", fontWeight: 600 }}>
                    Free to start:
                  </span>{" "}
                  one quiz every day. No card needed.
                </p>
              </motion.div>
            </div>

            {/* Right - Structured Question Demo */}
            <motion.div
              initial={{ opacity: 0, y: 40 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8, delay: 0.4 }}
              className="float hidden lg:block relative"
            >
              <div
                style={{
                  background: "var(--bg-card)",
                  border: "1px solid var(--border)",
                  borderRadius: 24,
                  overflow: "hidden",
                  boxShadow: "0 40px 80px rgba(15,31,61,0.12)",
                }}
              >
                {/* Header */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "14px 20px",
                    borderBottom: "1px solid var(--border)",
                    background: "var(--bg)",
                  }}
                >
                  <div
                    style={{ display: "flex", alignItems: "center", gap: 10 }}
                  >
                    <div
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: "50%",
                        background: "var(--bg-secondary)",
                        border: "1.5px solid #bbf7d0",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <CheckCircle size={14} color="#16a34a" />
                    </div>
                    <div>
                      <p
                        style={{
                          color: "var(--text-muted)",
                          fontSize: 10,
                          fontWeight: 600,
                          textTransform: "uppercase",
                          letterSpacing: "0.08em",
                          margin: 0,
                        }}
                      >
                        Science · Grade 6
                      </p>
                      <p
                        style={{
                          color: "var(--text)",
                          fontSize: 13,
                          fontWeight: 700,
                          margin: 0,
                        }}
                      >
                        Question 3
                      </p>
                    </div>
                  </div>
                  <span
                    style={{
                      background: "var(--bg-secondary)",
                      color: "#16a34a",
                      fontSize: 12,
                      fontWeight: 700,
                      padding: "4px 12px",
                      borderRadius: 20,
                      border: "1px solid rgba(60,203,139,0.35)",
                    }}
                  >
                    2 / 2 marks
                  </span>
                </div>

                <div style={{ padding: "16px 20px" }}>
                  {/* Question */}
                  <p
                    style={{
                      color: "var(--text)",
                      fontSize: 13,
                      lineHeight: 1.65,
                      marginBottom: 12,
                    }}
                  >
                    Explain{" "}
                    <strong style={{ color: "var(--text)" }}>two ways</strong> in
                    which the human circulatory system benefits the body.
                  </p>

                  {/* Student answer */}
                  <div
                    style={{
                      background: "rgba(77,141,218,0.12)",
                      borderRadius: 12,
                      padding: "10px 14px",
                      marginBottom: 12,
                    }}
                  >
                    <p
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        color: "#7FB0EA",
                        textTransform: "uppercase",
                        letterSpacing: "0.06em",
                        marginBottom: 5,
                      }}
                    >
                      Your answer
                    </p>
                    <p
                      style={{
                        fontSize: 12,
                        color: "var(--text)",
                        lineHeight: 1.6,
                        margin: 0,
                      }}
                    >
                      It carries oxygen to all body cells. It also removes waste
                      like carbon dioxide from the body.
                    </p>
                  </div>

                  {/* AI Feedback */}
                  <div
                    style={{
                      background: "var(--bg-secondary)",
                      border: "1px solid rgba(60,203,139,0.35)",
                      borderRadius: 12,
                      padding: "12px 14px",
                      marginBottom: 10,
                    }}
                  >
                    <p
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        color: "#16a34a",
                        textTransform: "uppercase",
                        letterSpacing: "0.06em",
                        marginBottom: 6,
                      }}
                    >
                      ✓ Correct - full marks
                    </p>
                    <p
                      style={{
                        fontSize: 12,
                        color: "var(--text)",
                        lineHeight: 1.65,
                        margin: 0,
                      }}
                    >
                      Both points are exactly right. Delivering oxygen to cells
                      and removing waste (CO₂) - that is precisely what the
                      marking scheme required. Well done.
                    </p>
                  </div>

                  {/* Study tip */}
                  <div
                    style={{
                      background: "var(--bg)",
                      border: "1px solid rgba(167,139,250,0.35)",
                      borderRadius: 12,
                      padding: "10px 14px",
                    }}
                  >
                    <p
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        color: "#B9A4FB",
                        textTransform: "uppercase",
                        letterSpacing: "0.06em",
                        marginBottom: 5,
                      }}
                    >
                      Study tip
                    </p>
                    <p
                      style={{
                        fontSize: 12,
                        color: "#D6CCFE",
                        lineHeight: 1.6,
                        margin: 0,
                      }}
                    >
                      Remember three jobs - deliver oxygen, deliver nutrients,
                      remove waste. Pick any two when a question asks for two.
                    </p>
                  </div>
                </div>

                {/* Footer */}
                <div
                  style={{
                    padding: "10px 20px",
                    borderTop: "1px solid var(--border)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <div
                    style={{ display: "flex", alignItems: "center", gap: 5 }}
                  >
                    <div
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: "50%",
                        background: "#16a34a",
                      }}
                    />
                    <span
                      style={{
                        fontSize: 11,
                        color: "var(--text)",
                        fontWeight: 500,
                      }}
                    >
                      Works for essays, structured, MCQ
                    </span>
                  </div>
                </div>
              </div>

              {/* Floating badge */}
              <motion.div
                initial={{ opacity: 0, x: 30 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 1.1 }}
                style={{
                  position: "absolute",
                  right: -10,
                  top: 20,
                  background: "var(--bg-card)",
                  border: "1px solid var(--border)",
                  borderRadius: 16,
                  padding: "12px 16px",
                  boxShadow: "0 16px 40px rgba(15,31,61,0.12)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div
                    style={{
                      background: "var(--bg)",
                      borderRadius: 10,
                      padding: 8,
                    }}
                  >
                    <Trophy className="w-4 h-4" style={{ color: "var(--accent)" }} />
                  </div>
                  <div>
                    <p
                      style={{
                        color: "var(--text-muted)",
                        fontSize: 10,
                        fontWeight: 600,
                        margin: 0,
                      }}
                    >
                      Points earned
                    </p>
                    <p
                      style={{
                        color: "var(--text)",
                        fontSize: 13,
                        fontWeight: 800,
                        margin: 0,
                      }}
                    >
                      Both{" "}
                      <span style={{ color: "#16a34a", fontSize: 11 }}>
                        correct
                      </span>
                    </p>
                  </div>
                </div>
              </motion.div>

              {/* Bottom badge */}
              <motion.div
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 1.3 }}
                style={{
                  position: "absolute",
                  left: -10,
                  bottom: 40,
                  background: "linear-gradient(135deg, #0f1f3d, #1e3a6e)",
                  borderRadius: 14,
                  padding: "10px 14px",
                  boxShadow: "0 8px 24px rgba(15,31,61,0.3)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Flame className="w-4 h-4" style={{ color: "#06b6d4" }} />
                  <p
                    style={{
                      color: "white",
                      fontSize: 12,
                      fontWeight: 700,
                      margin: 0,
                    }}
                  ></p>
                </div>
              </motion.div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ── STATS BAR ── */}
      <section
        style={{ background: "#0f1f3d", borderTop: "1px solid #1e3a6e" }}
        className="py-14"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-2 md:grid-cols-4 gap-8 text-center">
          {[
            { value: "Grade 4-10", label: "Fully Covered" },
            { value: "1,000+", label: "Expert Questions" },
            { value: "Instant", label: "Feedback, Every Time" },
            { value: "24/7", label: "Always Available" },
          ].map((s, i) => (
            <FadeIn key={s.label} delay={i * 0.08}>
              <div
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: 30,
                  fontWeight: 700,
                  color: "#06b6d4",
                  marginBottom: 4,
                }}
              >
                {s.value}
              </div>
              <p style={{ color: "rgba(255,255,255,0.6)", fontSize: 13, fontWeight: 500 }}>
                {s.label}
              </p>
            </FadeIn>
          ))}
        </div>
      </section>

      {/* ── MANIFESTO ── */}
      <section
        className="py-20 lg:py-28"
        style={{
          background: "var(--bg)",
          borderBottom: "1px solid var(--border)",
        }}
      >
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <FadeIn>
            <p
              style={{
                color: "var(--accent)",
                fontSize: 12,
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.2em",
                marginBottom: 32,
              }}
            >
              Our belief
            </p>
            <blockquote
              style={{
                fontFamily: "var(--font-display)",
                fontSize: "clamp(24px, 3.5vw, 42px)",
                color: "var(--text)",
                lineHeight: 1.5,
                fontWeight: 400,
              }}
            >
              "Every parent wants one thing -
              <br />
              to see their child thrive.
              <br />
              <span style={{ color: "var(--accent)" }}>We exist to make that</span>
              <br />
              <em style={{ color: "var(--text)" }}>a little more reachable."</em>
            </blockquote>
            <div
              style={{
                width: 48,
                height: 2,
                background: "linear-gradient(90deg, #0e7490, transparent)",
                margin: "32px auto",
              }}
            />
            <p
              style={{
                color: "var(--text)",
                fontSize: 16,
                lineHeight: 1.9,
                maxWidth: 620,
                margin: "0 auto",
              }}
            >
              Learning should never feel like punishment. Every question here is
              crafted with intention - not to trick, but to build. Every answer
              - right or wrong - moves a student forward. This isn't just
              marking.{" "}
              <strong style={{ color: "var(--text)" }}>
                It understands. It grows. It elevates.
              </strong>
            </p>
          </FadeIn>
        </div>
      </section>

      {/* ── TRUST BANNER ── */}
      <section style={{ background: "#0e7490", padding: "56px 0" }}>
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <FadeIn>
            <p
              style={{
                color: "rgba(255,255,255,0.7)",
                fontSize: 12,
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.2em",
                marginBottom: 16,
              }}
            >
              Don't take our word for it
            </p>
            <h2
              style={{
                fontFamily: "var(--font-display)",
                fontSize: "clamp(28px, 4vw, 48px)",
                color: "white",
                lineHeight: 1.2,
                marginBottom: 24,
              }}
            >
              A free quiz every day. Sign up in seconds.
              <br />
              <em style={{ color: "rgba(255,255,255,0.75)" }}>
                Just your child and a question.
              </em>
            </h2>
            <Link href="/register">
              <button
                style={{
                  background: "var(--bg-card)",
                  color: "var(--accent)",
                  fontWeight: 700,
                  fontSize: 15,
                  padding: "14px 32px",
                  borderRadius: 14,
                  border: "none",
                  boxShadow: "0 8px 24px rgba(0,0,0,0.15)",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                }}
                className="hover:scale-[1.02] transition-all"
              >
                Create Free Account <ArrowRight className="w-4 h-4" />
              </button>
            </Link>
          </FadeIn>
        </div>
      </section>

      {/* ── FEATURES ── */}
      <section id="features" className="py-20 lg:py-28" style={{ background: "var(--bg-card)" }}>
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <FadeIn className="text-center max-w-2xl mx-auto mb-16">
            <p
              style={{
                color: "var(--accent)",
                fontSize: 12,
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.2em",
                marginBottom: 14,
              }}
            >
              Why StadiSpace
            </p>
            <h2
              style={{
                fontFamily: "var(--font-display)",
                fontSize: "clamp(34px, 4vw, 56px)",
                color: "var(--text)",
                lineHeight: 1.1,
                marginBottom: 16,
              }}
            >
              Built for Kenyan students.
              <br />
              <em style={{ color: "var(--accent)" }}>Made with Kenyan parents in mind.</em>
            </h2>
            <p style={{ color: "var(--text)", fontSize: 16, lineHeight: 1.7 }}>
              Every question is expert-crafted around CBE. Not imported. Not
              generic. Made here, for here.
            </p>
          </FadeIn>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {features.map((f, i) => (
              <FadeIn key={f.title} delay={i * 0.1}>
                <div
                  className="card-lift h-full"
                  style={{
                    background: "var(--bg-card)",
                    border: "1px solid var(--border)",
                    borderRadius: 20,
                    padding: 24,
                  }}
                >
                  <div
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: 14,
                      background: f.bg,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      marginBottom: 18,
                    }}
                  >
                    <f.icon className="w-5 h-5" style={{ color: f.accent }} />
                  </div>
                  <h3
                    style={{
                      color: "var(--text)",
                      fontWeight: 700,
                      fontSize: 15,
                      marginBottom: 10,
                    }}
                  >
                    {f.title}
                  </h3>
                  <p
                    style={{ color: "var(--text)", fontSize: 13, lineHeight: 1.7 }}
                  >
                    {f.desc}
                  </p>
                </div>
              </FadeIn>
            ))}
          </div>
        </div>
      </section>

      {/* ── HOW IT WORKS ── */}
      <section
        id="how-it-works"
        className="py-20 lg:py-28"
        style={{ background: "var(--bg)" }}
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <FadeIn className="text-center max-w-xl mx-auto mb-16">
            <p
              style={{
                color: "var(--accent)",
                fontSize: 12,
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.2em",
                marginBottom: 14,
              }}
            >
              Simple by design
            </p>
            <h2
              style={{
                fontFamily: "var(--font-display)",
                fontSize: "clamp(34px, 4vw, 56px)",
                color: "var(--text)",
                lineHeight: 1.1,
              }}
            >
              Try before
              <br />
              <em style={{ color: "var(--accent)" }}>you commit to anything.</em>
            </h2>
          </FadeIn>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {steps.map((s, i) => (
              <FadeIn key={s.n} delay={i * 0.15}>
                <div style={{ position: "relative" }}>
                  <div
                    style={{
                      width: 56,
                      height: 56,
                      borderRadius: 16,
                      background: "#0E7490",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      marginBottom: 20,
                      boxShadow: "0 8px 24px rgba(14,116,144,0.25)",
                    }}
                  >
                    <span
                      style={{
                        fontFamily: "var(--font-display)",
                        fontSize: 18,
                        fontWeight: 700,
                        color: "white",
                      }}
                    >
                      {s.n}
                    </span>
                  </div>
                  <h3
                    style={{
                      color: "var(--text)",
                      fontWeight: 700,
                      fontSize: 17,
                      marginBottom: 10,
                    }}
                  >
                    {s.title}
                  </h3>
                  <p
                    style={{ color: "var(--text)", fontSize: 14, lineHeight: 1.7 }}
                  >
                    {s.desc}
                  </p>
                </div>
              </FadeIn>
            ))}
          </div>

          <FadeIn delay={0.4} className="text-center mt-14">
            <Link href="/register">
              <button
                style={{
                  background: "#0E7490",
                  color: "white",
                  fontWeight: 700,
                  fontSize: 15,
                  padding: "14px 32px",
                  borderRadius: 14,
                  border: "none",
                  boxShadow: "0 8px 24px rgba(14,116,144,0.25)",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                }}
                className="hover:opacity-90 hover:scale-[1.02] transition-all"
              >
                Create your free account <ArrowRight className="w-4 h-4" />
              </button>
            </Link>
            <p style={{ color: "var(--text-muted)", fontSize: 13, marginTop: 12 }}>
              Free to sign up · M-Pesa accepted · Cancel anytime
            </p>
          </FadeIn>
        </div>
      </section>


      {/* ── FOR TEACHERS (phase 2) ── */}
      {/* <section id="teachers" className="py-20 lg:py-28" style={{ background: "var(--bg-card)" }}>
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <FadeIn className="text-center max-w-xl mx-auto mb-12">
            <p
              style={{
                color: "var(--accent)",
                fontSize: 13,
                fontWeight: 700,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                marginBottom: 12,
              }}
            >
              For Teachers
            </p>
            <h2
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 38,
                fontWeight: 700,
                color: "var(--text)",
                lineHeight: 1.15,
              }}
            >
              Your classroom, supercharged
            </h2>
            <p
              style={{
                color: "var(--text)",
                fontSize: 16,
                marginTop: 16,
                lineHeight: 1.7,
              }}
            >
              Create classes, assign quizzes, see every student&apos;s score in
              real time. Free for teachers, forever.
            </p>
          </FadeIn>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-10">
            {[
              {
                icon: Users,
                title: "Assessments in minutes",
                desc: "Generate a KNEC-style paper for any strand, with a marking scheme and diagrams, ready to print.",
              },
              {
                icon: BookOpen,
                title: "Built on the KICD designs",
                desc: "Every tool works from the official curriculum designs, grade by grade and sub-strand by sub-strand.",
              },
              {
                icon: BarChart3,
                title: "Your work, saved",
                desc: "Everything you generate is kept in your library to reopen, edit and print again.",
              },
            ].map((f, i) => (
              <FadeIn key={i} delay={i * 0.1}>
                <div
                  style={{
                    background: "var(--bg)",
                    border: "1px solid var(--border)",
                    borderRadius: 16,
                    padding: 28,
                  }}
                >
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 12,
                      background: "#0E7490",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      marginBottom: 16,
                    }}
                  >
                    <f.icon style={{ color: "#fff", width: 22, height: 22 }} />
                  </div>
                  <h3
                    style={{
                      fontFamily: "var(--font-display)",
                      fontSize: 20,
                      fontWeight: 700,
                      color: "var(--text)",
                      marginBottom: 8,
                    }}
                  >
                    {f.title}
                  </h3>
                  <p
                    style={{ color: "var(--text)", fontSize: 14, lineHeight: 1.7 }}
                  >
                    {f.desc}
                  </p>
                </div>
              </FadeIn>
            ))}
          </div>

          <FadeIn className="text-center">
            <Link href="/register?role=teacher">
              <button
                style={{
                  background: "#0E7490",
                  color: "white",
                  fontSize: 16,
                  fontWeight: 700,
                  padding: "14px 36px",
                  borderRadius: 14,
                  boxShadow: "0 4px 18px rgba(14,116,144,0.3)",
                  border: "none",
                }}
                className="hover:opacity-90 transition-all hover:scale-[1.02]"
              >
                Sign Up as a Teacher - It&apos;s Free →
              </button>
            </Link>
          </FadeIn>
        </div>
      </section> */ }

      {/* ── PRICING ── */}
      <section id="pricing" className="py-20 lg:py-28" style={{ background: "var(--bg)" }}>
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <FadeIn className="text-center max-w-xl mx-auto mb-16">
            <p
              style={{
                color: "var(--accent)",
                fontSize: 12,
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.2em",
                marginBottom: 14,
              }}
            >
              Pricing
            </p>
            <h2
              style={{
                fontFamily: "var(--font-display)",
                fontSize: "clamp(34px, 4vw, 56px)",
                color: "var(--text)",
                lineHeight: 1.1,
                marginBottom: 14,
              }}
            >
              Less than a single
              <br />
              <em style={{ color: "var(--accent)" }}>tutor session.</em>
            </h2>
            <p style={{ color: "var(--text)", fontSize: 15 }}>
              All learning areas. Grades 4 to 10. Unlimited practice.
            </p>
          </FadeIn>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-5xl mx-auto">
            {/* Weekly */}
            <FadeIn delay={0.1}>
              <div
                className="card-lift h-full flex flex-col"
                style={{
                  background: "var(--bg-card)",
                  border: "1.5px solid var(--border)",
                  borderRadius: 20,
                  padding: 28,
                }}
              >
                <div style={{ marginBottom: 20 }}>
                  <h3
                    style={{
                      color: "var(--text)",
                      fontSize: 11,
                      fontWeight: 700,
                      textTransform: "uppercase",
                      letterSpacing: "0.12em",
                      marginBottom: 4,
                    }}
                  >
                    Weekly
                  </h3>
                  <p style={{ color: "var(--text-muted)", fontSize: 12, marginBottom: 12 }}>Try it out</p>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "flex-end",
                      gap: 6,
                      marginBottom: 6,
                    }}
                  >
                    <span style={{ color: "var(--text-muted)", fontSize: 13, fontWeight: 600, marginBottom: 10 }}>KES</span>
                    <span
                      style={{
                        fontFamily: "var(--font-display)",
                        fontSize: 52,
                        fontWeight: 700,
                        color: "var(--text)",
                        lineHeight: 1,
                      }}
                    >
                      349
                    </span>
                  </div>
                  <p style={{ color: "var(--text-muted)", fontSize: 12, marginBottom: 4 }}>per week · 7 days</p>
                  <p style={{ color: "var(--text)", fontSize: 12, fontWeight: 600 }}>KES 50/day</p>
                </div>
                <ul
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                    flex: 1,
                    marginBottom: 24,
                  }}
                >
                  {[
                    "Unlimited quizzes, every learning area",
                    "Instant marking with clear explanations",
                    "Premium revision notes, books and videos",
                    "Progress tracking and parent reports",
                  ].map((item) => (
                    <li
                      key={item}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        color: "var(--text)",
                        fontSize: 14,
                      }}
                    >
                      <CheckCircle
                        className="w-4 h-4 shrink-0"
                        style={{ color: "var(--accent)" }}
                      />
                      {item}
                    </li>
                  ))}
                </ul>
                <Link href="/subscribe">
                  <button
                    style={{
                      width: "100%",
                      padding: "13px 0",
                      borderRadius: 12,
                      border: "1.5px solid var(--border)",
                      color: "var(--text)",
                      background: "transparent",
                      fontWeight: 700,
                      fontSize: 14,
                    }}
                    className="hover:bg-gray-50 transition-all"
                  >
                    Choose Weekly →
                  </button>
                </Link>
              </div>
            </FadeIn>

            {/* Monthly - Popular */}
            <FadeIn delay={0.15}>
              <div
                className="card-lift relative h-full flex flex-col"
                style={{
                  background: "var(--bg-card)",
                  border: "2px solid #0e7490",
                  borderRadius: 20,
                  padding: 28,
                  boxShadow: "0 24px 60px rgba(14,116,144,0.12)",
                }}
              >
                <div
                  style={{
                    position: "absolute",
                    top: -14,
                    left: "50%",
                    transform: "translateX(-50%)",
                  }}
                >
                  <div
                    style={{
                      background: "linear-gradient(135deg, #0e7490, #06b6d4)",
                      color: "white",
                      padding: "5px 16px",
                      borderRadius: 100,
                      fontSize: 10,
                      fontWeight: 700,
                      whiteSpace: "nowrap",
                      boxShadow: "0 4px 16px rgba(14,116,144,0.4)",
                      letterSpacing: "0.08em",
                    }}
                  >
                    MOST POPULAR
                  </div>
                </div>
                <div style={{ marginBottom: 20 }}>
                  <h3
                    style={{
                      color: "var(--accent)",
                      fontSize: 11,
                      fontWeight: 700,
                      textTransform: "uppercase",
                      letterSpacing: "0.12em",
                      marginBottom: 4,
                    }}
                  >
                    Monthly
                  </h3>
                  <p style={{ color: "var(--text-muted)", fontSize: 12, marginBottom: 12 }}>Most popular choice</p>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "flex-end",
                      gap: 6,
                      marginBottom: 6,
                    }}
                  >
                    <span style={{ color: "var(--text-muted)", fontSize: 13, fontWeight: 600, marginBottom: 10 }}>KES</span>
                    <span
                      style={{
                        fontFamily: "var(--font-display)",
                        fontSize: 52,
                        fontWeight: 700,
                        color: "var(--text)",
                        lineHeight: 1,
                      }}
                    >
                      999
                    </span>
                  </div>
                  <p style={{ color: "var(--text-muted)", fontSize: 12, marginBottom: 6 }}>per month · 30 days</p>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ color: "var(--text)", fontSize: 12, fontWeight: 600 }}>KES 33/day</span>
                    <span style={{
                      background: "var(--bg-secondary)",
                      color: "#16a34a",
                      fontSize: 11,
                      fontWeight: 700,
                      padding: "2px 8px",
                      borderRadius: 100,
                    }}>↑ Save 33%</span>
                  </div>
                </div>
                <ul
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                    flex: 1,
                    marginBottom: 24,
                  }}
                >
                  {[
                    "Everything in Weekly",
                    "Save 33% vs paying weekly",
                    "A full month of practice",
                  ].map((item) => (
                    <li
                      key={item}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        color: "var(--text)",
                        fontSize: 14,
                      }}
                    >
                      <CheckCircle
                        className="w-4 h-4 shrink-0"
                        style={{ color: "var(--accent)" }}
                      />
                      {item}
                    </li>
                  ))}
                </ul>
                <Link href="/subscribe">
                  <button
                    style={{
                      width: "100%",
                      padding: "13px 0",
                      borderRadius: 12,
                      background: "linear-gradient(135deg, #0e7490, #06b6d4)",
                      color: "white",
                      fontWeight: 700,
                      fontSize: 14,
                      border: "none",
                      boxShadow: "0 8px 24px rgba(14,116,144,0.3)",
                    }}
                    className="hover:opacity-90 transition-all"
                  >
                    Get Started →
                  </button>
                </Link>
              </div>
            </FadeIn>

            {/* Termly - Best Value */}
            <FadeIn delay={0.2}>
              <div
                className="card-lift relative h-full flex flex-col"
                style={{
                  background: "var(--bg-card)",
                  border: "1.5px solid var(--border)",
                  borderRadius: 20,
                  padding: 28,
                  boxShadow: "0 24px 60px rgba(15,31,61,0.1)",
                }}
              >
                <div
                  style={{
                    position: "absolute",
                    top: -14,
                    left: "50%",
                    transform: "translateX(-50%)",
                  }}
                >
                  <div
                    style={{
                      background: "#0f1f3d",
                      color: "white",
                      padding: "5px 16px",
                      borderRadius: 100,
                      fontSize: 10,
                      fontWeight: 700,
                      whiteSpace: "nowrap",
                      letterSpacing: "0.08em",
                    }}
                  >
                    BEST VALUE
                  </div>
                </div>
                <div style={{ marginBottom: 20 }}>
                  <h3
                    style={{
                      color: "var(--text)",
                      fontSize: 11,
                      fontWeight: 700,
                      textTransform: "uppercase",
                      letterSpacing: "0.12em",
                      marginBottom: 4,
                    }}
                  >
                    Termly
                  </h3>
                  <p style={{ color: "var(--text-muted)", fontSize: 12, marginBottom: 12 }}>Best value for serious students</p>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "flex-end",
                      gap: 6,
                      marginBottom: 6,
                    }}
                  >
                    <span style={{ color: "var(--text-muted)", fontSize: 13, fontWeight: 600, marginBottom: 10 }}>KES</span>
                    <span
                      style={{
                        fontFamily: "var(--font-display)",
                        fontSize: 52,
                        fontWeight: 700,
                        color: "var(--text)",
                        lineHeight: 1,
                      }}
                    >
                      2,199
                    </span>
                  </div>
                  <p style={{ color: "var(--text-muted)", fontSize: 12, marginBottom: 6 }}>per term · 90 days</p>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ color: "var(--text)", fontSize: 12, fontWeight: 600 }}>KES 24/day</span>
                    <span style={{
                      background: "var(--bg-secondary)",
                      color: "#16a34a",
                      fontSize: 11,
                      fontWeight: 700,
                      padding: "2px 8px",
                      borderRadius: 100,
                    }}>↑ Save 27%</span>
                  </div>
                </div>
                <ul
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                    flex: 1,
                    marginBottom: 24,
                  }}
                >
                  {[
                    "Everything in Weekly",
                    "Save 27% vs paying monthly",
                    "Covers a whole school term",
                  ].map((item) => (
                    <li
                      key={item}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        color: "var(--text)",
                        fontSize: 14,
                      }}
                    >
                      <CheckCircle
                        className="w-4 h-4 shrink-0"
                        style={{ color: "var(--text)" }}
                      />
                      {item}
                    </li>
                  ))}
                </ul>
                <Link href="/subscribe">
                  <button
                    style={{
                      width: "100%",
                      padding: "13px 0",
                      borderRadius: 12,
                      background: "#0f1f3d",
                      color: "white",
                      fontWeight: 700,
                      fontSize: 14,
                      border: "none",
                      boxShadow: "0 8px 24px rgba(15,31,61,0.25)",
                    }}
                    className="hover:opacity-90 transition-all"
                  >
                    Choose Termly →
                  </button>
                </Link>
              </div>
            </FadeIn>
          </div>

          <FadeIn delay={0.3} className="text-center mt-8">
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                background: "var(--bg-card)",
                border: "1px solid var(--border)",
                borderRadius: 100,
                padding: "11px 20px",
                boxShadow: "0 2px 8px rgba(0,0,0,0.04)",
              }}
            >
              <Phone className="w-4 h-4" style={{ color: "var(--accent)" }} />
              <span style={{ color: "var(--text)", fontSize: 13, fontWeight: 500 }}>
                Pay with <strong style={{ color: "var(--text)" }}>M-Pesa</strong> -
                no card ever needed
              </span>
            </div>
          </FadeIn>
        </div>
      </section>

      {/* ── FAQ ── */}
      <section id="faq" className="py-20 lg:py-28" style={{ background: "var(--bg-card)" }}>
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <FadeIn className="text-center mb-14">
            <p
              style={{
                color: "var(--accent)",
                fontSize: 12,
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.2em",
                marginBottom: 14,
              }}
            >
              FAQ
            </p>
            <h2
              style={{
                fontFamily: "var(--font-display)",
                fontSize: "clamp(34px, 4vw, 56px)",
                color: "var(--text)",
                lineHeight: 1.1,
              }}
            >
              Honest answers.
            </h2>
          </FadeIn>
          <FadeIn>
            <div
              style={{
                background: "var(--bg-card)",
                border: "1px solid var(--border)",
                borderRadius: 20,
                padding: "8px 28px",
                boxShadow: "0 4px 20px rgba(0,0,0,0.04)",
              }}
            >
              {faqs.map((f) => (
                <FAQItem key={f.q} {...f} />
              ))}
            </div>
          </FadeIn>
        </div>
      </section>

      {/* ── FINAL CTA ── */}
      <section
        className="py-20 lg:py-28 relative overflow-hidden"
        style={{ background: "#0f1f3d" }}
      >
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 70% 60% at 50% 100%, rgba(14,116,144,0.2) 0%, transparent 70%)",
          }}
        />
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center relative">
          <FadeIn>
            <p
              style={{
                color: "#06b6d4",
                fontSize: 12,
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.2em",
                marginBottom: 24,
              }}
            >
              Begin today
            </p>
            <h2
              style={{
                fontFamily: "var(--font-display)",
                fontSize: "clamp(38px, 5vw, 68px)",
                color: "white",
                lineHeight: 1.08,
                marginBottom: 20,
              }}
            >
              Your child's potential
              <br />
              <em style={{ color: "var(--text)" }}>is not the question.</em>
              <br />
              <span className="teal-text">The practice is.</span>
            </h2>
            <p
              style={{
                color: "var(--text)",
                fontSize: 16,
                lineHeight: 1.85,
                marginBottom: 40,
                maxWidth: 520,
                margin: "0 auto 40px",
              }}
            >
              A free quiz every day. No card. Sign up in seconds. Just a student, a
              question, and everything that follows when they finally understand{" "}
              <em>why.</em>
            </p>
            <Link href="/register">
              <button
                style={{
                  background: "linear-gradient(135deg, #0e7490, #06b6d4)",
                  color: "white",
                  fontWeight: 700,
                  fontSize: 16,
                  padding: "16px 40px",
                  borderRadius: 16,
                  border: "none",
                  boxShadow: "0 12px 40px rgba(14,116,144,0.4)",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 10,
                }}
                className="hover:scale-[1.03] transition-all duration-200 group"
              >
                Create your free account
                <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
              </button>
            </Link>
            <p style={{ color: "var(--text)", fontSize: 13, marginTop: 16 }}>
              Free quiz every day · M-Pesa accepted · Cancel anytime
            </p>
          </FadeIn>
        </div>
      </section>

      {/* ── FOOTER ── */}
      <footer
        style={{ background: "#080f1e", borderTop: "1px solid #1e3a6e" }}
        className="py-16"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div
            className="grid grid-cols-2 md:grid-cols-5 gap-8 pb-12"
            style={{ borderBottom: "1px solid #1e3a6e" }}
          >
            <div className="col-span-2">
              <div style={{ marginBottom: 16 }}>
                <Logo size={24} tone="onDark" />
              </div>
              <p
                style={{
                  color: "var(--text)",
                  fontSize: 13,
                  lineHeight: 1.7,
                  maxWidth: 260,
                }}
              >
                Empowering Kenyan students to own their learning - one question
                at a time.
              </p>
            </div>
            {[
              {
                title: "Product",
                links: [
                  ["#features", "Why StadiSpace"],
                  ["#pricing", "Pricing"],
                  ["#faq", "FAQ"],
                  ["/register", "Get started"],
                ],
              },
              {
                title: "Contact",
                links: [
                  ["tel:+254704699683", "Call 0704 699683"],
                  ["/login", "Sign in"],
                ],
              },
              {
                title: "Legal",
                links: [
                  ["/terms", "Terms of use"],
                  ["/privacy", "Privacy policy"],
                  ["/refunds", "Payments & refunds"],
                ],
              },
            ].map((col) => (
              <div key={col.title}>
                <h3
                  style={{
                    color: "var(--text)",
                    fontSize: 11,
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.1em",
                    marginBottom: 16,
                  }}
                >
                  {col.title}
                </h3>
                <ul
                  style={{ display: "flex", flexDirection: "column", gap: 10 }}
                >
                  {col.links.map(([href, label]) => (
                    <li key={label}>
                      <a
                        href={href}
                        style={{ color: "var(--text)", fontSize: 13 }}
                        className="hover:text-teal-400 transition-colors"
                      >
                        {label}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="pt-8 flex flex-col md:flex-row items-center justify-between gap-4">
            <p style={{ color: "var(--text)", fontSize: 12 }}>
              © {new Date().getFullYear()} StadiSpace. All rights reserved.
            </p>
            <p style={{ color: "var(--text)", fontSize: 12 }}>
              Made with purpose for Kenyan students 🇰🇪
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
