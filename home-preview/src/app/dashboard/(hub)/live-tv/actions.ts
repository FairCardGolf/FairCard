"use server";

import { revalidatePath } from "next/cache";
import {
  requireClubhouseCapability,
  requireVerifiedManager,
} from "@/lib/auth/require-manager";
import {
  isStaffCapabilityRpcAvailable,
  isStandingsDisplayTokensTableAvailable,
  staffCapabilityMigrationMessage,
  standingsTvMigrationMessage,
} from "@/lib/auth/db-security";
import { createStandingsDisplayToken } from "@/lib/standings/tv-tokens";
import { getLeagueForManager, listLeaguesForManager } from "@/lib/leagues/store";
import { listTournamentsForManager } from "@/lib/tournaments/store";
import { assertSameOriginMutation } from "@/lib/live-scoring/security";

export type LiveTvFilter =
  | "current_leagues"
  | "past_leagues"
  | "current_tournaments"
  | "past_tournaments";

export type LiveTvCompetitionItem = {
  id: string;
  kind: "league" | "tournament";
  name: string;
  meta: string;
  status: string;
  statusLabel: string;
};

export type OpenLiveTvResult =
  | { ok: true; path: string }
  | { ok: false; message: string };

function pickLeagueEventId(
  events: Array<{ id: string; week_number: number; status: string }>,
  mode: "current" | "past"
): string | null {
  if (!events.length) return null;
  const sorted = [...events].sort((a, b) => a.week_number - b.week_number);
  if (mode === "past") {
    return (
      [...sorted].reverse().find((e) => e.status === "completed")?.id ??
      sorted[sorted.length - 1]?.id ??
      null
    );
  }
  return (
    sorted.find((e) => e.status === "scheduled")?.id ??
    [...sorted].reverse().find((e) => e.status === "completed")?.id ??
    sorted[0]?.id ??
    null
  );
}

export async function listLiveTvCompetitions(
  filter: LiveTvFilter,
  query: string
): Promise<LiveTvCompetitionItem[]> {
  const session = await requireVerifiedManager();
  const q = query.trim().toLowerCase();

  if (filter === "current_leagues" || filter === "past_leagues") {
    const leagues = await listLeaguesForManager(session);
    const items = leagues
      .filter((l) => {
        if (filter === "current_leagues") {
          return l.status === "active" || l.status === "upcoming";
        }
        return l.status === "completed";
      })
      .filter((l) => !q || l.name.toLowerCase().includes(q))
      .map((l) => ({
        id: l.id,
        kind: "league" as const,
        name: l.name,
        meta: `Season ${l.season_year}`,
        status: l.status,
        statusLabel:
          l.status === "active"
            ? "Active"
            : l.status === "upcoming"
              ? "Upcoming"
              : l.status === "completed"
                ? "Completed"
                : l.status,
      }));
    return items;
  }

  const tournaments = await listTournamentsForManager(session).catch(() => []);
  return tournaments
    .filter((t) => {
      if (filter === "current_tournaments") {
        return t.status === "active" || t.status === "upcoming";
      }
      return t.status === "completed";
    })
    .filter((t) => !q || t.name.toLowerCase().includes(q))
    .map((t) => ({
      id: t.id,
      kind: "tournament" as const,
      name: t.name,
      meta: t.start_date
        ? new Date(t.start_date + "T12:00:00").toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
            year: "numeric",
          })
        : "Tournament",
      status: t.status,
      statusLabel:
        t.status === "active"
          ? "Active"
          : t.status === "upcoming"
            ? "Upcoming"
            : t.status === "completed"
              ? "Completed"
              : t.status,
    }));
}

/** Create a secure display link and return the TV path for the selected competition. */
export async function openLiveTvDisplayAction(input: {
  kind: "league" | "tournament";
  id: string;
  filter: LiveTvFilter;
}): Promise<OpenLiveTvResult> {
  try {
    await assertSameOriginMutation();
    const session = await requireVerifiedManager();

    if (!(await isStaffCapabilityRpcAvailable())) {
      return { ok: false, message: staffCapabilityMigrationMessage() };
    }
    if (!(await isStandingsDisplayTokensTableAvailable())) {
      return { ok: false, message: standingsTvMigrationMessage() };
    }

    if (input.kind === "league") {
      await requireClubhouseCapability(session, "leagues.manage");
      const league = await getLeagueForManager(session, input.id);
      if (!league) return { ok: false, message: "League not found." };

      const mode =
        input.filter === "past_leagues" ? "past" : ("current" as const);
      const eventId = pickLeagueEventId(league.events ?? [], mode);
      if (!eventId) {
        return {
          ok: false,
          message: "This league has no weeks scheduled yet.",
        };
      }

      const created = await createStandingsDisplayToken(session, {
        competitionType: "league_week",
        leagueId: league.id,
        leagueEventId: eventId,
        basis:
          league.scoring_format === "points"
            ? "points"
            : league.scoring_basis === "net"
              ? "net"
              : "gross",
        rotateSeconds: 12,
        label: `Live TV · ${league.name}`,
      });
      revalidatePath("/dashboard/standings");
      revalidatePath("/dashboard/live-tv");
      return { ok: true, path: created.path };
    }

    await requireClubhouseCapability(session, "tournaments.manage");
    const tournaments = await listTournamentsForManager(session);
    const tournament = tournaments.find((t) => t.id === input.id);
    if (!tournament) return { ok: false, message: "Tournament not found." };

    const created = await createStandingsDisplayToken(session, {
      competitionType: "tournament",
      tournamentId: tournament.id,
      basis:
        tournament.tournament_format === "stableford"
          ? "points"
          : tournament.scoring_basis === "net"
            ? "net"
            : "gross",
      rotateSeconds: 12,
      label: `Live TV · ${tournament.name}`,
    });
    revalidatePath("/dashboard/standings");
    revalidatePath("/dashboard/live-tv");
    return { ok: true, path: created.path };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "Could not open Live TV display.",
    };
  }
}
