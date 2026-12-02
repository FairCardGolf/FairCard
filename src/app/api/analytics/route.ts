import { NextResponse } from "next/server";
import { recordAnalyticsEvent } from "@/lib/analytics";

export async function POST(request: Request) {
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
      path = body.path;
    }
  } catch {
    // beacon may send empty body; default to page_view
  }

  if (eventType !== "page_view" && eventType !== "form_submit") {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  await recordAnalyticsEvent(
    eventType as "page_view" | "form_submit",
    path
  );

  return NextResponse.json({ ok: true });
}
