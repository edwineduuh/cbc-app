"use client";

import { useParams, usePathname } from "next/navigation";

/**
 * Route params for pages served through a rewrite.
 *
 * /quizzes/12, /attempts/40 ... are rewritten (next.config.mjs) to one
 * prebuilt shell page per kind, so Cloudflare serves them from cache instead
 * of rendering each visit on the worker. Behind a rewrite useParams() is
 * empty, but usePathname() still reads the address in the browser, so the
 * ID is taken from there.
 *
 *   const { id } = useRouteParams("/quizzes/:id");
 */
export function useRouteParams(pattern) {
  const params = useParams() || {};
  const pathname = usePathname() || "";
  if (Object.keys(params).length) return params;

  const want = pattern.split("/").filter(Boolean);
  const got = pathname.split("/").filter(Boolean);
  const out = {};
  want.forEach((seg, i) => {
    if (seg.startsWith(":") && got[i] != null) out[seg.slice(1)] = decodeURIComponent(got[i]);
  });
  return out;
}
