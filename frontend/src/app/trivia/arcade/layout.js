import { Fredoka } from "next/font/google";

// The Arcade has its own chunky, rounded game face - only loaded here.
const fredoka = Fredoka({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-arcade", display: "swap" });

export default function ArcadeLayout({ children }) {
  return <div className={`${fredoka.variable} arcade`} style={{ fontFamily: "var(--font-arcade), system-ui, sans-serif" }}>{children}</div>;
}
