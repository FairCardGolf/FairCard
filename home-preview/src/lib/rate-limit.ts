import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

type Bucket = {
  count: number;
  resetAt: number;
};

const memoryBuckets = new Map<string, Bucket>();

function memoryCheck(
  key: string,
  limit: number,
  windowMs: number
): { ok: true } | { ok: false; retryAfterSec: number } {
  const now = Date.now();
  const existing = memoryBuckets.get(key);

  if (!existing || existing.resetAt <= now) {
    memoryBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true };
  }

  if (existing.count >= limit) {
    return {
      ok: false,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  memoryBuckets.set(key, existing);
  return { ok: true };
}

/**
 * Rate limit that prefers a shared Supabase bucket (works across serverless
 * instances). When Supabase is configured, store errors fail closed (deny)
 * instead of falling back to per-instance memory. Memory is only used when
 * the database is intentionally not configured (local/dev without Supabase).
 */
export async function checkRateLimit(
  key: string,
  limit = 8,
  windowMs = 60_000
): Promise<{ ok: true } | { ok: false; retryAfterSec: number }> {
  if (!isSupabaseConfigured()) {
    return memoryCheck(key, limit, windowMs);
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    // Configured but client unavailable — fail closed.
    return { ok: false, retryAfterSec: 60 };
  }

  const now = Date.now();
  const { data, error } = await supabase
    .from("rate_limit_buckets")
    .select("count, reset_at")
    .eq("bucket_key", key)
    .maybeSingle();

  if (error) {
    console.error("rate_limit lookup error:", error.message);
    return { ok: false, retryAfterSec: 60 };
  }

  const resetAt = data?.reset_at ? Date.parse(String(data.reset_at)) : 0;
  const count = Number(data?.count ?? 0);

  if (!data || !resetAt || resetAt <= now) {
    const nextReset = new Date(now + windowMs).toISOString();
    const { error: upsertError } = await supabase
      .from("rate_limit_buckets")
      .upsert(
        {
          bucket_key: key,
          count: 1,
          reset_at: nextReset,
        },
        { onConflict: "bucket_key" }
      );
    if (upsertError) {
      console.error("rate_limit upsert error:", upsertError.message);
      return { ok: false, retryAfterSec: 60 };
    }
    return { ok: true };
  }

  if (count >= limit) {
    return {
      ok: false,
      retryAfterSec: Math.max(1, Math.ceil((resetAt - now) / 1000)),
    };
  }

  const { error: updateError } = await supabase
    .from("rate_limit_buckets")
    .update({ count: count + 1 })
    .eq("bucket_key", key)
    .eq("reset_at", data.reset_at);

  if (updateError) {
    console.error("rate_limit update error:", updateError.message);
    return { ok: false, retryAfterSec: 60 };
  }

  return { ok: true };
}

export function clientIpKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return request.headers.get("x-real-ip") || "unknown";
}

/** Reject oversized JSON bodies before parsing (bytes). */
export function assertBodyWithinLimit(
  request: Request,
  maxBytes: number
): Response | null {
  const length = request.headers.get("content-length");
  if (!length) return null;
  const size = Number(length);
  if (Number.isFinite(size) && size > maxBytes) {
    return new Response(
      JSON.stringify({ ok: false, message: "Request too large." }),
      {
        status: 413,
        headers: { "Content-Type": "application/json" },
      }
    );
  }
  return null;
}
