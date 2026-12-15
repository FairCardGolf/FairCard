import { NextResponse } from "next/server";
import { createSessionToken, setSessionCookie } from "@/lib/auth";
import { confirmManagerEmailChangeByToken } from "@/lib/settings/store";
import { checkRateLimit, clientIpKey } from "@/lib/rate-limit";
import { isSessionSecretConfigured } from "@/lib/session";
import { isSupabaseConfigured } from "@/lib/supabase";

function loginRedirect(request: Request, message: string, ok: boolean) {
  const url = new URL("/login", request.url);
  url.searchParams.set("emailChanged", ok ? "1" : "0");
  url.searchParams.set("message", message);
  return NextResponse.redirect(url);
}

/**
 * One-click email-change confirmation from the Resend link.
 * Bumps session_version and starts a fresh Hub session on success.
 */
export async function GET(request: Request) {
  const rate = await checkRateLimit(
    `auth-confirm-email:${clientIpKey(request)}`,
    20,
    60_000
  );
  if (!rate.ok) {
    return loginRedirect(
      request,
      "Too many confirmation attempts. Please wait a minute.",
      false
    );
  }

  if (!isSessionSecretConfigured() || !isSupabaseConfigured()) {
    return loginRedirect(
      request,
      "Email confirmation is temporarily unavailable.",
      false
    );
  }

  const token = new URL(request.url).searchParams.get("token")?.trim() ?? "";
  if (!token) {
    return loginRedirect(request, "Missing confirmation token.", false);
  }

  try {
    const manager = await confirmManagerEmailChangeByToken(token);
    const jwt = await createSessionToken(manager);
    await setSessionCookie(jwt);
    const dashboard = new URL("/dashboard/settings?tab=account", request.url);
    dashboard.searchParams.set("emailChanged", "1");
    return NextResponse.redirect(dashboard);
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Could not confirm email change.";
    return loginRedirect(request, message, false);
  }
}
