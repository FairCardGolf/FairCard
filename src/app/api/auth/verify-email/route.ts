import { NextResponse } from "next/server";
import { createSessionToken, setSessionCookie } from "@/lib/auth";
import { verifyManagerEmailToken } from "@/lib/auth/email-verification";
import { checkRateLimit, clientIpKey } from "@/lib/rate-limit";
import { isSessionSecretConfigured } from "@/lib/session";
import { isSupabaseConfigured } from "@/lib/supabase";

function loginRedirect(request: Request, message: string) {
  const url = new URL("/login", request.url);
  url.searchParams.set("verified", "0");
  url.searchParams.set("message", message);
  return NextResponse.redirect(url);
}

/**
 * Email verification link target.
 * Activates the manager account and starts a Manager Hub session.
 */
export async function GET(request: Request) {
  const rate = await checkRateLimit(
    `auth-verify:${clientIpKey(request)}`,
    20,
    60_000
  );
  if (!rate.ok) {
    return loginRedirect(
      request,
      "Too many verification attempts. Please wait a minute."
    );
  }

  if (!isSessionSecretConfigured() || !isSupabaseConfigured()) {
    return loginRedirect(
      request,
      "Account activation is temporarily unavailable."
    );
  }

  const token = new URL(request.url).searchParams.get("token")?.trim() ?? "";
  if (!token) {
    return loginRedirect(request, "Missing verification token.");
  }

  try {
    const manager = await verifyManagerEmailToken(token);
    const sessionToken = await createSessionToken({
      id: String(manager.id),
      username: String(manager.username),
      email: String(manager.email),
      course_name: String(manager.course_name),
      first_name: String(
        (manager as { first_name?: string }).first_name ?? ""
      ),
      last_name: String((manager as { last_name?: string }).last_name ?? ""),
      session_version: Number(
        (manager as { session_version?: number }).session_version ?? 1
      ),
    });
    await setSessionCookie(sessionToken);

    const dashboard = new URL("/dashboard", request.url);
    dashboard.searchParams.set("verified", "1");
    return NextResponse.redirect(dashboard);
  } catch (error) {
    return loginRedirect(
      request,
      error instanceof Error
        ? error.message
        : "Could not verify your email. Request a new link from login."
    );
  }
}
