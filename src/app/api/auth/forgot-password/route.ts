import { NextResponse } from "next/server";
import {
  issueManagerPasswordReset,
  normalizeManagerEmail,
} from "@/lib/auth/password-reset";
import {
  assertBodyWithinLimit,
  checkRateLimit,
  clientIpKey,
} from "@/lib/rate-limit";
import { refuseCrossSiteMutation } from "@/lib/security/same-origin";
import { isSupabaseConfigured } from "@/lib/supabase";
import { isResendConfigured } from "@/lib/email";

const GENERIC_MESSAGE =
  "If an account exists for that email, we sent password reset instructions. Check your inbox and spam folder.";

export async function POST(request: Request) {
  const crossSite = refuseCrossSiteMutation(request);
  if (crossSite) return crossSite;

  const tooLarge = assertBodyWithinLimit(request, 4_096);
  if (tooLarge) return tooLarge;

  const ip = clientIpKey(request);
  const ipRate = await checkRateLimit(`auth-forgot-ip:${ip}`, 5, 60 * 60_000);
  if (!ipRate.ok) {
    return NextResponse.json(
      {
        ok: true,
        message: GENERIC_MESSAGE,
      },
      {
        status: 200,
        headers: { "Retry-After": String(ipRate.retryAfterSec) },
      }
    );
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { ok: false, message: "Password reset is temporarily unavailable." },
      { status: 503 }
    );
  }

  let body: { email?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, message: "Invalid request body." },
      { status: 400 }
    );
  }

  const email = normalizeManagerEmail(body.email ?? "");
  if (!email || !email.includes("@")) {
    return NextResponse.json(
      {
        ok: false,
        message: "Enter the email address on your manager account.",
        fieldErrors: { email: "A valid email is required." },
      },
      { status: 400 }
    );
  }

  const emailRate = await checkRateLimit(
    `auth-forgot-email:${email}`,
    3,
    60 * 60_000
  );
  if (!emailRate.ok) {
    // Still generic — do not reveal that the address is being throttled specifically.
    return NextResponse.json({ ok: true, message: GENERIC_MESSAGE });
  }

  try {
    if (isResendConfigured()) {
      await issueManagerPasswordReset({
        email,
        request,
        requestIp: ip,
      });
    } else {
      console.error("forgot-password: Resend is not configured");
    }
  } catch (error) {
    console.error("forgot-password:", error);
    // Keep response generic to avoid account enumeration via error differences.
  }

  return NextResponse.json({ ok: true, message: GENERIC_MESSAGE });
}
