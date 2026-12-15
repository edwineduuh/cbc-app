"use client";

import { useRef, useState } from "react";
import { latexToText } from "@/lib/math";

/* Maths answers are typed on the phone's own keyboard. The row above it only
   holds the signs that keyboard doesn't have. (The server reads √, ², × and
   the rest: _typed_maths in questions/ai_grading.py.) */
const BASIC = [
  { label: "a/b", insert: "/", name: "fraction" },
  { label: "√", insert: "√", name: "square root" },
  { label: "x²", insert: "²", name: "squared" },
  { label: "×", insert: "×", name: "times" },
  { label: "÷", insert: "÷", name: "divide" },
  { label: "π", insert: "π", name: "pi" },
];
const MORE = [
  { label: "x³", insert: "³", name: "cubed" },
  { label: "xⁿ", insert: "^", name: "power" },
  { label: "∛", insert: "∛", name: "cube root" },
  { label: "°", insert: "°", name: "degrees" },
  { label: "±", insert: "±", name: "plus or minus" },
  { label: "≤", insert: "≤", name: "less than or equal to" },
  { label: "≥", insert: "≥", name: "greater than or equal to" },
  { label: "≠", insert: "≠", name: "not equal to" },
  { label: "θ", insert: "θ", name: "theta" },
  { label: "(", insert: "(", name: "open bracket" },
  { label: ")", insert: ")", name: "close bracket" },
];

export default function SimpleMathInput({ value, onChange }) {
  const ref = useRef(null);
  const [more, setMore] = useState(false);
  // A draft saved by the old maths editor is LaTeX: show it as plain maths.
  const raw = String(value ?? "");
  const text = raw.includes("\\") ? latexToText(raw) : raw;

  const insert = (s) => {
    const el = ref.current;
    const from = el?.selectionStart ?? text.length;
    const to = el?.selectionEnd ?? text.length;
    onChange(text.slice(0, from) + s + text.slice(to));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(from + s.length, from + s.length);
    });
  };

  const key = (k) => (
    <button
      key={k.label}
      type="button"
      aria-label={k.name}
      // Keeps the input focused, so the phone keyboard stays open.
      onPointerDown={(e) => e.preventDefault()}
      onClick={() => insert(k.insert)}
      style={{
        minWidth: 46, height: 42, padding: "0 10px", borderRadius: 10, fontSize: 17, fontWeight: 600,
        color: "var(--text)", background: "var(--bg-card)", border: "1px solid var(--border)", cursor: "pointer",
      }}
    >
      {k.label}
    </button>
  );

  return (
    <div style={{ width: "100%" }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
        {BASIC.map(key)}
        {more && MORE.map(key)}
        <button
          type="button"
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => setMore((m) => !m)}
          style={{
            height: 42, padding: "0 12px", borderRadius: 10, fontSize: 14, fontWeight: 600,
            color: "var(--text-muted)", background: "transparent", border: "1px solid var(--border)", cursor: "pointer",
          }}
        >
          {more ? "Less" : "More"}
        </button>
      </div>
      <input
        ref={ref}
        type="text"
        value={text}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Type your answer here…"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        style={{
          width: "100%", padding: "18px 20px", fontSize: 18, borderRadius: 16, boxSizing: "border-box",
          color: "var(--text)", background: "var(--bg-card)", border: "2px solid var(--border)", outline: "none",
        }}
      />
    </div>
  );
}
