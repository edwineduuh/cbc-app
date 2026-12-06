"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Draws a PDF page by page with PDF.js. An <iframe> can't do this on phones:
 * Chrome on Android shows nothing (or just a download button) and iPhone
 * Safari shows only page one. Pages are drawn as they scroll into view.
 *
 * url  a blob: or same-origin URL of the PDF
 */
export default function PdfPages({ url, title }) {
  const box = useRef(null);
  const [pages, setPages] = useState(null);   // PDFPageProxy[] once loaded
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    let doc = null;
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          "pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url,
        ).toString();
        doc = await pdfjs.getDocument({ url, isEvalSupported: false }).promise;
        const list = [];
        for (let i = 1; i <= doc.numPages; i++) list.push(await doc.getPage(i));
        if (!cancelled) setPages(list);
      } catch {
        if (!cancelled) setError("This document couldn't be shown. Close it and try again.");
      }
    })();
    return () => {
      cancelled = true;
      if (doc) doc.destroy();
    };
  }, [url]);

  if (error) {
    return <p className="text-center text-sm py-10" style={{ color: "#F7A1A7" }}>{error}</p>;
  }
  if (!pages) {
    return <p className="text-center text-sm py-10" style={{ color: "#A9B9CC" }}>Opening {title || "document"}…</p>;
  }
  return (
    <div ref={box} className="w-full max-w-3xl mx-auto flex flex-col gap-3">
      {pages.map((page, i) => <Page key={i} page={page} number={i + 1} total={pages.length} />)}
    </div>
  );
}

function Page({ page, number, total }) {
  const holder = useRef(null);
  const canvas = useRef(null);
  const [drawn, setDrawn] = useState(false);
  const base = page.getViewport({ scale: 1 });

  useEffect(() => {
    const el = holder.current;
    if (!el || drawn) return;
    let task = null;
    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || task) return;
      const width = el.clientWidth || base.width;
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const vp = page.getViewport({ scale: (width / base.width) * dpr });
      const c = canvas.current;
      c.width = Math.floor(vp.width);
      c.height = Math.floor(vp.height);
      task = page.render({ canvasContext: c.getContext("2d"), viewport: vp });
      task.promise.then(() => setDrawn(true)).catch(() => {});
      io.disconnect();
    }, { rootMargin: "600px 0px" });
    io.observe(el);
    return () => {
      io.disconnect();
      if (task && !drawn) task.cancel();
    };
  }, [page, drawn, base.width]);

  return (
    <div ref={holder} className="relative w-full rounded-lg overflow-hidden"
      style={{ background: "#fff", aspectRatio: `${base.width} / ${base.height}` }}>
      <canvas ref={canvas} className="w-full h-full block" aria-label={`Page ${number} of ${total}`}
        onContextMenu={(e) => e.preventDefault()} />
    </div>
  );
}
