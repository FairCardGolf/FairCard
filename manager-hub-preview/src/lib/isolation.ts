/**
 * Hard isolation: this preview must never talk to production Supabase.
 */
const PRODUCTION_MARKERS = ["sbvhjfjrthnopnlagrkf", "supabase.co"];

export function assertPreviewIsolation(): void {
  const supabaseUrl = process.env.SUPABASE_URL?.trim() ?? "";
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
  if (supabaseUrl || supabaseKey) {
    const lower = supabaseUrl.toLowerCase();
    const looksProd = PRODUCTION_MARKERS.some((m) => lower.includes(m));
    if (looksProd || supabaseKey) {
      throw new Error(
        "ISOLATION VIOLATION: Manager Hub preview refuses Supabase credentials. " +
          "This app uses only its own Postgres / PGlite sample database."
      );
    }
  }
}

export function isolationStatus() {
  return {
    supabaseUrlPresent: Boolean(process.env.SUPABASE_URL?.trim()),
    supabaseKeyPresent: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()),
    usesAppPostgres: true,
    productionBlocked: true,
    message:
      "Preview mutations write only to this app's isolated Postgres (or local PGlite). Production Supabase is not configured for this app.",
  };
}
