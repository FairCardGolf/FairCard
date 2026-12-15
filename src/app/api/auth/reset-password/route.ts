import { NextResponse } from "next/server";
import {
  completeManagerPasswordReset,
  lookupPasswordResetToken,
} from "@/lib/auth/password-reset";
import {
  passwordsMatch,
  validateManagerPassword,
} from "@/lib/auth/password-policy";
import {
  assertBodyWithinLimit,
  checkRateLimit,
  clientIpKey,
} from "@/lib/rate-limit";
import { refuseCrossSiteMutation } from "@/lib/security/same-origin";
import { isSupabaseConfigured } from "@/lib/supabase";

export async function GET(request: Request) {
  const rate = await checkRateLimit(
    `auth-reset-check:${clientIpKey(request)}`,
    30,
    60 * 60_000
  );
  if (!rate.ok) {
    return NextResponse.json(
      { ok: false, message: "Too many attempts. Please wait and try again." },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSec) },
      }
    );
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { ok: false, message: "Password reset is temporarily unavailable." },
      { status: 503 }
    );
  }

  const token = new URL(request.url).searchParams.get("token")?.trim() ?? "";
  try {
    const lookup = await lookupPasswordResetToken(token);
    if (!lookup.ok) {
      return NextResponse.json(
        {
          ok: false,
          reason: lookup.reason,
          message:
            lookup.reason === "expired"
              ? "This reset link has expired. Request a new one."
              : lookup.reason === "used"
                ? "This reset link has already been used. Request a new one."
                : "This reset link is invalid.",
        },
        { status: 400 }
      );
    }
    return NextResponse.json({
      ok: true,
      username: lookup.username,
    });
  } catch {
    return NextResponse.json(
      { ok: false, message: "Could not verify reset link." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const crossSite = refuseCrossSiteMutation(request);
  if (crossSite) return crossSite;

  const tooLarge = assertBodyWithinLimit(request, 8_192);
  if (tooLarge) return tooLarge;

  const rate = await checkRateLimit(
    `auth-reset:${clientIpKey(request)}`,
    10,
    60 * 60_000
  );
  if (!rate.ok) {
    return NextResponse.json(
      { ok: false, message: "Too many attempts. Please wait and try again." },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSec) },
      }
    );
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { ok: false, message: "Password reset is temporarily unavailable." },
      { status: 503 }
    );
  }

  let body: {
    token?: string;
    password?: string;
    confirm_password?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, message: "Invalid request body." },
      { status: 400 }
    );
  }

  const token = body.token?.trim() ?? "";
  const password = body.password ?? "";
  const confirm = body.confirm_password ?? "";

  const fieldErrors: Record<string, string> = {};
  const passwordError = validateManagerPassword(password);
  if (passwordError) fieldErrors.password = passwordError;
  if (!passwordsMatch(password, confirm)) {
    fieldErrors.confirm_password = "Passwords do not match.";
  }
  if (!token) {
    return NextResponse.json(
      { ok: false, message: "Missing reset token." },
      { status: 400 }
    );
  }
  if (Object.keys(fieldErrors).length > 0) {
    return NextResponse.json(
      {
        ok: false,
        message: "Check the highlighted fields and try again.",
        fieldErrors,
      },
      { status: 400 }
    );
  }

  try {
    const result = await completeManagerPasswordReset({
      token,
      newPassword: password,
    });
    const redirect = new URLSearchParams({
      reset: "1",
      username: result.username,
    });
    return NextResponse.json({
      ok: true,
      message: `Password updated. Sign in as ${result.username} with your new password.`,
      username: result.username,
      redirectTo: `/login?${redirect.toString()}`,
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        message:
          error instanceof Error
            ? error.message
            : "Could not reset password. Request a new link.",
      },
      { status: 400 }
    );
  }
}
