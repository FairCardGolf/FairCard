import { NextResponse } from "next/server";

/**
 * Block cross-site state-changing requests for Route Handlers.
 * Only refuses when Sec-Fetch-Site is present and not same-origin/none.
 * Do not compare Origin to Host — proxies rewrite those.
 */
export function refuseCrossSiteMutation(request: Request): Response | null {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    return NextResponse.json(
      { ok: false, message: "Cross-site requests are not allowed." },
      { status: 403 }
    );
  }
  return null;
}
