/* Small synthesised game sounds (no audio files to download): a wooden tock
   for moves, a heavier knock for captures, chimes for wins. Players can mute;
   the choice is remembered on the device. */
import { useSyncExternalStore } from "react";

const KEY = "board-sound";
let ctx = null;
const listeners = new Set();

const isMuted = () => typeof window !== "undefined" && localStorage.getItem(KEY) === "off";
export function useMuted() {
  return useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn); }, isMuted, () => false);
}
export function toggleMute() {
  localStorage.setItem(KEY, isMuted() ? "on" : "off");
  listeners.forEach((fn) => fn());
}

function tone(freq, dur, { type = "sine", gain = 0.18, at = 0, to } = {}) {
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t); o.stop(t + dur + 0.02);
}

function knock(freq, dur, gain, at = 0) {
  const t = ctx.currentTime + at;
  const n = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 4);
  const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  src.buffer = buf; f.type = "bandpass"; f.frequency.value = freq; f.Q.value = 1.4; g.gain.value = gain;
  src.connect(f).connect(g).connect(ctx.destination);
  src.start(t);
}

const SOUNDS = {
  select: () => knock(2600, 0.03, 0.25),
  move: () => { knock(1500, 0.07, 0.9); tone(190, 0.08, { gain: 0.12 }); },
  capture: () => { knock(900, 0.12, 1.2); tone(140, 0.18, { gain: 0.2, to: 60 }); },
  check: () => { tone(660, 0.1, { type: "square", gain: 0.06 }); tone(880, 0.14, { type: "square", gain: 0.06, at: 0.1 }); },
  wrong: () => tone(170, 0.16, { type: "sawtooth", gain: 0.06, to: 120 }),
  star: () => tone(880, 0.16, { type: "triangle", gain: 0.14, to: 1320 }),
  win: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, { type: "triangle", gain: 0.16, at: i * 0.1 })),
  lose: () => [392, 330, 262].forEach((f, i) => tone(f, 0.26, { type: "triangle", gain: 0.12, at: i * 0.14 })),
  pop: () => tone(520, 0.08, { gain: 0.12, to: 900 }),
};

export function sfx(kind) {
  if (isMuted() || typeof window === "undefined") return;
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume();
    SOUNDS[kind]?.();
  } catch { /* no audio on this device */ }
}
