import { createHash, randomBytes } from "crypto";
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

export function buildPasswordResetUrl(request: Request, token: string) {
  const configured =
    process.env.APP_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "");
  const origin =
    configured ||
    request.headers.get("origin") ||
    (() => {
      try {
        return new URL(request.url).origin;
      } catch {
        return "http://localhost:3000";
      }
    })();
  const url = new URL("/reset-password", origin);
  url.searchParams.set("token", token);
  return url.toString();
}

export function normalizeManagerEmail(raw: string) {
  return raw.trim().toLowerCase();
}

export async function sendManagerPasswordResetEmail(options: {
  email: string;
  username: string;
  resetUrl: string;
}) {
  if (!isResendConfigured()) {
    return { sent: false as const, reason: "not_configured" as const };
  }
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return { sent: false as const, reason: "not_configured" as const };
  }

  const resend = new Resend(apiKey);
  const text = [
    `Hi ${options.username},`,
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
      <p>Hi ${escapeHtml(options.username)},</p>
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
}) {
  if (!isResendConfigured()) {
    return { sent: false as const, reason: "not_configured" as const };
  }
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return { sent: false as const, reason: "not_configured" as const };
  }

  const resend = new Resend(apiKey);
  const text = [
    `Hi ${options.username},`,
    "",
    "Your FairCard Manager Hub password was changed successfully.",
    "",
    "If you did not make this change, contact FairCard Golf support right away at admin@faircardgolf.com.",
    "",
    "— The FairCard Golf team",
  ].join("\n");

  const html = `
    <div style="font-family: Arial, Helvetica, sans-serif; line-height: 1.5; color: #1a3c34;">
      <p>Hi ${escapeHtml(options.username)},</p>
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
    .select("id, username, email, email_verified_at")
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
    resetUrl,
  });

  return { issued: true as const };
}

export type ResetTokenLookup =
  | { ok: true; managerId: string; tokenId: string; username: string; email: string }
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
    .select("id, username, email")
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
  };
}

/**
 * Consume a valid reset token, rotate password, bump session version,
 * invalidate other reset tokens, and notify by email.
 */
export async function completeManagerPasswordReset(options: {
  token: string;
  newPassword: string;
}) {
  const lookup = await lookupPasswordResetToken(options.token);
  if (!lookup.ok) {
    const messages = {
      invalid: "This reset link is invalid.",
      expired: "This reset link has expired. Request a new one.",
      used: "This reset link has already been used. Request a new one.",
    } as const;
    throw new Error(messages[lookup.reason]);
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");

  const password_hash = await hashPassword(options.newPassword);
  const now = new Date().toISOString();

  const { data: current, error: currentError } = await supabase
    .from("managers")
    .select("session_version")
    .eq("id", lookup.managerId)
    .maybeSingle();
  if (currentError || !current) {
    throw new Error("Could not update password.");
  }

  const nextVersion = Number(current.session_version ?? 1) + 1;

  const { error: updateError } = await supabase
    .from("managers")
    .update({
      password_hash,
      session_version: nextVersion,
      password_changed_at: now,
      updated_at: now,
    })
    .eq("id", lookup.managerId);

  if (updateError) {
    console.error("completeManagerPasswordReset password:", updateError);
    throw new Error("Could not update password.");
  }

  const { error: useError } = await supabase
    .from("manager_password_reset_tokens")
    .update({ used_at: now })
    .eq("id", lookup.tokenId)
    .is("used_at", null);

  if (useError) {
    console.error("completeManagerPasswordReset mark used:", useError);
  }

  await supabase
    .from("manager_password_reset_tokens")
    .update({ used_at: now })
    .eq("manager_id", lookup.managerId)
    .is("used_at", null);

  await sendManagerPasswordChangedEmail({
    email: lookup.email,
    username: lookup.username,
  });

  return { username: lookup.username, email: lookup.email };
}
