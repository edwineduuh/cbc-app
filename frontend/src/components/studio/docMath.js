import { texToHtml } from "@/lib/math";

/**
 * Text with maths for Studio documents (plans, schemes, records).
 *
 * Every fragment in $…$, $$…$$, \(…\) or \[…\] is rendered once with KaTeX;
 * everything else is HTML-escaped. LaTeX commands written without
 * delimiters ("\frac{a}{b}") become readable text. Raw LaTeX never reaches
 * the page.
 *
 * mode "html": KaTeX markup (screen, print/PDF).
 * mode "text": readable Unicode maths, for Word, which cannot lay KaTeX out.
 */
const MATH_RE =
  /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$(?!\s)([^$\n]*?[^\s$])\$(?!\d)/g;

const escHtml = (s) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const SUP = { 0: "⁰", 1: "¹", 2: "²", 3: "³", 4: "⁴", 5: "⁵", 6: "⁶", 7: "⁷", 8: "⁸", 9: "⁹", "+": "⁺", "-": "⁻", n: "ⁿ" };
const SUB = { 0: "₀", 1: "₁", 2: "₂", 3: "₃", 4: "₄", 5: "₅", 6: "₆", 7: "₇", 8: "₈", 9: "₉" };
const toScript = (s, map) => ([...s].every((c) => map[c]) ? [...s].map((c) => map[c]).join("") : null);
const SYMBOLS = {
  times: "×", div: "÷", cdot: "·", pm: "±", mp: "∓", le: "≤", leq: "≤", ge: "≥", geq: "≥", neq: "≠", ne: "≠",
  approx: "≈", pi: "π", theta: "θ", alpha: "α", beta: "β", gamma: "γ", Delta: "Δ", delta: "δ", lambda: "λ",
  mu: "μ", sigma: "σ", infty: "∞", circ: "°", degree: "°", angle: "∠", triangle: "△", therefore: "∴",
  rightarrow: "→", to: "→", Rightarrow: "⇒", ldots: "…", dots: "…", cdots: "⋯", percent: "%",
};

const group = (x) => (/^[\w.²³⁰-⁹]+$/.test(x.trim()) ? x.trim() : `(${x.trim()})`);

/** LaTeX as readable plain text: \frac{3x^2-12}{x-2} -> (3x² − 12)/(x − 2). */
export function texToText(tex) {
  let s = String(tex ?? "");
  let prev;
  do {
    prev = s;
    s = s
      .replace(/\\(?:d|t)?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, (_, a, b) => `${group(a)}/${group(b)}`)
      .replace(/\\sqrt\s*\[([^\]]*)\]\s*\{([^{}]*)\}/g, (_, n, x) => `${n}√${group(x)}`)
      .replace(/\\sqrt\s*\{([^{}]*)\}/g, (_, x) => `√${group(x)}`)
      .replace(/\\(?:text|textbf|textit|mathrm|mathbf|mathit|operatorname|boxed|overline|underline)\s*\{([^{}]*)\}/g, "$1")
      .replace(/\\left|\\right/g, "")
      .replace(/\^\s*\{([^{}]*)\}/g, (_, x) => toScript(x, SUP) ?? `^(${x})`)
      .replace(/_\s*\{([^{}]*)\}/g, (_, x) => toScript(x, SUB) ?? `_${x}`);
  } while (s !== prev);
  return s
    .replace(/\^\s*\\circ/g, "°")
    .replace(/\^([0-9n+-])/g, (_, c) => SUP[c])
    .replace(/_([0-9])/g, (_, c) => SUB[c])
    .replace(/\\([a-zA-Z]+)/g, (_, c) => (SYMBOLS[c] != null ? ` ${SYMBOLS[c]} ` : ""))
    .replace(/\\[,;:! ]/g, " ")
    .replace(/\\%/g, "%")
    .replace(/[{}$]/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .trim();
}

const hasBareTex = (s) => /\\[a-zA-Z]+/.test(s);

/** Escaped HTML for one piece of document text, with its maths rendered. */
export function mathText(text, mode = "html") {
  if (text == null || text === "") return "";
  const s = String(text);
  let out = "";
  let last = 0;
  const plain = (seg) => escHtml(hasBareTex(seg) ? texToText(seg) : seg);
  for (const m of s.matchAll(MATH_RE)) {
    out += plain(s.slice(last, m.index));
    last = m.index + m[0].length;
    const display = m[1] != null || m[2] != null;
    const tex = m[1] ?? m[2] ?? m[3] ?? m[4];
    // Words wrapped in dollars ("$Answer: ten words$") are a sentence, not maths.
    if (!/\\[a-zA-Z]/.test(tex) && /[A-Za-z]{3,}[\s(),.:;]+[A-Za-z]{3,}/.test(tex)) {
      out += escHtml(tex.trim());
      continue;
    }
    const html = mode === "html" ? texToHtml(tex, display) : null;
    out += html ?? escHtml(texToText(tex));
  }
  out += plain(s.slice(last));
  return out;
}
