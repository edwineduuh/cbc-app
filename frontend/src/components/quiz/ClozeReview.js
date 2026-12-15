"use client";

import { useState } from "react";
import WorkedFeedback from "@/components/quiz/WorkedFeedback";

/**
 * A fill-in-the-blanks passage reviewed as ONE passage: the learner's choices
 * written into the blanks (right in green; wrong crossed out in red with the
 * right word beside it). Tap a blank to read why under the passage.
 */

/** Does this question review as a passage? (a passage with __N__ blanks and one part per blank) */
export function isCloze(quizQ, partResults) {
  const text = quizQ?.passage?.content || "";
  return /__\d+__/.test(text) && Array.isArray(partResults) && partResults.length > 1;
}

const letterOf = (v) => {
  const m = String(v ?? "").trim().match(/^([A-Da-d])(?:\s*[:.)]|$)/);
  return m ? m[1].toUpperCase() : "";
};

export default function ClozeReview({ quizQ, partResults }) {
  const [open, setOpen] = useState(null);
  const parts = quizQ?.parts || [];

  // Blank number -> { result, chosen, correct }
  const blanks = {};
  partResults.forEach((r, i) => {
    const part = parts.find((p) => String(p.id) === String(r.part_id)) || parts[i] || {};
    const m = String(r.part_label ?? part.part_label ?? "").match(/\d+/);
    const n = m ? parseInt(m[0], 10) : i + 1;
    const pick = (letter) => (letter ? part[`option_${letter.toLowerCase()}`] || letter : "");
    const chosenLetter = letterOf(r.student_answer);
    blanks[n] = {
      result: r,
      chosen: pick(chosenLetter) || String(r.student_answer || "").trim(),
      correct: pick(letterOf(part.correct_answer || r.correct_answer)) || String(r.correct_answer || "").trim(),
      right: r.max_marks > 0 ? r.marks_awarded >= r.max_marks : r.is_correct,
    };
  });
  const nums = Object.keys(blanks).map(Number).sort((a, b) => a - b);
  const wrong = nums.filter((n) => !blanks[n].right);

  const blank = (n, key) => {
    const b = blanks[n];
    if (!b) return <span key={key}>_{n}_</span>;
    const active = open === n;
    return (
      <button
        key={key}
        type="button"
        onClick={() => setOpen(active ? null : n)}
        aria-label={`Blank ${n}: ${b.right ? "right" : "wrong"}`}
        style={{
          display: "inline", padding: "1px 6px", margin: "0 2px", borderRadius: 6, cursor: "pointer",
          font: "inherit", lineHeight: 1.9, border: "none",
          background: active ? (b.right ? "rgba(60,203,139,0.28)" : "rgba(240,113,120,0.28)")
            : (b.right ? "rgba(60,203,139,0.12)" : "rgba(240,113,120,0.12)"),
          boxShadow: active ? `0 0 0 2px ${b.right ? "#3CCB8B" : "#F07178"}` : "none",
        }}
      >
        <sup style={{ fontSize: 10, color: "var(--text-muted)", marginRight: 3 }}>{n}</sup>
        {b.right ? (
          <b style={{ color: "#3CCB8B" }}>{b.chosen}</b>
        ) : (
          <>
            <s style={{ color: "#F07178" }}>{b.chosen || "blank"}</s>{" "}
            <b style={{ color: "#3CCB8B" }}>{b.correct}</b>
          </>
        )}
      </button>
    );
  };

  const text = String(quizQ.passage.content || "").replace(/\\n/g, "\n");
  const chosen = open != null ? blanks[open] : null;

  return (
    <div style={{ paddingTop: 16 }}>
      <p style={{ fontSize: 14, fontWeight: 700, color: "var(--text)", marginBottom: 10 }}>
        {nums.length - wrong.length}/{nums.length} blanks right
        {wrong.length > 0 && (
          <span style={{ fontWeight: 500, color: "var(--text-muted)" }}>
            {" "}· tap {wrong.length === 1 ? `blank ${wrong[0]}` : `blanks ${wrong.slice(0, -1).join(", ")} and ${wrong.at(-1)}`} to see why
          </span>
        )}
      </p>
      <p style={{ fontSize: 13, color: "var(--text-muted)", marginBottom: 10, lineHeight: 1.6 }}>
        Your answers are written into the passage. <b style={{ color: "#3CCB8B" }}>Green</b> is right.{" "}
        <b style={{ color: "#F07178" }}>Red</b> is wrong, with the right word beside it.{" "}
        <b style={{ color: "var(--text)" }}>Tap any answer to see why.</b>
      </p>
      {quizQ.passage.title && (
        <p style={{ fontSize: 15, fontWeight: 700, color: "var(--text)", marginBottom: 8 }}>{quizQ.passage.title}</p>
      )}
      <div style={{ fontSize: 15, lineHeight: 1.9, color: "var(--text)", background: "var(--bg-secondary)",
                    borderRadius: 12, padding: "14px 16px", whiteSpace: "pre-wrap" }}>
        {text.split(/(__\d+__)/g).map((seg, i) => {
          const m = seg.match(/^__(\d+)__$/);
          return m ? blank(parseInt(m[1], 10), i) : <span key={i}>{seg}</span>;
        })}
      </div>
      {chosen && (
        <div style={{ marginTop: 12, borderLeft: `3px solid ${chosen.right ? "#3CCB8B" : "#F07178"}`,
                      background: "var(--bg-secondary)", borderRadius: 12, padding: "12px 16px" }}>
          <p style={{ fontSize: 13, fontWeight: 700, color: chosen.right ? "#3CCB8B" : "#F07178", marginBottom: 6 }}>
            Blank {open}: {chosen.right ? "right" : `you chose "${chosen.chosen || "nothing"}", the answer is "${chosen.correct}"`}
          </p>
          <WorkedFeedback feedback={chosen.result.feedback} studyTip={chosen.result.study_tip}
                          accent={chosen.right ? "#3CCB8B" : "#F07178"} />
        </div>
      )}
    </div>
  );
}
