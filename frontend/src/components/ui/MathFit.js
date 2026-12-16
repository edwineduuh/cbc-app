"use client";
/* Every equation is seen whole on a phone. One slightly too wide is drawn a
   little smaller. One far too wide goes on to the next line, but only between
   complete brackets or at an equals sign, never inside a bracket. */
import { useEffect } from "react";

const EQ = ".katex-display, .ss-math-long";
const SMALLEST = 0.72; // below this the figures are hard to read

/** Index of the pieces after which a line may end, with the width so far. */
function breakPoints(html) {
  let depth = 0;
  const left = html.getBoundingClientRect().left;
  return [...html.children].map((base) => {
    const t = base.textContent;
    // \left( ... \right) is one piece and always closes itself.
    for (const ch of t) { if ("([{".includes(ch)) depth += 1; else if (")]}".includes(ch)) depth -= 1; }
    const r = base.getBoundingClientRect();
    return { base, from: r.left - left, to: r.right - left, ok: depth <= 0 && /[=≈<>≤≥+\-−×÷⇒→]\s*$/.test(t) };
  });
}

function fit(box) {
  const katex = box.querySelector(".katex");
  const html = katex?.querySelector(".katex-html");
  if (!html || !box.clientWidth) return;
  katex.querySelectorAll(".ss-math-break").forEach((b) => b.remove());
  katex.style.fontSize = "";
  const room = box.classList.contains("ss-math-long") ? box.parentElement.clientWidth : box.clientWidth;
  const wide = box.scrollWidth;
  if (wide <= room + 1) return;
  const base = parseFloat(getComputedStyle(katex).fontSize);
  let scale = room / wide;
  if (scale < SMALLEST) {
    const limit = room / SMALLEST;
    const parts = breakPoints(html);
    let start = 0, last = null, longest = 0;
    const cuts = [];
    for (const p of parts) {
      if (p.to - start > limit && last) {
        cuts.push(last.base);
        longest = Math.max(longest, last.to - start);
        start = last.to;
        last = null;
      }
      if (p.ok) last = p;
    }
    if (cuts.length) {
      longest = Math.max(longest, parts[parts.length - 1].to - start);
      cuts.forEach((c) => {
        const br = document.createElement("span");
        br.className = "ss-math-break";
        c.after(br);
      });
      scale = Math.min(1, room / longest);
    }
  }
  katex.style.fontSize = `${Math.max(scale * 0.985, 0.55) * base}px`;
}

export default function MathFit() {
  useEffect(() => {
    const widths = new WeakMap();
    const seen = new Set();
    const ro = new ResizeObserver((list) => {
      for (const { target } of list) {
        const el = target;
        // Our own change of size alters the height, not the room there is.
        const w = el.parentElement?.clientWidth;
        if (!w || widths.get(el) === w) continue;
        widths.set(el, w);
        fit(el);
      }
    });
    const look = () => {
      seen.forEach((el) => { if (!el.isConnected) { ro.unobserve(el); seen.delete(el); } });
      document.querySelectorAll(EQ).forEach((el) => {
        if (!seen.has(el)) { seen.add(el); ro.observe(el); }
      });
    };
    let queued = 0;
    const mo = new MutationObserver(() => {
      if (!queued) queued = requestAnimationFrame(() => { queued = 0; look(); });
    });
    mo.observe(document.body, { childList: true, subtree: true });
    look();
    // Inline equations don't change size when the screen turns: check them again.
    const again = () => seen.forEach((el) => {
      if (!el.isConnected || !el.parentElement?.clientWidth) return;
      widths.set(el, el.parentElement.clientWidth);
      fit(el);
    });
    window.addEventListener("resize", again);
    document.fonts?.addEventListener?.("loadingdone", again);
    return () => {
      ro.disconnect(); mo.disconnect(); cancelAnimationFrame(queued);
      window.removeEventListener("resize", again);
      document.fonts?.removeEventListener?.("loadingdone", again);
    };
  }, []);
  return null;
}
