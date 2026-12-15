import { NextResponse } from "next/server";
import { createSessionToken, setSessionCookie, verifyPassword } from "@/lib/auth";
import { burnPasswordCheck } from "@/lib/auth/passwords";
import { resendManagerVerification } from "@/lib/auth/email-verification";
import {
  isValidManagerEmail,
  normalizeManagerEmail,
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

  const rate = await checkRateLimit(
    `auth-login:${clientIpKey(request)}`,
    8,
    60_000
  );
  if (!rate.ok) {
    return NextResponse.json(
      { ok: false, message: "Too many attempts. Please wait a minute." },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSec) },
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
    email?: string;
    /** @deprecated Accepted only to ignore legacy clients; not used for lookup. */
    username?: string;
    password?: string;
    resend_verification?: boolean;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, message: "Invalid request body." },
      { status: 400 }
    );
  }

  // Prefer email; fall back to legacy `username` field if it looks like an email.
  const rawEmail = body.email ?? body.username ?? "";
  const email = normalizeManagerEmail(rawEmail);
  const password = body.password ?? "";

  if (!email || !password) {
    return NextResponse.json(
      {
        ok: false,
        message: "Email and password are required.",
        fieldErrors: {
          ...(email ? {} : { email: "Email is required." }),
          ...(password ? {} : { password: "Password is required." }),
        },
      },
      { status: 400 }
    );
  }

  if (!isValidManagerEmail(email)) {
    // Same generic failure as wrong password — avoid account enumeration.
    return NextResponse.json(
      { ok: false, message: "Incorrect email or password." },
      { status: 401 }
    );
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, message: "Unable to connect to the database." },
      { status: 503 }
    );
  }

  const { data, error } = await supabase
    .from("managers")
    .select(
      "id, username, email, course_name, first_name, last_name, password_hash, email_verified_at, session_version"
    )
    .eq("email", email)
    .maybeSingle();

  if (error) {
    console.error("Manager login lookup error:", error);
    return NextResponse.json(
      { ok: false, message: "Could not sign you in. Please try again." },
      { status: 500 }
    );
  }

  if (!data) {
    await burnPasswordCheck(password);
    return NextResponse.json(
      { ok: false, message: "Incorrect email or password." },
      { status: 401 }
    );
  }
  if (!(await verifyPassword(password, data.password_hash))) {
    return NextResponse.json(
      { ok: false, message: "Incorrect email or password." },
      { status: 401 }
    );
  }

  // Unverified accounts cannot receive a Manager Hub session.
  if (!data.email_verified_at) {
    if (body.resend_verification) {
      await resendManagerVerification({
        managerId: data.id,
        email: data.email,
        username: data.username,
        firstName: String(data.first_name ?? ""),
        lastName: String(data.last_name ?? ""),
        courseName: data.course_name,
        request,
      });
      return NextResponse.json(
        {
          ok: false,
          needsVerification: true,
          message:
            "A new verification email was sent. Confirm your email to activate Manager Hub access.",
        },
        { status: 403 }
      );
    }
    return NextResponse.json(
      {
        ok: false,
        needsVerification: true,
        message:
          "Verify your email before accessing Manager Hub. Check your inbox, or resend the activation link.",
      },
      { status: 403 }
    );
  }

  const token = await createSessionToken({
    id: data.id,
    username: data.username,
    email: data.email,
    course_name: data.course_name,
    first_name: String(data.first_name ?? ""),
    last_name: String(data.last_name ?? ""),
    session_version: Number(data.session_version ?? 1),
  });
  await setSessionCookie(token);

  return NextResponse.json({
    ok: true,
    manager: {
      email: data.email,
      first_name: String(data.first_name ?? ""),
      last_name: String(data.last_name ?? ""),
      course_name: data.course_name,
    },
  });
}
