"use client";
/* StadiPlay Chess: learn every piece with Kibo, solve checkmates, beat the
   computer level by level, or play friends online. */
import { motion } from "framer-motion";
import BoardGamePage from "@/components/board/BoardGamePage";
import { chessAdapter } from "@/components/board/adapters";
import { CHESS_LESSONS, chessLesson } from "@/components/board/chess";
import { INK, PieceArt } from "@/components/board/pieces";

/** A small board where a knight hops around in its L shape. */
function Hero() {
  const hops = [[0, 2], [2, 3], [3, 1], [1, 0], [0, 2]];
  return (
    <div className="relative aspect-square rounded-2xl overflow-hidden" style={{ border: `3px solid ${INK}`, boxShadow: `0 5px 0 ${INK}` }}>
      <div className="grid grid-cols-4 grid-rows-4 w-full h-full">
        {Array.from({ length: 16 }, (_, i) => <span key={i} style={{ background: ((i >> 2) + (i & 3)) % 2 ? "#B9714B" : "#F2E6CF" }} />)}
      </div>
      <div className="absolute w-1/4 h-1/4 p-[2%]" style={{ left: "75%", top: "75%" }}><PieceArt code="bk" /></div>
      <div className="absolute w-1/4 h-1/4 p-[2%]" style={{ left: "0%", top: "75%" }}><PieceArt code="bp" /></div>
      <motion.div className="absolute w-1/4 h-1/4 p-[2%]" initial={false}
        animate={{ left: hops.map(([, c]) => `${c * 25}%`), top: hops.map(([r]) => `${r * 25}%`) }}
        transition={{ duration: 5, repeat: Infinity, ease: "easeInOut", times: [0, 0.25, 0.5, 0.75, 1] }}>
        <PieceArt code="wn" />
      </motion.div>
    </div>
  );
}

export default function ChessPage() {
  return <BoardGamePage adapter={chessAdapter} lessons={CHESS_LESSONS} makeLesson={chessLesson} hero={<Hero />} accent="#B9A2FF" />;
}
