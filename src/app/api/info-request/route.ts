import { NextResponse } from "next/server";
import { recordAnalyticsEvent } from "@/lib/analytics";
import { isResendConfigured, sendInfoRequestEmails } from "@/lib/email";
import { checkRateLimit } from "@/lib/rate-limit";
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
const MAX_TEXT = 500;
const MAX_HEADACHE = 2000;

function badRequest(message: string, fieldErrors?: Record<string, string>) {
  return NextResponse.json(
    { ok: false, message, fieldErrors: fieldErrors ?? {} },
    { status: 400 }
  );
}

function clientKey(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return request.headers.get("x-real-ip") || "unknown";
}

export async function POST(request: Request) {
  const rate = checkRateLimit(`info-request:${clientKey(request)}`);
  if (!rate.ok) {
    return NextResponse.json(
      {
        ok: false,
        message: "Too many requests. Please wait a minute and try again.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSec) },
      }
    );
  }

  let body: InfoRequestBody;

  try {
    body = (await request.json()) as InfoRequestBody;
  } catch {
    return badRequest("Invalid request body.");
  }

  // Honeypot: bots fill this; humans never see it
  if (body.website && body.website.trim().length > 0) {
    // Pretend success to bots without sending email or saving
    return NextResponse.json({ ok: true });
  }

  const fullName = body.full_name?.trim() ?? "";
  const email = body.email?.trim().toLowerCase() ?? "";
  const courseName = body.course_name?.trim() ?? "";
  const headacheRaw = body.biggest_headache?.trim() || "";
  const headache = headacheRaw || null;
  const leagueSizeRaw = body.league_size;
  const leagueSize =
    typeof leagueSizeRaw === "number"
      ? leagueSizeRaw
      : Number.parseInt(String(leagueSizeRaw ?? ""), 10);

  const fieldErrors: Record<string, string> = {};

  if (!fullName) fieldErrors.full_name = "Full name is required.";
  else if (fullName.length > MAX_TEXT)
    fieldErrors.full_name = "Full name is too long.";

  if (!email) fieldErrors.email = "Email is required.";
  else if (!EMAIL_RE.test(email))
    fieldErrors.email = "Enter a valid email address.";
  else if (email.length > MAX_TEXT)
    fieldErrors.email = "Email is too long.";

  if (!courseName) fieldErrors.course_name = "Course name is required.";
  else if (courseName.length > MAX_TEXT)
    fieldErrors.course_name = "Course name is too long.";

  if (!Number.isFinite(leagueSize) || leagueSize < 1 || leagueSize > 100000) {
    fieldErrors.league_size =
      "Enter how many golfers are typically in your group.";
  }

  if (headacheRaw.length > MAX_HEADACHE) {
    fieldErrors.biggest_headache = "Please keep this under 2000 characters.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return badRequest("Please fix the highlighted fields.", fieldErrors);
  }

  if (!isResendConfigured()) {
    console.error("RESEND_API_KEY is not configured");
    return NextResponse.json(
      {
        ok: false,
        message:
          "Email notifications are not configured yet. Please try again later.",
      },
      { status: 503 }
    );
  }

  const payload = {
    full_name: fullName,
    email,
    course_name: courseName,
    league_size: leagueSize,
    biggest_headache: headache,
  };

  if (isSupabaseConfigured()) {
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
  } else if (process.env.NODE_ENV === "development") {
    console.info("[info_requests] Supabase not configured; skipping save");
  } else {
    console.error("Supabase is not configured in production");
    return NextResponse.json(
      {
        ok: false,
        message:
          "Form storage is not configured yet. Please try again later.",
      },
      { status: 503 }
    );
  }

  const emailResult = await sendInfoRequestEmails(payload);
  if (!emailResult.sent) {
    console.error("Email send failed:", emailResult.reason);
    return NextResponse.json(
      {
        ok: false,
        message:
          "We saved your details but couldn't send confirmation emails. Please try again in a moment, or email admin@faircardgolf.com.",
      },
      { status: 502 }
    );
  }

  await recordAnalyticsEvent("form_submit", "/");

  return NextResponse.json({ ok: true });
}
