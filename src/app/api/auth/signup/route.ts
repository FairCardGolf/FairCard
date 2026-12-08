import { NextResponse } from "next/server";
import { hashPassword, isValidUsername, normalizeUsername } from "@/lib/auth";
import {
  buildVerificationUrl,
  createEmailVerificationToken,
  sendManagerVerificationEmail,
  storeManagerVerificationToken,
} from "@/lib/auth/email-verification";
import { assertBodyWithinLimit, checkRateLimit, clientIpKey } from "@/lib/rate-limit";
import { isSessionSecretConfigured } from "@/lib/session";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  const tooLarge = assertBodyWithinLimit(request, 8_192);
  if (tooLarge) return tooLarge;

  const ip = clientIpKey(request);

  // Layered rate limits for self-serve course manager registration.
  const ipHourly = await checkRateLimit(`auth-signup:ip:${ip}`, 3, 60 * 60_000);
  if (!ipHourly.ok) {
    return NextResponse.json(
      {
        ok: false,
        message:
          "Too many account creation attempts from this network. Please try again later.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(ipHourly.retryAfterSec) },
      }
    );
  }

  const ipDaily = await checkRateLimit(
    `auth-signup:ip-day:${ip}`,
    8,
    24 * 60 * 60_000
  );
  if (!ipDaily.ok) {
    return NextResponse.json(
      {
        ok: false,
        message:
          "Daily account creation limit reached for this network. Please try again tomorrow.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(ipDaily.retryAfterSec) },
      }
    );
  }

  if (!isSessionSecretConfigured()) {
    return NextResponse.json(
      { ok: false, message: "Login sessions are not configured yet." },
      { status: 503 }
    );
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { ok: false, message: "Account storage is not configured yet." },
      { status: 503 }
    );
  }

  let body: {
    username?: string;
    password?: string;
    email?: string;
    course_name?: string;
    website?: string; // honeypot
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, message: "Invalid request body." },
      { status: 400 }
    );
  }

  // Honeypot: bots that fill hidden fields are rejected quietly.
  if (String(body.website ?? "").trim()) {
    return NextResponse.json({
      ok: true,
      needsVerification: true,
      message:
        "Account created. Check your email to verify and activate Manager Hub access.",
    });
  }

  const username = normalizeUsername(body.username ?? "");
  const password = body.password ?? "";
  const email = (body.email ?? "").trim().toLowerCase();
  const courseName = (body.course_name ?? "").trim();

  const fieldErrors: Record<string, string> = {};
  if (!username) fieldErrors.username = "Username is required.";
  else if (!isValidUsername(username)) {
    fieldErrors.username =
      "Use 3–32 characters: letters, numbers, and underscores only.";
  }
  if (!password) fieldErrors.password = "Password is required.";
  else if (password.length < 8)
    fieldErrors.password = "Password must be at least 8 characters.";
  if (!email) fieldErrors.email = "Email is required.";
  else if (!EMAIL_RE.test(email))
    fieldErrors.email = "Enter a valid email address.";
  if (!courseName) fieldErrors.course_name = "Course name is required.";
  else if (courseName.length > 200)
    fieldErrors.course_name = "Course name is too long.";

  if (Object.keys(fieldErrors).length > 0) {
    return NextResponse.json(
      { ok: false, message: "Please fix the highlighted fields.", fieldErrors },
      { status: 400 }
    );
  }

  const emailHourly = await checkRateLimit(
    `auth-signup:email:${email}`,
    3,
    60 * 60_000
  );
  if (!emailHourly.ok) {
    return NextResponse.json(
      {
        ok: false,
        message:
          "Too many account creation attempts for this email. Please try again later.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(emailHourly.retryAfterSec) },
      }
    );
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, message: "Unable to connect to the database." },
      { status: 503 }
    );
  }

  const passwordHash = await hashPassword(password);

  // Always create a dedicated clubhouse for this manager.
  // Never attach to an existing clubhouse by matching course name.
  let clubhouseId: string | null = null;
  const { data: createdClubhouse, error: clubhouseError } = await supabase
    .from("clubhouses")
    .insert({
      name: courseName,
      name_normalized: courseName.trim().toLowerCase(),
    })
    .select("id")
    .maybeSingle();

  if (!clubhouseError && createdClubhouse?.id) {
    clubhouseId = String(createdClubhouse.id);
  } else if (clubhouseError) {
    console.error("Manager signup clubhouse create:", clubhouseError);
  }

  const issued = createEmailVerificationToken();

  const insertPayload: Record<string, unknown> = {
    username,
    email,
    course_name: courseName,
    password_hash: passwordHash,
    email_verified_at: null,
    email_verification_token_hash: issued.tokenHash,
    email_verification_expires_at: issued.expiresAt,
  };
  if (clubhouseId) insertPayload.clubhouse_id = clubhouseId;

  const { data, error } = await supabase
    .from("managers")
    .insert(insertPayload)
    .select("id, username, email, course_name")
    .single();

  if (error) {
    // Roll back orphaned clubhouse if manager insert failed
    if (clubhouseId) {
      await supabase.from("clubhouses").delete().eq("id", clubhouseId);
    }
    if (error.code === "23505") {
      const message = error.message.toLowerCase().includes("email")
        ? "That email is already registered."
        : "That username is already taken.";
      return NextResponse.json({ ok: false, message }, { status: 409 });
    }
    console.error("Manager signup error:", error);
    return NextResponse.json(
      { ok: false, message: "Could not create your account. Please try again." },
      { status: 500 }
    );
  }

  if (clubhouseId) {
    const { error: authLinkError } = await supabase
      .from("clubhouse_managers")
      .insert({
        clubhouse_id: clubhouseId,
        manager_id: data.id,
        role: "owner",
      });
    if (authLinkError && authLinkError.code !== "23505") {
      console.error("Manager signup clubhouse_managers:", authLinkError);
    }
  }

  // Do not issue a Manager Hub session until email is verified.
  try {
    await storeManagerVerificationToken({
      managerId: data.id,
      tokenHash: issued.tokenHash,
      expiresAt: issued.expiresAt,
    });
  } catch {
    // Token already stored on insert; continue.
  }

  const verifyUrl = buildVerificationUrl(request, issued.token);
  const emailResult = await sendManagerVerificationEmail({
    email: data.email,
    username: data.username,
    courseName: data.course_name,
    verifyUrl,
  });

  if (!emailResult.sent) {
    console.warn(
      "Manager signup verification email not sent:",
      emailResult.reason
    );
  }

  return NextResponse.json({
    ok: true,
    needsVerification: true,
    message:
      "Account created. Check your email to verify and activate Manager Hub access.",
    manager: {
      username: data.username,
      email: data.email,
      course_name: data.course_name,
    },
  });
}
