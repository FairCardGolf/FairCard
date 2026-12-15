import { NextResponse } from "next/server";
import { hashPassword } from "@/lib/auth";
import {
  buildVerificationUrl,
  createEmailVerificationToken,
  sendManagerVerificationEmail,
  storeManagerVerificationToken,
} from "@/lib/auth/email-verification";
import {
  allocateLegacyUsername,
  isValidManagerEmail,
  isValidPersonName,
  normalizeManagerEmail,
  normalizePersonName,
} from "@/lib/auth/manager-identity";
import { assertBodyWithinLimit, checkRateLimit, clientIpKey } from "@/lib/rate-limit";
import { refuseCrossSiteMutation } from "@/lib/security/same-origin";
import { isSessionSecretConfigured } from "@/lib/session";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

export async function POST(request: Request) {
  const crossSite = refuseCrossSiteMutation(request);
  if (crossSite) return crossSite;

  const tooLarge = assertBodyWithinLimit(request, 8_192);
  if (tooLarge) return tooLarge;

  const ip = clientIpKey(request);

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
    first_name?: string;
    last_name?: string;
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

  if (String(body.website ?? "").trim()) {
    return NextResponse.json({
      ok: true,
      needsVerification: true,
      message:
        "Account created. Check your email to verify and activate Manager Hub access.",
    });
  }

  const firstName = normalizePersonName(body.first_name ?? "");
  const lastName = normalizePersonName(body.last_name ?? "");
  const password = body.password ?? "";
  const email = normalizeManagerEmail(body.email ?? "");
  const courseName = (body.course_name ?? "").trim();

  const fieldErrors: Record<string, string> = {};
  if (!firstName) fieldErrors.first_name = "First name is required.";
  else if (!isValidPersonName(firstName)) {
    fieldErrors.first_name = "Enter a valid first name.";
  }
  if (!lastName) fieldErrors.last_name = "Last name is required.";
  else if (!isValidPersonName(lastName)) {
    fieldErrors.last_name = "Enter a valid last name.";
  }
  if (!password) fieldErrors.password = "Password is required.";
  else if (password.length < 8)
    fieldErrors.password = "Password must be at least 8 characters.";
  if (!email) fieldErrors.email = "Email is required.";
  else if (!isValidManagerEmail(email))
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

  let data:
    | {
        id: string;
        username: string;
        email: string;
        course_name: string;
        first_name: string;
        last_name: string;
      }
    | null = null;
  let lastError: { code?: string; message?: string } | null = null;

  // Retry a few times if a generated legacy username collides.
  for (let attempt = 0; attempt < 5; attempt++) {
    const username = allocateLegacyUsername(email);
    const insertPayload: Record<string, unknown> = {
      username,
      email,
      course_name: courseName,
      first_name: firstName,
      last_name: lastName,
      password_hash: passwordHash,
      email_verified_at: null,
      email_verification_token_hash: issued.tokenHash,
      email_verification_expires_at: issued.expiresAt,
    };
    if (clubhouseId) insertPayload.clubhouse_id = clubhouseId;

    const result = await supabase
      .from("managers")
      .insert(insertPayload)
      .select("id, username, email, course_name, first_name, last_name")
      .single();

    if (!result.error && result.data) {
      data = result.data;
      lastError = null;
      break;
    }
    lastError = result.error;
    if (result.error?.code === "23505") {
      const msg = (result.error.message ?? "").toLowerCase();
      if (msg.includes("email")) break; // email taken — stop retrying
      // username collision — retry with a new legacy handle
      continue;
    }
    break;
  }

  if (!data) {
    if (clubhouseId) {
      await supabase.from("clubhouses").delete().eq("id", clubhouseId);
    }
    if (lastError?.code === "23505") {
      // Same response shape as a successful signup — avoid account enumeration.
      return NextResponse.json({
        ok: true,
        needsVerification: true,
        message:
          "Account created. Check your email to verify and activate Manager Hub access.",
      });
    }
    console.error("Manager signup error:", lastError);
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
    firstName: data.first_name,
    lastName: data.last_name,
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
      email: data.email,
      first_name: data.first_name,
      last_name: data.last_name,
      course_name: data.course_name,
    },
  });
}
