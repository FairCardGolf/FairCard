import { NextResponse } from "next/server";
import { recordAnalyticsEvent } from "@/lib/analytics";
import {
  assertBodyWithinLimit,
  checkRateLimit,
  clientIpKey,
} from "@/lib/rate-limit";

export async function POST(request: Request) {
  const tooLarge = assertBodyWithinLimit(request, 4_096);
  if (tooLarge) return tooLarge;

  const rate = await checkRateLimit(
    `analytics:${clientIpKey(request)}`,
    30,
    60_000
  );
  if (!rate.ok) {
    return NextResponse.json(
      { ok: false },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSec) },
      }
    );
  }

  let eventType = "page_view";
  let path = "/";

  try {
    const body = (await request.json()) as {
      event_type?: string;
      path?: string;
    };
    if (body.event_type === "page_view" || body.event_type === "form_submit") {
      eventType = body.event_type;
    }
    if (typeof body.path === "string" && body.path.length < 200) {
      // Only allow relative app paths — never absolute URLs.
      path = body.path.startsWith("/") ? body.path : `/${body.path}`;
    }
  } catch {
    // beacon may send empty body; default to page_view
  }

  if (eventType !== "page_view" && eventType !== "form_submit") {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  await recordAnalyticsEvent(eventType as "page_view" | "form_submit", path);

  return NextResponse.json({ ok: true });
}
