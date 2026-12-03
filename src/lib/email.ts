import { Resend } from "resend";

export type InfoRequestEmailPayload = {
  full_name: string;
  email: string;
  course_name: string;
  league_size: number;
  biggest_headache?: string | null;
};

/** Verified Resend sender on faircardgolf.com */
export const RESEND_FROM =
  process.env.RESEND_FROM_EMAIL?.trim() ||
  "FairCard Golf <notifications@faircardgolf.com>";

/** Admin inbox for new lead alerts */
export const ADMIN_EMAIL =
  process.env.NOTIFICATION_EMAIL?.trim() || "admin@faircardgolf.com";

export function isResendConfigured() {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

function formatAdminText(payload: InfoRequestEmailPayload) {
  const headache = payload.biggest_headache?.trim() || "(not provided)";
  return [
    "A course manager requested more info about FairCard Golf.",
    "",
    `Full name: ${payload.full_name}`,
    `Email: ${payload.email}`,
    `Course name: ${payload.course_name}`,
    `Typical league / weekly group size: ${payload.league_size}`,
    `Biggest headache with league nights: ${headache}`,
    "",
    `Submitted at: ${new Date().toISOString()}`,
  ].join("\n");
}

function formatAdminHtml(payload: InfoRequestEmailPayload) {
  const headache = escapeHtml(
    payload.biggest_headache?.trim() || "(not provided)"
  );
  return `
    <div style="font-family: Arial, Helvetica, sans-serif; line-height: 1.5; color: #1a3c34;">
      <h2 style="margin: 0 0 12px; font-size: 18px;">New FairCard info request</h2>
      <p style="margin: 0 0 16px;">A course manager requested more info about FairCard Golf.</p>
      <table style="border-collapse: collapse; width: 100%; max-width: 560px;">
        <tr><td style="padding: 6px 0; font-weight: bold; width: 180px;">Full name</td><td style="padding: 6px 0;">${escapeHtml(payload.full_name)}</td></tr>
        <tr><td style="padding: 6px 0; font-weight: bold;">Email</td><td style="padding: 6px 0;"><a href="mailto:${escapeHtml(payload.email)}">${escapeHtml(payload.email)}</a></td></tr>
        <tr><td style="padding: 6px 0; font-weight: bold;">Course name</td><td style="padding: 6px 0;">${escapeHtml(payload.course_name)}</td></tr>
        <tr><td style="padding: 6px 0; font-weight: bold;">League / group size</td><td style="padding: 6px 0;">${payload.league_size}</td></tr>
        <tr><td style="padding: 6px 0; font-weight: bold; vertical-align: top;">Biggest headache</td><td style="padding: 6px 0;">${headache}</td></tr>
      </table>
    </div>
  `.trim();
}

function formatConfirmationText(payload: InfoRequestEmailPayload) {
  return [
    `Hi ${payload.full_name},`,
    "",
    "Thanks for reaching out to FairCard Golf.",
    "",
    `We received your request for ${payload.course_name} and will follow up soon with details on how FairCard can help your course run smoother league nights.`,
    "",
    "If you have anything else to add, just reply to this email — it goes straight to our team.",
    "",
    "— The FairCard Golf team",
    "admin@faircardgolf.com",
  ].join("\n");
}

function formatConfirmationHtml(payload: InfoRequestEmailPayload) {
  const name = escapeHtml(payload.full_name);
  const course = escapeHtml(payload.course_name);
  return `
    <div style="font-family: Arial, Helvetica, sans-serif; line-height: 1.5; color: #1a3c34;">
      <p>Hi ${name},</p>
      <p>Thanks for reaching out to <strong>FairCard Golf</strong>.</p>
      <p>We received your request for <strong>${course}</strong> and will follow up soon with details on how FairCard can help your course run smoother league nights.</p>
      <p>If you have anything else to add, just reply to this email — it goes straight to our team.</p>
      <p style="margin-top: 24px;">— The FairCard Golf team<br/>
      <a href="mailto:admin@faircardgolf.com">admin@faircardgolf.com</a></p>
    </div>
  `.trim();
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Sends admin alert + submitter confirmation via Resend.
 * API key is read only from server env (never exposed to the browser).
 */
export async function sendInfoRequestEmails(payload: InfoRequestEmailPayload) {
  const apiKey = process.env.RESEND_API_KEY?.trim();

  if (!apiKey) {
    return { sent: false as const, reason: "not_configured" as const };
  }

  const resend = new Resend(apiKey);

  const adminResult = await resend.emails.send({
    from: RESEND_FROM,
    to: [ADMIN_EMAIL],
    replyTo: payload.email,
    subject: `New FairCard info request — ${payload.course_name}`,
    text: formatAdminText(payload),
    html: formatAdminHtml(payload),
  });

  if (adminResult.error) {
    console.error("Resend admin notification error:", adminResult.error);
    return { sent: false as const, reason: "admin_send_failed" as const };
  }

  const confirmationResult = await resend.emails.send({
    from: RESEND_FROM,
    to: [payload.email],
    replyTo: ADMIN_EMAIL,
    subject: "We received your FairCard Golf request",
    text: formatConfirmationText(payload),
    html: formatConfirmationHtml(payload),
  });

  if (confirmationResult.error) {
    console.error(
      "Resend confirmation email error:",
      confirmationResult.error
    );
    return {
      sent: false as const,
      reason: "confirmation_send_failed" as const,
    };
  }

  return { sent: true as const };
}
