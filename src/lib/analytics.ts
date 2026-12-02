import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

export type AnalyticsEventType = "page_view" | "form_submit";

export async function recordAnalyticsEvent(
  eventType: AnalyticsEventType,
  path?: string
) {
  if (!isSupabaseConfigured()) {
    if (process.env.NODE_ENV === "development") {
      console.info("[analytics mock]", eventType, path ?? "/");
    }
    return { recorded: false as const, reason: "not_configured" as const };
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return { recorded: false as const, reason: "not_configured" as const };
  }

  const { error } = await supabase.from("analytics_events").insert({
    event_type: eventType,
    path: path ?? null,
  });

  if (error) {
    console.error("Analytics insert error:", error);
    return { recorded: false as const, reason: "insert_failed" as const };
  }

  return { recorded: true as const };
}
