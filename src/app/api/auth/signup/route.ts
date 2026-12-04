import { NextResponse } from "next/server";
import {
  createSessionToken,
  hashPassword,
  isValidUsername,
  normalizeUsername,
  setSessionCookie,
} from "@/lib/auth";
import { assertBodyWithinLimit, checkRateLimit, clientIpKey } from "@/lib/rate-limit";
import { isSessionSecretConfigured } from "@/lib/session";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  const tooLarge = assertBodyWithinLimit(request, 8_192);
  if (tooLarge) return tooLarge;

  const rate = await checkRateLimit(
    `auth-signup:${clientIpKey(request)}`,
    5,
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

  let body: {
    username?: string;
    password?: string;
    email?: string;
    course_name?: string;
  };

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
  const email = (body.email ?? "").trim().toLowerCase();
  const courseName = (body.course_name ?? "").trim();

  const fieldErrors: Record<string, string> = {};
  if (!username) fieldErrors.username = "Username is required.";
  else if (!isValidUsername(username)) {
    fieldErrors.username =
      "Use 3–32 characters: letters, numbers, and underscores only.";
  }
  if (!password) fieldErrors.password = "Password is required.";
  else if (password.length < 8)
    fieldErrors.password = "Password must be at least 8 characters.";
  if (!email) fieldErrors.email = "Email is required.";
  else if (!EMAIL_RE.test(email))
    fieldErrors.email = "Enter a valid email address.";
  if (!courseName) fieldErrors.course_name = "Course name is required.";
  else if (courseName.length > 200)
    fieldErrors.course_name = "Course name is too long.";

  if (Object.keys(fieldErrors).length > 0) {
    return NextResponse.json(
      { ok: false, message: "Please fix the highlighted fields.", fieldErrors },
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

  const passwordHash = await hashPassword(password);

  // Ensure a stable clubhouse ID when the clubhouses migration is present
  const normalized = courseName.trim().toLowerCase();
  let clubhouseId: string | null = null;
  const { data: existingClubhouse, error: clubhouseLookupError } =
    await supabase
      .from("clubhouses")
      .select("id")
      .eq("name_normalized", normalized)
      .maybeSingle();

  if (!clubhouseLookupError && existingClubhouse?.id) {
    clubhouseId = String(existingClubhouse.id);
  } else if (!clubhouseLookupError) {
    const { data: createdClubhouse, error: clubhouseError } = await supabase
      .from("clubhouses")
      .insert({
        name: courseName,
        name_normalized: normalized,
      })
      .select("id")
      .maybeSingle();

    if (clubhouseError) {
      const { data: raced } = await supabase
        .from("clubhouses")
        .select("id")
        .eq("name_normalized", normalized)
        .maybeSingle();
      clubhouseId = raced?.id ? String(raced.id) : null;
    } else if (createdClubhouse?.id) {
      clubhouseId = String(createdClubhouse.id);
    }
  }

  const insertPayload: Record<string, unknown> = {
    username,
    email,
    course_name: courseName,
    password_hash: passwordHash,
  };
  if (clubhouseId) insertPayload.clubhouse_id = clubhouseId;

  const { data, error } = await supabase
    .from("managers")
    .insert(insertPayload)
    .select("id, username, email, course_name")
    .single();

  if (error) {
    if (error.code === "23505") {
      const message = error.message.toLowerCase().includes("email")
        ? "That email is already registered."
        : "That username is already taken.";
      return NextResponse.json({ ok: false, message }, { status: 409 });
    }
    console.error("Manager signup error:", error);
    return NextResponse.json(
      { ok: false, message: "Could not create your account. Please try again." },
      { status: 500 }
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
