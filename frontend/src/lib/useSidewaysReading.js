"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Turns a phone sideways for passage questions.
 *
 * Browsers only allow this in full screen and just after a tap, so it runs on
 * the tap that opens the question (Next, Start) or on the first tap on the
 * passage. iPhones do not allow it at all: `canTurn` is false there and the
 * learner turns the phone by hand. Leaving full screen is respected - it is
 * never forced again in this quiz.
 */
export default function useSidewaysReading({ want, portraitPhone }) {
  const on = useRef(false);
  const [canTurn, setCanTurn] = useState(false);
  const [declined, setDeclined] = useState(false);
  const [turned, setTurned] = useState(false); // sideways because we turned it

  useEffect(() => {
    setCanTurn(!!(window.screen?.orientation?.lock && document.documentElement.requestFullscreen));
  }, []);

  const leave = useCallback(() => {
    if (!on.current) return;
    on.current = false;
    setTurned(false);
    try { window.screen.orientation.unlock(); } catch {}
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }, []);

  const turn = useCallback(async () => {
    if (on.current) return;
    on.current = true;
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: "hide" });
      await window.screen.orientation.lock("landscape");
      if (on.current) setTurned(true);
    } catch {
      leave();
    }
  }, [leave]);

  useEffect(() => {
    if (!want) leave();
    else if (canTurn && portraitPhone && !declined && navigator.userActivation?.isActive) turn();
  }, [want, canTurn, portraitPhone, declined, turn, leave]);

  useEffect(() => {
    const changed = () => {
      if (document.fullscreenElement || !on.current) return;
      on.current = false;
      setTurned(false);
      setDeclined(true);
      try { window.screen.orientation.unlock(); } catch {}
    };
    document.addEventListener("fullscreenchange", changed);
    return () => { document.removeEventListener("fullscreenchange", changed); leave(); };
  }, [leave]);

  // The learner's own choice: upright now, and not turned again by itself.
  const turnBack = useCallback(() => {
    setDeclined(true);
    leave();
  }, [leave]);

  return { canTurn, declined, turned, turn, turnBack };
}
