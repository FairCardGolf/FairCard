import { NextResponse } from "next/server";
import {
  createSessionToken,
  normalizeUsername,
  setSessionCookie,
  verifyPassword,
} from "@/lib/auth";
import { assertBodyWithinLimit, checkRateLimit, clientIpKey } from "@/lib/rate-limit";
import { isSessionSecretConfigured } from "@/lib/session";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

export async function POST(request: Request) {
  const tooLarge = assertBodyWithinLimit(request, 8_192);
  if (tooLarge) return tooLarge;

  const rate = await checkRateLimit(
    `auth-login:${clientIpKey(request)}`,
    8,
    60_000
  );
  if (!rate.ok) {
    return NextResponse.json(
      { ok: false, message: "Too many attempts. Please wait a minute." },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSec) },
      }
    );
  }

  if (!isSessionSecretConfigured()) {
    return NextResponse.json(
      { ok: false, message: "Login sessions are not configured yet." },
      { status: 503 }
    );
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { ok: false, message: "Account storage is not configured yet." },
      { status: 503 }
    );
  }

  let body: { username?: string; password?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, message: "Invalid request body." },
      { status: 400 }
    );
  }

  const username = normalizeUsername(body.username ?? "");
  const password = body.password ?? "";

  if (!username || !password) {
    return NextResponse.json(
      {
        ok: false,
        message: "Username and password are required.",
        fieldErrors: {
          ...(username ? {} : { username: "Username is required." }),
          ...(password ? {} : { password: "Password is required." }),
        },
      },
      { status: 400 }
    );
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, message: "Unable to connect to the database." },
      { status: 503 }
    );
  }

  const { data, error } = await supabase
    .from("managers")
    .select("id, username, email, course_name, password_hash")
    .eq("username", username)
    .maybeSingle();

  if (error) {
    console.error("Manager login lookup error:", error);
    return NextResponse.json(
      { ok: false, message: "Could not sign you in. Please try again." },
      { status: 500 }
    );
  }

  if (!data || !(await verifyPassword(password, data.password_hash))) {
    return NextResponse.json(
      { ok: false, message: "Incorrect username or password." },
      { status: 401 }
    );
  }

  const token = await createSessionToken({
    id: data.id,
    username: data.username,
    email: data.email,
    course_name: data.course_name,
  });
  await setSessionCookie(token);

  return NextResponse.json({
    ok: true,
    manager: {
      username: data.username,
      email: data.email,
      course_name: data.course_name,
    },
  });
}
