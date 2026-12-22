import { createHash, randomBytes } from "crypto";
import { managerGreetingName } from "@/lib/auth/manager-identity";
import { resolveAppOrigin } from "@/lib/auth/password-reset";
import { RESEND_FROM, isResendConfigured } from "@/lib/email";
import { getSupabaseAdmin } from "@/lib/supabase";
import { Resend } from "resend";

const TOKEN_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours

export function hashEmailVerificationToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function createEmailVerificationToken() {
  const token = randomBytes(32).toString("base64url");
  return {
    token,
    tokenHash: hashEmailVerificationToken(token),
    expiresAt: new Date(Date.now() + TOKEN_TTL_MS).toISOString(),
  };
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function buildVerificationUrl(request: Request, token: string) {
  // Prefer APP_URL / official production origin — never trust client Origin alone.
  const url = new URL("/api/auth/verify-email", resolveAppOrigin(request));
  url.searchParams.set("token", token);
  return url.toString();
}

export function buildEmailChangeConfirmUrl(request: Request, token: string) {
  const url = new URL("/api/auth/confirm-email-change", resolveAppOrigin(request));
  url.searchParams.set("token", token);
  return url.toString();
}

export async function sendManagerVerificationEmail(options: {
  email: string;
  username: string;
  firstName?: string;
  lastName?: string;
  courseName: string;
  verifyUrl: string;
}) {
  if (!isResendConfigured()) {
    return { sent: false as const, reason: "not_configured" as const };
  }
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return { sent: false as const, reason: "not_configured" as const };
  }

  const greeting = managerGreetingName({
    firstName: options.firstName,
    lastName: options.lastName,
    email: options.email,
  });

  const resend = new Resend(apiKey);
  const text = [
    `Hi ${greeting},`,
    "",
    "Welcome to FairCard Manager Hub.",
    "",
    `Confirm your email to activate your free manager account for ${options.courseName}.`,
    "",
    `Verify your email: ${options.verifyUrl}`,
    "",
    "This link expires in 24 hours.",
    "",
    "If you did not create this account, you can ignore this message.",
    "",
    "— The FairCard Golf team",
  ].join("\n");

  const html = `
    <div style="font-family: Arial, Helvetica, sans-serif; line-height: 1.5; color: #181818;">
      <p>Hi ${escapeHtml(greeting)},</p>
      <p>Welcome to <strong>FairCard Manager Hub</strong>.</p>
      <p>Confirm your email to activate your free manager account for <strong>${escapeHtml(options.courseName)}</strong>.</p>
      <p style="margin: 24px 0;">
        <a href="${escapeHtml(options.verifyUrl)}"
           style="display:inline-block;background:#1a7a4c;color:#fff;padding:12px 18px;border-radius:999px;text-decoration:none;font-weight:600;">
          Verify email &amp; activate account
        </a>
      </p>
      <p style="font-size:13px;color:#556;">This link expires in 24 hours. If the button does not work, open:<br/>
        <a href="${escapeHtml(options.verifyUrl)}">${escapeHtml(options.verifyUrl)}</a>
      </p>
      <p style="margin-top:24px;">— The FairCard Golf team</p>
    </div>
  `.trim();

  const result = await resend.emails.send({
    from: RESEND_FROM,
    to: [options.email],
    subject: "Verify your FairCard Manager Hub email",
    text,
    html,
  });

  if (result.error) {
    console.error("sendManagerVerificationEmail:", result.error);
    return { sent: false as const, reason: "send_failed" as const };
  }
  return { sent: true as const };
}

export async function sendManagerEmailChangeEmail(options: {
  email: string;
  firstName?: string;
  lastName?: string;
  confirmUrl: string;
}) {
  if (!isResendConfigured()) {
    return { sent: false as const, reason: "not_configured" as const };
  }
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return { sent: false as const, reason: "not_configured" as const };
  }

  const greeting = managerGreetingName({
    firstName: options.firstName,
    lastName: options.lastName,
    email: options.email,
  });

  const resend = new Resend(apiKey);
  const text = [
    `Hi ${greeting},`,
    "",
    "Confirm this address as your new FairCard Manager Hub email.",
    "",
    `Confirm email change: ${options.confirmUrl}`,
    "",
    "This link expires in 24 hours. If you did not request this change, you can ignore this email.",
    "",
    "— The FairCard Golf team",
  ].join("\n");

  const html = `
    <div style="font-family: Arial, Helvetica, sans-serif; line-height: 1.5; color: #181818;">
      <p>Hi ${escapeHtml(greeting)},</p>
      <p>Confirm this address as your new <strong>FairCard Manager Hub</strong> email.</p>
      <p style="margin: 24px 0;">
        <a href="${escapeHtml(options.confirmUrl)}"
           style="display:inline-block;background:#1a7a4c;color:#fff;padding:12px 18px;border-radius:999px;text-decoration:none;font-weight:600;">
          Confirm email change
        </a>
      </p>
      <p style="font-size:13px;color:#556;">This link expires in 24 hours. If you did not request this change, ignore this email.</p>
      <p style="margin-top:24px;">— The FairCard Golf team</p>
    </div>
  `.trim();

  const result = await resend.emails.send({
    from: RESEND_FROM,
    to: [options.email],
    subject: "Confirm your new FairCard Manager Hub email",
    text,
    html,
  });

  if (result.error) {
    console.error("sendManagerEmailChangeEmail:", result.error);
    return { sent: false as const, reason: "send_failed" as const };
  }
  return { sent: true as const };
}

export async function storeManagerVerificationToken(options: {
  managerId: string;
  tokenHash: string;
  expiresAt: string;
}) {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");
  const { error } = await supabase
    .from("managers")
    .update({
      email_verification_token_hash: options.tokenHash,
      email_verification_expires_at: options.expiresAt,
      updated_at: new Date().toISOString(),
    })
    .eq("id", options.managerId);
  if (error) {
    console.error("storeManagerVerificationToken:", error);
    throw new Error("Could not prepare email verification.");
  }
}

/**
 * Activate a manager after email verification.
 * Returns the manager row on success.
 */
export async function verifyManagerEmailToken(token: string) {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");
  const tokenHash = hashEmailVerificationToken(token);
  const now = new Date().toISOString();

  const { data, error } = await supabase
    .from("managers")
    .select(
      "id, username, email, course_name, first_name, last_name, email_verified_at, email_verification_expires_at"
    )
    .eq("email_verification_token_hash", tokenHash)
    .maybeSingle();

  if (error) {
    console.error("verifyManagerEmailToken lookup:", error);
    throw new Error("Could not verify email.");
  }
  if (!data) {
    throw new Error("This verification link is invalid or has already been used.");
  }
  if (
    data.email_verification_expires_at &&
    String(data.email_verification_expires_at) < now
  ) {
    throw new Error("This verification link has expired. Request a new one from login.");
  }

  const { data: updated, error: updateError } = await supabase
    .from("managers")
    .update({
      email_verified_at: data.email_verified_at ?? now,
      email_verification_token_hash: null,
      email_verification_expires_at: null,
      updated_at: now,
    })
    .eq("id", data.id)
    .eq("email_verification_token_hash", tokenHash)
    .select(
      "id, username, email, course_name, first_name, last_name, email_verified_at, session_version"
    )
    .single();

  if (updateError || !updated) {
    console.error("verifyManagerEmailToken update:", updateError);
    throw new Error("Could not activate your account.");
  }

  return updated;
}

export async function isManagerEmailVerified(managerId: string): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;
  const { data, error } = await supabase
    .from("managers")
    .select("email_verified_at")
    .eq("id", managerId)
    .maybeSingle();
  // Fail closed: missing verification columns must not unlock Manager Hub.
  if (error) {
    if (
      error.code === "42703" ||
      /email_verified_at|column .* does not exist/i.test(error.message ?? "")
    ) {
      console.error(
        "isManagerEmailVerified: email_verified_at unavailable — apply migration 20260412_security_authz.sql"
      );
      return false;
    }
    console.error("isManagerEmailVerified:", error.code ?? "error");
    return false;
  }
  return Boolean(data?.email_verified_at);
}

/**
 * Issue a fresh verification email for an unverified account (login/resend).
 */
export async function resendManagerVerification(options: {
  managerId: string;
  email: string;
  username: string;
  firstName?: string;
  lastName?: string;
  courseName: string;
  request: Request;
}) {
  const issued = createEmailVerificationToken();
  await storeManagerVerificationToken({
    managerId: options.managerId,
    tokenHash: issued.tokenHash,
    expiresAt: issued.expiresAt,
  });
  const verifyUrl = buildVerificationUrl(options.request, issued.token);
  return sendManagerVerificationEmail({
    email: options.email,
    username: options.username,
    firstName: options.firstName,
    lastName: options.lastName,
    courseName: options.courseName,
    verifyUrl,
  });
}
