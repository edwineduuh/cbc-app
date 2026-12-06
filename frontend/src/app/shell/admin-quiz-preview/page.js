"use client";

// Prebuilt shell for /admin/quizzes/:id/preview. next.config.mjs rewrites that address here, so
// Cloudflare serves this page from cache (2-10 ms) instead of rendering an
// [id] page on the worker for every visit (40-430 ms against the free
// plan's 10 ms limit: Error 1102). The page itself is app/admin/quizzes/[id]/preview/View.js; it reads
// the ID from the address with useRouteParams and loads in the browser.
import dynamic from "next/dynamic";
import PageLoading from "@/components/PageLoading";

const View = dynamic(() => import("@/app/admin/quizzes/[id]/preview/View"), { ssr: false, loading: () => <PageLoading /> });

export default function Page() {
  return <View />;
}
