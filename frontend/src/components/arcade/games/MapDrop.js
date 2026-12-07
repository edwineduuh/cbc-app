"use client";
import { useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { geoMercator, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import world from "world-atlas/countries-110m.json";
import { AFRICA, AFRICA_EASY } from "../data";
import { Hud, comboMult, gradeT, sample, useRoundTimer, PANEL, pace } from "../kit";

const ROUNDS = 12;
const PER = 12;
const W = 400, H = 440;

/* A country name flashes up - tap it on the map of Africa. */
export default function MapDrop({ grade, level, items, fx, onEnd }) {
  const t = gradeT(grade, level);
  const per = Math.round(PER * pace(level));
  const { shapes, path } = useMemo(() => {
    const all = feature(world, world.objects.countries).features.filter((f) => AFRICA[f.properties.name]);
    const fc = { type: "FeatureCollection", features: all };
    const proj = geoMercator().fitSize([W, H], fc);
    return { shapes: all, path: geoPath(proj) };
  }, []);
  const [targets] = useState(() => {
    const pool = t < 0.4 ? AFRICA_EASY : Object.keys(AFRICA);
    return sample(pool.filter((n) => shapes.some((s) => s.properties.name === n)), ROUNDS);
  });
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState(null);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const ended = useRef(false);
  const stats = useRef({ correct: 0 });
  const target = targets[i];

  const advance = (sc) => {
    if (i + 1 >= targets.length) {
      if (!ended.current) { ended.current = true; onEnd({ score: sc, level: targets.length, stats: stats.current }); }
      return;
    }
    setI(i + 1); setPicked(null);
  };
  const time = useRoundTimer(per, i, picked == null, () => { setPicked("__late"); setCombo(0); fx.wrong("Time!"); setTimeout(() => advance(score), 1500); });

  const tap = (name) => {
    if (picked != null) return;
    setPicked(name);
    let sc = score;
    if (name === target) {
      const nc = combo + 1;
      const pts = Math.round((150 + Math.round(time * 40)) * comboMult(nc));
      sc += pts; stats.current.correct++; setScore(sc); setCombo(nc); fx.right(pts, nc);
    } else { setCombo(0); fx.wrong(AFRICA[name]); }
    setTimeout(() => advance(sc), name === target ? 700 : 1600);
  };

  return (
    <div>
      <Hud score={score} combo={combo} time={time} total={per} label={`${i + 1}/${targets.length}`} />
      <motion.p key={i} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
        className="text-center text-3xl font-bold mb-3 rounded-2xl py-2" style={{ background: "#FFFFFF", color: "#1B1340", boxShadow: "0 6px 0 rgba(0,0,0,0.25)" }}>
        📍 {AFRICA[target]}
      </motion.p>
      <div className="rounded-3xl p-2" style={{ background: PANEL }}>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto max-h-[60vh] touch-manipulation" role="img" aria-label="Map of Africa">
          {shapes.map((s) => {
            const name = s.properties.name;
            const isTarget = picked != null && name === target;
            const isWrong = picked === name && name !== target;
            return (
              <path key={name} d={path(s)} onClick={() => tap(name)}
                fill={isTarget ? "#2BD47D" : isWrong ? "#FF5D73" : "#F4F1FF"}
                stroke="rgba(27,19,64,0.55)" strokeWidth={0.8}
                className="cursor-pointer transition-colors hover:fill-[#FFE07A]">
                <title>{picked != null ? AFRICA[name] : ""}</title>
              </path>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
