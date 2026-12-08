/* StadiSpace's own chess and draughts pieces: flat shapes with a thick ink
   outline, drawn as SVG so they look the same on every phone and laptop
   (font chess symbols turn into emoji on some Android phones). */

export const INK = "#1B1530";
const FILL = { w: "#FFF8EC", b: "#3A3150" };
const LINE = { w: INK, b: "#0E0B18" };
const SHINE = { w: "#E9DCC4", b: "#5A4E75" };

const BASE = <rect x="22" y="77" width="56" height="12" rx="5" />;
const SHAPES = (dot, detail) => ({
  p: (
    <>
      {BASE}
      <path d="M34 78 C36 62 42 54 44 48 L56 48 C58 54 64 62 66 78 Z" />
      <rect x="38" y="42" width="24" height="8" rx="4" />
      <circle cx="50" cy="29" r="13" />
    </>
  ),
  r: (
    <>
      {BASE}
      <path d="M32 78 L35 44 L65 44 L68 78 Z" />
      <path d="M27 45 L27 22 L37 22 L37 30 L45 30 L45 22 L55 22 L55 30 L63 30 L63 22 L73 22 L73 45 Z" />
    </>
  ),
  n: (
    <>
      {BASE}
      <path d="M36 78 C38 68 43 62 46 57 C40 60 32 62 28 58 C23 55 23 50 27 46 L43 30 L45 15 L54 24 C67 26 75 38 75 54 C75 64 71 72 72 78 Z" />
      <circle cx="46" cy="36" r="3.4" fill={dot} stroke="none" />
      <path d="M59 30 C66 38 68 50 66 62" stroke={detail} strokeWidth="4" fill="none" />
    </>
  ),
  b: (
    <>
      {BASE}
      <path d="M34 78 C36 66 40 61 42 57 L58 57 C60 61 64 66 66 78 Z" />
      <path d="M50 16 C64 26 67 42 58 56 L42 56 C33 42 36 26 50 16 Z" />
      <path d="M55 28 L46 40" stroke={detail} strokeWidth="4" fill="none" />
      <circle cx="50" cy="12" r="5" />
    </>
  ),
  q: (
    <>
      {BASE}
      <path d="M33 78 C36 63 40 56 40 49 L60 49 C60 56 64 63 67 78 Z" />
      <path d="M30 50 L23 24 L38 36 L50 18 L62 36 L77 24 L70 50 Z" />
      <circle cx="23" cy="21" r="5" /><circle cx="50" cy="14" r="5" /><circle cx="77" cy="21" r="5" />
    </>
  ),
  k: (
    <>
      {BASE}
      <path d="M33 78 C36 63 40 56 40 49 L60 49 C60 56 64 63 67 78 Z" />
      <path d="M31 50 C31 37 40 31 50 31 C60 31 69 37 69 50 Z" />
      <path d="M50 7 L50 29 M41 15 L59 15" strokeWidth="7" fill="none" />
    </>
  ),
});

/** A chess piece. code = colour + type, e.g. "wq". */
export function PieceArt({ code }) {
  const c = code[0], t = code[1];
  return (
    <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden
      style={{ filter: "drop-shadow(0 3px 0 rgba(0,0,0,0.28))", overflow: "visible" }}>
      <g fill={FILL[c]} stroke={LINE[c]} strokeWidth="5" strokeLinejoin="round" strokeLinecap="round">
        {SHAPES(LINE[c], SHINE[c])[t]}
      </g>
    </svg>
  );
}

/** A draughts piece: "w"/"b" men, "W"/"B" kings. */
export function DiscArt({ code }) {
  const w = code.toLowerCase() === "w", king = code === "W" || code === "B";
  const fill = w ? "#F6EEDF" : "#2E2433", edge = w ? "#B9A887" : "#0D090F", ink = w ? INK : "#0D090F";
  return (
    <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden style={{ overflow: "visible" }}>
      <ellipse cx="50" cy="58" rx="40" ry="36" fill={edge} stroke={ink} strokeWidth="5" />
      <ellipse cx="50" cy="50" rx="40" ry="36" fill={fill} stroke={ink} strokeWidth="5" />
      <ellipse cx="50" cy="50" rx="27" ry="24" fill="none" stroke={w ? "#D9CBB0" : "#4A3D4F"} strokeWidth="4" />
      {king && (
        <path d="M32 60 L28 36 L40 46 L50 30 L60 46 L72 36 L68 60 Z" fill="#E8B54A" stroke={ink} strokeWidth="4.5" strokeLinejoin="round" />
      )}
    </svg>
  );
}
