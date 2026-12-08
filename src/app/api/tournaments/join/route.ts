import { NextResponse } from "next/server";
import {
  assertBodyWithinLimit,
  checkRateLimit,
  clientIpKey,
} from "@/lib/rate-limit";
import {
  findTournamentByJoinCode,
  isTournamentJoinCodeJoinable,
  joinTournamentByCode,
} from "@/lib/tournaments/join-tournament";
import type { GolferJoinIdentity } from "@/lib/leagues/join-league";
import { getSession } from "@/lib/auth";

/**
 * Tournament join-code endpoint for future golfer mobile enrollment.
 *
 * Unauthenticated callers may only learn whether a code is currently
 * joinable — never tournament id, name, course, status, or player data.
 */
export async function POST(request: Request) {
  const tooLarge = assertBodyWithinLimit(request, 4_096);
  if (tooLarge) return tooLarge;

  const rate = await checkRateLimit(
    `tournament-join-lookup:${clientIpKey(request)}`,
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

  const managerSession = await getSession();
  if (managerSession) {
    return NextResponse.json(
      {
        ok: false,
        message:
          "Manager Hub sessions cannot look up or join tournaments as golfers. Use an authenticated FairCard golfer account.",
      },
      { status: 403 }
    );
  }

  const golfer = await resolveAuthenticatedGolfer(request);

  try {
    if (!golfer) {
      const joinable = await isTournamentJoinCodeJoinable(body.join_code ?? "");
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
      const joined = await joinTournamentByCode(body.join_code ?? "", golfer);
      return NextResponse.json({
        ok: true,
        enrolled: true,
        tournament: {
          id: joined.tournamentId,
          course_name: joined.courseName,
        },
      });
    }

    const tournament = await findTournamentByJoinCode(body.join_code ?? "");
    return NextResponse.json({
      ok: true,
      joinable: true,
      tournament: {
        id: tournament.id,
        name: tournament.name,
        course_name: tournament.course_name,
        status: tournament.status,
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

async function resolveAuthenticatedGolfer(
  request: Request
): Promise<GolferJoinIdentity | null> {
  const auth = request.headers.get("authorization") ?? "";
  if (!auth.toLowerCase().startsWith("bearer ")) return null;
  void auth;
  return null;
}
