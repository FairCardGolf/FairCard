import { cookies } from "next/headers";
import { hashPassword, verifyPassword } from "@/lib/auth/passwords";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  SESSION_COOKIE,
  SESSION_DAYS,
  createSessionToken,
  verifySessionToken,
  type ManagerSession,
} from "@/lib/session";

export {
  SESSION_COOKIE,
  createSessionToken,
  verifySessionToken,
  type ManagerSession,
  hashPassword,
  verifyPassword,
};

export async function setSessionCookie(token: string) {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export async function clearSessionCookie() {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

/**
 * Read the signed session cookie and confirm session_version still matches DB.
 * Password reset/change bumps session_version and invalidates older JWTs.
 */
export async function getSession(): Promise<ManagerSession | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await verifySessionToken(token);
  if (!session) return null;

  const supabase = getSupabaseAdmin();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("managers")
    .select("session_version, first_name, last_name, email, course_name, username")
    .eq("id", session.id)
    .maybeSingle();

  if (error) {
    // Pre-migration environments: column missing — keep existing sessions valid.
    if (
      error.code === "42703" ||
      /session_version|column .* does not exist/i.test(error.message ?? "")
    ) {
      return session;
    }
    console.error("getSession session_version:", error.code ?? "error");
    return null;
  }
  if (!data) return null;

  const currentVersion = Number(data.session_version ?? 1);
  if (currentVersion !== session.session_version) {
    return null;
  }
  return {
    ...session,
    username: String(data.username ?? session.username),
    email: String(data.email ?? session.email),
    course_name: String(data.course_name ?? session.course_name),
    first_name: String(data.first_name ?? session.first_name ?? ""),
    last_name: String(data.last_name ?? session.last_name ?? ""),
  };
}

/** @deprecated Prefer normalizeManagerEmail — username is legacy-only. */
export function normalizeUsername(raw: string) {
  return raw.trim().toLowerCase();
}

/** @deprecated Username is no longer a login identifier. */
export function isValidUsername(username: string) {
  return /^[a-z0-9_]{3,32}$/.test(username);
}
