"use client";
/* When a new version of StadiSpace goes live, a tab that was opened earlier
   keeps running the old code until it reloads. This checks for a new build
   when the tab comes back into view (and every 10 minutes) and offers a
   one-tap refresh. Progress is saved on the server, so nothing is lost. */
import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";

const MINE = process.env.NEXT_PUBLIC_BUILD_ID;

export default function VersionWatch() {
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    if (!MINE) return undefined;
    let away = 0;
    const check = () => fetch(`/version.json?t=${Date.now()}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d?.v || d.v === MINE) return;
        // Back after a long time away: just load the new version.
        if (away && Date.now() - away > 30 * 60 * 1000) window.location.reload();
        else setFresh(true);
      })
      .catch(() => {});
    const onVis = () => { if (document.hidden) away = Date.now(); else { check(); } };
    document.addEventListener("visibilitychange", onVis);
    const t = setInterval(check, 10 * 60 * 1000);
    check();
    return () => { document.removeEventListener("visibilitychange", onVis); clearInterval(t); };
  }, []);
  if (!fresh) return null;
  return (
    <button onClick={() => window.location.reload()}
      className="ss-updated fixed left-1/2 -translate-x-1/2 bottom-24 whitespace-nowrap z-[200] flex items-center gap-2 rounded-full px-5 py-3 text-sm font-bold shadow-lg"
      style={{ background: "#20B8A6", color: "#06201C" }}>
      <RefreshCw className="w-4 h-4" /> StadiSpace was updated. Tap to refresh
    </button>
  );
}
