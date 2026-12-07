"use client";
import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Hud, gradeT, rand, sfx, PANEL } from "../kit";

const TONES = [392, 440, 494, 523, 587, 659, 698, 784, 880, 988, 1047, 1175, 1319, 1397, 1568, 1760];
const HUES = ["#4D8DDA", "#B48EF5", "#20B8A6", "#FF9F5A", "#F07178", "#FFE07A", "#3CCB8B", "#5AC8FA", "#FF6FB5"];

function beep(i) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || localStorage.getItem("ss_trivia_sound") === "off") return;
    window.__lt = window.__lt || new AC();
    const c = window.__lt, o = c.createOscillator(), g = c.createGain();
    o.type = "sine"; o.frequency.value = TONES[i % TONES.length];
    g.gain.setValueAtTime(0.08, c.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.28);
    o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime + 0.3);
  } catch {}
}

/* Tiles light up in a trail. Repeat it. Every level adds one more step, the
   playback gets quicker and, later, the board gets bigger. */
export default function LightTrail({ grade, level: stage, fx, onEnd }) {
  const t = gradeT(grade, stage);
  const [level, setLevel] = useState(1);
  const size = level >= 9 || t > 0.8 ? 4 : 3;
  const [seq, setSeq] = useState(() => Array.from({ length: 2 + Math.round(t) }, () => rand(0, 8)));
  const [phase, setPhase] = useState("watch");       // watch | input
  const [lit, setLit] = useState(-1);
  const [pos, setPos] = useState(0);
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(2);
  const ended = useRef(false);

  // Play the trail back.
  useEffect(() => {
    if (phase !== "watch") return;
    const gap = Math.max(260, 650 - level * 28);
    let i = 0;
    const timers = [];
    timers.push(setTimeout(function step() {
      if (i >= seq.length) { setLit(-1); setPhase("input"); setPos(0); return; }
      setLit(seq[i]); beep(seq[i]);
      timers.push(setTimeout(() => setLit(-1), gap * 0.6));
      i++;
      timers.push(setTimeout(step, gap));
    }, 650));
    return () => timers.forEach(clearTimeout);
  }, [phase, seq, level]);

  const tap = (k) => {
    if (phase !== "input" || ended.current) return;
    beep(k); setLit(k); setTimeout(() => setLit(-1), 150);
    if (k === seq[pos]) {
      if (pos + 1 === seq.length) {
        const pts = 100 * level + Math.round(seq.length * 20);
        setScore((s) => s + pts);
        fx.right(pts, level);
        if (level % 5 === 0) { sfx.level(); fx.shout(`LEVEL ${level + 1}!`, "#B48EF5"); }
        const next = level + 1;
        const cells = (next >= 9 || t > 0.8 ? 4 : 3) ** 2;
        setLevel(next);
        setSeq((s) => [...s.map((x) => x % cells), rand(0, cells - 1)]);
        setPhase("watch");
      } else setPos(pos + 1);
    } else {
      const nl = lives - 1;
      fx.wrong(nl > 0 ? "One life left!" : "Trail broken");
      setLives(nl);
      if (nl <= 0) {
        ended.current = true;
        setTimeout(() => onEnd({ score, level, stats: { longest: seq.length - 1 } }), 700);
      } else setPhase("watch");                       // replay the same trail
    }
  };

  return (
    <div>
      <Hud score={score} lives={lives} maxLives={2} label={`Level ${level}`} />
      <p className="text-center font-bold tracking-widest text-sm mb-3" style={{ color: phase === "watch" ? "#FFE07A" : "#3CCB8B" }}>
        {phase === "watch" ? "WATCH…" : `YOUR TURN · ${pos}/${seq.length}`}
      </p>
      <div className="grid gap-2.5 mx-auto" style={{ gridTemplateColumns: `repeat(${size}, 1fr)`, maxWidth: 380 }}>
        {Array.from({ length: size * size }, (_, k) => (
          <motion.button key={k} onClick={() => tap(k)} whileTap={{ scale: 0.9 }}
            animate={{ scale: lit === k ? 1.06 : 1 }}
            className="aspect-square rounded-2xl"
            style={{
              background: lit === k ? HUES[k % HUES.length] : PANEL,
              boxShadow: lit === k ? `0 0 30px ${HUES[k % HUES.length]}` : "0 4px 0 rgba(0,0,0,0.35)",
              border: `2px solid ${HUES[k % HUES.length]}44`, transition: "background 0.08s",
            }} />
        ))}
      </div>
    </div>
  );
}
