import { NextResponse } from "next/server";
import {
  assertBodyWithinLimit,
  checkRateLimit,
  clientIpKey,
} from "@/lib/rate-limit";
import { findLeagueByJoinCode } from "@/lib/leagues/join-league";

/**
 * Public lookup for future mobile apps.
 * Does NOT enroll golfers or grant manager access.
 * Enrollment requires an authenticated golfer account (not implemented yet).
 */
export async function POST(request: Request) {
  const tooLarge = assertBodyWithinLimit(request, 4_096);
  if (tooLarge) return tooLarge;

  const rate = await checkRateLimit(
    `league-join-lookup:${clientIpKey(request)}`,
    20,
    60_000
  );
  if (!rate.ok) {
    return NextResponse.json(
      { ok: false, message: "Too many requests. Please wait a minute." },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSec) },
      }
    );
  }

  let body: { join_code?: string; player_id?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, message: "Invalid request body." },
      { status: 400 }
    );
  }

  try {
    const league = await findLeagueByJoinCode(body.join_code ?? "");
    if (body.player_id) {
      return NextResponse.json(
        {
          ok: false,
          message:
            "Golfer enrollment requires an authenticated FairCard golfer account. Manager sessions cannot join leagues.",
          league: {
            id: league.id,
            name: league.name,
            course_name: league.course_name,
          },
        },
        { status: 401 }
      );
    }

    return NextResponse.json({
      ok: true,
      league: {
        id: league.id,
        name: league.name,
        course_name: league.course_name,
        status: league.status,
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        message:
          error instanceof Error
            ? error.message
            : "Could not look up that join code.",
      },
      { status: 400 }
    );
  }
}
