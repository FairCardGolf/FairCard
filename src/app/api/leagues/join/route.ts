import { NextResponse } from "next/server";
import {
  assertBodyWithinLimit,
  checkRateLimit,
  clientIpKey,
} from "@/lib/rate-limit";
import {
  findLeagueByJoinCode,
  isLeagueJoinCodeJoinable,
  joinLeagueByCode,
  type GolferJoinIdentity,
} from "@/lib/leagues/join-league";
import { getSession } from "@/lib/auth";

/**
 * Join-code endpoint for future golfer mobile enrollment.
 *
 * Unauthenticated callers may only learn whether a code is currently
 * joinable — never league id, name, course, status, or player data.
 *
 * Private league details and enrollment require an authenticated golfer
 * identity (Authorization: Bearer <golfer-access-token> once issued).
 */
export async function POST(request: Request) {
  const tooLarge = assertBodyWithinLimit(request, 4_096);
  if (tooLarge) return tooLarge;

  const rate = await checkRateLimit(
    `league-join-lookup:${clientIpKey(request)}`,
    12,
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

  let body: {
    join_code?: string;
    enroll?: boolean;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, message: "Invalid request body." },
      { status: 400 }
    );
  }

  // Manager Hub sessions are not golfer enrollments.
  const managerSession = await getSession();
  if (managerSession) {
    return NextResponse.json(
      {
        ok: false,
        message:
          "Manager Hub sessions cannot look up or join leagues as golfers. Use an authenticated FairCard golfer account.",
      },
      { status: 403 }
    );
  }

  const golfer = await resolveAuthenticatedGolfer(request);

  try {
    if (!golfer) {
      const joinable = await isLeagueJoinCodeJoinable(body.join_code ?? "");
      if (!joinable) {
        return NextResponse.json(
          {
            ok: false,
            joinable: false,
            message: "That join code is not available.",
          },
          { status: 404 }
        );
      }
      return NextResponse.json({
        ok: true,
        joinable: true,
        message:
          "Join code is valid. Sign in with a FairCard golfer account to continue.",
      });
    }

    if (body.enroll) {
      const joined = await joinLeagueByCode(body.join_code ?? "", golfer);
      return NextResponse.json({
        ok: true,
        enrolled: true,
        league: {
          id: joined.leagueId,
          course_name: joined.courseName,
        },
      });
    }

    const league = await findLeagueByJoinCode(body.join_code ?? "");
    return NextResponse.json({
      ok: true,
      joinable: true,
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
        joinable: false,
        message:
          golfer && error instanceof Error
            ? error.message
            : "That join code is not available.",
      },
      { status: 400 }
    );
  }
}

/**
 * Placeholder for future golfer access tokens.
 * Returns null until the golfer mobile auth stack ships.
 * Does not invent golfers or accept unauthenticated player_id claims.
 */
async function resolveAuthenticatedGolfer(
  request: Request
): Promise<GolferJoinIdentity | null> {
  const auth = request.headers.get("authorization") ?? "";
  if (!auth.toLowerCase().startsWith("bearer ")) return null;

  // Future: validate golfer JWT / session and map to playerId + subscription.
  // Until then, bearer tokens are rejected so private fields stay protected.
  void auth;
  return null;
}
