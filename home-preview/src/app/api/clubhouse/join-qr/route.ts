import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { requireVerifiedManager } from "@/lib/auth/require-manager";
import {
  clubhouseJoinDeepLink,
  isClubhouseJoinCode,
} from "@/lib/join-codes";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { checkRateLimit, clientIpKey } from "@/lib/rate-limit";
import { getSupabaseAdmin } from "@/lib/supabase";

export const instant = false;

/**
 * Authenticated, first-party QR generation for clubhouse join sheets.
 * Join codes are never sent to third-party QR hosts.
 */
export async function GET(request: Request) {
  const rate = await checkRateLimit(
    `join-qr:${clientIpKey(request)}`,
    30,
    60_000
  );
  if (!rate.ok) {
    return new NextResponse("Too many requests", {
      status: 429,
      headers: { "Retry-After": String(rate.retryAfterSec) },
    });
  }

  let session;
  try {
    session = await requireVerifiedManager({ skipTermsGate: true });
  } catch {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const url = new URL(request.url);
  const code = (url.searchParams.get("code") ?? "").trim().toUpperCase();
  if (!isClubhouseJoinCode(code)) {
    return new NextResponse("Invalid join code", { status: 400 });
  }

  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return new NextResponse("Database unavailable", { status: 503 });
  }

  const { data: row, error } = await supabase
    .from("clubhouses")
    .select("join_code")
    .eq("id", clubhouse.id)
    .maybeSingle();

  if (error || !row?.join_code) {
    return new NextResponse("Join code not issued", { status: 404 });
  }

  if (String(row.join_code).toUpperCase() !== code) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  const png = await QRCode.toBuffer(clubhouseJoinDeepLink(code), {
    type: "png",
    width: 440,
    margin: 1,
    errorCorrectionLevel: "M",
  });

  return new NextResponse(new Uint8Array(png), {
    status: 200,
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "private, max-age=300",
    },
  });
}
