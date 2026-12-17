import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { requireClubhouseCapability } from "@/lib/auth/require-manager";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { listLeagueDivisions } from "@/lib/leagues/divisions";
import {
  buildWeeklyCombinedResultsPdf,
  type CombinedWeeklyIndividualRow,
  type CombinedWeeklyTeamRow,
} from "@/lib/leagues/pdf-payouts";
import { getLeaguePrizePot } from "@/lib/leagues/prize-pot";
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
  if (!eventId) {
    return NextResponse.json({ error: "eventId required" }, { status: 400 });
  }

  const league = await getLeagueForManager(session, leagueId);
  if (!league) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const event = (league.events ?? []).find((e) => e.id === eventId);
  if (!event) {
    return NextResponse.json({ error: "Event not found" }, { status: 404 });
  }

  const clubhouse = await resolveClubhouseForManager(session);
  const pot = await getLeaguePrizePot(session, leagueId);
  const divisions = await listLeagueDivisions(session, leagueId);
  const divName = (id: string | null) =>
    id ? divisions.find((d) => d.id === id)?.name ?? "Division" : "League";

  const supabase = getSupabaseAdmin();
  const individualRows: CombinedWeeklyIndividualRow[] = [];
  const teamRows: CombinedWeeklyTeamRow[] = [];
  let individualAwarded = 0;
  let teamAwarded = 0;

  if (supabase) {
    const { data: indivRecords } = await supabase
      .from("league_payout_records")
      .select("golfer_id, flight_index, amount_cents")
      .eq("league_event_id", eventId)
      .not("golfer_id", "is", null)
      .is("league_team_id", null)
      .order("flight_index", { ascending: true });

    const golferIds = [
      ...new Set(
        (indivRecords ?? [])
          .map((r) => (r.golfer_id ? String(r.golfer_id) : ""))
          .filter(Boolean)
      ),
    ];
    const nameById = new Map<string, string>();
    const hcpById = new Map<string, number>();
    const grossById = new Map<string, number>();
    if (golferIds.length) {
      const { data: golfers } = await supabase
        .from("golfers")
        .select("id, first_name, last_name")
        .in("id", golferIds);
      for (const g of golfers ?? []) {
        nameById.set(
          String(g.id),
          `${g.first_name ?? ""} ${g.last_name ?? ""}`.trim()
        );
      }
      const { data: snaps } = await supabase
        .from("league_event_handicap_snapshots")
        .select("golfer_id, payout_playing_handicap, playing_handicap")
        .eq("league_event_id", eventId)
        .in("golfer_id", golferIds);
      for (const s of snaps ?? []) {
        if (!s.golfer_id) continue;
        const h =
          s.payout_playing_handicap != null
            ? Number(s.payout_playing_handicap)
            : s.playing_handicap != null
              ? Number(s.playing_handicap)
              : null;
        if (h != null) hcpById.set(String(s.golfer_id), h);
      }
      const { data: cards } = await supabase
        .from("league_scorecards")
        .select("golfer_id, gross_total")
        .eq("league_event_id", eventId)
        .in("golfer_id", golferIds);
      for (const c of cards ?? []) {
        if (c.golfer_id && c.gross_total != null) {
          grossById.set(String(c.golfer_id), Number(c.gross_total));
        }
      }
    }

    const { data: flightRow } = await supabase
      .from("league_week_flights")
      .select("assignments")
      .eq("league_event_id", eventId)
      .maybeSingle();
    const assignments = Array.isArray(flightRow?.assignments)
      ? (flightRow?.assignments as Array<{
          flightIndex?: number;
          golferIds?: string[];
        }>)
      : [];
    const rangeByFlight = new Map<number, string>();
    for (const a of assignments) {
      const idx = Number(a.flightIndex ?? 0);
      const ids = a.golferIds ?? [];
      const hcps = ids
        .map((id) => hcpById.get(id))
        .filter((n): n is number => n != null);
      if (hcps.length) {
        const lo = Math.min(...hcps);
        const hi = Math.max(...hcps);
        rangeByFlight.set(idx, `${lo.toFixed(1)}–${hi.toFixed(1)}`);
      }
    }

    const byFlight = new Map<number, CombinedWeeklyIndividualRow[]>();
    for (const r of indivRecords ?? []) {
      if (!r.golfer_id) continue;
      const flight = Number(r.flight_index ?? 0);
      const id = String(r.golfer_id);
      const hcp = hcpById.get(id) ?? null;
      const gross = grossById.get(id) ?? null;
      const prize = Math.floor(Number(r.amount_cents ?? 0) / 100);
      individualAwarded += prize;
      const list = byFlight.get(flight) ?? [];
      list.push({
        flightNumber: flight + 1,
        handicapRange: rangeByFlight.get(flight) ?? "",
        position: list.length + 1,
        golferName: nameById.get(id) ?? id.slice(0, 8),
        gross,
        handicap: hcp,
        net: gross != null && hcp != null ? gross - hcp : null,
        prizeDollars: prize,
      });
      byFlight.set(flight, list);
    }
    for (const list of [...byFlight.entries()].sort((a, b) => a[0] - b[0])) {
      individualRows.push(...list[1]);
    }

    const { data: teamRecords } = await supabase
      .from("league_payout_records")
      .select("league_team_id, division_id, amount_cents, notes")
      .eq("league_event_id", eventId)
      .not("league_team_id", "is", null)
      .order("amount_cents", { ascending: false });

    for (const r of teamRecords ?? []) {
      if (!r.league_team_id) continue;
      const prize = Math.floor(Number(r.amount_cents ?? 0) / 100);
      teamAwarded += prize;
      let meta: Record<string, unknown> = {};
      try {
        meta = r.notes ? JSON.parse(String(r.notes)) : {};
      } catch {
        meta = {};
      }
      const attribution = meta.attribution as
        | {
            memberShares?: Array<{
              displayName: string;
              amountDollars: number;
            }>;
            substituteNotes?: string[];
          }
        | undefined;
      const memberShareLabels = (attribution?.memberShares ?? []).map(
        (s) => `${s.displayName} $${s.amountDollars}`
      );
      const subNote = (attribution?.substituteNotes ?? [])[0] ?? null;
      teamRows.push({
        divisionName: divName(
          r.division_id ? String(r.division_id) : null
        ),
        position: Number(meta.position ?? teamRows.length + 1),
        partnershipLabel: String(
          meta.partnershipLabel ?? String(r.league_team_id).slice(0, 8)
        ),
        substituteNote: subNote,
        combinedGross:
          meta.combinedGross != null ? Number(meta.combinedGross) : null,
        combinedHandicap:
          meta.combinedHandicap != null ? Number(meta.combinedHandicap) : null,
        combinedNet:
          meta.combinedNet != null ? Number(meta.combinedNet) : null,
        teamPrizeDollars: prize,
        memberShareLabels,
      });
    }
  }

  const weeklyBudget = pot?.weekly_budget_dollars ?? 0;
  const weeklyTotal = individualAwarded + teamAwarded;
  const weeklyUnallocated = Math.max(0, weeklyBudget - weeklyTotal);

  const bytes = await buildWeeklyCombinedResultsPdf({
    clubhouseName: clubhouse?.name ?? league.course_name,
    leagueName: league.name,
    seasonYear: league.season_year,
    weekNumber: event.week_number,
    eventDate: event.event_date,
    startingFund: pot?.total_pot_dollars ?? 0,
    weeklyBudget,
    individualAwarded,
    teamAwarded,
    weeklyUnallocated,
    remainingSeasonFund: pot?.remaining_dollars ?? 0,
    individualRows,
    teamRows,
  });

  return new NextResponse(Buffer.from(bytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="week-${event.week_number}-league-results.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
