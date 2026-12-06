import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import staticAssetsIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";

// Every page talks to the Django API from the browser, so pages never need
// revalidating: they are built once at deploy time.
//
// Serve those prebuilt pages straight from Workers static assets, and let
// cache interception answer them before the Next.js server even starts.
// Without this the worker re-rendered every page on every visit (6-60 ms
// of CPU), and the free plan's 10 ms CPU limit failed ~40% of requests
// with "Error 1102: Worker exceeded resource limits" (6 Dec 2026).
export default defineCloudflareConfig({
  incrementalCache: staticAssetsIncrementalCache,
  enableCacheInterception: true,
});
