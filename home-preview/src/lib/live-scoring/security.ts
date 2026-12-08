import { headers } from "next/headers";

/**
 * Block cross-site state-changing requests.
 * Only refuses when Sec-Fetch-Site is present and not same-origin/none.
 * Do not compare Origin to Host — proxies rewrite those.
 */
export async function assertSameOriginMutation() {
  const h = await headers();
  const site = h.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    throw new Error("Cross-site requests are not allowed.");
  }
}
