import { NextResponse } from "next/server";
import { recordAnalyticsEvent } from "@/lib/analytics";
import { sendInfoRequestNotification } from "@/lib/email";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

type InfoRequestBody = {
  full_name?: string;
  email?: string;
  course_name?: string;
  league_size?: number | string;
  biggest_headache?: string;
  website?: string; // honeypot
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function badRequest(message: string, fieldErrors?: Record<string, string>) {
  return NextResponse.json(
    { ok: false, message, fieldErrors: fieldErrors ?? {} },
    { status: 400 }
  );
}

export async function POST(request: Request) {
  let body: InfoRequestBody;

  try {
    body = (await request.json()) as InfoRequestBody;
  } catch {
    return badRequest("Invalid request body.");
  }

  // Honeypot: bots fill this; humans never see it
  if (body.website && body.website.trim().length > 0) {
    return NextResponse.json({ ok: true });
  }

  const fullName = body.full_name?.trim() ?? "";
  const email = body.email?.trim() ?? "";
  const courseName = body.course_name?.trim() ?? "";
  const headache = body.biggest_headache?.trim() || null;
  const leagueSizeRaw = body.league_size;
  const leagueSize =
    typeof leagueSizeRaw === "number"
      ? leagueSizeRaw
      : Number.parseInt(String(leagueSizeRaw ?? ""), 10);

  const fieldErrors: Record<string, string> = {};

  if (!fullName) fieldErrors.full_name = "Full name is required.";
  if (!email) fieldErrors.email = "Email is required.";
  else if (!EMAIL_RE.test(email))
    fieldErrors.email = "Enter a valid email address.";
  if (!courseName) fieldErrors.course_name = "Course name is required.";
  if (!Number.isFinite(leagueSize) || leagueSize < 1) {
    fieldErrors.league_size = "Enter how many golfers are typically in your group.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return badRequest("Please fix the highlighted fields.", fieldErrors);
  }

  const payload = {
    full_name: fullName,
    email,
    course_name: courseName,
    league_size: leagueSize,
    biggest_headache: headache,
  };

  if (!isSupabaseConfigured()) {
    // Sample-data fallback until Supabase secrets are configured
    console.info("[info_requests mock]", payload);
    await sendInfoRequestNotification(payload);
    await recordAnalyticsEvent("form_submit", "/");
    return NextResponse.json({
      ok: true,
      mock: true,
      message:
        "Received (sample mode). Add Supabase keys to store submissions permanently.",
    });
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, message: "Unable to connect to the database." },
      { status: 503 }
    );
  }

  const { error } = await supabase.from("info_requests").insert(payload);

  if (error) {
    console.error("Supabase insert error:", error);
    return NextResponse.json(
      {
        ok: false,
        message: "We couldn't save your request. Please try again.",
      },
      { status: 500 }
    );
  }

  const emailResult = await sendInfoRequestNotification(payload);
  if (!emailResult.sent) {
    console.warn("Email notification skipped:", emailResult.reason);
  }

  await recordAnalyticsEvent("form_submit", "/");

  return NextResponse.json({ ok: true });
}
