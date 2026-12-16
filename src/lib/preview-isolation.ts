/**
 * Preview isolation: refuse production Supabase hosts when
 * FAIRCARD_PREVIEW_ISOLATION is enabled. Preview mutations must never
 * reach production data.
 */
const PRODUCTION_HOST_MARKERS = [
  "sbvhjfjrthnopnlagrkf",
  "supabase.co",
];

export function isPreviewIsolationEnabled(): boolean {
  const flag = process.env.FAIRCARD_PREVIEW_ISOLATION?.trim().toLowerCase();
  return flag === "1" || flag === "true" || flag === "yes";
}

export function isProductionSupabaseUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  return PRODUCTION_HOST_MARKERS.some((m) => lower.includes(m));
}

/**
 * Returns true when the app may open a Supabase admin client.
 * Preview isolation blocks production hosts even if secrets are bound.
 */
export function allowSupabaseAdminClient(url: string | null | undefined): boolean {
  if (!url?.trim()) return false;
  if (isPreviewIsolationEnabled() && isProductionSupabaseUrl(url)) {
    return false;
  }
  return true;
}

export function previewIsolationBlockMessage(): string {
  return (
    "Preview isolation is enabled. Production Supabase credentials are blocked. " +
    "Use the isolated preview database or local test data — never production."
  );
}
