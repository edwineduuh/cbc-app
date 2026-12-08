"use client";
/* Builds the preview page for a web lesson and runs its checks INSIDE the
   sandboxed frame (no same-origin access), reporting back by postMessage. */
const CHECKER = `
<script>
(function(){
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const vis = (el) => el && (el.textContent || "").trim();
  window.addEventListener("message", async (e) => {
    if (!e.data || e.data.type !== "stadi-check") return;
    const res = [];
    for (const c of e.data.checks) {
      try {
        const el = c.selector ? document.querySelector(c.selector) : null;
        if (c.type === "fill") { if (el) { el.value = c.value; el.dispatchEvent(new Event("input", { bubbles: true })); } continue; }
        if (c.type === "click") { if (el) { el.click(); await wait(60); } continue; }
        let ok = false;
        if (c.type === "exists") ok = !!el;
        else if (c.type === "text") ok = !!el && (c.contains ? vis(el).includes(c.contains) : !!vis(el));
        else if (c.type === "count") { const n = document.querySelectorAll(c.selector).length; ok = n >= (c.min ?? (c.max != null ? 0 : 1)) && (c.max == null || n <= c.max); }
        else if (c.type === "value") ok = !!el && el.value === (c.equals ?? "");
        else if (c.type === "class") ok = !!el && el.classList.contains(c.name);
        else if (c.type === "attr") ok = !!el && !!el.getAttribute(c.attr);
        else if (c.type === "style") ok = !!el && getComputedStyle(el)[c.prop.replace(/-([a-z])/g, (_, l) => l.toUpperCase())] !== c.not;
        res.push({ ok, msg: c.msg });
      } catch (err) { res.push({ ok: false, msg: c.msg || String(err) }); }
    }
    parent.postMessage({ type: "stadi-check-result", id: e.data.id, res }, "*");
  });
  window.addEventListener("error", (e) => parent.postMessage({ type: "stadi-error", msg: e.message }, "*"));
})();
<\/script>`;

export function buildPage({ html = "", css = "", js = "" }) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>${css}</style></head><body>${html}${CHECKER}<script>try{${js.replace(/<\/script>/gi, "<\\/script>")}}catch(e){parent.postMessage({type:"stadi-error",msg:String(e)},"*")}<\/script></body></html>`;
}

let n = 0;
export function runChecks(frame, checks) {
  return new Promise((resolve) => {
    const id = ++n;
    const onMsg = (e) => {
      if (e.data?.type === "stadi-check-result" && e.data.id === id) { window.removeEventListener("message", onMsg); clearTimeout(t); resolve(e.data.res); }
    };
    const t = setTimeout(() => { window.removeEventListener("message", onMsg); resolve(checks.filter((c) => c.msg).map((c) => ({ ok: false, msg: c.msg }))); }, 4000);
    window.addEventListener("message", onMsg);
    frame.contentWindow?.postMessage({ type: "stadi-check", id, checks }, "*");
  });
}
