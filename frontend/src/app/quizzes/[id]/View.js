"use client";
import { fetchWithAuth } from "@/lib/api";
import { getGradeBand } from "@/lib/gradeBand";
import { useState, useEffect, useRef, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter, useSearchParams } from "next/navigation";
import { useRouteParams } from "@/lib/routeParams";
import { motion, AnimatePresence } from "framer-motion";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle,
  Flag,
  Send,
  Loader2,
  X,
  Menu,
  Lightbulb,
} from "lucide-react";
import SimpleMathInput from "@/components/SimpleMathInput";
import ChemTextBar from "@/components/ChemTextBar";
import PhysicsFormulaBar from "@/components/PhysicsFormulaBar";
import FinancialStatementInput from "@/components/FinancialStatementInput";
import katex from "katex";
import "katex/dist/katex.min.css";
import { renderMathHtml, tidyFeedback, answerHtml } from "@/lib/math";
import AnswerOption, { optionTex, correctLetterOf } from "@/components/quiz/AnswerOption";
import { celebrateXp } from "@/components/xp/XpChip";
import { statusOf, partResultsOf, PartFeedbackDropdown, tipLabel, stripTipPrefix, isLongKey, showKey, keyHtml } from "@/components/quiz/WorkedFeedback";
import ExplanationVideos from "@/components/quiz/ExplanationVideos";
import { notify } from "@/lib/notify";
import useSidewaysReading from "@/lib/useSidewaysReading";
import { quizDone, stillHere } from "@/lib/sitting";


/* The hint button: one hint per question, written to point the way without
   giving the answer. Opening it never changes marks; it halves the XP. */
function HintBox({ questionId, text, onLoaded, sw }) {
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const open = async () => {
    setLoading(true);
    setErr("");
    try {
      const r = await fetchWithAuth(`${API}/quizzes/questions/${questionId}/hint/`, { method: "POST", body: "{}" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || (sw ? "Kidokezo hakipatikani sasa." : "The hint isn't available right now."));
      onLoaded(d.hint || "");
      if (!d.hint) return;                  // no good hint: the button goes, no XP lost
      // The hint halves what this question can earn (10 -> 5): show it.
      celebrateXp(-5, { label: sw ? "kidokezo" : "hint used", preview: true });
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  };
  if (text === "") return null;
  if (text) {
    return (
      <div role="note" style={{ margin: "-10px 0 22px", padding: "14px 16px", borderRadius: 14,
        background: "rgba(232,182,91,0.10)", border: "1.5px solid rgba(232,182,91,0.45)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 800,
          color: "#d4900a", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 4 }}>
          <Lightbulb size={14} /> {sw ? "Kidokezo" : "Hint"}
        </div>
        <p style={{ fontSize: 15, color: "var(--text)", lineHeight: 1.55, margin: 0 }}>{text}</p>
      </div>
    );
  }
  return (
    <div style={{ margin: "-12px 0 20px" }}>
      <button type="button" onClick={open} disabled={loading}
        style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 999,
          border: "1.5px solid rgba(232,182,91,0.6)", background: "var(--bg-card)", color: "#d4900a",
          fontWeight: 700, fontSize: 14, cursor: loading ? "wait" : "pointer" }}>
        <Lightbulb size={15} /> {loading ? (sw ? "Inapakia…" : "Getting your hint…") : (sw ? "Kidokezo" : "Hint")}
      </button>
      <span style={{ marginLeft: 10, fontSize: 12, color: "var(--text-muted)" }}>
        {sw ? "Hakibadilishi alama zako; XP ya swali hili hupungua nusu." : "Won't change your marks. Halves the XP for this question."}
      </span>
      {err && <p role="alert" style={{ marginTop: 6, fontSize: 13, color: "#d64545" }}>{err}</p>}
    </div>
  );
}

/* Serve Cloudinary images straight from its CDN with auto format/quality and a
   width cap - far faster than proxying through the Next.js image optimizer. */
function cldOptimize(url, width = 900) {
  if (!url || !url.includes("res.cloudinary.com") || !url.includes("/upload/")) {
    return url;
  }
  return url.replace("/upload/", `/upload/f_auto,q_auto,w_${width}/`);
}

const API =
  process.env.NEXT_PUBLIC_API_URL ||
  "https://cbc-backend-production-0fd4.up.railway.app/api";
function _katex(expr, display) {
  try {
    return katex.renderToString(expr.trim(), {
        displayMode: display,
        throwOnError: false,
      });
  } catch {
    return expr;
  }
}
function _mdTableToHtml(text) {
  const tableRe = /(\|.+\|\s*\n\|[-| :]+\|\s*\n(?:\|.+\|\s*\n?)*)/g;
  return text.replace(tableRe, (block) => {
    const rows = block.trim().split("\n").map(r => r.trim());
    const header = rows[0].split("|").filter((_, i, a) => i > 0 && i < a.length - 1)
      .map(c => `<th style="padding:6px 12px;border:1px solid var(--border);background:var(--bg-secondary);color:var(--text);font-weight:700;text-align:left;font-size:13px">${c.trim()}</th>`).join("");
    const body = rows.slice(2).map(r => {
      const cells = r.split("|").filter((_, i, a) => i > 0 && i < a.length - 1)
        .map(c => `<td style="padding:6px 12px;border:1px solid var(--border);color:var(--text);font-size:13px">${c.trim()}</td>`).join("");
      return `<tr>${cells}</tr>`;
    }).join("");
    return `<table style="border-collapse:collapse;margin:10px 0;width:auto;max-width:100%"><thead><tr>${header}</tr></thead><tbody>${body}</tbody></table>`;
  });
}

function renderMath(text) {
  if (!text) return "";
  return renderMathHtml(_mdTableToHtml(text));
}

// Renders text preserving newlines as <br/> and processing math
function renderText(text) {
  if (!text) return "";
  return renderMath(text).replace(/\n/g, "<br/>");
}

function renderTextWithBlanks(text, answeredBlanks = {}) {
  if (!text) return "";
  let result = renderMath(text);
  result = result.replace(/__(\d+)__/g, (_, numStr) => {
    const num = parseInt(numStr);
    const answer = answeredBlanks[num];
    return answer
      ? `<span style="display:inline-block;min-width:80px;border-bottom:2px solid #2563eb;background:#eff6ff;color:#1d4ed8;font-weight:700;padding:0 6px 2px;border-radius:4px;margin:0 2px;">${answer}</span>`
      : `<span style="display:inline-block;min-width:80px;border-bottom:2px solid #8892a4;color:#6b7280;padding:0 6px 2px;margin:0 2px;">_${num}_</span>`;
  });
  return result.replace(/\n/g, "<br/>");
}
// ─── Passage Content Formatter ────────────────────────────────────────────────
function PassageContent({
  type,
  content,
  activeBlank = null,
  answeredBlanks = {},
}) {
  const t = (type || "").toLowerCase();

  // Renders text and replaces __N__ with interactive blank spans
  const renderWithBlanks = (text) => {
    const parts = text.split(/(__\d+__)/g);
    return parts.map((part, i) => {
      const match = part.match(/^__(\d+)__$/);
      if (!match)
        return (
          <span
            key={i}
            dangerouslySetInnerHTML={{ __html: renderMath(part) }}
          />
        );
      const num = parseInt(match[1]);
      const isActive = activeBlank === num;
      const answer = answeredBlanks[num];
      return (
        <span
          key={i}
          id={`blank-${num}`}
          style={{
            display: "inline-block",
            minWidth: 80,
            borderBottom: `2px solid ${isActive ? "#20B8A6" : answer ? "#7FB0EA" : "#8892a4"}`,
            background: isActive
              ? "#e8f4ff"
              : answer
                ? "rgba(77,141,218,0.10)"
                : "transparent",
            color: isActive ? "#20B8A6" : answer ? "#7FB0EA" : "var(--text)",
            fontWeight: answer ? 700 : 400,
            padding: "0 6px 2px",
            borderRadius: 4,
            margin: "0 2px",
            transition: "all 0.3s ease",
            boxShadow: isActive ? "0 0 0 3px #bdd7f5" : "none",
            fontSize: 15,
          }}
        >
          {answer ?? `_${num}_`}
        </span>
      );
    });
  };

  if (t === "poem") {
    return (
      <div style={{ fontStyle: "italic", color: "var(--text)" }}>
        {content.split("\n").map((line, i) => (
          <div
            key={i}
            style={{
              lineHeight: 2.2,
              paddingLeft: line.startsWith("  ") ? 24 : 0,
              minHeight: line.trim() === "" ? 20 : "auto",
              fontSize: 15,
            }}
            dangerouslySetInnerHTML={{
              __html: line.trim() === "" ? "\u00A0" : renderMath(line),
            }}
          />
        ))}
      </div>
    );
  }

  if (t === "dialogue") {
    const lines = content.split("\n").filter((l) => l.trim() !== "");
    const speakerColors = [
      "#20B8A6",
      "#1d8f57",
      "#c0334a",
      "#d4900a",
      "#764ba2",
      "#0ea5c9",
      "#e05d20",
      "#2d6a4f",
    ];
    const speakerMap = {};
    let colorIdx = 0;
    const getColor = (speaker) => {
      const key = speaker.trim().toLowerCase();
      if (!speakerMap[key]) {
        speakerMap[key] = speakerColors[colorIdx % speakerColors.length];
        colorIdx++;
      }
      return speakerMap[key];
    };
    return (
      <div style={{ color: "var(--text)" }}>
        {lines.map((line, i) => {
          const match = line.match(/^([^:]{1,40}):\s*(.+)/);
          if (match) {
            const speaker = match[1].trim();
            const speech = match[2].trim();
            const color = getColor(speaker);
            return (
              <div
                key={i}
                style={{
                  display: "flex",
                  gap: 12,
                  marginBottom: 12,
                  alignItems: "flex-start",
                }}
              >
                <span
                  style={{
                    fontWeight: 700,
                    color,
                    fontSize: 11,
                    minWidth: 70,
                    maxWidth: 80,
                    flexShrink: 0,
                    paddingTop: 3,
                    fontFamily: "var(--font-sans)",
                    textTransform: "uppercase",
                    letterSpacing: "0.03em",
                    lineHeight: 1.3,
                    opacity: 0.85,
                  }}
                >
                  {speaker}
                </span>
                <span
                  style={{
                    fontSize: 15,
                    color: "var(--text)",
                    flex: 1,
                    lineHeight: 1.75,
                  }}
                  dangerouslySetInnerHTML={{ __html: renderMath(speech) }}
                />
              </div>
            );
          }
          return (
            <div
              key={i}
              style={{
                fontSize: 13,
                color: "var(--text-muted)",
                fontStyle: "italic",
                marginBottom: 10,
                paddingLeft: 8,
                borderLeft: "3px solid var(--border)",
              }}
              dangerouslySetInnerHTML={{ __html: renderMath(line) }}
            />
          );
        })}
      </div>
    );
  }

  if (t === "narrative" || t === "prose" || t === "story") {
    const paragraphs = content.split(/\n\n+/).filter((p) => p.trim());
    return (
      <div>
        {paragraphs.map((para, i) => (
          <p
            key={i}
            style={{
              fontSize: 15,
              lineHeight: 1.9,
              color: "var(--text)",
              marginBottom: 14,
              textIndent: "1.4em",
            }}
          >
            {renderWithBlanks(para.trim())}
          </p>
        ))}
      </div>
    );
  }

  // Default - handles blanks too
  return (
    <p
      style={{
        fontSize: 15,
        lineHeight: 1.9,
        color: "var(--text)",
        whiteSpace: "pre-line",
      }}
    >
      {renderWithBlanks(content)}
    </p>
  );
}

// ─── MCQ Option ───────────────────────────────────────────────────────────────
function MCQOption({ letter, text, imageUrl, selected, onClick, mark, disabled }) {
  return (
    <AnswerOption letter={letter} html={renderMath(optionTex(text))} imageUrl={imageUrl}
                  selected={selected} mark={mark} onClick={onClick} disabled={disabled} />
  );
}

// ─── Part Answer Block - full Chemistry + Physics formula bars for multipart ──

function PartAnswerBlock({ value, onChange, isKiswahili, subject = "", disabled = false }) {
  const partRef = useRef(null);
  // Chemistry / Physics symbol bars only where they belong - not on Maths,
  // English or Social Studies parts.
  const chem = /chem|science/i.test(subject);
  const phys = /physic|science/i.test(subject);
  return (
    <div>
      {chem && !disabled && <ChemTextBar textareaRef={partRef} value={value} onChange={onChange} />}
      {phys && !disabled && (
        <PhysicsFormulaBar
          textareaRef={partRef}
          value={value}
          onChange={onChange}
        />
      )}
      <div style={{ position: "relative" }}>
        <textarea
          ref={partRef}
          value={value}
          readOnly={disabled}
          onChange={(e) => onChange(e.target.value)}
          rows={3}
          placeholder={
            isKiswahili
              ? "Andika jibu lako hapa\u2026"
              : "Write your answer here\u2026"
          }
          style={{
            width: "100%",
            border: "2px solid var(--border)",
            borderRadius: 14,
            padding: "12px 16px",
            fontSize: 15,
            color: "var(--text)",
            background: "var(--bg-card)",
            fontFamily: "var(--font-sans)",
            lineHeight: 1.7,
            resize: "none",
          }}
          onFocus={(e) => (e.target.style.borderColor = "#20B8A6")}
          onBlur={(e) => (e.target.style.borderColor = "var(--border)")}
        />
        <span
          style={{
            position: "absolute",
            bottom: 10,
            right: 12,
            fontSize: 11,
            color: "var(--text-muted)",
            fontWeight: 600,
          }}
        >
          {isKiswahili ? `herufi ${value.length}` : `${value.length} chars`}
        </span>
      </div>
    </div>
  );
}

// ─── Table Questions ──────────────────────────────────────────────────────────

function getMatchingConfig(tableData) {
  // Returns { ec, ic, getAnswer } if this is a matching table, else null.
  const rows = tableData?.rows || [];
  if (rows.length < 2 || rows[0]?.length !== 2) return null;
  const dataRows = rows.slice(1);

  const editableCols = new Set();
  dataRows.forEach((row) =>
    row.forEach((cell, c) => {
      if (cell.e) editableCols.add(c);
    }),
  );

  // Learners get the answers removed by the server: the chips arrive as a
  // shuffled `chip_pool` and the answer column is blank, so which chip
  // belongs to which row is not in the page. See redact_table() in
  // questions/serializers.py.
  if (Array.isArray(tableData.chip_pool) && editableCols.size === 1) {
    const ec = [...editableCols][0];
    return {
      ec,
      ic: ec === 0 ? 1 : 0,
      getAnswer: () => "",
      pool: tableData.chip_pool,
      multi: !!tableData.chip_multi,
    };
  }

  if (editableCols.size === 1) {
    const ec = [...editableCols][0];
    const ic = ec === 0 ? 1 : 0;
    // Accept cells where .a is set; also fall back to .v so teachers don't
    // have to separately fill the "Correct answer" field.
    if (
      dataRows.every((row) => row[ec]?.a?.trim() || row[ec]?.v?.trim()) &&
      dataRows.every((row) => row[ic]?.v?.trim())
    ) {
      return {
        ec,
        ic,
        getAnswer: (row) => row[ec].a?.trim() || row[ec].v?.trim(),
      };
    }
  }

  // Fallback: both columns fully static (.e false) but both have .v values -
  // teacher filled the table as a reference and expects matching behaviour.
  // Treat column index 1 as the answer pool.
  if (editableCols.size === 0) {
    if (
      dataRows.every((row) => row[0]?.v?.trim()) &&
      dataRows.every((row) => row[1]?.v?.trim())
    ) {
      return { ec: 1, ic: 0, getAnswer: (row) => row[1].v?.trim() };
    }
  }

  return null;
}

function isMatchingTable(tableData) {
  return getMatchingConfig(tableData) !== null;
}

function MatchingTable({ tableData, answer, onAnswer }) {
  const rows = tableData.rows;
  const headers = rows[0];
  const dataRows = rows.slice(1);
  const cfg = getMatchingConfig(tableData);
  const { ec, ic, getAnswer } = cfg;
  const serverPool = cfg.pool; // present for learners (answers redacted)

  // A cell's answer may be a COMMA-SEPARATED set of chips. Multi-mode (several
  // chips per cell + reuse) kicks in when any cell lists >1 chip, or an answer
  // repeats across rows. Otherwise it stays the classic 1-to-1, used-once flow.
  const rowTokens = (row) =>
    getAnswer(row).split(",").map((s) => s.trim()).filter(Boolean);
  const allTokens = serverPool || dataRows.flatMap(rowTokens);
  const distinctTokens = [...new Set(allTokens)];
  const multiMode = serverPool
    ? cfg.multi
    : dataRows.some((row) => rowTokens(row).length > 1) ||
      allTokens.length !== distinctTokens.length;

  // Shuffle the chip pool once on mount.
  const [pool] = useState(() => {
    const items = serverPool
      ? distinctTokens.map((text, i) => ({ key: `t${i}`, text }))
      : multiMode
      ? distinctTokens.map((text, i) => ({ key: `t${i}`, text }))
      : dataRows.map((row, ri) => ({ key: `${ri + 1}_${ec}`, text: getAnswer(row) }));
    return items.sort(() => Math.random() - 0.5);
  });
  const [selected, setSelected] = useState(null);

  // ans[key] is ALWAYS an array of placed chip texts (back-compat: coerce old
  // single-value answers to arrays).
  const rawAns = typeof answer === "object" && answer ? answer : {};
  const ans = {};
  for (const k in rawAns) {
    ans[k] = Array.isArray(rawAns[k]) ? rawAns[k] : rawAns[k] ? [rawAns[k]] : [];
  }
  const placedAt = (key) => ans[key] || [];

  const placedTexts = new Set(Object.values(ans).flat());
  // Multi-mode chips are reusable, so the pool always stays available.
  const available = multiMode ? pool : pool.filter((p) => !placedTexts.has(p.text));

  const handleZone = (ri) => {
    const key = `${ri + 1}_${ec}`;
    if (selected) {
      const item = pool.find((p) => p.key === selected);
      if (!item) return;
      const cur = placedAt(key);
      if (multiMode) {
        if (!cur.includes(item.text)) onAnswer({ ...ans, [key]: [...cur, item.text] });
      } else {
        onAnswer({ ...ans, [key]: [item.text] }); // replace (1-to-1)
      }
      setSelected(null);
    } else if (!multiMode && placedAt(key).length) {
      // classic: tap a filled zone (no selection) to clear it
      const next = { ...ans };
      delete next[key];
      onAnswer(next);
    }
  };

  const removeChip = (key, text, e) => {
    e.stopPropagation();
    const next = { ...ans, [key]: placedAt(key).filter((t) => t !== text) };
    if (next[key].length === 0) delete next[key];
    onAnswer(next);
  };

  return (
    <div style={{ fontFamily: "var(--font-sans)" }}>
      {/* Instructions */}
      <p
        style={{
          fontSize: 12,
          color: "#20B8A6",
          fontWeight: 700,
          marginBottom: 12,
          letterSpacing: "0.04em",
          textTransform: "uppercase",
        }}
      >
        {selected
          ? "▶ Now tap a row to place it"
          : multiMode
            ? "Tap an answer, then a row - you can place several per row and reuse the same answer"
            : "Step 1 - tap an answer below · Step 2 - tap its match in the table"}
      </p>

      {/* Table */}
      <div
        style={{
          overflowX: "auto",
          marginBottom: 18,
          borderRadius: 14,
          border: "1.5px solid var(--border)",
          boxShadow: "0 2px 12px rgba(0,0,0,0.05)",
        }}
      >
        <table
          style={{ width: "100%", borderCollapse: "collapse", minWidth: 340 }}
        >
          <thead>
            <tr>
              {headers.map((cell, c) => (
                <th
                  key={c}
                  style={{
                    padding: "12px 16px",
                    textAlign: "left",
                    fontSize: 13,
                    fontWeight: 700,
                    color: "var(--text)",
                    background: "var(--bg)",
                    borderBottom: "2px solid var(--border)",
                    borderRight:
                      c < headers.length - 1 ? "1.5px solid var(--border)" : "none",
                  }}
                >
                  {cell.v}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {dataRows.map((row, ri) => {
              const key = `${ri + 1}_${ec}`;
              const placed = placedAt(key);
              const isTarget = selected && (multiMode || placed.length === 0);
              return (
                <tr
                  key={ri}
                  style={{ background: ri % 2 === 0 ? "var(--bg-card)" : "var(--bg-secondary)" }}
                >
                  {/* Column A item */}
                  <td
                    style={{
                      padding: "12px 16px",
                      fontSize: 14,
                      fontWeight: 600,
                      color: "var(--text)",
                      borderBottom:
                        ri < dataRows.length - 1 ? "1px solid var(--border)" : "none",
                      borderRight: "1.5px solid var(--border)",
                    }}
                  >
                    {row[ic].v}
                  </td>
                  {/* Drop zone */}
                  <td
                    onClick={() => handleZone(ri)}
                    style={{
                      padding: "10px 14px",
                      cursor: isTarget || placed.length ? "pointer" : "default",
                      borderBottom:
                        ri < dataRows.length - 1 ? "1px solid var(--border)" : "none",
                      background: isTarget
                        ? "rgba(77,141,218,0.10)"
                        : placed.length
                          ? "var(--bg-secondary)"
                          : "transparent",
                      transition: "background 0.15s",
                    }}
                  >
                    {placed.length ? (
                      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                        {placed.map((txt, idx) => (
                          <span
                            key={idx}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 6,
                              background: "rgba(60,203,139,0.14)",
                              borderRadius: 8,
                              padding: "4px 8px",
                              fontSize: 13,
                              fontWeight: 600,
                              color: "#6EE7A8",
                            }}
                          >
                            {txt}
                            <button
                              onClick={(e) => removeChip(key, txt, e)}
                              style={{
                                background: "rgba(240,113,120,0.14)",
                                border: "none",
                                borderRadius: 6,
                                padding: "1px 6px",
                                fontSize: 11,
                                color: "#F07178",
                                cursor: "pointer",
                                fontWeight: 700,
                                flexShrink: 0,
                              }}
                            >
                              ✕
                            </button>
                          </span>
                        ))}
                        {multiMode && isTarget && (
                          <span style={{ fontSize: 12, color: "#20B8A6", fontWeight: 700 }}>+ add</span>
                        )}
                      </div>
                    ) : (
                      <span
                        style={{
                          fontSize: 13,
                          color: isTarget ? "#20B8A6" : "var(--text-muted)",
                          fontWeight: isTarget ? 700 : 400,
                          border: `2px dashed ${isTarget ? "#20B8A6" : "var(--border)"}`,
                          borderRadius: 8,
                          padding: "6px 12px",
                          display: "block",
                          transition: "all 0.15s",
                        }}
                      >
                        {isTarget ? "Tap to place here →" : "- empty -"}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Answer pool */}
      {available.length > 0 && (
        <div>
          <p
            style={{
              fontSize: 11,
              fontWeight: 700,
              color: "var(--text)",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
              marginBottom: 8,
            }}
          >
            Answer choices
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {available.map((item) => {
              const isSel = selected === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setSelected(isSel ? null : item.key)}
                  style={{
                    padding: "9px 16px",
                    fontSize: 13,
                    fontWeight: 600,
                    borderRadius: 10,
                    border: `2px solid ${isSel ? "#20B8A6" : "var(--border)"}`,
                    background: isSel ? "#0E7490" : "var(--bg-card)",
                    color: isSel ? "#fff" : "var(--text)",
                    cursor: "pointer",
                    transition: "all 0.15s",
                    boxShadow: isSel
                      ? "0 2px 8px rgba(26,111,196,0.25)"
                      : "0 1px 4px rgba(0,0,0,0.06)",
                  }}
                >
                  {item.text}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {!multiMode && available.length === 0 && (
        <p
          style={{
            fontSize: 13,
            color: "#3CCB8B",
            fontWeight: 700,
            textAlign: "center",
            padding: "8px 0",
          }}
        >
          ✓ All answers placed - review and submit
        </p>
      )}
    </div>
  );
}

function FillInTable({ tableData, answer, onAnswer }) {
  const rows = tableData.rows;
  const ans = typeof answer === "object" && answer ? answer : {};

  const update = (r, c, val) => onAnswer({ ...ans, [`${r}_${c}`]: val });

  return (
    <div
      style={{
        overflowX: "auto",
        borderRadius: 14,
        border: "1.5px solid var(--border)",
        boxShadow: "0 2px 12px rgba(0,0,0,0.05)",
      }}
    >
      <table
        style={{ width: "100%", borderCollapse: "collapse", minWidth: 300 }}
      >
        <tbody>
          {rows.map((row, r) => (
            <tr
              key={r}
              style={{
                background:
                  r === 0 ? "var(--bg-secondary)" : r % 2 === 1 ? "var(--bg-card)" : "var(--bg-secondary)",
              }}
            >
              {row.map((cell, c) => (
                <td
                  key={c}
                  style={{
                    padding: cell.e ? "8px 10px" : "12px 16px",
                    borderBottom:
                      r < rows.length - 1 ? "1px solid var(--border)" : "none",
                    borderRight:
                      c < row.length - 1 ? "1.5px solid var(--border)" : "none",
                    fontSize: 14,
                    fontWeight: r === 0 ? 700 : 400,
                    color: "var(--text)",
                    background: cell.e ? "rgba(77,141,218,0.10)" : "inherit",
                    minWidth: 100,
                  }}
                >
                  {cell.e ? (
                    <input
                      type="text"
                      value={ans[`${r}_${c}`] || ""}
                      onChange={(e) => update(r, c, e.target.value)}
                      placeholder="Your answer…"
                      style={{
                        width: "100%",
                        border: "none",
                        background: "transparent",
                        fontSize: 14,
                        fontWeight: 500,
                        color: "var(--text)",
                        outline: "none",
                        fontFamily: "var(--font-sans)",
                      }}
                    />
                  ) : (
                    cell.v
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─── Question Nav ─────────────────────────────────────────────────────────────
function QuestionNav({ questions, answers, currentIdx, onJump, show, reach }) {
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          className="question-nav"
          initial={{ opacity: 0, x: 16 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 16 }}
          style={{
            position: "fixed",
            top: 80,
            right: 12,
            zIndex: 25,
            display: "flex",
            flexDirection: "column",
            gap: 5,
            maxHeight: "calc(100vh - 100px)",
            overflowY: "auto",
            overflowX: "visible",
            scrollbarWidth: "none",
            msOverflowStyle: "none",
            padding: "6px 4px",
            background: "rgba(255,255,255,0.85)",
            backdropFilter: "blur(6px)",
            borderRadius: 14,
            boxShadow: "0 2px 16px rgba(0,0,0,0.08)",
            border: "1px solid var(--border)",
          }}
        >
          {questions.map((_, i) => {
            const answered = answers[i] !== undefined && answers[i] !== "";
            const current = i === currentIdx;
            const locked = i > reach;           // one at a time: no skipping ahead
            return (
              <button
                key={i}
                onClick={() => !locked && onJump(i)}
                disabled={locked}
                aria-disabled={locked}
                title={locked ? `Q${i + 1} - answer the questions before it first` : `Q${i + 1}`}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 9,
                  border: current
                    ? "2px solid #20B8A6"
                    : "2px solid transparent",
                  cursor: locked ? "not-allowed" : "pointer",
                  opacity: locked ? 0.45 : 1,
                  fontWeight: 700,
                  fontSize: 12,
                  background: current
                    ? "#20B8A6"
                    : answered
                      ? "#d4edda"
                      : "var(--bg-secondary)",
                  color: current ? "#fff" : answered ? "#1a7a4a" : "var(--text-muted)",
                  transition: "all 0.15s",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontFamily: "var(--font-sans)",
                  flexShrink: 0,
                }}
              >
                {i + 1}
              </button>
            );
          })}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ─── Submit Modal ─────────────────────────────────────────────────────────────
const facts = [
  "💡 CBE focuses on skills and competency, not just memorization.",
  "📚 Regular practice improves retention by up to 80%.",
  "🧠 Taking quizzes is more effective than re-reading notes.",
  "⏱️ Short daily practice sessions beat long weekly cramming.",
  "Students who review mistakes improve faster than those who don't.",
];
const fact = facts[Math.floor(Math.random() * facts.length)];

function SubmitModal({ open, onConfirm, onCancel, unanswered, submitting }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 50,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
            background: "rgba(10,10,30,0.5)",
            backdropFilter: "blur(8px)",
          }}
        >
          <motion.div
            initial={{ scale: 0.93, y: 20 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.93, y: 20 }}
            style={{
              background: "var(--bg-card)",
              borderRadius: 24,
              padding: 32,
              width: "100%",
              maxWidth: 400,
              boxShadow: "0 24px 80px rgba(0,0,0,0.2)",
            }}
          >
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: 16,
                background: "#e8f4ff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                margin: "0 auto 20px",
              }}
            >
              <Send size={24} color="#20B8A6" />
            </div>
            <h3
              style={{
                fontSize: 22,
                fontWeight: 800,
                textAlign: "center",
                color: "var(--text)",
                marginBottom: 10,
                fontFamily: "var(--font-sans)",
              }}
            >
              Submit Quiz?
            </h3>
            {unanswered > 0 ? (
              <div
                style={{
                  background: "#fff7ed",
                  border: "1.5px solid #fb923c",
                  borderRadius: 12,
                  padding: "12px 16px",
                  marginBottom: 20,
                  textAlign: "center",
                }}
              >
                <p style={{ fontSize: 15, fontWeight: 700, color: "#c2410c", marginBottom: 4 }}>
                  ⚠ {unanswered} question{unanswered !== 1 ? "s" : ""} not answered
                </p>
                <p style={{ fontSize: 13, color: "#9a3412", lineHeight: 1.5 }}>
                  Go back and attempt them - take a breath, stay calm, and do your best on each one. You will still see the correct answer in the feedback.
                </p>
              </div>
            ) : (
              <p
                style={{
                  fontSize: 14,
                  color: "#3CCB8B",
                  fontWeight: 600,
                  textAlign: "center",
                  marginBottom: 24,
                  fontFamily: "var(--font-sans)",
                }}
              >
                ✓ All questions answered. Ready to submit!
              </p>
            )}
            {submitting && (
              <div
                style={{
                  background: "#f0f6ff",
                  borderRadius: 12,
                  padding: "12px 16px",
                  marginBottom: 16,
                  textAlign: "center",
                }}
              >
                <p
                  style={{
                    fontSize: 13,
                    color: "#20B8A6",
                    fontWeight: 600,
                    marginBottom: 6,
                  }}
                >
                  We are marking your answers…
                </p>
                <p style={{ fontSize: 12, color: "var(--text-muted)" }}>{fact}</p>
              </div>
            )}
            <div style={{ display: "flex", gap: 12 }}>
              <button
                onClick={onCancel}
                style={{
                  flex: 1,
                  padding: "12px 0",
                  borderRadius: 12,
                  border: "2px solid var(--border)",
                  background: "var(--bg-card)",
                  color: "var(--text)",
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: "pointer",
                  fontFamily: "var(--font-sans)",
                }}
              >
                Go Back
              </button>
              <button
                onClick={onConfirm}
                disabled={submitting}
                style={{
                  flex: 1,
                  padding: "12px 0",
                  borderRadius: 12,
                  border: "none",
                  background: "#0E7490",
                  color: "#fff",
                  fontSize: 14,
                  fontWeight: 700,
                  cursor: submitting ? "not-allowed" : "pointer",
                  opacity: submitting ? 0.7 : 1,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  fontFamily: "var(--font-sans)",
                }}
              >
                {submitting ? (
                  <>
                    <Loader2
                      size={16}
                      style={{ animation: "spin 1s linear infinite" }}
                    />{" "}
                    Marking…
                  </>
                ) : (
                  "Submit Now"
                )}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ─── Results Screen ───────────────────────────────────────────────────────────
function ResultsScreen({ result, quiz }) {
  const score = Math.round(result.score ?? 0);
  const level = getGradeBand(score, quiz?.grade);
  const color = level?.color || "#7FB0EA";
  const circumference = 2 * Math.PI * 68;
  const feedback = result.detailed_feedback || {};
  const questionIds = Object.keys(feedback);

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "var(--bg-secondary)",
        padding: "24px 16px 80px",
        fontFamily: "var(--font-sans)",
      }}
    >
      <div style={{ maxWidth: 600, margin: "0 auto" }}>
        <div
          style={{
            position: "relative",
            width: 160,
            height: 160,
            margin: "0 auto 24px",
          }}
        >
          <svg width={160} height={160} style={{ transform: "rotate(-90deg)" }}>
            <circle
              cx={80}
              cy={80}
              r={68}
              fill="none"
              stroke="var(--border)"
              strokeWidth={10}
            />
            <motion.circle
              cx={80}
              cy={80}
              r={68}
              fill="none"
              stroke={color}
              strokeWidth={10}
              strokeLinecap="round"
              strokeDasharray={circumference}
              initial={{ strokeDashoffset: circumference }}
              animate={{ strokeDashoffset: circumference * (1 - score / 100) }}
              transition={{
                duration: 1.4,
                ease: [0.22, 1, 0.36, 1],
                delay: 0.3,
              }}
            />
          </svg>
          <div
            style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}
          >
            <span
              style={{
                fontSize: 40,
                lineHeight: 1.1,
                fontWeight: 800,
                color: "var(--text)",
                fontFamily: "var(--font-sans)",
              }}
            >
              {score}%
            </span>
            {level && (
              <p style={{ fontSize: 14, color: level.color, fontWeight: 800 }}>{level.grade}</p>
            )}
          </div>
        </div>
        <div
          style={{
            background: "var(--bg-card)",
            borderRadius: 24,
            padding: 28,
            marginBottom: 16,
            boxShadow: "0 8px 40px rgba(0,0,0,0.08)",
            border: "1px solid var(--border)",
          }}
        >
          <h2
            style={{
              fontSize: 22,
              fontWeight: 800,
              textAlign: "center",
              color: "var(--text)",
              marginBottom: 20,
              fontFamily: "var(--font-sans)",
            }}
          >
            Here is how you did
          </h2>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 12,
              marginBottom: 20,
            }}
          >
            {[
              {
                label: "Marks",
                value: `${result.total_marks_awarded ?? 0} / ${result.total_max_marks ?? 0}`,
              },
              {
                label: "Correct",
                value: `${result.correct_answers ?? "-"} of ${result.total_questions ?? "-"}`,
              },
              ...(level ? [{ label: "Level", value: `${level.grade} - ${level.label}`, wide: true }] : []),
            ].map(({ label, value, wide }) => (
              <div
                key={label}
                style={{
                  gridColumn: wide ? "1 / -1" : undefined,
                  background: "var(--bg)",
                  borderRadius: 14,
                  padding: "14px 12px",
                  textAlign: "center",
                }}
              >
                <p
                  style={{
                    fontSize: 11,
                    color: "var(--text-muted)",
                    fontWeight: 600,
                    marginBottom: 4,
                    textTransform: "uppercase",
                    letterSpacing: "0.05em",
                  }}
                >
                  {label}
                </p>
                <p
                  style={{
                    fontSize: 16,
                    fontWeight: 700,
                    color: "var(--text)",
                    fontFamily: "var(--font-sans)",
                  }}
                >
                  {value}
                </p>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", gap: 12 }}>
            <Link href="/explore" style={{ flex: 1 }}>
              <button
                style={{
                  width: "100%",
                  padding: "12px 0",
                  borderRadius: 12,
                  border: "2px solid var(--border)",
                  background: "var(--bg-card)",
                  color: "var(--text)",
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                Browse Quizzes
              </button>
            </Link>
            <Link href="/register?reason=quota" style={{ flex: 1 }}>
              <button
                style={{
                  width: "100%",
                  padding: "12px 0",
                  borderRadius: 12,
                  border: "none",
                  background: "#0E7490",
                  color: "#fff",
                  fontSize: 14,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Save My Results
              </button>
            </Link>
          </div>
        </div>
        <div
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border)",
            borderRadius: 20,
            padding: 24,
            marginBottom: 24,
            color: "#fff",
            textAlign: "center",
          }}
        >
          <h3
            style={{
              fontSize: 18,
              fontWeight: 800,
              marginBottom: 8,
              fontFamily: "var(--font-sans)",
            }}
          >
            Create a free account to unlock full feedback
          </h3>
          <p
            style={{
              fontSize: 13,
              opacity: 0.9,
              marginBottom: 16,
              lineHeight: 1.5,
            }}
          >
            See exactly what you got wrong, clear explanations per question, study
            tips, and save your progress.
          </p>
          <Link href="/register?reason=quota">
            <button
              style={{
                background: "#0E7490",
                color: "#fff",
                padding: "12px 28px",
                borderRadius: 12,
                border: "none",
                fontWeight: 800,
                fontSize: 14,
                cursor: "pointer",
              }}
            >
              Create Free Account →
            </button>
          </Link>
        </div>
        {quiz?.questions?.some(
          (q) =>
            q.question_type === "structured" || q.question_type === "essay",
        ) && (
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 10,
              background: "rgba(127,176,234,0.10)",
              border: "1px solid var(--border)",
              borderRadius: 12,
              padding: "10px 14px",
              marginBottom: 20,
              fontSize: 13,
              color: "var(--text)",
              lineHeight: 1.5,
            }}
          >
            <span style={{ fontSize: 16, flexShrink: 0 }}>ℹ️</span>
            <span>
              Your written answers are checked against model answers written by
              our educators. If you believe a grade is incorrect, contact us to
              request a human review.
            </span>
          </div>
        )}

        <h2
          style={{
            fontSize: 20,
            fontWeight: 800,
            color: "var(--text)",
            marginBottom: 16,
            fontFamily: "var(--font-sans)",
          }}
        >
          Question Breakdown
        </h2>
        {questionIds.map((qId, index) => {
          const item = feedback[qId];
          const question = quiz.questions.find((q) => q.id === qId);
          return (
            <div
              key={qId}
              style={{
                background: "var(--bg-card)",
                borderRadius: 16,
                padding: 20,
                marginBottom: 12,
                border: "1px solid var(--border)",
                boxShadow: "0 2px 8px rgba(0,0,0,0.04)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 12,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 8,
                      background: item.is_correct ? "rgba(60,203,139,0.14)" : "rgba(240,113,120,0.12)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {item.is_correct ? (
                      <CheckCircle size={16} color="#3CCB8B" />
                    ) : (
                      <span style={{ fontSize: 14 }}>✗</span>
                    )}
                  </div>
                  <span
                    style={{
                      fontWeight: 700,
                      color: "var(--text)",
                      fontSize: 14,
                    }}
                  >
                    Question {index + 1}
                  </span>
                </div>
                <span
                  style={{
                    fontSize: 13,
                    fontWeight: 700,
                    color: item.is_correct ? "#3CCB8B" : "#F07178",
                    background: item.is_correct ? "rgba(60,203,139,0.14)" : "rgba(240,113,120,0.12)",
                    padding: "4px 10px",
                    borderRadius: 8,
                  }}
                >
                  {item.marks_awarded} / {item.max_marks} marks
                </span>
              </div>
              <p
                style={{
                  fontSize: 14,
                  color: "var(--text)",
                  marginBottom: 12,
                  lineHeight: 1.6,
                }}
                dangerouslySetInnerHTML={{
                  __html: renderMath(item.question_text),
                }}
              />
              <div
                style={{
                  background: "rgba(127,176,234,0.10)",
                  borderRadius: 10,
                  padding: "10px 14px",
                  marginBottom: 10,
                }}
              >
                <p
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: "#20B8A6",
                    marginBottom: 4,
                  }}
                >
                  YOUR ANSWER
                </p>
                <p style={{ fontSize: 14, color: "var(--text)" }}>
                  {item.student_answer || "(No answer)"}
                </p>
              </div>
              <div
                style={{
                  position: "relative",
                  borderRadius: 10,
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    filter: "blur(4px)",
                    background: "var(--bg)",
                    padding: "10px 14px",
                    userSelect: "none",
                  }}
                >
                  <p
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color: "var(--text)",
                      marginBottom: 4,
                    }}
                  >
                    DETAILED FEEDBACK
                  </p>
                  <p style={{ fontSize: 13, color: "var(--text)" }}>
                    Clear feedback explaining exactly what you missed and
                    how to improve.
                  </p>
                </div>
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: "rgba(13,20,36,0.45)",
                  }}
                >
                  <Link href="/register?reason=quota">
                    <button
                      style={{
                        background: "#0E7490",
                        color: "#fff",
                        padding: "8px 16px",
                        borderRadius: 8,
                        border: "none",
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      🔒 Unlock Free
                    </button>
                  </Link>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Working Panel ────────────────────────────────────────────────────────────
function WorkingPanel({ questionIdx, onWorkingCapture }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState(null);
  const [isMobile, setIsMobile] = useState(false);
  const canvasRef = useRef(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasWorking, setHasWorking] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 768);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      setOpen(false);
      setMode(null);
      setHasWorking(false);
    }, 0);
    return () => clearTimeout(t);
  }, [questionIdx]);

  const initCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#1a1a2e";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
  };

  useEffect(() => {
    if (mode === "canvas") setTimeout(initCanvas, 50);
  }, [mode]);

  const getPos = (e, canvas) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  };

  const startDraw = (e) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const pos = getPos(e, canvas);
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
    setIsDrawing(true);
  };
  const draw = (e) => {
    e.preventDefault();
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const pos = getPos(e, canvas);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
    setHasWorking(true);
  };
  const stopDraw = (e) => {
    e.preventDefault();
    setIsDrawing(false);
    if (hasWorking) {
      const canvas = canvasRef.current;
      const base64 = canvas.toDataURL("image/png").split(",")[1];
      onWorkingCapture(base64);
    }
  };
  const clearCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    setHasWorking(false);
    onWorkingCapture(null);
  };
  const handlePhotoUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const base64 = ev.target.result.split(",")[1];
      onWorkingCapture(base64);
      setHasWorking(true);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div style={{ marginTop: 16 }}>
      <button
        onClick={() => {
          setOpen(!open);
          if (!mode) setMode(isMobile ? "camera" : "canvas");
        }}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: "8px 16px",
          borderRadius: 10,
          border: "2px dashed #bdd7f5",
          background: hasWorking ? "#e8f4ff" : "var(--bg-secondary)",
          color: hasWorking ? "#20B8A6" : "var(--text-muted)",
          fontSize: 13,
          fontWeight: 600,
          cursor: "pointer",
        }}
      >
        ✏️ {hasWorking ? "Working saved ✓" : "Show your working (optional)"}
      </button>
      {open && (
        <div
          style={{
            marginTop: 12,
            background: "var(--bg-card)",
            borderRadius: 16,
            border: "2px solid var(--border)",
            padding: 16,
          }}
        >
          <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
            {["canvas", "camera"].map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                style={{
                  padding: "6px 14px",
                  borderRadius: 8,
                  fontSize: 12,
                  fontWeight: 700,
                  border: "2px solid " + (mode === m ? "#20B8A6" : "var(--border)"),
                  background: mode === m ? "#e8f4ff" : "var(--bg-card)",
                  color: mode === m ? "#20B8A6" : "var(--text-muted)",
                  cursor: "pointer",
                }}
              >
                {m === "canvas" ? "✏️ Draw" : "📷 Photo"}
              </button>
            ))}
          </div>
          {mode === "canvas" && (
            <div>
              <canvas
                ref={canvasRef}
                width={600}
                height={200}
                onMouseDown={startDraw}
                onMouseMove={draw}
                onMouseUp={stopDraw}
                onMouseLeave={stopDraw}
                onTouchStart={startDraw}
                onTouchMove={draw}
                onTouchEnd={stopDraw}
                style={{
                  width: "100%",
                  height: 200,
                  borderRadius: 10,
                  border: "1.5px solid var(--border)",
                  cursor: "crosshair",
                  touchAction: "none",
                  background: "var(--bg-card)",
                  display: "block",
                }}
              />
              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  marginTop: 8,
                }}
              >
                <button
                  onClick={clearCanvas}
                  style={{
                    fontSize: 12,
                    color: "#c0334a",
                    background: "none",
                    border: "none",
                    cursor: "pointer",
                    fontWeight: 600,
                  }}
                >
                  🗑 Clear
                </button>
              </div>
            </div>
          )}
          {mode === "camera" && (
            <div style={{ textAlign: "center", padding: "16px 0" }}>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handlePhotoUpload}
                style={{ display: "none" }}
              />
              <button
                onClick={() => fileInputRef.current.click()}
                style={{
                  padding: "12px 24px",
                  borderRadius: 12,
                  background: "#0E7490",
                  color: "#fff",
                  border: "none",
                  fontSize: 14,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {hasWorking ? "📷 Retake Photo" : "📷 Take Photo / Upload"}
              </button>
              {hasWorking && (
                <p
                  style={{
                    fontSize: 12,
                    color: "#1d8f57",
                    marginTop: 8,
                    fontWeight: 600,
                  }}
                >
                  ✓ Working captured
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Saved progress ───────────────────────────────────────────────────────────
// Signed-in learners' drafts live on the server (so they follow the learner to
// any device) with a copy on this device for instant, offline-safe saving.
// Guests only have the device copy.
// A draft only counts if it was saved for exactly these questions (a quiz the
// teacher has since edited starts fresh), within the last 30 days, and has at
// least one answer.
function usableDraft(d, questions) {
  if (!d || typeof d !== "object") return null;
  if (Date.now() - (d.savedAt || 0) > 30 * 864e5) return null;
  if (JSON.stringify(d.qids) !== JSON.stringify(questions.map((q) => q.id))) return null;
  if (!Object.keys(d.answers || {}).length) return null;
  return d;
}

function readLocalDraft(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || "null");
  } catch {
    return null;
  }
}

async function readServerDraft(quizId) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000); // never hold the quiz up
  try {
    const res = await fetchWithAuth(`${API}/quizzes/${quizId}/draft/`, { signal: controller.signal });
    if (!res.ok) return null;
    return (await res.json())?.draft || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function ResumePrompt({ draft, total, onContinue, onRestart }) {
  const answered = Object.keys(draft.answers || {}).length;
  const at = Math.min((draft.currentIdx || 0) + 1, total);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="resume-title"
      style={{
        position: "fixed", inset: 0, zIndex: 1000, display: "flex",
        alignItems: "center", justifyContent: "center", padding: 16,
        background: "rgba(5,10,20,0.72)",
      }}
    >
      <div
        style={{
          width: "100%", maxWidth: 400, background: "var(--bg-card)",
          border: "1px solid var(--border)", borderRadius: 20, padding: 24,
        }}
      >
        <h2 id="resume-title" style={{ fontSize: 20, fontWeight: 800, color: "var(--text)", margin: "0 0 8px" }}>
          Continue where you left off?
        </h2>
        <p style={{ fontSize: 14, color: "var(--text-muted)", lineHeight: 1.5, margin: "0 0 20px" }}>
          You answered {answered} of {total} question{total !== 1 ? "s" : ""} and stopped at
          question {at}. Your answers and feedback are saved.
        </p>
        <button
          onClick={onContinue}
          autoFocus
          style={{
            width: "100%", height: 48, borderRadius: 14, border: "none",
            background: "#0E7490", color: "#fff", fontSize: 15, fontWeight: 800,
            cursor: "pointer", marginBottom: 10,
          }}
        >
          Continue from question {at}
        </button>
        <button
          onClick={onRestart}
          style={{
            width: "100%", height: 44, borderRadius: 14, background: "transparent",
            border: "1px solid var(--border)", color: "var(--text-muted)",
            fontSize: 14, fontWeight: 700, cursor: "pointer",
          }}
        >
          Start over
        </button>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function QuizTakePage() {
  const resolvedParams = useRouteParams("/quizzes/:id");
  const quizId = resolvedParams.id;
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const guestSessionFromUrl = searchParams.get("guest_session");

  const [quiz, setQuiz] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const submittedRef = useRef(false); // locks after a successful submit so re-clicks during navigation can't fire another attempt
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  // Time at work, for the break suggested on the results page.
  useEffect(() => {
    if (!user?.id) return undefined;
    const tick = () => { if (document.visibilityState === "visible" && !submittedRef.current) stillHere(user.id); };
    tick();
    const t = setInterval(tick, 60000);
    return () => clearInterval(t);
  }, [user?.id]);
  const [result, setResult] = useState(null);
  const [showNav, setShowNav] = useState(true);
  const [flagged, setFlagged] = useState(new Set());
  const [workingImages, setWorkingImages] = useState({});
  const [activeBlank, setActiveBlank] = useState(null); // ← blank highlight state
  const [keyboardOffset, setKeyboardOffset] = useState(0);
  const quizStartedAt = useRef(new Date().toISOString());
  const structuredTextareaRef = useRef(null);

  // One mode: every question is checked as soon as it is answered.
  const [feedbacks, setFeedbacks] = useState({}); // index -> grade-one response
  const [hints, setHints] = useState({});         // question id -> its one hint, once opened
  const [checkErrors, setCheckErrors] = useState({}); // index -> why a check failed
  const [modelAnswers, setModelAnswers] = useState({}); // index -> the saved answer, when nothing could mark it
  const unmarkedRef = useRef({});
  const [checking, setChecking] = useState(false);
  const [verdicts, setVerdicts] = useState({}); // index -> right/wrong, shown while the working is written

  // Unfinished quizzes are saved on this device and offered back on return.
  const [resumeOffer, setResumeOffer] = useState(null); // saved draft awaiting a choice
  const draftReady = useRef(false); // no saving until the resume choice is made
  const draftKey = `ss_quiz_draft_${user?.id ?? "guest"}_${quizId}`;
  const [draftChecked, setDraftChecked] = useState(false); // hold the quiz until we know
  const serverSave = useRef(null); // pending debounced save to the server
  const lookedUp = useRef(null); // the draft key already looked up (once only)

  // Passage questions read better in landscape - detect a phone held portrait so
  // we can nudge the reader to rotate. Auto-clears the moment they turn sideways.
  const [isPortraitPhone, setIsPortraitPhone] = useState(false);
  const [tiltDismissed, setTiltDismissed] = useState(false);

  // Hide an unanswered question when the learner leaves the page, including
  // to type into an assistant such as Gemini beside it.
  const [away, setAway] = useState(false);
  useEffect(() => {
    const hide = () => setAway(true);
    const onVisibility = () => { if (document.hidden) hide(); };
    window.addEventListener("blur", hide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("blur", hide);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);
  // A browser side panel (Gemini among them) can read the page while it stays
  // open. The page can't see the panel, only that the window is much wider than
  // the page inside it. Zooming in far looks the same, hence the Ctrl+0 hint.
  const [sidePanel, setSidePanel] = useState(false);
  useEffect(() => {
    if (!window.matchMedia?.("(hover: hover) and (pointer: fine)").matches) return;
    const check = () => setSidePanel(window.outerWidth - window.innerWidth > 250);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(max-width: 768px) and (orientation: portrait)");
    const update = () => setIsPortraitPhone(mq.matches);
    update();
    mq.addEventListener?.("change", update);
    return () => mq.removeEventListener?.("change", update);
  }, []);

  const currentQ = questions[currentIdx];

  // Answers that are tapped are read sideways; typed ones stay upright, because
  // a sideways keyboard covers the whole question.
  const tapOnly = !!currentQ && (currentQ.parts?.length
    ? currentQ.parts.every((p) => p.question_type === "mcq")
    : currentQ.question_type === "mcq");
  const { canTurn, declined: turnDeclined, turned, turn: turnSideways, turnBack } = useSidewaysReading({
    want: !!currentQ?.passage && tapOnly,
    portraitPhone: isPortraitPhone,
  });
  const offerTurn = canTurn && tapOnly;
  // Sideways, the question side scrolls by itself: start each question at the
  // top, and bring the result into view once it is marked.
  const markedNow = !!feedbacks[currentIdx];
  useEffect(() => {
    if (!window.matchMedia?.("(orientation: landscape) and (max-height: 500px)").matches) return;
    const side = document.querySelector(".quiz-side");
    if (!side) return;
    if (!markedNow) { side.scrollTop = 0; return; }
    const t = setTimeout(() => document.querySelector(".quiz-feedback")?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 250);
    return () => clearTimeout(t);
  }, [currentIdx, markedNow]);

  const totalQ = questions.length;
  // Questions are done in order: the furthest a learner can go is the first
  // one not yet checked.
  const firstUnchecked = questions.findIndex((_, i) => !feedbacks[i]);
  const reach = firstUnchecked === -1 ? Math.max(totalQ - 1, 0) : firstUnchecked;
  const allChecked = totalQ > 0 && firstUnchecked === -1;
  const answeredCount = questions.filter((q, idx) => {
    if (workingImages[idx]) return true;
    const v = answers[idx];
    if (v === undefined || v === null) return false;
    // Multipart: every part must have an answer
    if (q.parts && q.parts.length > 0) {
      if (typeof v !== "object") return false;
      return q.parts.every((part) => {
        const pa = v[String(part.id)];
        if (pa === undefined || pa === null) return false;
        if (typeof pa === "object") return Object.keys(pa).length > 0;
        const s = String(pa).trim();
        return s !== "" && s !== "\\placeholder{}";
      });
    }
    if (typeof v === "object") return Object.keys(v).length > 0;
    const s = String(v).trim();
    return s !== "" && s !== "\\placeholder{}";
  }).length;
  const unanswered = totalQ - answeredCount;
  const progressPct = totalQ > 0 ? (answeredCount / totalQ) * 100 : 0;

  useEffect(() => {
    if (!quizId) return;
    const token = localStorage.getItem("accessToken");
    (async () => {
      try {
        const res = token
          ? await fetchWithAuth(`${API}/quizzes/${quizId}/`)
          : await fetch(`${API}/quizzes/${quizId}/`);
        if (!res.ok) throw new Error("Quiz load failed");
        const data = await res.json();
        setQuiz(data);
        setQuestions(data.questions || []);
        quizStartedAt.current = new Date().toISOString();
      } catch (err) {
        console.error("❌ Failed to load quiz:", err);
      } finally {
        setLoading(false);
      }
    })();
  }, [quizId, user, guestSessionFromUrl, router]);

  // Once the quiz and the signed-in user are known, look for a saved draft:
  // this device's copy and the server's, whichever was saved last.
  useEffect(() => {
    if (!questions.length || authLoading || draftReady.current) return;
    if (lookedUp.current === draftKey) return; // the user object refreshing must not re-ask
    lookedUp.current = draftKey;
    (async () => {
      const local = usableDraft(readLocalDraft(draftKey), questions);
      const remote = user ? usableDraft(await readServerDraft(quizId), questions) : null;
      if (draftReady.current) return; // the learner already chose
      const d = [local, remote].filter(Boolean).sort((a, b) => b.savedAt - a.savedAt)[0];
      if (d) setResumeOffer(d);
      else draftReady.current = true;
      setDraftChecked(true);
    })();
  }, [questions, authLoading, draftKey, user, quizId]);

  // Save progress as the learner goes: on this device at once, on the server
  // a moment after the learner pauses (one request, not one per keystroke).
  const flushServerSave = useCallback(() => {
    const pending = serverSave.current;
    if (!pending) return;
    clearTimeout(pending.timer);
    serverSave.current = null;
    fetchWithAuth(`${API}/quizzes/${quizId}/draft/`, {
      method: "PUT",
      keepalive: true,
      body: JSON.stringify({ draft: pending.draft }),
    }).catch(() => {});
  }, [quizId]);

  useEffect(() => {
    if (!draftReady.current || submittedRef.current || !questions.length) return;
    const draft = {
      qids: questions.map((q) => q.id),
      answers, feedbacks, currentIdx,
      flagged: [...flagged],
      startedAt: quizStartedAt.current,
      savedAt: Date.now(),
    };
    try { localStorage.setItem(draftKey, JSON.stringify(draft)); } catch {}
    if (!user || !Object.keys(answers).length) return;
    if (serverSave.current) clearTimeout(serverSave.current.timer);
    serverSave.current = { draft, timer: setTimeout(flushServerSave, 1500) };
  }, [answers, feedbacks, currentIdx, flagged, questions, draftKey, user, flushServerSave]);

  // Leaving the page or switching apps: send the pending save right away.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === "hidden") flushServerSave(); };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flushServerSave);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flushServerSave);
      flushServerSave();
    };
  }, [flushServerSave]);

  const continueDraft = () => {
    const d = resumeOffer;
    setAnswers(d.answers || {});
    setFeedbacks(d.feedbacks || {});
    setFlagged(new Set(d.flagged || []));
    setCurrentIdx(Math.min(d.currentIdx || 0, questions.length - 1));
    if (d.startedAt) quizStartedAt.current = d.startedAt;
    draftReady.current = true;
    setResumeOffer(null);
    // A saved mark carries the feedback as it was written then. Ask the
    // marker again for each checked answer so the learner sees today's
    // feedback (the same answer is usually a stored mark, so this is quick).
    Object.keys(d.feedbacks || {}).forEach(async (k) => {
      const idx = Number(k);
      const q = questions[idx];
      const ans = (d.answers || {})[k];
      if (!q || ans === undefined || ans === null || ans === "") return;
      try {
        const res = await fetchWithAuth(`${API}/quizzes/grade-one/`, {
          method: "POST",
          body: JSON.stringify({ question_id: q.id, answer: ans }),
        });
        if (!res.ok) return;
        const fresh = await res.json().catch(() => null);
        if (fresh) setFeedbacks((p) => ({ ...p, [idx]: fresh }));
      } catch {}
    });
  };

  const startOver = () => {
    clearDraft();
    quizStartedAt.current = new Date().toISOString();
    draftReady.current = true;
    setResumeOffer(null);
  };

  // Forget the draft everywhere. Any save still waiting is dropped first, so
  // it can't bring the draft back after a submit or "Start over".
  const clearDraft = () => {
    if (serverSave.current) clearTimeout(serverSave.current.timer);
    serverSave.current = null;
    try { localStorage.removeItem(draftKey); } catch {}
    if (user)
      fetchWithAuth(`${API}/quizzes/${quizId}/draft/`, { method: "DELETE", keepalive: true }).catch(() => {});
  };

  // Preload EVERY image the quiz can show - question images AND MCQ option
  // images - the moment the quiz loads, so a timed student never waits for an
  // image when they reach a question. Same Cloudinary transform used at render
  // so the preloaded URL is the exact one the browser will request.
  useEffect(() => {
    if (!questions.length || typeof window === "undefined") return;
    const urls = new Set();
    questions.forEach((q) => {
      if (q.question_image_url) urls.add(cldOptimize(q.question_image_url));
      ["a", "b", "c", "d"].forEach((lc) => {
        const u = q[`option_${lc}_image_url`];
        if (u) urls.add(cldOptimize(u));
      });
    });
    const preloaded = [];
    urls.forEach((src) => {
      const im = new window.Image();
      im.decoding = "async";
      im.src = src;
      preloaded.push(im);
    });
    return () => preloaded.forEach((im) => (im.src = ""));
  }, [questions]);

  useEffect(() => {
    if (typeof window === "undefined" || !window.visualViewport) return;
    const onViewportChange = () => {
      const offset =
        window.innerHeight -
        window.visualViewport.height -
        window.visualViewport.offsetTop;
      setKeyboardOffset(Math.max(0, offset));
    };
    window.visualViewport.addEventListener("resize", onViewportChange);
    window.visualViewport.addEventListener("scroll", onViewportChange);
    return () => {
      window.visualViewport.removeEventListener("resize", onViewportChange);
      window.visualViewport.removeEventListener("scroll", onViewportChange);
    };
  }, []);

  const handleAnswer = useCallback(
    (value) => {
      // Once the answer is being checked or has been checked it is locked -
      // the feedback is tied to exactly what was submitted.
      if (checking || feedbacks[currentIdx]) return;
      setAnswers((prev) => ({ ...prev, [currentIdx]: value }));
    },
    [currentIdx, checking, feedbacks],
  );

  // Capture current math-field value before navigating away
  const captureMathField = useCallback(() => {
    const mf = document.querySelector("math-field");
    if (mf) {
      const val = mf.value?.trim();
      if (val && val !== "\\placeholder{}") {
        setAnswers((prev) => ({ ...prev, [currentIdx]: val }));
      }
    }
  }, [currentIdx]);

  const goToQuestion = useCallback(
    (idx) => {
      captureMathField();
      setAway(false);
      setCurrentIdx(idx);
    },
    [captureMathField],
  );

  const openSubmitModal = useCallback(() => {
    captureMathField();
    setTimeout(() => setShowSubmitModal(true), 50);
  }, [captureMathField]);

  // Grade the current question immediately for instant feedback.
  const checkAnswer = async () => {
    if (checking || feedbacks[currentIdx]) return;
    const ans = answers[currentIdx];
    const hasImg = !!workingImages[currentIdx];
    const hasAns =
      hasImg ||
      (ans !== undefined &&
        ans !== null &&
        (typeof ans === "object"
          ? Object.keys(ans).length > 0
          : String(ans).trim() !== "" && String(ans).trim() !== "\\placeholder{}"));
    if (!hasAns) return;
    // Drop focus so a still-focused textarea/math-field can't take keystrokes
    // once the input area is locked for checking.
    if (typeof document !== "undefined") document.activeElement?.blur?.();
    setChecking(true);
    const idx = currentIdx;
    setCheckErrors((p) => ({ ...p, [idx]: null }));
    // The server races a backup marker when the main one is slow and only
    // gives up after ~100s, so a check should always come back with a mark.
    // A dropped connection or a rare failure is retried here once, quietly,
    // before the learner sees anything.
    const body = JSON.stringify({
      question_id: currentQ.id,
      answer: ans ?? "",
      working_image: workingImages[idx] || undefined,
    });
    setVerdicts((p) => ({ ...p, [idx]: null }));
    if (!hasImg && typeof ans === "string" && ["mcq", "math", "fill_blank"].includes(currentQ.question_type))
      fetchWithAuth(`${API}/quizzes/grade-one/`, {
        method: "POST", body: JSON.stringify({ question_id: currentQ.id, answer: ans, quick: true }),
      }).then((r) => (r.ok ? r.json() : null))
        .then((d) => { if (d?.verdict) setVerdicts((p) => ({ ...p, [idx]: d.verdict })); })
        .catch(() => {});
    const once = async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 130000);
      try {
        const res = await fetchWithAuth(`${API}/quizzes/grade-one/`, {
          method: "POST", signal: controller.signal, body,
        });
        const d = await res.json().catch(() => ({}));
        return { ok: res.ok, status: res.status, d };
      } catch (e) {
        return { ok: false, status: 0, d: {}, aborted: e?.name === "AbortError" };
      } finally {
        clearTimeout(timer);
      }
    };
    try {
      let r = await once();
      // Retry anything that isn't a real "no" from the server (4xx).
      if (!r.ok && (r.status === 0 || r.status >= 500)) r = await once();
      if (r.ok) setFeedbacks((p) => ({ ...p, [idx]: r.d }));
      else unmarkedRef.current[idx] = !!r.d?.unmarked;
      if (!r.ok)
        setModelAnswers((p) => ({ ...p, [idx]: r.d?.unmarked ? r.d.model_answer || "" : "" }));
      if (!r.ok)
        setCheckErrors((p) => ({
          ...p,
          [idx]: r.status === 0
            ? "No connection to the marker - check your internet."
            : r.d?.error || "This answer couldn't be checked.",
        }));
    } finally {
      setChecking(false);
    }
  };

  const handleQuizSubmit = async () => {
    // Guard: ignore re-clicks while a submit is in flight, and permanently once
    // one has succeeded (kids were spamming Submit during the navigation gap and
    // creating duplicate attempts).
    if (submitting || submittedRef.current) return;
    setSubmitting(true);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000); // 20s - submit is now instant
    try {
      // Snapshot answers + capture any visible math field directly
      const finalAnswers = { ...answers };
      const mf = document.querySelector("math-field");
      if (mf) {
        const val = mf.value?.trim();
        if (val && val !== "\\placeholder{}") {
          finalAnswers[currentIdx] = val;
        }
      }

      const answersDict = {};
      questions.forEach((q, idx) => {
        let answer = finalAnswers[idx];
        if (answer === undefined || answer === null) return;
        if (typeof answer === "string") answer = answer.trim();
        if (
          typeof answer === "string" &&
          answer.length > 0 &&
          answer !== "\\placeholder{}"
        ) {
          answersDict[q.id] = answer;
        } else if (
          typeof answer === "object" &&
          answer !== null &&
          Object.keys(answer).length > 0
        ) {
          answersDict[q.id] = answer;
        }
      });

      const token = localStorage.getItem("accessToken");
      const payload = {
        quiz_id: parseInt(quizId, 10),
        answers: answersDict,
        working_images: workingImages,
        started_at: quizStartedAt.current,
      };
      if (!token)
        payload.session_id =
          "device_" + (localStorage.getItem("device_quizzes_used") || "0");

      const fetchOpts = {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      };

      const response = await (token ? fetchWithAuth : fetch)(
        `${API}/quizzes/submit/`,
        fetchOpts,
      );

      clearTimeout(timeout);

      let data;
      try {
        data = await response.json();
      } catch (jsonErr) {
        throw new Error("We couldn't reach StadiSpace. Check your connection and submit again - your answers are saved.");
      }

      if (response.status === 402) {
        if (data?.quota_exceeded) {
          submittedRef.current = true;
          router.push("/register?reason=quota");
        } else if (data?.credits_exhausted) {
          submittedRef.current = true;
          router.push("/subscribe");
        } else {
          setSubmitting(false); // no redirect - let them retry
          notify(data?.error || "That didn't go through. Your answers are saved - please submit again.", "error", 6000);
        }
        return;
      }
      if (!response.ok) {
        setSubmitting(false); // retryable error
        notify(data?.error || "That didn't go through. Your answers are saved - please submit again.", "error", 6000);
        return;
      }
      if (data.show_signup_prompt) {
        submittedRef.current = true;
        router.push("/register?reason=quota");
        return;
      }
      if (data.is_guest) {
        const used = parseInt(
          localStorage.getItem("device_quizzes_used") || "0",
        );
        localStorage.setItem("device_quizzes_used", String(used + 1));
        submittedRef.current = true;
        clearDraft();
        setResult(data);
        return;
      }
      // 201 (sync legacy) or 202 (async grading) - both include id.
      // Lock the button and KEEP it in the "Marking…" state; navigation to the
      // results page unmounts this screen. We deliberately do NOT flip submitting
      // back to false here - that gap is what let kids re-click and double-submit.
      submittedRef.current = true;
      clearDraft();
      if (data.id && user?.id) quizDone(user.id, data.id);
      if (data.id) router.replace(`/attempts/${data.id}`);
      else setResult(data);
    } catch (error) {
      clearTimeout(timeout);
      setSubmitting(false); // real error - allow another attempt
      console.error("Submit error:", error);
      if (error.name === "AbortError") {
        notify("Marking is taking longer than usual. Your answers are saved - please submit again.", "error", 6000);
      } else {
        notify(navigator.onLine === false ? "You're offline. Your answers are saved - submit again once you're connected." : (error.message || "That didn't go through. Your answers are saved - please submit again."), "error", 6000);
      }
    }
  };

  // The quiz hands itself in the moment the last answer is checked: results
  // come straight away, and leaving early can't keep a score off the record.
  // Every answer's feedback is on the results page, so nothing is lost.
  const submitLatest = useRef(null);
  useEffect(() => { submitLatest.current = handleQuizSubmit; });
  useEffect(() => {
    if (!allChecked || submittedRef.current) return undefined;
    const t = setTimeout(() => submitLatest.current?.(), 1200);
    return () => clearTimeout(t);
  }, [allChecked]);

  const toggleFlag = () => {
    setFlagged((prev) => {
      const next = new Set(prev);
      next.has(currentIdx) ? next.delete(currentIdx) : next.add(currentIdx);
      return next;
    });
  };

  if (loading || (questions.length > 0 && !draftChecked)) {
    return (
      <div
        style={{
          minHeight: "100vh",
          background: "var(--bg)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div style={{ textAlign: "center" }}>
          <div
            style={{
              width: 48,
              height: 48,
              border: "3px solid var(--border)",
              borderTopColor: "#20B8A6",
              borderRadius: "50%",
              animation: "spin 0.8s linear infinite",
              margin: "0 auto 16px",
            }}
          />
          <p
            style={{
              color: "var(--text-muted)",
              fontSize: 14,
              fontFamily: "var(--font-sans)",
            }}
          >
            Loading quiz…
          </p>
        </div>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  if (result) return <ResultsScreen result={result} quiz={quiz} />;

  if (resumeOffer)
    return (
      <div style={{ minHeight: "100vh", background: "var(--bg)" }}>
        <ResumePrompt
          draft={resumeOffer}
          total={totalQ}
          onContinue={continueDraft}
          onRestart={startOver}
        />
      </div>
    );

  if (!currentQ) {
    return (
      <div
        style={{
          minHeight: "100vh",
          background: "var(--bg)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div style={{ textAlign: "center" }}>
          <p style={{ color: "var(--text-muted)", fontSize: 14 }}>No questions found.</p>
          <Link href="/explore">
            <button
              style={{
                marginTop: 16,
                color: "#20B8A6",
                background: "none",
                border: "none",
                cursor: "pointer",
                fontSize: 14,
              }}
            >
              ← Back to Explore
            </button>
          </Link>
        </div>
      </div>
    );
  }

  const isMCQ = currentQ.question_type === "mcq";
  const isFillBlank = currentQ.question_type === "fill_blank";
  const isMath = currentQ.question_type === "math";
  const isText =
    currentQ.question_type === "structured" ||
    currentQ.question_type === "essay";
  const isTable = currentQ.question_type === "table";
  const isFinancial = currentQ.question_type === "financial_statement";
  const isKiswahili = /kiswahili/i.test(currentQ?.subject_name || "");

  // Lock the answer inputs while checking is in flight AND after feedback has
  // appeared, so the choice/answer can't be changed once committed.
  const practiceLocked = checking || !!feedbacks[currentIdx];
  // While covered, the question's words and pictures are taken out of the page,
  // not just made invisible. Checked questions stay visible.
  const covered = (away || sidePanel) && !feedbacks[currentIdx];

  // Build answeredBlanks map: { blankNum: optionText } - scoped to current passage only
  const answeredBlanks = {};
  const currentPassageId = currentQ?.passage?.id;
  if (currentPassageId) {
    const samePassageQs = questions
      .map((q, idx) => ({ q, idx }))
      .filter(({ q }) => q.passage?.id === currentPassageId);

    samePassageQs.forEach(({ q, idx }, posInPassage) => {
      if (q.parts && q.parts.length > 0) {
        q.parts.forEach((part, partIdx) => {
          const letter =
            typeof answers[idx] === "object" ? answers[idx]?.[part.id] : null;
          const optionText = letter
            ? part[`option_${letter.toLowerCase()}`]
            : null;
          if (optionText) {
            // Blank number: use a digit in the part_label when present
            // (e.g. "3", "1.", "1(a)"); otherwise fall back to the part's
            // position so letter labels ("a","b","c"…) map to 1,2,3…
            const m = String(part.part_label ?? "").match(/\d+/);
            const blankNum = m ? parseInt(m[0], 10) : partIdx + 1;
            answeredBlanks[blankNum] = optionText;
          }
        });
      } else {
        const letter = typeof answers[idx] === "string" ? answers[idx] : null;
        const optionText = letter ? q[`option_${letter.toLowerCase()}`] : null;
        if (optionText) answeredBlanks[posInPassage + 1] = optionText;
      }
    });
  }

  return (
    <div
      className={keyboardOffset > 0 ? "quiz-typing" : undefined}
      style={{
        minHeight: "100vh",
        background: "var(--bg)",
      }}
      onCopy={(e) => {
        if (!["TEXTAREA", "INPUT"].includes(e.target.tagName))
          e.preventDefault();
      }}
      onCut={(e) => {
        if (!["TEXTAREA", "INPUT"].includes(e.target.tagName))
          e.preventDefault();
      }}
      onContextMenu={(e) => {
        if (!["TEXTAREA", "INPUT"].includes(e.target.tagName))
          e.preventDefault();
      }}
      onKeyDown={(e) => {
        const tag = e.target.tagName;
        if (["TEXTAREA", "INPUT"].includes(tag)) return;
        if (
          (e.ctrlKey || e.metaKey) &&
          ["c", "a", "u", "s", "p"].includes(e.key.toLowerCase())
        )
          e.preventDefault();
      }}
    >
      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes pulse { 0%,100% { opacity:1; } 50% { opacity:0.7; } }
        @keyframes tiltNudge { 0%,55%,100% { transform: rotate(0deg); } 70%,85% { transform: rotate(90deg); } }
        * { box-sizing: border-box; margin: 0; padding: 0; }
        textarea:focus, input:focus { outline: none; }
        button { font-family: inherit; }
        .question-nav { display: flex; }
        @media (max-width: 900px) { .question-nav { display: none !important; } }
        .passage-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; }
        .passage-panel { position: sticky; top: 80px; align-self: start; max-height: calc(100vh - 100px); overflow-y: auto; padding-bottom: 40px; }
        @media (max-width: 768px) {
          .passage-grid { display: flex !important; flex-direction: column !important; }
          .passage-panel { position: static !important; max-height: none !important; overflow-y: visible !important; margin-bottom: 20px; }
        }
        /* A phone held sideways: passage on the left, question on the right,
           each scrolling by itself, with slim bars so the text gets the room. */
        @media (orientation: landscape) and (max-height: 500px) {
          .question-nav, .ss-updated { display: none !important; }
          .quiz-top > div { height: 40px !important; max-width: none !important; }
          .quiz-top button { width: 30px !important; height: 30px !important; border-width: 1px !important; }
          .quiz-top .quiz-turnback { width: auto !important; }
          .quiz-bottom { padding: 6px 16px !important; }
          .quiz-bottom > div { max-width: none !important; }
          .quiz-bottom button { height: 36px !important; border-radius: 10px !important; box-shadow: none !important; }
          .passage-grid {
            display: grid !important; grid-template-columns: 1.1fr 1fr; gap: 10px !important;
            max-width: none !important; padding: 8px max(10px, env(safe-area-inset-right)) 8px max(10px, env(safe-area-inset-left)) !important;
            height: calc(100vh - 90px); height: calc(100dvh - 90px); overflow: hidden;
          }
          .passage-grid .passage-panel {
            position: static !important; max-height: none !important; height: 100%; overflow-y: auto !important;
            margin: 0 !important; padding: 12px 14px 20px !important; border-width: 1px !important; border-radius: 12px !important;
            align-self: stretch; overscroll-behavior: contain;
          }
          .passage-grid .quiz-side { height: 100%; overflow-y: auto; overscroll-behavior: contain; padding-right: 2px; }
          .passage-grid .quiz-head { margin-bottom: 8px !important; }
          .passage-grid .quiz-question { padding: 12px 14px !important; margin-bottom: 12px !important; border-width: 1px !important; border-radius: 12px !important; box-shadow: none !important; }
          .passage-grid .quiz-question p { font-size: 16px !important; line-height: 1.5 !important; }
          .passage-grid .quiz-part { padding: 10px 12px !important; border-radius: 12px !important; border-width: 1px !important; }
          .passage-grid .ss-answer-option { padding: 7px 10px !important; border-radius: 10px !important; border-width: 1px !important; gap: 10px !important; }
          .passage-grid .ss-answer-option > div { width: 26px !important; height: 26px !important; border-radius: 7px !important; font-size: 12px !important; }
          .passage-grid .ss-answer-option > span { font-size: 15px !important; line-height: 1.35 !important; }
          .passage-grid .passage-type { display: none !important; }
          .passage-grid .passage-panel h3 { margin-bottom: 8px !important; }
          .passage-grid .passage-panel, .passage-grid .quiz-side { scrollbar-width: thin; }
          .passage-grid .quiz-feedback { margin: 10px auto 16px !important; padding: 0 !important; }
          /* Typing sideways: the keyboard takes half the screen, so only the answer stays. */
          .quiz-typing .quiz-top, .quiz-typing .quiz-bottom, .quiz-typing .passage-panel { display: none !important; }
          .quiz-typing .passage-grid { display: block !important; height: auto; overflow: visible; }
        }
        /* Prevent text selection on question content */
        *:not(textarea):not(input) { user-select: none; -webkit-user-select: none; }
      `}</style>

      <SubmitModal
        open={showSubmitModal}
        onConfirm={handleQuizSubmit}
        onCancel={() => setShowSubmitModal(false)}
        unanswered={unanswered}
        submitting={submitting}
      />
      <QuestionNav
        questions={questions}
        answers={answers}
        currentIdx={currentIdx}
        onJump={goToQuestion}
        show={showNav}
        reach={reach}
      />

      {/* Top Bar */}
      <div
        className="quiz-top"
        style={{
          position: "sticky",
          top: 0,
          zIndex: 20,
          background: "var(--bg-card)",
          borderBottom: "1px solid var(--border)",
          boxShadow: "0 2px 12px rgba(0,0,0,0.05)",
        }}
      >
        <div
          style={{
            maxWidth: 680,
            margin: "0 auto",
            padding: "0 16px",
            height: 64,
            display: "flex",
            alignItems: "center",
            gap: 14,
          }}
        >
          <Link href="/explore">
            <button
              style={{
                width: 38,
                height: 38,
                borderRadius: 10,
                border: "2px solid var(--border)",
                background: "var(--bg-card)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                flexShrink: 0,
              }}
            >
              <X size={16} color="#6b7280" />
            </button>
          </Link>
          <div style={{ flex: 1 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                marginBottom: 5,
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-muted)" }}>
                {answeredCount} of {totalQ} answered
              </span>
            </div>
            <div
              style={{
                height: 6,
                background: "var(--bg)",
                borderRadius: 99,
                overflow: "hidden",
              }}
            >
              <motion.div
                initial={false}
                animate={{ width: `${progressPct}%` }}
                transition={{ duration: 0.4 }}
                style={{
                  height: "100%",
                  background: "#0E7490",
                  borderRadius: 99,
                }}
              />
            </div>
          </div>
          {turned && (
            <button
              className="quiz-turnback"
              onClick={turnBack}
              style={{ flexShrink: 0, background: "transparent", color: "var(--text)", border: "1px solid var(--border)",
                       borderRadius: 10, padding: "0 12px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}
            >
              Turn back
            </button>
          )}
          <button
            onClick={() => setShowNav((p) => !p)}
            style={{
              width: 38,
              height: 38,
              borderRadius: 10,
              border: "2px solid var(--border)",
              background: showNav ? "#e8f4ff" : "var(--bg-card)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            <Menu size={16} color={showNav ? "#20B8A6" : "#6b7280"} />
          </button>
        </div>
      </div>

      {/* Content */}
      {/* Rotate-your-phone nudge - passage questions read far better in landscape */}
      {currentQ?.passage && tapOnly && isPortraitPhone && !tiltDismissed && (
        <div
          style={{
            maxWidth: 680,
            margin: "12px auto -8px",
            padding: "0 16px",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              background: "var(--bg-card)",
              border: "1px solid var(--border)",
              borderLeft: "4px solid #20B8A6",
              borderRadius: 14,
              padding: "10px 12px",
              boxShadow: "0 2px 10px rgba(0,0,0,0.06)",
            }}
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#20B8A6"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{
                flexShrink: 0,
                transformOrigin: "center",
                animation: "tiltNudge 2.8s ease-in-out infinite",
              }}
            >
              <rect x="7" y="2" width="10" height="20" rx="2" ry="2" />
              <line x1="11" y1="18" x2="13" y2="18" />
            </svg>
            <p
              style={{
                flex: 1,
                fontSize: 13,
                lineHeight: 1.4,
                color: "var(--text)",
                fontWeight: 500,
              }}
            >
              Read the passage beside the question, with the phone sideways.
            </p>
            {offerTurn && (
              <button
                onClick={turnSideways}
                style={{ flexShrink: 0, background: "#0E7490", color: "#fff", border: "none", borderRadius: 10,
                         padding: "9px 14px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}
              >
                Turn
              </button>
            )}
            <button
              onClick={() => setTiltDismissed(true)}
              aria-label="Dismiss"
              style={{
                flexShrink: 0,
                background: "transparent",
                border: "none",
                cursor: "pointer",
                color: "var(--text-muted)",
                fontSize: 18,
                lineHeight: 1,
                padding: "2px 6px",
              }}
            >
              ×
            </button>
          </div>
        </div>
      )}

      {covered && (
        <div style={{ textAlign: "center", padding: "80px 16px 120px" }}>
          <p style={{ color: "var(--text)", marginBottom: 16 }}>
            {sidePanel
              ? (isKiswahili
                ? "Funga paneli ya pembeni ili uone swali. Hakuna paneli? Bonyeza Ctrl na 0."
                : "Close the side panel to see the question. No panel open? Press Ctrl and 0.")
              : (isKiswahili ? "Swali limefichwa." : "Question hidden while you were away.")}
          </p>
          {!sidePanel && (
            <button
              type="button"
              onClick={() => setAway(false)}
              style={{ background: "#0E7490", color: "#fff", border: "none", borderRadius: 12,
                       padding: "12px 24px", fontWeight: 700, cursor: "pointer" }}
            >
              {isKiswahili ? "Onyesha swali" : "Show question"}
            </button>
          )}
        </div>
      )}

      {/* Kept mounted while covered, so drawings and typed answers are not lost */}
      <div hidden={covered}>
      <div
        className={currentQ?.passage ? "passage-grid" : ""}
        style={{
          maxWidth: currentQ?.passage ? 1200 : 680,
          margin: "0 auto",
          padding: "32px 16px 120px",
          ...(currentQ?.passage ? {} : { display: "block" }),
        }}
      >
        {/* Passage Panel */}
        {currentQ?.passage && !covered && (
          <div
            className="passage-panel"
            onClick={() => { if (offerTurn && isPortraitPhone && !turnDeclined && !tiltDismissed) turnSideways(); }}
            style={{
              background: "var(--bg-card)",
              borderRadius: 20,
              border: "2px solid var(--border)",
              padding: 24,
            }}
          >
            <div
              className="passage-type"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                marginBottom: 16,
              }}
            >
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  textTransform: "uppercase",
                  letterSpacing: "0.08em",
                  color: "var(--text-muted)",
                  background: "var(--bg)",
                  padding: "4px 10px",
                  borderRadius: 6,
                }}
              >
                {currentQ.passage.passage_type}
              </span>
              {currentQ.passage.author && (
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  - {currentQ.passage.author}
                </span>
              )}
            </div>
            <h3
              style={{
                fontSize: 16,
                fontWeight: 800,
                color: "var(--text)",
                marginBottom: 16,
                fontFamily: "var(--font-sans)",
              }}
            >
              {currentQ.passage.title}
            </h3>
            <PassageContent
              type={currentQ.passage.passage_type}
              content={currentQ.passage.content}
              activeBlank={activeBlank}
              answeredBlanks={answeredBlanks}
            />
          </div>
        )}

        {/* Questions Panel */}
        <div className="quiz-side">
          <AnimatePresence mode="wait">
            <motion.div
              key={currentIdx}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.2 }}
            >
              {/* Question header */}
              <div
                className="quiz-head"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 20,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <div
                    style={{
                      background: "#0E7490",
                      color: "#fff",
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontWeight: 800,
                      fontSize: 15,
                      fontFamily: "var(--font-sans)",
                      flexShrink: 0,
                    }}
                  >
                    {currentIdx + 1}
                  </div>
                  <div>
                    <span
                      style={{
                        fontSize: 13,
                        fontWeight: 700,
                        color: "var(--text-muted)",
                        textTransform: "uppercase",
                        letterSpacing: "0.06em",
                      }}
                    >
                      {isKiswahili
                        ? currentQ.question_type === "essay"
                          ? "INSHA"
                          : currentQ.question_type === "structured"
                            ? "MUUNDO"
                            : currentQ.question_type === "fill_blank"
                              ? "JAZA NAFASI"
                              : currentQ.question_type
                                  ?.replace("_", " ")
                                  .toUpperCase() || "MCQ"
                        : ({ mcq: "Multiple choice", structured: "Written answer", essay: "Essay",
                            fill_blank: "Fill in the blank", multipart: "Answer each part", math: "Maths",
                            table: "Complete the table", financial_statement: "Financial statement",
                          }[currentQ.question_type] || "Question")}
                    </span>
                    <span
                      style={{ fontSize: 13, color: "var(--text-muted)", marginLeft: 8 }}
                    >
                      · {currentQ.max_marks}{" "}
                      {isKiswahili
                        ? "alama"
                        : `mark${currentQ.max_marks !== 1 ? "s" : ""}`}
                    </span>
                    {flagged.has(currentIdx) && (
                      <span
                        style={{
                          fontSize: 12,
                          color: "#d4900a",
                          fontWeight: 700,
                          marginLeft: 10,
                        }}
                      >
                        ⚑ {isKiswahili ? "Imewekwa alama" : "Flagged"}
                      </span>
                    )}
                  </div>
                </div>
                <button
                  onClick={toggleFlag}
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    border: `2px solid ${flagged.has(currentIdx) ? "#f0d690" : "var(--border)"}`,
                    background: flagged.has(currentIdx) ? "rgba(232,182,91,0.12)" : "var(--bg-card)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                  }}
                >
                  <Flag
                    size={15}
                    color={flagged.has(currentIdx) ? "#d4900a" : "#bcc3d0"}
                  />
                </button>
              </div>

              {/* Question text */}
              <div
                className="quiz-question"
                style={{
                  background: "var(--bg-card)",
                  borderRadius: 20,
                  padding: "22px 24px",
                  marginBottom: 24,
                  border: "2px solid var(--border)",
                  boxShadow: "0 4px 16px rgba(0,0,0,0.05)",
                }}
              >
                <p
                  style={{
                    fontSize: 18,
                    fontWeight: 600,
                    color: "var(--text)",
                    lineHeight: 1.65,
                  }}
                  dangerouslySetInnerHTML={{
                    __html: covered ? "" : renderTextWithBlanks(
                      currentQ.question_text,
                      answeredBlanks,
                    ),
                  }}
                />
              </div>

              {/* One hint per question - never the answer. Marks never change; XP halves. */}
              {!covered && user && currentQ.hint_on !== false && !feedbacks[currentIdx] && (
                <HintBox
                  key={currentQ.id}
                  questionId={currentQ.id}
                  text={hints[currentQ.id]}
                  onLoaded={(t) => setHints((h) => ({ ...h, [currentQ.id]: t }))}
                  sw={isKiswahili}
                />
              )}

              {/* Question image */}
              {!covered && currentQ.question_image_url && (
                <div
                  style={{
                    marginBottom: 24,
                    borderRadius: 16,
                    overflow: "hidden",
                    border: "2px solid var(--border)",
                    cursor: "pointer",
                  }}
                  onClick={() =>
                    window.open(currentQ.question_image_url, "_blank")
                  }
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={cldOptimize(currentQ.question_image_url)}
                    alt="Question diagram"
                    loading="eager"
                    decoding="async"
                    style={{ width: "100%", height: "auto", display: "block" }}
                  />
                  <div
                    style={{
                      padding: "8px 14px",
                      background: "var(--bg)",
                      fontSize: 11,
                      color: "var(--text-muted)",
                      fontWeight: 600,
                    }}
                  >
                    Click to view full size
                  </div>
                </div>
              )}

              {/* Answer inputs - locked once checking starts */}
              <div
                style={{
                  pointerEvents: practiceLocked ? "none" : "auto",
                  opacity: practiceLocked && !(currentQ.parts || []).length ? 0.7 : 1, // parts hold their own feedback: keep it bright
                  transition: "opacity 0.15s ease",
                }}
                aria-disabled={practiceLocked}
              >
              {/* MCQ */}
              {!covered && isMCQ && !(currentQ.parts && currentQ.parts.length > 0) && (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 12,
                  }}
                >
                  {["A", "B", "C", "D"].map((letter) => {
                    const lc = letter.toLowerCase();
                    const text = currentQ[`option_${lc}`];
                    const imageUrl = currentQ[`option_${lc}_image_url`];
                    if (!text && !imageUrl) return null;
                    return (
                      <MCQOption
                        key={letter}
                        letter={letter}
                        text={text}
                        imageUrl={imageUrl}
                        selected={answers[currentIdx] === letter}
                        mark={(() => {
                          const fb = feedbacks[currentIdx];
                          if (!fb) return null;
                          const right = fb.is_correct ? answers[currentIdx]
                            : correctLetterOf(fb.feedback?.correct_answer);
                          if (letter === right) return "correct";
                          if (letter === answers[currentIdx]) return "wrong";
                          return "dim";
                        })()}
                        disabled={!!feedbacks[currentIdx]}
                        onClick={() => handleAnswer(letter)}
                      />
                    );
                  })}
                </div>
              )}

              {isMath && !(currentQ.parts && currentQ.parts.length > 0) ? (
                workingImages[currentIdx] ? (
                  <p
                    style={{
                      fontSize: 13,
                      color: "#1d8f57",
                      fontWeight: 600,
                      padding: "12px 0",
                    }}
                  >
                    ✓ Working photo captured - no need to type your answer.
                  </p>
                ) : isMCQ ? null : (
                  <SimpleMathInput
                    value={answers[currentIdx] ?? ""}
                    onChange={(val) => handleAnswer(val)}
                  />
                )
              ) : isFillBlank &&
                !(currentQ.parts && currentQ.parts.length > 0) ? (
                <input
                  type="text"
                  value={answers[currentIdx] ?? ""}
                  onChange={(e) => handleAnswer(e.target.value)}
                  placeholder={
                    isKiswahili
                      ? "Andika jibu lako hapa…"
                      : "Type your answer here…"
                  }
                  style={{
                    width: "100%",
                    border: "2px solid var(--border)",
                    borderRadius: 16,
                    padding: "14px 18px",
                    fontSize: 16,
                    fontWeight: 500,
                    color: "var(--text)",
                    background: "var(--bg-card)",
                    fontFamily: "var(--font-sans)",
                    transition: "border-color 0.15s",
                    boxShadow: "0 2px 8px rgba(0,0,0,0.04)",
                  }}
                  onFocus={(e) => (e.target.style.borderColor = "#20B8A6")}
                  onBlur={(e) => (e.target.style.borderColor = "#e8eaf0")}
                />
              ) : null}

              {/* Structured / Essay */}
              {isText && !(currentQ.parts && currentQ.parts.length > 0) && (
                <div>
                  <p
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color: "var(--text-muted)",
                      textTransform: "uppercase",
                      letterSpacing: "0.06em",
                      marginBottom: 10,
                    }}
                  >
                    {isKiswahili
                      ? currentQ.question_type === "essay"
                        ? "Andika insha yako"
                        : "Andika jibu lako"
                      : currentQ.question_type === "essay"
                        ? "Write your essay"
                        : "Write your answer"}
                  </p>
                  {/chem|science/i.test(currentQ?.subject_name || "") && !/bio/i.test(currentQ?.subject_name || "") && (
                    <ChemTextBar
                      textareaRef={structuredTextareaRef}
                      value={answers[currentIdx] ?? ""}
                      onChange={(val) => handleAnswer(val)}
                    />
                  )}
                  {/physic|science/i.test(currentQ?.subject_name || "") && !/bio/i.test(currentQ?.subject_name || "") && (
                    <PhysicsFormulaBar
                      textareaRef={structuredTextareaRef}
                      value={answers[currentIdx] ?? ""}
                      onChange={(val) => handleAnswer(val)}
                    />
                  )}
                  <div style={{ position: "relative" }}>
                    <textarea
                      ref={structuredTextareaRef}
                      value={answers[currentIdx] ?? ""}
                      onChange={(e) => handleAnswer(e.target.value)}
                      rows={currentQ.question_type === "essay" ? 8 : 5}
                      placeholder={
                        isKiswahili
                          ? currentQ.question_type === "essay"
                            ? "Anza insha yako hapa…"
                            : "Eleza jibu lako kwa undani…"
                          : currentQ.question_type === "essay"
                            ? "Begin your essay here…"
                            : "Explain your answer in detail…"
                      }
                      style={{
                        width: "100%",
                        border: "2px solid var(--border)",
                        borderRadius: 16,
                        padding: "14px 18px",
                        fontSize: 15,
                        color: "var(--text)",
                        background: "var(--bg-card)",
                        fontFamily: "var(--font-sans)",
                        lineHeight: 1.7,
                        resize: "none",
                        transition: "border-color 0.15s",
                        boxShadow: "0 2px 8px rgba(0,0,0,0.04)",
                      }}
                      onFocus={(e) => (e.target.style.borderColor = "#20B8A6")}
                      onBlur={(e) => (e.target.style.borderColor = "#e8eaf0")}
                    />
                    <span
                      style={{
                        position: "absolute",
                        bottom: 10,
                        right: 12,
                        fontSize: 11,
                        color: "var(--text-muted)",
                        fontWeight: 600,
                      }}
                    >
                      {isKiswahili
                        ? `herufi ${(answers[currentIdx] ?? "").length}`
                        : `${(answers[currentIdx] ?? "").length} chars`}
                    </span>
                  </div>
                </div>
              )}

              {/* Table question */}
              {!covered && isTable &&
                currentQ.table_data &&
                (() => {
                  const td = currentQ.table_data;
                  const tt = td.table_type;
                  // Static: display only, nothing to interact with
                  if (tt === "static") {
                    return (
                      <div
                        style={{
                          marginTop: 4,
                          overflowX: "auto",
                          borderRadius: 14,
                          border: "1.5px solid var(--border)",
                          boxShadow: "0 2px 12px rgba(0,0,0,0.05)",
                        }}
                      >
                        <table
                          style={{
                            width: "100%",
                            borderCollapse: "collapse",
                            minWidth: 300,
                          }}
                        >
                          <tbody>
                            {td.rows.map((row, r) => (
                              <tr
                                key={r}
                                style={{
                                  background:
                                    r === 0
                                      ? "var(--bg-secondary)"
                                      : r % 2 === 1
                                        ? "var(--bg-card)"
                                        : "var(--bg-secondary)",
                                }}
                              >
                                {row.map((cell, c) => (
                                  <td
                                    key={c}
                                    style={{
                                      padding: "12px 16px",
                                      fontSize: 14,
                                      fontWeight: r === 0 ? 700 : 400,
                                      color: "var(--text)",
                                      borderBottom:
                                        r < td.rows.length - 1
                                          ? "1px solid var(--border)"
                                          : "none",
                                      borderRight:
                                        c < row.length - 1
                                          ? "1.5px solid var(--border)"
                                          : "none",
                                    }}
                                  >
                                    {cell.v}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                  }
                  // Matching: explicit drag-and-drop (or heuristic detection for old data)
                  if (tt === "matching" || isMatchingTable(td)) {
                    return (
                      <MatchingTable
                        tableData={td}
                        answer={answers[currentIdx]}
                        onAnswer={(val) => handleAnswer(val)}
                      />
                    );
                  }
                  // Fill-in (default)
                  return (
                    <FillInTable
                      tableData={td}
                      answer={answers[currentIdx]}
                      onAnswer={(val) => handleAnswer(val)}
                    />
                  );
                })()}

              {/* Financial Statement question */}
              {isFinancial && (
                <div style={{ marginTop: 8 }}>
                  <p
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color: "var(--text-muted)",
                      textTransform: "uppercase",
                      letterSpacing: "0.06em",
                      marginBottom: 12,
                    }}
                  >
                    Complete the financial statement
                  </p>
                  <FinancialStatementInput
                    schema={null}
                    schemaHeadings={currentQ.statement_schema_template || null}
                    subtype={currentQ.statement_subtype || ""}
                    value={
                      typeof answers[currentIdx] === "object"
                        ? answers[currentIdx]
                        : null
                    }
                    onChange={(json) => handleAnswer(json)}
                  />
                </div>
              )}

              {/* Working panel - math only, not for multipart */}
              {isMath && !(currentQ.parts && currentQ.parts.length > 0) && (
                <WorkingPanel
                  questionIdx={currentIdx}
                  onWorkingCapture={(base64) =>
                    setWorkingImages((prev) => ({
                      ...prev,
                      [currentIdx]: base64,
                    }))
                  }
                />
              )}

              {/* Multi-part questions */}
              {currentQ.parts && currentQ.parts.length > 0 && (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 20,
                  }}
                >
                  {currentQ.parts.map((part) => {
                    const partAnswer =
                      typeof answers[currentIdx] === "object"
                        ? (answers[currentIdx]?.[part.id] ?? "")
                        : "";
                    const blankNum = parseInt(part.part_label);
                    // This part's own result, shown under it.
                    const practiceFb = feedbacks[currentIdx];
                    const partResult = partResultsOf(practiceFb?.feedback, currentQ.parts).find(
                      (r) => String(r.part_id) === String(part.id) ||
                             String(r.part_label) === String(part.part_label),
                    );
                    const pst = statusOf(partResult);

                    const handlePartAnswer = (value) => {
                      if (practiceLocked) return;
                      setAnswers((prev) => ({
                        ...prev,
                        [currentIdx]: {
                          ...(typeof prev[currentIdx] === "object"
                            ? prev[currentIdx]
                            : {}),
                          [part.id]: value,
                        },
                      }));
                      // Highlight and scroll to the matching blank in the passage
                      setActiveBlank(blankNum);
                      setTimeout(() => {
                        document
                          .getElementById(`blank-${blankNum}`)
                          ?.scrollIntoView({
                            behavior: "smooth",
                            block: "center",
                          });
                      }, 50);
                      setTimeout(() => setActiveBlank(null), 1500);
                    };

                    return (
                      <div
                        key={part.id}
                        id={`part-${part.id}`}
                        className="quiz-part"
                        style={{
                          background: "var(--bg-card)",
                          borderRadius: 16,
                          padding: 20,
                          border: `2px solid ${pst ? pst.color + "88" : "var(--border)"}`,
                          scrollMarginTop: 90,
                          transition: "border-color 0.2s ease",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 10,
                            marginBottom: 14,
                          }}
                        >
                          <div
                            style={{
                              width: 32,
                              height: 32,
                              borderRadius: 8,
                              background: "#0E7490",
                              color: "#fff",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              fontWeight: 800,
                              fontSize: 13,
                            }}
                          >
                            {part.part_label}
                          </div>
                          <span
                            style={{
                              fontSize: 13,
                              color: "var(--text-muted)",
                              fontWeight: 600,
                            }}
                          >
                            {part.max_marks}{" "}
                            {isKiswahili
                              ? "alama"
                              : `mark${part.max_marks !== 1 ? "s" : ""}`}
                          </span>
                          {pst && (
                            <span
                              style={{
                                marginLeft: "auto",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 6,
                                padding: "4px 10px",
                                borderRadius: 999,
                                background: pst.tint,
                                border: `1px solid ${pst.color}55`,
                                color: pst.color,
                                fontSize: 12.5,
                                fontWeight: 800,
                              }}
                            >
                              {pst.icon} {partResult.marks_awarded}/{partResult.max_marks}
                            </span>
                          )}
                        </div>
                        <p
                          style={{
                            fontSize: 15,
                            color: "var(--text)",
                            lineHeight: 1.65,
                            marginBottom: 14,
                          }}
                          dangerouslySetInnerHTML={{
                            __html: covered ? "" : renderText(part.question_text),
                          }}
                        />
                        {part.question_type === "mcq" ? (
                          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                            {["A", "B", "C", "D"].map((letter) => {
                              const text = part[`option_${letter.toLowerCase()}`];
                              if (!text) return null;
                              return (
                                <MCQOption
                                  key={letter}
                                  letter={letter}
                                  text={covered ? "" : text}
                                  selected={partAnswer === letter}
                                  mark={(() => {
                                    if (!partResult) return null;
                                    const right = partResult.is_correct ? partAnswer
                                      : correctLetterOf(partResult.correct_answer);
                                    if (letter === right) return "correct";
                                    if (letter === partAnswer) return "wrong";
                                    return "dim";
                                  })()}
                                  disabled={!!partResult}
                                  onClick={() => handlePartAnswer(letter)}
                                />
                              );
                            })}
                          </div>
                        ) : part.question_type === "financial_statement" ? (
                          <div style={{ marginTop: 8 }}>
                            <p style={{ fontSize: 11, fontWeight: 700, color: "var(--text)", letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: 8 }}>
                              Complete the financial statement
                            </p>
                            <FinancialStatementInput
                              schema={null}
                              schemaHeadings={part.marking_scheme ? {
                                leftHeading: part.marking_scheme.left?.heading,
                                rightHeading: part.marking_scheme.right?.heading,
                                sectionNames: Array.isArray(part.marking_scheme.sections)
                                  ? part.marking_scheme.sections.map(s => s.name)
                                  : undefined,
                              } : null}
                              subtype={part.statement_subtype || part.marking_scheme?.subtype || ""}
                              value={typeof partAnswer === "object" ? partAnswer : null}
                              onChange={(json) => handlePartAnswer(json)}
                            />
                          </div>
                        ) : (
                          <PartAnswerBlock
                            value={partAnswer}
                            onChange={(val) => handlePartAnswer(val)}
                            isKiswahili={isKiswahili}
                            subject={currentQ?.subject_name || ""}
                            disabled={!!partResult}
                          />
                        )}
                        {partResult && (
                          <PartFeedbackDropdown
                            result={partResult}
                            showCorrect={part.question_type !== "mcq"}

                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              </div>
            </motion.div>
          </AnimatePresence>

          {/* A check that failed says so, with a retry */}
      {!feedbacks[currentIdx] && checkErrors[currentIdx] && (
        <div style={{ maxWidth: 680, margin: "16px auto 110px", padding: "0 16px" }}>
          <div
            role="alert"
            style={{
              background: "rgba(240,113,120,0.10)",
              border: "1.5px solid rgba(240,113,120,0.35)",
              borderRadius: 16,
              padding: 16,
              display: "flex",
              alignItems: "center",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <span style={{ fontSize: 14, color: "var(--text)", flex: 1, minWidth: 200 }}>
              <b style={{ color: "#F07178" }}>Not checked. </b>
              {checkErrors[currentIdx]}{unmarkedRef.current[currentIdx] ? "" : " Your answer is saved."}
            </span>
            {!covered && modelAnswers[currentIdx] && (
              <div style={{ width: "100%", fontSize: 15, lineHeight: 1.7, color: "var(--text)" }}>
                <b>Compare your answer with this one:</b>
                <div style={{ whiteSpace: "pre-line" }}
                  dangerouslySetInnerHTML={{ __html: renderMath(modelAnswers[currentIdx]) }} />
              </div>
            )}
            {unmarkedRef.current[currentIdx] && currentIdx < totalQ - 1 && (
              <button
                type="button"
                onClick={() => goToQuestion(currentIdx + 1)}
                style={{ padding: "8px 16px", borderRadius: 10, border: "none", background: "#0E7490",
                  color: "#fff", fontWeight: 700, cursor: "pointer" }}
              >
                Next question
              </button>
            )}
            <button
              type="button"
              onClick={checkAnswer}
              disabled={checking}
              style={{
                padding: "8px 16px",
                borderRadius: 10,
                border: "none",
                background: "#20B8A6",
                color: "#fff",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              {checking ? "Checking…" : "Try again"}
            </button>
          </div>
        </div>
      )}

          {/* Right or wrong is known at once; the working follows */}
      {checking && !feedbacks[currentIdx] && verdicts[currentIdx] &&
        (() => {
          const v = verdicts[currentIdx];
          const full = v.marks_awarded >= v.max_marks;
          const color = full ? "#3CCB8B" : v.marks_awarded <= 0 ? "#F07178" : "#E8B65B";
          return (
            <div role="status" style={{ maxWidth: 680, margin: "16px auto 110px", padding: "0 16px" }}>
              <div style={{ background: "var(--bg-card)", border: `1.5px solid ${color}44`, borderRadius: 16, padding: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 800, color, fontSize: 15 }}>
                  <span>{full ? "Correct!" : v.marks_awarded <= 0 ? "Not quite" : "Partially correct"}</span>
                  <span>{v.marks_awarded}/{v.max_marks}</span>
                </div>
                <p style={{ margin: "8px 0 0", fontSize: 14, color: "var(--text)" }}>
                  {currentQ.question_type === "math" ? "Writing the working..." : "Writing the explanation..."}
                </p>
              </div>
            </div>
          );
        })()}

          {/* Immediate feedback */}
      {feedbacks[currentIdx] &&
        (() => {
          const fb = feedbacks[currentIdx];
          const f = fb.feedback || {};
          // Questions with parts: feedback lives under each part, this card is a summary.
          const partList = partResultsOf(f, currentQ.parts);
          const full = fb.max_marks > 0 ? fb.marks_awarded >= fb.max_marks : fb.is_correct;
          const zero = (fb.marks_awarded ?? 0) <= 0;
          const color = full ? "#1d8f57" : zero ? "#F07178" : "#d4900a";
          const bg = full ? "rgba(32,184,166,0.12)" : zero ? "rgba(240,113,120,0.12)" : "rgba(232,182,91,0.12)";
          // Strip a leading verdict word (the heading already shows it) and turn
          // literal \n / real newlines into proper line breaks for clean spacing.
          const body = tidyFeedback(partList.length ? "" : f.feedback || "", { hasWorkedSolution: !!(f.study_tip || "").trim() })
            .trim()
            .replace(/^(Correct!|Not quite\.?|Partially correct\.?)\s*/i, "")
            // "Correct answer: …" is already shown above it - don't say it twice.
            .replace(f.correct_answer && !full ? /^The correct answer is[^\n]*?\.(?=\s|$)\s*/i : /$^/, "");
          // Split on literal \n / real newlines into clean, spaced paragraphs.
          // Tables first (they span lines), then one paragraph per line.
          const segs = _mdTableToHtml(body.replace(/\\n/g, "\n"))
            .split(/\r\n|\n/).map((s) => s.trim()).filter(Boolean);
          const paras = (list) =>
            list
              .map(
                (s, i, a) =>
                  /^[^•]{1,40}:$/.test(s)
                    ? `<p style="margin:${i ? "6px" : "0"} 0 6px 0;font-weight:700">${renderMath(s)}</p>`
                    : `<p style="margin:0 0 ${i < a.length - 1 ? "10px" : "0"} 0">${renderMath(s)}</p>`,
              )
              .join("");
          const fbHtml = paras(segs);
          // The worked solution for THIS answer. On a wrong maths answer the
          // marker writes it into study_tip, not feedback - it was never shown.
          const tip = stripTipPrefix(tidyFeedback(partList.length ? "" : f.study_tip || "").trim());
          const tipHtml =
            tip && !(f.feedback || "").includes(tip.slice(0, 60))
              ? paras(_mdTableToHtml(tip).split(/\n/).map((s) => s.trim()).filter(Boolean))
              : "";
          return (
            <div className="quiz-feedback" style={{ maxWidth: 680, margin: "16px auto 110px", padding: "0 16px" }}>
              <div style={{ background: bg, border: `1.5px solid ${color}44`, borderRadius: 16, padding: 16 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: 8,
                  }}
                >
                  <span style={{ fontWeight: 800, color, fontSize: 15 }}>
                    {full ? "Correct!" : zero ? "Not quite" : "Partially correct"}
                  </span>
                  <span style={{ fontWeight: 800, color, fontSize: 14 }}>
                    {fb.marks_awarded}/{fb.max_marks}
                  </span>
                </div>
                {f.correct_answer && !full && currentQ.question_type !== "mcq" && isLongKey(f.correct_answer) && showKey(f.correct_answer, f.feedback, f.study_tip) && (
                  <div style={{ fontSize: 13.5, color: "var(--text)", marginBottom: 10, lineHeight: 1.7 }}>
                    <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "#3CCB8B", marginBottom: 6 }}>
                      Marking key
                    </p>
                    <div dangerouslySetInnerHTML={{ __html: keyHtml(f.correct_answer) }} />
                  </div>
                )}
                {f.correct_answer && !full && currentQ.question_type !== "mcq" && !isLongKey(f.correct_answer) && (
                  <p style={{ fontSize: 13, color: "var(--text)", marginBottom: 6 }}>
                    <b>Correct answer:</b>{" "}
                    <span
                      dangerouslySetInnerHTML={{
                        __html: answerHtml(
                          typeof f.correct_answer === "string"
                            ? f.correct_answer
                            : JSON.stringify(f.correct_answer),
                        ),
                      }}
                    />
                  </p>
                )}
                {body && (
                  <div
                    style={{ fontSize: 13.5, color: "var(--text)", lineHeight: 1.75 }}
                    dangerouslySetInnerHTML={{ __html: fbHtml }}
                  />
                )}
                {tipHtml && (
                  <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--border)" }}>
                    <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.06em",
                                textTransform: "uppercase", color, marginBottom: 6 }}>
                      {tipLabel(tip)}
                    </p>
                    <div
                      style={{ fontSize: 13.5, color: "var(--text)", lineHeight: 1.75 }}
                      dangerouslySetInnerHTML={{ __html: tipHtml }}
                    />
                  </div>
                )}
                <ExplanationVideos ids={f.videos} />
                {f.explanation_image_url && (
                  <img
                    src={f.explanation_image_url}
                    alt="Explanation diagram"
                    style={{
                      maxWidth: "100%",
                      borderRadius: 10,
                      marginTop: 10,
                      display: "block",
                    }}
                  />
                )}
              </div>
            </div>
          );
        })()}
        </div>
      </div>

      </div>

      {/* Bottom Nav */}
      <div
        className="quiz-bottom"
        style={{
          position: "fixed",
          bottom: keyboardOffset,
          left: 0,
          right: 0,
          zIndex: 20,
          background: "var(--bg-card)",
          borderTop: "1px solid var(--border)",
          padding: "14px 16px",
          boxShadow: "0 -4px 20px rgba(0,0,0,0.08)",
          transition: "bottom 0.15s ease",
        }}
      >
        <div
          style={{
            maxWidth: 680,
            margin: "0 auto",
            display: "flex",
            alignItems: "center",
            gap: 12,
          }}
        >
          <button
            onClick={() => goToQuestion(Math.max(0, currentIdx - 1))}
            disabled={currentIdx === 0}
            style={{
              width: 48,
              height: 48,
              borderRadius: 14,
              border: "2px solid var(--border)",
              background: "var(--bg-card)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: currentIdx === 0 ? "not-allowed" : "pointer",
              opacity: currentIdx === 0 ? 0.4 : 1,
              flexShrink: 0,
            }}
          >
            <ArrowLeft size={20} color="#6b7280" />
          </button>

          {!feedbacks[currentIdx] ? (
            <button
              onClick={checkAnswer}
              disabled={checking}
              style={{
                flex: 1,
                height: 48,
                borderRadius: 14,
                border: "none",
                background: checking
                  ? "#94a3b8"
                  : "#0E7490",
                color: "#fff",
                fontSize: 15,
                fontWeight: 700,
                cursor: checking ? "default" : "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                fontFamily: "var(--font-sans)",
                boxShadow: "0 4px 16px rgba(124,58,237,0.3)",
              }}
            >
              {checking ? "Checking..." : "Check Answer"}
            </button>
          ) : currentIdx < totalQ - 1 ? (
            <button
              onClick={() => goToQuestion(currentIdx + 1)}
              style={{
                flex: 1,
                height: 48,
                borderRadius: 14,
                border: "none",
                background: "#0E7490",
                color: "#fff",
                fontSize: 15,
                fontWeight: 700,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                fontFamily: "var(--font-sans)",
                boxShadow: "0 4px 16px rgba(26,111,196,0.3)",
              }}
            >
              Next Question <ArrowRight size={18} />
            </button>
          ) : (
            <button
              onClick={handleQuizSubmit}
              disabled={submitting}
              style={{
                flex: 1,
                height: 48,
                borderRadius: 14,
                border: "none",
                background: "#1d8f57",
                color: "#fff",
                fontSize: 15,
                fontWeight: 700,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                fontFamily: "var(--font-sans)",
                boxShadow: "0 4px 16px rgba(29,143,87,0.3)",
              }}
            >
              {submitting ? <><Loader2 size={18} className="animate-spin" /> Opening your results...</> : <><Send size={18} /> See my results</>}
            </button>
          )}

        </div>
      </div>
    </div>
  );
}
