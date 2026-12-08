"use client";
/* The StadiPlay catalogue. "retired" games are switched off by default (the
   admin can switch them back on) and are never suggested. The StadiPlay catalogue. Each game loads only when it is played. Trivia is
   one of the games; it has its own pages (modes, categories, Daily Challenge),
   so its tile links there instead of loading a component. */
import dynamic from "next/dynamic";

const load = (fn) => dynamic(fn, { ssr: false, loading: () => <div className="h-96 rounded-3xl animate-pulse" style={{ background: "#14243A" }} /> });

export const GAMES = [
  { key: "trivia", name: "Trivia", emoji: "🧠", group: "Brain", tag: "Quick rounds, wild facts, a Daily Challenge.",
    how: ["Answer before the clock runs out.", "Faster right answers score more.", "Quick Play, Daily and Survival climb your Trivia level."],
    grad: ["#F59E0B", "#92400E"], href: "/trivia" },
  { key: "colour-clash", name: "Colour Clash", emoji: "🎨", group: "Speed", tag: "Tap the ink, not the word. Then the rule flips.",
    how: ["A colour word appears in a different ink.", "Follow the rule on top: INK or WORD.", "Wrong taps cost 2 seconds."],
    grad: ["#7C3AED", "#4C1D95"], C: load(() => import("./games/ColourClash")) },
  { key: "bubble-burst", retired: true, name: "Bubble Burst", emoji: "🫧", group: "Speed", tag: "Pop the right answer before it floats away.",
    how: ["Work out the sum.", "Pop the bubble with the answer.", "Let the right one escape and you lose a life."],
    grad: ["#0EA5E9", "#1E40AF"], C: load(() => import("./games/BubbleBurst")) },
  { key: "fuse", name: "Fuse", emoji: "💣", group: "Speed", tag: "True or false - before the bomb goes off.",
    how: ["Facts and sums flash up: true or false?", "Right answers add time.", "Wrong ones burn 3 seconds off the fuse."],
    grad: ["#F97316", "#9A3412"], C: load(() => import("./games/Fuse")) },
  { key: "rush-sums", name: "Rush Sums", emoji: "⚡", group: "Speed", tag: "60 seconds. How many can you smash?",
    how: ["Type the answer and hit GO.", "Each right answer adds a second.", "Streaks multiply your points."],
    grad: ["#EC4899", "#831843"], C: load(() => import("./games/RushSums")) },
  { key: "light-trail", name: "Light Trail", emoji: "✨", group: "Memory", tag: "Watch the trail. Repeat it. It grows.",
    how: ["Tiles light up in order.", "Tap them back in the same order.", "Every level adds a step. Two lives."],
    grad: ["#6366F1", "#1E1B4B"], C: load(() => import("./games/LightTrail")) },
  { key: "flip-frenzy", retired: true, name: "Flip Frenzy", emoji: "🃏", group: "Memory", tag: "Match the pairs. Boards get bigger.",
    how: ["Flip two cards at a time.", "Find all the pairs to clear the board.", "Clear a board for bonus time."],
    grad: ["#14B8A6", "#134E4A"], C: load(() => import("./games/FlipFrenzy")) },
  { key: "secret-word", name: "Secret Word", emoji: "🔤", group: "Words", tag: "Crack the hidden word in six tries.",
    how: ["Guess any 5-letter word.", "Green: right letter, right spot. Gold: in the word, wrong spot.", "Solve three in a row."],
    grad: ["#22C55E", "#14532D"], C: load(() => import("./games/SecretWord")) },
  { key: "word-ladder", name: "Word Ladder", emoji: "🪜", group: "Words", tag: "COLD to WARM, one letter at a time.",
    how: ["Change one letter per step.", "Every step must be a real word.", "Reach the target in par for a bonus."],
    grad: ["#06B6D4", "#164E63"], C: load(() => import("./games/WordLadder")) },
  { key: "grid-hunt", retired: true, name: "Grid Hunt", emoji: "🔍", group: "Words", tag: "Find the hidden words. Fast.",
    how: ["Drag across letters in a straight line.", "Find every word on the list.", "Quick finds build a combo."],
    grad: ["#3B82F6", "#1E3A8A"], C: load(() => import("./games/GridHunt")) },
  { key: "emoji-riddle", retired: true, name: "Emoji Riddle", emoji: "🤔", group: "Words", tag: "🦁👑 = ? Crack the emoji code.",
    how: ["Read the emojis.", "Pick the word, movie or job they spell.", "Faster answers score more."],
    grad: ["#D946EF", "#701A75"], C: load(() => import("./games/EmojiRiddle")) },
  { key: "riddles", name: "Riddles", emoji: "🦉", group: "Words", tag: "Classic riddles, vitendawili and brain teasers.",
    how: ["Read the riddle and pick the answer.", "Faster answers score more. A hint halves the points.", "Kitendawili? Tap Tega! to hear it."],
    grad: ["#B45309", "#451A03"], C: load(() => import("./games/Riddles")) },
  { key: "who-am-i", name: "Who Am I?", emoji: "🕵️", group: "Brain", tag: "Guess on the first clue for big points.",
    how: ["Clues drop one by one.", "The earlier you guess, the more you score.", "A wrong guess scores nothing that round."],
    grad: ["#8B5CF6", "#3B0764"], C: load(() => import("./games/WhoAmI")) },
  { key: "whats-next", name: "What's Next?", emoji: "🧩", group: "Brain", tag: "Crack the pattern before time runs out.",
    how: ["Numbers, letters or shapes follow a rule.", "Pick what comes next.", "Patterns get trickier as you go."],
    grad: ["#14B8A6", "#042F2E"], C: load(() => import("./games/WhatsNext")) },
  { key: "higher-lower", retired: true, name: "Higher or Lower", emoji: "📈", group: "Brain", tag: "Faster than a cheetah? Taller than Kili?",
    how: ["Is the next one higher or lower?", "Keep the chain alive for a multiplier.", "Three lives. Topics switch every 5."],
    grad: ["#10B981", "#064E3B"], C: load(() => import("./games/HigherLower")) },
  { key: "map-drop", name: "Map Drop", emoji: "🗺️", group: "Brain", tag: "Find the country on the map of Africa.",
    how: ["A country name pops up.", "Tap it on the map.", "Quick taps and streaks score big."],
    grad: ["#0EA5E9", "#0C4A6E"], C: load(() => import("./games/MapDrop")) },
  { key: "closest-wins", name: "Closest Wins", emoji: "🎯", group: "Brain", tag: "Guess the number. Closest scores most.",
    how: ["Slide to your best guess.", "The closer you are, the more you score.", "Dead-on earns a 1,000 bonus."],
    grad: ["#F43F5E", "#881337"], C: load(() => import("./games/ClosestWins")) },
];

export const GAME_BY_KEY = Object.fromEntries(GAMES.map((g) => [g.key, g]));
export const GROUPS = ["Speed", "Memory", "Words", "Brain"];
