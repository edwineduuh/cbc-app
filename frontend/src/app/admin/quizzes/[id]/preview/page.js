"use client";

// The page itself lives in View.js and is built in the browser only. This
// route has an [id] in it, so it can't be prebuilt at deploy time, and
// rendering it on the Cloudflare worker took 40-430 ms of CPU per visit
// against the free plan's 10 ms limit (Error 1102). Its data comes from the
// API in the browser anyway, so nothing is lost by skipping the server render.
import dynamic from "next/dynamic";
import PageLoading from "@/components/PageLoading";

const View = dynamic(() => import("./View"), { ssr: false, loading: () => <PageLoading /> });

export default function Page(props) {
  return <View {...props} />;
}
