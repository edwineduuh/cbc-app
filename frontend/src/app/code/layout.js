import { JetBrains_Mono, Space_Grotesk } from "next/font/google";

// StadiSpace Code has its own face: a crisp grotesk for headings and a real
// coding font for code - only loaded under /code.
const grotesk = Space_Grotesk({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-head", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], weight: ["400", "600"], variable: "--font-code", display: "swap" });

export const metadata = {
  title: "StadiSpace Code: Learn Coding Step by Step",
  description: "Short coding lessons for Kenyan learners: puzzles and mazes, Python and web pages, with projects to build.",
  alternates: { canonical: "https://stadispace.co.ke/code" },
};

export default function CodeLayout({ children }) {
  return (
    <div className={`${grotesk.variable} ${mono.variable} min-h-screen text-[#E6EDF7]`}
      style={{ fontFamily: "var(--font-head), system-ui, sans-serif", background: "#0A0F1E" }}>
      {children}
    </div>
  );
}
