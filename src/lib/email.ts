import { Resend } from "resend";

export type InfoRequestEmailPayload = {
  full_name: string;
  email: string;
  course_name: string;
  league_size: number;
  biggest_headache?: string | null;
};

export function isResendConfigured() {
  return Boolean(
    process.env.RESEND_API_KEY?.trim() &&
      process.env.NOTIFICATION_EMAIL?.trim()
  );
}

export async function sendInfoRequestNotification(
  payload: InfoRequestEmailPayload
) {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const to = process.env.NOTIFICATION_EMAIL?.trim();
  const from =
    process.env.RESEND_FROM_EMAIL?.trim() ||
    "FairCard <onboarding@resend.dev>";

  if (!apiKey || !to) {
    return { sent: false as const, reason: "not_configured" as const };
  }

  const resend = new Resend(apiKey);
  const headache = payload.biggest_headache?.trim() || "(not provided)";

  const { error } = await resend.emails.send({
    from,
    to: [to],
    subject: `New FairCard info request — ${payload.course_name}`,
    replyTo: payload.email,
    text: [
      "A course manager requested more info about FairCard.",
      "",
      `Name: ${payload.full_name}`,
      `Email: ${payload.email}`,
      `Course: ${payload.course_name}`,
      `Typical league size: ${payload.league_size}`,
      `Biggest headache: ${headache}`,
    ].join("\n"),
  });

  if (error) {
    console.error("Resend error:", error);
    return { sent: false as const, reason: "send_failed" as const };
  }

  return { sent: true as const };
}
