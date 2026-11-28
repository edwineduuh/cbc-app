import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Default OpenNext setup for Cloudflare Workers. Every page talks to the
// Django API from the browser, so no incremental cache is needed.
export default defineCloudflareConfig({});
