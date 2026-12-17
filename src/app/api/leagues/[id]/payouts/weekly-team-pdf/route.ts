import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { requireClubhouseCapability } from "@/lib/auth/require-manager";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { listLeagueDivisions } from "@/lib/leagues/divisions";
import { buildWeeklyTeamPayoutsPdf } from "@/lib/leagues/pdf-payouts";
import { getLeagueForManager } from "@/lib/leagues/store";
import { getSupabaseAdmin } from "@/lib/supabase";

export const instant = false;

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    await requireClubhouseCapability(session, "leagues.manage");
  } catch {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id: leagueId } = await context.params;
  const url = new URL(request.url);
  const eventId = url.searchParams.get("eventId");
  const divisionId = url.searchParams.get("divisionId");
  if (!eventId) {
    return NextResponse.json({ error: "eventId required" }, { status: 400 });
  }

  const league = await getLeagueForManager(session, leagueId);
  if (!league) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const clubhouse = await resolveClubhouseForManager(session);
  const event = (league.events ?? []).find((e) => e.id === eventId);
  if (!event) {
    return NextResponse.json({ error: "Event not found" }, { status: 404 });
  }

  const divisions = await listLeagueDivisions(session, leagueId);
  const divisionName = divisionId
    ? divisions.find((d) => d.id === divisionId)?.name ?? null
    : null;

  const supabase = getSupabaseAdmin();
  const rows: Array<{
    position: number;
    divisionName: string | null;
    teamLabel: string;
    combinedGross: number | null;
    combinedHandicap: number | null;
    combinedNet: number | null;
    prizeDollars: number;
  }> = [];

  if (supabase) {
    // Team payouts reuse league_payout_records with league_team_id set.
    let q = supabase
      .from("league_payout_records")
      .select("league_team_id, division_id, amount_cents, notes")
      .eq("league_event_id", eventId)
      .not("league_team_id", "is", null);
    if (divisionId) q = q.eq("division_id", divisionId);
    const { data: records } = await q.order("amount_cents", {
      ascending: false,
    });
    const teamIds = [
      ...new Set(
        (records ?? [])
          .map((r) => (r.league_team_id ? String(r.league_team_id) : ""))
          .filter(Boolean)
      ),
    ];
    const labelByTeam = new Map<string, string>();
    if (teamIds.length) {
      const { data: teams } = await supabase
        .from("league_teams")
        .select("id, display_name, team_number")
        .in("id", teamIds);
      for (const t of teams ?? []) {
        labelByTeam.set(
          String(t.id),
          String(t.display_name ?? `Team ${t.team_number ?? ""}`).trim()
        );
      }
    }
    let position = 0;
    for (const r of records ?? []) {
      if (!r.league_team_id) continue;
      position += 1;
      const id = String(r.league_team_id);
      const div =
        r.division_id != null
          ? divisions.find((d) => d.id === String(r.division_id))?.name ?? null
          : divisionName;
      let combinedGross: number | null = null;
      let combinedHandicap: number | null = null;
      let combinedNet: number | null = null;
      try {
        const meta = r.notes ? JSON.parse(String(r.notes)) : null;
        if (meta && typeof meta === "object") {
          if (meta.combinedGross != null)
            combinedGross = Number(meta.combinedGross);
          if (meta.combinedHandicap != null)
            combinedHandicap = Number(meta.combinedHandicap);
          if (meta.combinedNet != null) combinedNet = Number(meta.combinedNet);
        }
      } catch {
        /* notes may be free text */
      }
      rows.push({
        position,
        divisionName: div,
        teamLabel: labelByTeam.get(id) ?? id.slice(0, 8),
        combinedGross,
        combinedHandicap,
        combinedNet,
        prizeDollars: Math.floor(Number(r.amount_cents ?? 0) / 100),
      });
    }
  }

  const bytes = await buildWeeklyTeamPayoutsPdf({
    clubhouseName: clubhouse?.name ?? league.course_name,
    leagueName: league.name,
    weekNumber: event.week_number,
    eventDate: event.event_date,
    scopeLabel: divisionName ?? "All divisions / league-wide",
    rows,
  });

  return new NextResponse(Buffer.from(bytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="week-${event.week_number}-team-payouts.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
