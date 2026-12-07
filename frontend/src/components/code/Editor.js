"use client";
/* CodeMirror 6, loaded only when an editor is on screen. */
import { useEffect, useRef } from "react";

export default function Editor({ value, onChange, lang = "python", errorLine, minHeight = 260, label }) {
  const host = useRef(null);
  const view = useRef(null);
  const cb = useRef(onChange);
  const lineMark = useRef(null);
  useEffect(() => { cb.current = onChange; }, [onChange]);

  useEffect(() => {
    let dead = false;
    (async () => {
      const [{ EditorView, basicSetup }, { EditorState }, { oneDark }, langMod] = await Promise.all([
        import("codemirror"), import("@codemirror/state"), import("@codemirror/theme-one-dark"),
        lang === "python" ? import("@codemirror/lang-python") : lang === "html" ? import("@codemirror/lang-html")
          : lang === "css" ? import("@codemirror/lang-css") : import("@codemirror/lang-javascript"),
      ]);
      if (dead || !host.current) return;
      const language = lang === "python" ? langMod.python() : lang === "html" ? langMod.html() : lang === "css" ? langMod.css() : langMod.javascript();
      const { indentUnit } = await import("@codemirror/language");
      const { keymap } = await import("@codemirror/view");
      const { indentWithTab } = await import("@codemirror/commands");
      view.current = new EditorView({
        parent: host.current,
        state: EditorState.create({
          doc: value || "",
          extensions: [
            basicSetup, language, oneDark, indentUnit.of("    "), keymap.of([indentWithTab]),
            EditorView.lineWrapping,
            EditorView.updateListener.of((u) => { if (u.docChanged) cb.current?.(u.state.doc.toString()); }),
            EditorView.theme({
              "&": { fontSize: "15px", minHeight: `${minHeight}px`, backgroundColor: "#0D1117" },
              ".cm-content": { fontFamily: "var(--font-code), ui-monospace, monospace", padding: "10px 0" },
              ".cm-gutters": { backgroundColor: "#0D1117", border: "none" },
              ".cm-scroller": { minHeight: `${minHeight}px` },
              ".stadi-err": { backgroundColor: "rgba(248,81,73,0.18)" },
            }),
          ],
        }),
      });
    })();
    return () => { dead = true; view.current?.destroy(); view.current = null; };
  }, [lang]); // eslint-disable-line react-hooks/exhaustive-deps

  // Outside changes (reset to starter) replace the document.
  useEffect(() => {
    const v = view.current;
    if (v && value !== v.state.doc.toString()) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value || "" } });
  }, [value]);

  // Highlight the line an error came from.
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    if (lineMark.current) { lineMark.current.classList.remove("stadi-err"); lineMark.current = null; }
    if (errorLine) {
      const t = setTimeout(() => {
        const lines = el.querySelectorAll(".cm-line");
        const ln = lines[errorLine - 1];
        if (ln) { ln.classList.add("stadi-err"); lineMark.current = ln; }
      }, 30);
      return () => clearTimeout(t);
    }
  }, [errorLine, value]);

  return <div ref={host} aria-label={label || "Code editor"} className="rounded-2xl overflow-hidden" style={{ minHeight, background: "#0D1117" }} />;
}
