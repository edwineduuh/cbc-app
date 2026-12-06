/**
 * notify("Saved", "success" | "error" | "info")
 *
 * A short message at the bottom of the screen that doesn't block the page
 * (unlike alert(), which freezes the tab and looks broken on phones). Works
 * from anywhere - no provider to mount.
 */
const STYLE = {
  success: { bg: "#0F3B33", border: "#20B8A6", color: "#D9FBF3" },
  error: { bg: "#3B1418", border: "#F07178", color: "#FDE2E4" },
  info: { bg: "#14243A", border: "#2E6E78", color: "#F5F7FA" },
};

export function notify(message, type = "info", ms = 4000) {
  if (typeof document === "undefined" || !message) return;
  let host = document.getElementById("stadi-notify");
  if (!host) {
    host = document.createElement("div");
    host.id = "stadi-notify";
    host.setAttribute("role", "status");
    host.setAttribute("aria-live", "polite");
    Object.assign(host.style, {
      position: "fixed", left: "50%", bottom: "24px", transform: "translateX(-50%)",
      zIndex: "9999", display: "flex", flexDirection: "column", gap: "8px",
      alignItems: "center", width: "min(92vw, 420px)", pointerEvents: "none",
    });
    document.body.appendChild(host);
  }
  const s = STYLE[type] || STYLE.info;
  const el = document.createElement("div");
  el.textContent = message;
  Object.assign(el.style, {
    background: s.bg, color: s.color, border: `1px solid ${s.border}`,
    borderRadius: "14px", padding: "12px 16px", fontSize: "14px", lineHeight: "1.45",
    fontWeight: "500", boxShadow: "0 10px 30px rgba(0,0,0,0.35)", width: "100%",
    textAlign: "center", pointerEvents: "auto", cursor: "pointer",
    opacity: "0", transform: "translateY(8px)", transition: "opacity .2s, transform .2s",
  });
  const close = () => {
    el.style.opacity = "0";
    el.style.transform = "translateY(8px)";
    setTimeout(() => el.remove(), 200);
  };
  el.onclick = close;
  host.appendChild(el);
  requestAnimationFrame(() => {
    el.style.opacity = "1";
    el.style.transform = "translateY(0)";
  });
  setTimeout(close, ms);
}
