import { writeFileSync } from "node:fs";

// Every build gets an id. It is baked into the app and written to
// public/version.json, so an open tab can tell a new version is live
// (components/ui/VersionWatch.js) and offer a refresh.
// Set once in the main build process; workers it starts inherit the same id.
const BUILD_ID = (process.env.NEXT_PUBLIC_BUILD_ID ||= String(Date.now()));
try { writeFileSync(new URL("./public/version.json", import.meta.url), JSON.stringify({ v: BUILD_ID })); } catch { /* read-only build */ }

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: { NEXT_PUBLIC_BUILD_ID: BUILD_ID },
  // Lets a second dev server run beside the first (e.g. one against the
  // live API, one against a local Django). Unset = the normal ".next".
  distDir: process.env.NEXT_DIST_DIR || ".next",
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
        pathname: "/**",
      },
    ],
  },
  // Pages with an ID in the address are served from one prebuilt shell per
  // kind (app/shell/*), so Cloudflare answers them from cache instead of
  // rendering each visit on the worker (free plan: 10 ms CPU per request).
  // The browser keeps the real address; the page reads the ID from it with
  // useRouteParams (lib/routeParams.js). IDs are numbers, so /quizzes/create
  // and the like are never caught.
  // StadiPlay: the games hub moved out from under Trivia (Trivia is one of its games).
  async redirects() {
    return [
      { source: "/trivia/arcade", destination: "/play", permanent: true },
      { source: "/trivia/arcade/play", destination: "/play/game", permanent: true },
      { source: "/admin/trivia", destination: "/admin/play", permanent: true },
    ];
  },
  async rewrites() {
    const id = ":id(\\d+)";
    return [
      { source: `/quizzes/${id}`, destination: "/shell/quiz" },
      { source: `/quizzes/${id}/edit`, destination: "/shell/quiz-edit" },
      { source: `/attempts/${id}`, destination: "/shell/attempt" },
      { source: `/trivia/games/${id}`, destination: "/shell/trivia-game" },
      { source: `/facilitator/library/${id}`, destination: "/shell/library-item" },
      { source: `/admin/quizzes/${id}/edit`, destination: "/shell/admin-quiz-edit" },
      { source: `/admin/quizzes/${id}/preview`, destination: "/shell/admin-quiz-preview" },
      { source: `/admin/quizzes/${id}/results`, destination: "/shell/admin-quiz-results" },
      { source: `/admin/library/${id}/review`, destination: "/shell/admin-library-review" },
    ];
  },
  // Security headers (safe set — no CSP yet; CSP is added separately once tested
  // against Cloudinary, Google Fonts, the API and IntaSend so it can't break
  // the app or checkout).
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            // camera=(self): the "photograph your working" upload uses
            // capture="environment", so allow the camera for our own origin.
            // mic/geolocation are unused → fully disabled.
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(), geolocation=(), browsing-topics=()",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
