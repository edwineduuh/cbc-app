/**
 * Printable / Word versions of schemes, lesson plans and records of work.
 * Built from the data (not the on-screen page), as plain HTML tables that
 * Word and every browser's print-to-PDF lay out the same way.
 *
 * Laid out on the KICD templates. Branding is one quiet footer line.
 * Kiswahili documents are wholly in Kiswahili; all others wholly in English.
 */
import { mathText } from "@/components/studio/docMath";

export const FOOTER = "Prepared with StadiSpace · stadispace.co.ke";
const KATEX_CSS = "https://cdn.jsdelivr.net/npm/katex@0.16.22/dist/katex.min.css";

// ── language ────────────────────────────────────────────────────────────────
export const LABELS = {
  en: {
    lessonPlan: "LESSON PLAN", scheme: "SCHEME OF WORK", record: "RECORD OF WORK",
    school: "School", area: "Learning area", year: "Year", term: "Term", week: "Week", date: "Date",
    time: "Time", grade: "Grade", roll: "Roll", teacher: "Teacher", cls: "Class", tsc: "TSC No.",
    lesson: "Lesson", strand: "Strand", substrand: "Sub-strand",
    outcomes: "Specific Learning Outcomes", outcomesLead: "By the end of the lesson, the learner should be able to:",
    kiq: "Key Inquiry Question(s)", resources: "Learning Resources",
    competencies: "Core Competencies", values: "Values", pcis: "Pertinent and Contemporary Issues (PCIs)",
    links: "Links to Other Learning Areas", organisation: "Organisation of Learning",
    organisationDefault: "In the classroom; learners work individually, in pairs and in small groups.",
    development: "Lesson Development", stage: "Stage", teacherAct: "Teacher's activity",
    learnerAct: "Learners' activity", intro: "Introduction", conclusion: "Conclusion", minutes: "minutes",
    extended: "Extended Activities", differentiation: "Differentiation", support: "Support",
    extension: "Extension", assessment: "Assessment", quickCheck: "Quick Check", answer: "Answer",
    reflection: "Reflection on the Lesson",
    schemeOutcomes: "Specific learning outcomes", experiences: "Learning experiences",
    experiencesLead: "The learner is guided to:", resourcesShort: "Learning resources",
    assessmentMethods: "Assessment methods", remarks: "Reflection", wk: "Wk", lsn: "Lsn",
    work: "Work covered", status: "Status", remarksLong: "Reflection / remarks", strandSub: "Strand / sub-strand",
    carried: "carried from week", hod: "Head of department", sign: "Sign", page: "Page", of: "of",
    taught: "Taught", partly: "Partly taught", notTaught: "Not taught",
  },
  sw: {
    lessonPlan: "ANDALIO LA SOMO", scheme: "AZIMIO LA KAZI", record: "REKODI YA KAZI",
    school: "Shule", area: "Eneo la kujifunzia", year: "Mwaka", term: "Muhula", week: "Wiki", date: "Tarehe",
    time: "Muda", grade: "Gredi", roll: "Idadi ya wanafunzi", teacher: "Mwalimu", cls: "Darasa",
    tsc: "Nambari ya TSC", lesson: "Kipindi", strand: "Mada Kuu", substrand: "Mada Ndogo",
    outcomes: "Matokeo Maalum Yanayotarajiwa", outcomesLead: "Kufikia mwisho wa somo, mwanafunzi aweze:",
    kiq: "Maswali Dadisi", resources: "Nyenzo za Kujifunzia",
    competencies: "Umilisi wa Kimsingi", values: "Maadili", pcis: "Masuala Mtambuko",
    links: "Uhusiano na Maeneo Mengine ya Kujifunzia", organisation: "Mpangilio wa Somo",
    organisationDefault: "Darasani; wanafunzi wanafanya kazi kibinafsi, wawili wawili na katika vikundi vidogo.",
    development: "Hatua za Somo", stage: "Hatua", teacherAct: "Shughuli za mwalimu",
    learnerAct: "Shughuli za wanafunzi", intro: "Utangulizi", conclusion: "Hitimisho", minutes: "dakika",
    extended: "Shughuli za Ziada", differentiation: "Kuzingatia Tofauti za Wanafunzi", support: "Msaada",
    extension: "Changamoto zaidi", assessment: "Tathmini", quickCheck: "Maswali ya Haraka", answer: "Jibu",
    reflection: "Maoni/Tathmini ya Somo",
    schemeOutcomes: "Matokeo maalum yanayotarajiwa", experiences: "Shughuli za ujifunzaji",
    experiencesLead: "Mwanafunzi aongozwe:", resourcesShort: "Nyenzo za kujifunzia",
    assessmentMethods: "Mbinu za tathmini", remarks: "Maoni", wk: "Wiki", lsn: "Kipindi",
    work: "Kazi iliyofundishwa", status: "Hali", remarksLong: "Maoni", strandSub: "Mada kuu / mada ndogo",
    carried: "imehamishwa kutoka wiki", hod: "Mkuu wa idara", sign: "Sahihi", page: "Ukurasa", of: "kati ya",
    taught: "Imefundishwa", partly: "Imefundishwa kiasi", notTaught: "Haijafundishwa",
  },
};

export const langOf = (meta = {}) =>
  meta.lang === "sw" || (!meta.lang && /kiswahili/i.test(String(meta.subject || ""))) ? "sw" : "en";
export const labelsFor = (meta) => LABELS[langOf(meta)];

/** Dates as Kenyan schools write them: 2026-11-28 -> 28/11/2026. */
export function kdate(v) {
  const s = String(v ?? "").trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : s;
}

// ── helpers ─────────────────────────────────────────────────────────────────
let MODE = "html";                      // "text" while building the Word file
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const tx = (s) => mathText(s, MODE);    // content: escaped, maths rendered
const list = (xs) => (xs || []).filter(Boolean).map((x) => `<div class="li">• ${tx(x)}</div>`).join("");
const lettered = (xs) => (xs || []).filter(Boolean).map((x, i) => `<div class="li">${"abcdefghij"[i] || "-"}) ${tx(x)}</div>`).join("");
const code = (c, name) => (c ? `${esc(c)} ${tx(name)}` : tx(name));
const bulletsWithLead = (lead, xs) => ((xs || []).length ? `<div class="lead">${esc(lead)}</div>${list(xs)}` : "");
const foot = (page = "") => `<table class="foot"><tr><td>${esc(FOOTER)}</td><td class="pn">${esc(page)}</td></tr></table>`;
const section = (title, body) => (body ? `<h2>${esc(title)}</h2><div class="sec">${body}</div>` : "");

const STYLE = `
  @page land { size: 841.9pt 595.3pt; mso-page-orientation: landscape; margin: 28pt; }
  @page port { size: 595.3pt 841.9pt; margin: 40pt; }
  div.land { page: land; } div.port { page: port; }
  body { font-family: "Segoe UI", Calibri, Arial, Helvetica, sans-serif; font-size: 9.5pt; color: #1f2937; margin: 0; line-height: 1.4; }
  h1 { font-size: 14pt; font-weight: bold; text-align: center; margin: 0 0 4pt; letter-spacing: 1.5pt; color: #111827; }
  .line { text-align: center; font-size: 9.5pt; margin: 0 0 12pt; color: #374151; }
  .line span { margin: 0 8pt; white-space: nowrap; }
  .line b { color: #111827; }
  table { border-collapse: collapse; width: 100%; }
  th, td { border: 1px solid #d5dbe1; padding: 5pt 6pt; vertical-align: top; text-align: left; }
  th { background: #f1f6f5; color: #1d5c55; font-size: 7.5pt; font-weight: bold; text-transform: uppercase; letter-spacing: .4pt; }
  td { font-size: 8.5pt; line-height: 1.4; }
  td.wk { font-weight: bold; text-align: center; }
  td.c { text-align: center; }
  .lead { color: #4b5563; font-style: italic; margin-bottom: 2pt; }
  .li { margin: 1pt 0; }
  .brk td { background: #f7f9fa; font-style: italic; text-align: center; color: #6b7280; }
  h2 { font-size: 9pt; margin: 11pt 0 4pt; padding-bottom: 2pt; color: #1d5c55; text-transform: uppercase;
       letter-spacing: .6pt; border-bottom: 1px solid #e3e8ec; page-break-after: avoid; }
  .sec { font-size: 9.5pt; }
  .muted { color: #6b7280; }
  table.hdr td { font-size: 9pt; padding: 4pt 6pt; width: 20%; }
  table.hdr .k { display: block; font-size: 7pt; color: #6b7280; text-transform: uppercase; letter-spacing: .4pt; }
  table.hdr .v { display: block; min-height: 11pt; color: #111827; font-weight: 600; }
  table.ss { margin-top: 6pt; }
  table.ss td { font-size: 9pt; }
  table.ss td.k { width: 20%; background: #f7f9fa; font-weight: bold; color: #374151; }
  table.dev td.st { width: 19%; }
  table.dev td.st b { color: #111827; }
  table.dev tr.ms td { border-top: none; padding-top: 0; color: #1d5c55; font-style: italic; font-size: 8pt; }
  table.dev tr.step td { border-bottom: none; }
  table.dev tr.step.solo td { border-bottom: 1px solid #d5dbe1; }
  .qc { margin: 0 0 5pt; page-break-inside: avoid; }
  .qc .ans { color: #1d5c55; font-size: 8.5pt; }
  .write { height: 46pt; border-bottom: 1px solid #c7ced5; }
  .katex { font-size: 1.05em; }
  .katex-display { margin: 3pt 0; text-align: left; }
  .katex-display > .katex { text-align: left; }
  table.foot { margin-top: 14pt; border-top: 1px solid #e5e7eb; }
  table.foot td { border: none; padding: 4pt 0 0; font-size: 7pt; color: #9ca3af; }
  table.foot td.pn { text-align: right; }
  .pb { page-break-before: always; }
  @media screen {
    body { background: #dfe4e9; padding: 18px 0; }
    .sheet { background: #fff; margin: 0 auto 18px; padding: 30px 34px; box-shadow: 0 1px 4px rgba(0,0,0,.16); box-sizing: border-box; }
    .land .sheet, .sheet.land { width: 1050px; min-height: 700px; }
    .port .sheet, .sheet.port { width: 794px; min-height: 1060px; }
    .pb { page-break-before: auto; }
  }
  @media print {
    .sheet { padding: 0; }
    @page { margin: 12mm 12mm 14mm;
      @bottom-right { content: counter(page) " / " counter(pages); font: 7pt Arial, sans-serif; color: #9ca3af; } }
    table.foot td.pn { display: none; }
    tr, .qc { page-break-inside: avoid; }
    thead { display: table-header-group; }
  }
`;

// ── scheme of work ──────────────────────────────────────────────────────────
function headerLine(pairs) {
  return pairs.filter(([, v]) => v).map(([k, v]) => `<span>${esc(k)}: <b>${esc(v)}</b></span>`).join("");
}

export function schemeHtml(p) {
  const m = p.meta || {};
  const L = labelsFor(m);
  const head = `<tr><th style="width:4%">${esc(L.wk)}</th><th style="width:3%">${esc(L.lsn)}</th><th style="width:8%">${esc(L.strand)}</th>
    <th style="width:9%">${esc(L.substrand)}</th><th style="width:18%">${esc(L.schemeOutcomes)}</th>
    <th style="width:18%">${esc(L.experiences)}</th><th style="width:10%">${esc(L.kiq)}</th>
    <th style="width:9%">${esc(L.resourcesShort)}</th><th style="width:9%">${esc(L.assessmentMethods)}</th>
    <th style="width:8%">${esc(L.remarks)}</th></tr>`;
  // Group rows by week: one page per week, as schools print them.
  const weeks = [];
  for (const r of p.rows || []) {
    if (!weeks.length || weeks[weeks.length - 1].week !== r.week) weeks.push({ week: r.week, rows: [] });
    weeks[weeks.length - 1].rows.push(r);
  }
  const line = headerLine([[L.school, m.school], [L.teacher, m.teacher], [L.area, m.subject], [L.grade, m.grade],
    [L.cls, m.class_name], [L.term, m.term], [L.year, m.year]]);
  const pages = weeks.map((w, i) => {
    const brk = w.rows[0]?.break;
    const body = brk
      ? `<tr class="brk"><td class="wk">${esc(w.week)}</td><td colspan="9">${tx(brk)}</td></tr>`
      : w.rows.map((r, j) => `<tr>
          ${j === 0 ? `<td class="wk" rowspan="${w.rows.length}">${esc(w.week)}${r.dates ? `<div class="muted" style="font-weight:normal;font-size:7pt">${esc(kdate(r.dates))}</div>` : ""}</td>` : ""}
          <td class="c">${esc(r.lesson)}</td>
          <td>${code(r.strand_code, r.strand)}</td>
          <td>${code(r.kicd_code, r.substrand)}</td>
          <td>${bulletsWithLead(L.outcomesLead, r.outcomes)}</td>
          <td>${bulletsWithLead(L.experiencesLead, r.experiences)}</td>
          <td>${r.inquiry_question ? list([r.inquiry_question]) : ""}</td>
          <td>${list(r.resources)}</td>
          <td>${list(r.assessment)}</td>
          <td>${tx(r.remarks)}</td></tr>`).join("");
    return `<div class="sheet land${i ? " pb" : ""}">
      ${i === 0 ? `<h1>${esc(L.scheme)}</h1><div class="line">${line}</div>` : ""}
      <table><thead>${head}</thead><tbody>${body}</tbody></table>
      ${foot(`${L.page} ${i + 1} ${L.of} ${weeks.length}`)}</div>`;
  }).join("");
  return `<div class="land">${pages}</div>`;
}

// ── lesson plan ─────────────────────────────────────────────────────────────
export function planHtml(p) {
  const m = p.meta || {};
  const pl = p.plan || {};
  const L = labelsFor(m);
  const cell = (k, v) => `<td><span class="k">${esc(k)}</span><span class="v">${esc(v ?? "")}</span></td>`;
  const grade = [m.grade, m.class_name && `(${m.class_name})`].filter(Boolean).join(" ");
  const step = (s, title, withMs) => {
    const ms = withMs && s.mainstreaming ? String(s.mainstreaming) : "";
    const stage = `<td class="st"${ms ? ' rowspan="2"' : ""}><b>${tx(title || s.title || "")}</b><div class="muted">${esc(s.minutes ?? "")} ${esc(L.minutes)}</div></td>`;
    return `<tr class="step${ms ? "" : " solo"}">${stage}<td>${tx(s.teacher)}</td><td>${tx(s.learners)}</td></tr>${
      ms ? `<tr class="ms"><td colspan="2">${tx(ms)}</td></tr>` : ""}`;
  };
  const qc = (pl.quick_check || []).map((q, i) => `<div class="qc"><b>${i + 1}.</b> ${tx(q.question)}${
    (q.options || []).length ? `<div class="muted">${q.options.map((o, j) => `${"ABCD"[j]}. ${tx(o)}`).join(" &nbsp;&nbsp; ")}</div>` : ""}
    ${q.answer ? `<div class="ans">${esc(L.answer)}: ${tx(q.answer)}</div>` : ""}</div>`).join("");
  const diff = pl.differentiation && (pl.differentiation.support || pl.differentiation.extension)
    ? `${pl.differentiation.support ? `<div><b>${esc(L.support)}:</b> ${tx(pl.differentiation.support)}</div>` : ""}
       ${pl.differentiation.extension ? `<div><b>${esc(L.extension)}:</b> ${tx(pl.differentiation.extension)}</div>` : ""}` : "";
  return `<div class="port"><div class="sheet port">
    <h1>${esc(L.lessonPlan)}</h1>
    <table class="hdr">
      <tr>${cell(L.school, m.school)}${cell(L.area, m.subject)}${cell(L.year, m.year)}${cell(L.term, m.term)}${cell(L.week, m.week)}</tr>
      <tr>${cell(L.date, kdate(m.date))}${cell(L.time, m.minutes ? `${m.minutes} ${L.minutes}` : "")}${cell(L.grade, grade)}${cell(L.roll, m.roll)}${cell(L.teacher, m.teacher)}</tr>
    </table>
    <table class="ss">
      <tr><td class="k">${esc(L.strand)}</td><td>${code(m.strand_code, m.strand)}</td></tr>
      <tr><td class="k">${esc(L.substrand)}</td><td>${code(m.kicd_code, m.substrand)}</td></tr>
    </table>
    ${section(L.outcomes, `<div class="lead">${esc(L.outcomesLead)}</div>${lettered(pl.outcomes)}`)}
    ${section(L.kiq, list(pl.inquiry_questions))}
    ${section(L.resources, list(pl.resources))}
    ${section(L.competencies, list(pl.competencies))}
    ${section(L.values, list(pl.values))}
    ${section(L.pcis, list(pl.pcis))}
    ${section(L.links, list(pl.links))}
    ${section(L.organisation, tx(pl.organisation || L.organisationDefault))}
    <h2>${esc(L.development)}</h2>
    <table class="dev"><thead><tr><th>${esc(L.stage)}</th><th>${esc(L.teacherAct)}</th><th>${esc(L.learnerAct)}</th></tr></thead><tbody>
      ${step(pl.introduction || {}, L.intro)}
      ${(pl.development || []).map((s) => step(s, null, true)).join("")}
      ${step(pl.conclusion || {}, L.conclusion)}</tbody></table>
    ${section(L.extended, pl.extended_activity ? tx(pl.extended_activity) : "")}
    ${section(L.differentiation, diff)}
    ${section(L.assessment, list(pl.assessment))}
    ${section(L.quickCheck, qc)}
    <h2>${esc(L.reflection)}</h2><div class="sec">${tx(pl.reflection || "")}</div>
    <div class="write"></div>
    ${foot()}</div></div>`;
}

// ── record of work ──────────────────────────────────────────────────────────
export function recordHtml(p) {
  const m = p.meta || {};
  const L = labelsFor(m);
  const STATUS = { taught: L.taught, partly: L.partly, not_taught: L.notTaught };
  const body = (p.weeks || []).map((w) =>
    w.break
      ? `<tr class="brk"><td>${esc(w.week)}</td><td colspan="6">${tx(w.break)}</td></tr>`
      : (w.rows || []).map((r, i) => `<tr><td class="wk">${i === 0 ? `${esc(w.week)}${w.dates ? `<div class="muted" style="font-weight:normal;font-size:7pt">${esc(kdate(w.dates))}</div>` : ""}` : ""}</td>
        <td class="c">${esc(r.lesson)}</td><td>${esc(kdate(r.date))}</td><td>${tx(r.strand)}<div class="muted">${tx(r.substrand)}</div></td>
        <td>${tx(r.work)}${r.carried_from ? `<div class="muted">(${esc(L.carried)} ${esc(r.carried_from)})</div>` : ""}</td>
        <td>${esc(STATUS[r.status] || "")}</td><td>${tx(r.remarks)}</td></tr>`).join("")).join("");
  const line = headerLine([[L.school, m.school], [L.teacher, m.teacher], [L.tsc, m.tsc_number], [L.area, m.subject],
    [L.grade, m.grade], [L.cls, m.class_name], [L.term, m.term], [L.year, m.year]]);
  return `<div class="land"><div class="sheet land"><h1>${esc(L.record)}</h1><div class="line">${line}</div>
    <table><thead><tr><th style="width:7%">${esc(L.week)}</th><th style="width:5%">${esc(L.lesson)}</th><th style="width:8%">${esc(L.date)}</th>
    <th style="width:16%">${esc(L.strandSub)}</th><th>${esc(L.work)}</th>
    <th style="width:9%">${esc(L.status)}</th><th style="width:18%">${esc(L.remarksLong)}</th></tr></thead><tbody>${body}</tbody></table>
    <p style="margin-top:18pt">${esc(L.hod)}: ____________________ &nbsp; ${esc(L.sign)}: __________ &nbsp; ${esc(L.date)}: __________</p>
    ${foot()}</div></div>`;
}

const RENDER = { scheme_of_work: schemeHtml, lesson_plan: planHtml, record_of_work: recordHtml };

/** word: true builds the Word file, which shows maths as readable text. */
export function documentHtml(tool, payload, { word = false } = {}) {
  MODE = word ? "text" : "html";
  let inner;
  try {
    inner = (RENDER[tool] || (() => ""))(payload || {});
  } finally {
    MODE = "html";
  }
  const lang = langOf((payload || {}).meta);
  return `<html lang="${lang}" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">
    <head><meta charset="utf-8"><title>${esc(payload?.title || "Document")}</title>
    ${word ? "" : `<link rel="stylesheet" href="${KATEX_CSS}" crossorigin="anonymous">`}
    <style>${STYLE}</style></head>
    <body>${inner}</body></html>`;
}

export function downloadWord(tool, payload) {
  const blob = new Blob(["﻿", documentHtml(tool, payload, { word: true })], { type: "application/msword" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${(payload?.title || "document").replace(/[^\w\- ]+/g, "").trim() || "document"}.doc`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

export function printDoc(tool, payload) {
  const w = window.open("", "_blank");
  if (!w) return false;
  w.document.write(documentHtml(tool, payload));
  w.document.close();
  w.focus();
  // Print once the maths stylesheet and its fonts have loaded.
  let done = false;
  const go = () => {
    if (done) return;
    done = true;
    const ready = w.document.fonts?.ready || Promise.resolve();
    ready.then(() => setTimeout(() => w.print(), 150), () => w.print());
  };
  if (w.document.readyState === "complete") go();
  else w.addEventListener("load", go);
  setTimeout(go, 3000);
  return true;
}
