"use client";
/* One page for any StadiPlay board game: the menu, lessons, games against the
   computer and online games with friends. Opening /play/<game>?join=CODE joins
   a friend's game straight away. */
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Kibo } from "./Coach";
import { INK } from "./pieces";
import { LessonPlayer, OnlineGame, OnlineSection, VsComputer } from "./play";
import { BackLink, Menu, boardApi, matchApi } from "./ui";
import { triviaApi } from "@/components/trivia/shared";
import { showPaywall } from "@/components/ui/Paywall";

const waitText = (s) => (s >= 3600 ? `${Math.ceil(s / 3600)} hours` : `${Math.max(1, Math.ceil(s / 60))} minutes`);

export default function BoardGamePage({ adapter, lessons, makeLesson, hero, accent, rules, extra }) {
  const game = adapter.key;
  const [stats, setStats] = useState(null);
  const [view, setView] = useState({ v: "menu" });
  const [notice, setNotice] = useState("");

  useEffect(() => {
    boardApi(game).then(setStats).catch(() => setStats(null));
    const code = new URLSearchParams(window.location.search).get("join");
    if (code) {
      window.history.replaceState(null, "", `/play/${game}`);
      matchApi(code.toUpperCase(), "join/", {})
        .then((m) => setView({ v: "online", code: m.code }))
        .catch((e) => setNotice(e.message || "Couldn't join that game."));
    }
  }, [game]);

  const save = async (p) => { const r = await p; setStats((o) => ({ ...o, ...r })); return r; };
  const hearts = stats?.hearts;
  const outOfHearts = (h) => showPaywall(`You're out of hearts. One comes back in ${waitText(h.next_in)}, or get unlimited hearts now.`);
  const openLesson = (i) => {
    if (hearts && !hearts.unlimited && hearts.hearts <= 0) { outOfHearts(hearts); return; }
    setView({ v: "lesson", i });
  };
  const openLevel = (lv) => {
    if (stats && !stats.premium && lv > (stats.free_levels || 2)) { showPaywall("The harder computer levels are part of the full package."); return; }
    setView({ v: "game", level: lv, k: Date.now() });
  };
  const mistake = () => triviaApi("board/hearts/", { method: "POST" }).then((h) => {
    setStats((o) => ({ ...o, hearts: h }));
    if (!h.unlimited && h.hearts <= 0) { setView({ v: "menu" }); outOfHearts(h); }
  }).catch(() => {});
  const menu = () => { setView({ v: "menu" }); boardApi(game).then(setStats).catch(() => {}); };
  const lesson = useMemo(() => (view.v === "lesson" ? makeLesson(lessons[view.i], rules) : null), [view, lessons, makeLesson, rules]);

  return (
    <div className="min-h-screen text-white" style={{ background: adapter.bg }}>
      <div className="max-w-3xl mx-auto px-4 py-5 pb-24">
        <div className="flex items-center gap-3 mb-5"><BackLink /><span className="font-black opacity-70">StadiPlay</span></div>
        <AnimatePresence>
          {notice && (
            <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mb-5 rounded-2xl p-3 flex items-center gap-3"
              style={{ background: "#FFF8EC", color: INK, border: `3px solid ${INK}` }}>
              <Kibo mood="oops" size={44} /><p className="font-bold flex-1">{notice}</p>
              <button onClick={() => setNotice("")} className="font-black px-2">OK</button>
            </motion.div>
          )}
        </AnimatePresence>
        <Menu name={adapter.title} hero={hero} accent={accent} stats={stats} lessons={lessons} extra={extra}
          onLesson={openLesson}
          onLevel={openLevel}
          online={<OnlineSection key={view.v} game={game} rules={rules} onOpen={(code) => setView({ v: "online", code })} />} />
      </div>

      {view.v === "lesson" && lesson && (() => {
        const i = view.i, isLast = i === lessons.length - 1;
        return (
          <LessonPlayer key={`${i}-${rules || ""}`} adapter={adapter} L={lesson} title={lessons[i].title} index={i} total={lessons.length} isLast={isLast}
            onBack={menu} onNext={() => (isLast ? openLevel(1) : openLesson(i + 1))} onMistake={mistake}
            onDone={() => save(boardApi(game, "tutorial/", { step: lessons[i].key }))} />
        );
      })()}
      {view.v === "game" && (
        <VsComputer key={view.k} adapter={adapter} level={view.level} rules={rules} onBack={menu}
          onResult={(level, result) => save(boardApi(game, "result/", { level, result }))}
          onNextLevel={(lv) => setView({ v: "game", level: lv, k: Date.now() })} />
      )}
      {view.v === "online" && <OnlineGame key={view.code} adapter={adapter} code={view.code} onBack={menu} onOpen={(code) => setView({ v: "online", code })} />}
    </div>
  );
}
