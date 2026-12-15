import { createHash, randomBytes } from "crypto";
import {
  managerGreetingName,
  normalizeManagerEmail,
} from "@/lib/auth/manager-identity";
import { hashPassword } from "@/lib/auth/passwords";
import { RESEND_FROM, isResendConfigured } from "@/lib/email";
import { getSupabaseAdmin } from "@/lib/supabase";
import { Resend } from "resend";

export const PASSWORD_RESET_TTL_MS = 1000 * 60 * 30; // 30 minutes

export function hashPasswordResetToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function createPasswordResetToken() {
  const token = randomBytes(32).toString("base64url");
  return {
    token,
    tokenHash: hashPasswordResetToken(token),
    expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS).toISOString(),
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

/** Official production Manager Hub origin for reset links. */
export const OFFICIAL_APP_ORIGIN = "https://www.faircardgolf.com";

export function resolveAppOrigin(request: Request) {
  const configured =
    process.env.APP_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    "";
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      /* fall through */
    }
  }
  // Prefer the official FairCard domain over ephemeral *.vercel.app hosts.
  if (process.env.VERCEL_ENV === "production") {
    return OFFICIAL_APP_ORIGIN;
  }
  const headerOrigin = request.headers.get("origin");
  if (headerOrigin) {
    try {
      return new URL(headerOrigin).origin;
    } catch {
      /* fall through */
    }
  }
  try {
    const requestOrigin = new URL(request.url).origin;
    if (
      process.env.NODE_ENV === "production" &&
      /\.vercel\.app$/i.test(new URL(requestOrigin).host)
    ) {
      return OFFICIAL_APP_ORIGIN;
    }
    return requestOrigin;
  } catch {
    return process.env.NODE_ENV === "production"
      ? OFFICIAL_APP_ORIGIN
      : "http://localhost:3000";
  }
}

export function buildPasswordResetUrl(request: Request, token: string) {
  const url = new URL("/reset-password", resolveAppOrigin(request));
  url.searchParams.set("token", token);
  return url.toString();
}

export { normalizeManagerEmail };

export async function sendManagerPasswordResetEmail(options: {
  email: string;
  username: string;
  firstName?: string;
  lastName?: string;
  resetUrl: string;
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
    "We received a request to reset your FairCard Manager Hub password.",
    "",
    `Reset your password: ${options.resetUrl}`,
    "",
    "This link expires in 30 minutes and can be used only once.",
    "",
    "If you did not request a password reset, you can ignore this email. Your password will stay the same.",
    "",
    "— The FairCard Golf team",
  ].join("\n");

  const html = `
    <div style="font-family: Arial, Helvetica, sans-serif; line-height: 1.5; color: #1a3c34;">
      <p>Hi ${escapeHtml(greeting)},</p>
      <p>We received a request to reset your <strong>FairCard Manager Hub</strong> password.</p>
      <p style="margin: 24px 0;">
        <a href="${escapeHtml(options.resetUrl)}"
           style="display:inline-block;background:#1a7a4c;color:#fff;padding:12px 18px;border-radius:999px;text-decoration:none;font-weight:600;">
          Reset password
        </a>
      </p>
      <p style="font-size:13px;color:#556;">This link expires in 30 minutes and can be used only once. If the button does not work, open:<br/>
        <a href="${escapeHtml(options.resetUrl)}">${escapeHtml(options.resetUrl)}</a>
      </p>
      <p style="font-size:13px;color:#556;">If you did not request a password reset, you can ignore this email.</p>
      <p style="margin-top:24px;">— The FairCard Golf team</p>
    </div>
  `.trim();

  const result = await resend.emails.send({
    from: RESEND_FROM,
    to: [options.email],
    subject: "Reset your FairCard Manager Hub password",
    text,
    html,
  });

  if (result.error) {
    console.error("sendManagerPasswordResetEmail:", result.error);
    return { sent: false as const, reason: "send_failed" as const };
  }
  return { sent: true as const };
}

export async function sendManagerPasswordChangedEmail(options: {
  email: string;
  username: string;
  firstName?: string;
  lastName?: string;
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
    "Your FairCard Manager Hub password was changed successfully.",
    "",
    "If you did not make this change, contact FairCard Golf support right away at admin@faircardgolf.com.",
    "",
    "— The FairCard Golf team",
  ].join("\n");

  const html = `
    <div style="font-family: Arial, Helvetica, sans-serif; line-height: 1.5; color: #1a3c34;">
      <p>Hi ${escapeHtml(greeting)},</p>
      <p>Your <strong>FairCard Manager Hub</strong> password was changed successfully.</p>
      <p style="font-size:13px;color:#556;">If you did not make this change, contact FairCard Golf support right away at
        <a href="mailto:admin@faircardgolf.com">admin@faircardgolf.com</a>.
      </p>
      <p style="margin-top:24px;">— The FairCard Golf team</p>
    </div>
  `.trim();

  const result = await resend.emails.send({
    from: RESEND_FROM,
    to: [options.email],
    subject: "Your FairCard Manager Hub password was changed",
    text,
    html,
  });

  if (result.error) {
    console.error("sendManagerPasswordChangedEmail:", result.error);
    return { sent: false as const, reason: "send_failed" as const };
  }
  return { sent: true as const };
}

/**
 * Issue a reset token for a verified manager email.
 * Returns null when no eligible account exists (caller still shows generic UI).
 */
export async function issueManagerPasswordReset(options: {
  email: string;
  request: Request;
  requestIp?: string | null;
}) {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");

  const email = normalizeManagerEmail(options.email);
  const { data: manager, error } = await supabase
    .from("managers")
    .select("id, username, email, first_name, last_name, email_verified_at")
    .eq("email", email)
    .maybeSingle();

  if (error) {
    console.error("issueManagerPasswordReset lookup:", error);
    throw new Error("Could not process password reset.");
  }

  // Only verified accounts receive reset mail — still return generically.
  if (!manager?.email_verified_at) {
    return { issued: false as const };
  }

  const issued = createPasswordResetToken();
  const now = new Date().toISOString();

  // Invalidate prior unused tokens for this manager.
  await supabase
    .from("manager_password_reset_tokens")
    .update({ used_at: now })
    .eq("manager_id", manager.id)
    .is("used_at", null);

  const { error: insertError } = await supabase
    .from("manager_password_reset_tokens")
    .insert({
      manager_id: manager.id,
      token_hash: issued.tokenHash,
      expires_at: issued.expiresAt,
      request_ip: options.requestIp ?? null,
    });

  if (insertError) {
    console.error("issueManagerPasswordReset insert:", insertError);
    throw new Error("Could not process password reset.");
  }

  const resetUrl = buildPasswordResetUrl(options.request, issued.token);
  await sendManagerPasswordResetEmail({
    email: String(manager.email),
    username: String(manager.username),
    firstName: String(manager.first_name ?? ""),
    lastName: String(manager.last_name ?? ""),
    resetUrl,
  });

  return { issued: true as const };
}

export type ResetTokenLookup =
  | {
      ok: true;
      managerId: string;
      tokenId: string;
      username: string;
      email: string;
      firstName: string;
      lastName: string;
    }
  | { ok: false; reason: "invalid" | "expired" | "used" };

export async function lookupPasswordResetToken(
  token: string
): Promise<ResetTokenLookup> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");
  if (!token || token.length < 20) {
    return { ok: false, reason: "invalid" };
  }

  const tokenHash = hashPasswordResetToken(token);
  const { data, error } = await supabase
    .from("manager_password_reset_tokens")
    .select("id, manager_id, expires_at, used_at")
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (error) {
    console.error("lookupPasswordResetToken:", error);
    throw new Error("Could not verify reset link.");
  }
  if (!data) return { ok: false, reason: "invalid" };
  if (data.used_at) return { ok: false, reason: "used" };
  if (String(data.expires_at) < new Date().toISOString()) {
    return { ok: false, reason: "expired" };
  }

  const { data: manager, error: managerError } = await supabase
    .from("managers")
    .select("id, username, email, first_name, last_name")
    .eq("id", data.manager_id)
    .maybeSingle();

  if (managerError || !manager) {
    console.error("lookupPasswordResetToken manager:", managerError);
    return { ok: false, reason: "invalid" };
  }

  return {
    ok: true,
    managerId: String(data.manager_id),
    tokenId: String(data.id),
    username: String(manager.username),
    email: String(manager.email),
    firstName: String(manager.first_name ?? ""),
    lastName: String(manager.last_name ?? ""),
  };
}

/**
 * Consume a valid reset token, rotate password, bump session version,
 * invalidate other reset tokens, and notify by email.
 *
 * Token consumption is atomic: UPDATE … WHERE used_at IS NULL AND not expired
 * must affect exactly one row before the password hash is rotated. A concurrent
 * reuse attempt sees zero rows and fails closed.
 */
export async function completeManagerPasswordReset(options: {
  token: string;
  newPassword: string;
}) {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");

  const token = options.token.trim();
  if (!token || token.length < 20) {
    throw new Error("This reset link is invalid.");
  }

  const tokenHash = hashPasswordResetToken(token);
  const password_hash = await hashPassword(options.newPassword);

  const { data: consumed, error: consumeError } = await supabase.rpc(
    "consume_manager_password_reset",
    {
      p_token_hash: tokenHash,
      p_password_hash: password_hash,
    }
  );

  if (consumeError) {
    console.error("completeManagerPasswordReset rpc:", consumeError);
    throw new Error("Could not update password.");
  }

  const row = Array.isArray(consumed) ? consumed[0] : consumed;
  if (!row?.manager_id) {
    const prior = await lookupPasswordResetToken(token);
    if (prior.ok === false && prior.reason === "expired") {
      throw new Error("This reset link has expired. Request a new one.");
    }
    if (prior.ok === false && prior.reason === "used") {
      throw new Error(
        "This reset link has already been used. Request a new one."
      );
    }
    throw new Error("This reset link is invalid.");
  }

  await sendManagerPasswordChangedEmail({
    email: String(row.email),
    username: String(row.username),
  });

  return {
    username: String(row.username),
    email: String(row.email),
  };
}

