/** "2. Which is ...? A) ... B) ... C) ... D) ... Answer: B" pasted in one go:
 *  { question_text, option_a..d, correct_answer, explanation, hint }, or null when
 *  the text is not one question with options. */
export function splitPastedMcq(text) {
  const lines = String(text || "").replace(/\r/g, "").split("\n").map((l) => l.trim());
  const out = { question_text: "", option_a: "", option_b: "", option_c: "", option_d: "", correct_answer: "", explanation: "", hint: "" };
  const order = ["a", "b", "c", "d"];
  let at = "question_text";
  let next = 0;
  for (const line of lines) {
    const opt = line.match(/^\(?([A-Da-d])\s*[).:]\s*(.+)$/);
    const ans = next >= 2 && line.match(/^(?:the\s+)?(?:correct\s+)?(?:answer|ans)(?:\s+is)?\s*[:\-.]?\s*\(?([A-Da-d])\)?(?![a-z])/i);
    const why = next >= 2 && line.match(/^(?:explanation|reason|marking scheme)\s*[:\-]\s*(.*)$/i);
    const tip = next >= 2 && line.match(/^hint\s*[:\-]\s*(.*)$/i);
    if (opt && next < 4 && opt[1].toLowerCase() === order[next]) {
      at = `option_${order[next]}`;
      next += 1;
      out[at] = opt[2].replace(/\s*[✓✔]\s*$/, "");
      if (/[✓✔]\s*$/.test(opt[2])) out.correct_answer = opt[1].toUpperCase();
    } else if (opt && next > 0 && opt[1].toLowerCase() === "a") {
      return null; // a second question: don't guess, paste it as it is
    } else if (ans) {
      out.correct_answer = ans[1].toUpperCase();
      at = null;
    } else if (why) {
      at = "explanation";
      out.explanation = why[1];
    } else if (tip) {
      at = "hint";
      out.hint = tip[1];
    } else if (line && at) {
      out[at] = out[at] ? `${out[at]}${at.startsWith("option_") ? " " : "\n"}${line}` : line;
    }
  }
  if (next < 2 || !out.question_text) return null;
  // "12. What is" - the number belongs to the paper it came from.
  out.question_text = out.question_text.replace(/^(?:Q(?:uestion)?\s*)?\d{1,3}\s*[.):]\s+/i, "");
  return out;
}
