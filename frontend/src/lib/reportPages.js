// Turns an off-screen report into A4-sized JPEG pages.
// - html2canvas-pro, because the older html2canvas throws on the modern colours
//   (lab, oklab, color-mix) that Tailwind puts in our CSS.
// - one picture per page: a single tall picture is too big for phones and makes a huge file.
// - pages end between blocks marked data-pdf-block, so a question is not cut in half.

const SCALE = 1.75;
const QUALITY = 0.8;

// The lowest place at or above `limit` that doesn't slice a line of text or a picture.
function safeCut(block, top, from, limit) {
  const rects = [];
  const add = (r) => { if (r.height > 1) rects.push([r.top - top, r.bottom - top]); };
  const walk = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    if (walk.currentNode.parentElement?.closest(".katex-mathml")) continue;
    const range = document.createRange();
    range.selectNodeContents(walk.currentNode);
    [...range.getClientRects()].forEach(add);
  }
  block.querySelectorAll("img, svg, tr, .katex").forEach((el) => add(el.getBoundingClientRect()));
  let cut = limit;
  for (let moved = true; moved; ) {
    moved = false;
    for (const [a, b] of rects) {
      if (a < cut && b > cut) { cut = a - 1; moved = true; }
    }
  }
  return cut > from + 80 ? cut : limit;
}

function pageRanges(root, pageHeight) {
  const top = root.getBoundingClientRect().top;
  const blocks = [...root.querySelectorAll("[data-pdf-block]")];
  const pages = [];
  let start = 0;
  let end = 0;
  blocks.forEach((block, i) => {
    const r = block.getBoundingClientRect();
    const a = r.top - top;
    const b = r.bottom - top;
    // A heading travels with the first block under it.
    const next = block.dataset.pdfBlock === "heading" && blocks[i + 1];
    const need = next ? Math.min(next.getBoundingClientRect().bottom - top, a + pageHeight) : b;
    if (need - start > pageHeight && end > start) {
      pages.push([start, end]);
      start = a;
    }
    while (b - start > pageHeight) {
      const cut = safeCut(block, top, start, start + pageHeight);
      pages.push([start, cut]);
      start = cut;
    }
    end = b;
  });
  if (end > start) pages.push([start, end]);
  return pages;
}

/** [{ data, height }] - JPEG data URLs; `height` is in CSS pixels, like root's width. */
export async function reportPages(root, pageHeight) {
  const html2canvas = (await import("html2canvas-pro")).default;
  await document.fonts?.ready;
  const outside = (el) =>
    document.body.contains(el) && !root.contains(el) && !el.contains(root) && !["STYLE", "LINK"].includes(el.tagName);
  const out = [];
  for (const [from, to] of pageRanges(root, pageHeight)) {
    const canvas = await html2canvas(root, {
      scale: SCALE,
      backgroundColor: "#ffffff",
      useCORS: true,
      logging: false,
      x: 0,
      y: from,
      width: root.offsetWidth,
      height: Math.ceil(to - from),
      ignoreElements: (el) => outside(el) || !!el.classList?.contains("katex-mathml"),
    });
    out.push({ data: canvas.toDataURL("image/jpeg", QUALITY), height: to - from });
    canvas.width = 0; // phones are slow to free canvas memory by themselves
  }
  return out;
}
