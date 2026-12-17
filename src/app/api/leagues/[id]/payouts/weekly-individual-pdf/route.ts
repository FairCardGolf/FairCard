import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { requireClubhouseCapability } from "@/lib/auth/require-manager";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { buildWeeklyIndividualPayoutsPdf } from "@/lib/leagues/pdf-payouts";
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
  const clubhouse = await resolveClubhouseForManager(session);
  const pot = await getLeaguePrizePot(session, leagueId);
  const event = (league.events ?? []).find((e) => e.id === eventId);
  if (!event) {
    return NextResponse.json({ error: "Event not found" }, { status: 404 });
  }

  const supabase = getSupabaseAdmin();
  const rows: Array<{
    position: number;
    flightLabel: string;
    golferName: string;
    handicap: number | null;
    gross: number | null;
    net: number | null;
    prizeDollars: number;
  }> = [];

  if (supabase) {
    const { data: records } = await supabase
      .from("league_payout_records")
      .select("golfer_id, flight_index, amount_cents")
      .eq("league_event_id", eventId)
      .order("flight_index", { ascending: true });
    const golferIds = [
      ...new Set(
        (records ?? [])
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
    const byFlight = new Map<number, typeof rows>();
    for (const r of records ?? []) {
      if (!r.golfer_id) continue;
      const flight = Number(r.flight_index ?? 0);
      const list = byFlight.get(flight) ?? [];
      const id = String(r.golfer_id);
      const hcp = hcpById.get(id) ?? null;
      const gross = grossById.get(id) ?? null;
      list.push({
        position: list.length + 1,
        flightLabel: `Flight ${flight + 1}`,
        golferName: nameById.get(id) ?? id.slice(0, 8),
        handicap: hcp,
        gross,
        net: gross != null && hcp != null ? gross - hcp : null,
        prizeDollars: Math.floor(Number(r.amount_cents ?? 0) / 100),
      });
      byFlight.set(flight, list);
    }
    for (const list of byFlight.values()) rows.push(...list);
  }

  const awarded = pot?.awarded_dollars ?? 0;
  const starting = pot?.total_pot_dollars ?? 0;
  const remaining = pot?.remaining_dollars ?? 0;
  const weekly = pot?.weekly_budget_dollars ?? 0;
  const weekAwarded = rows.reduce((s, r) => s + r.prizeDollars, 0);
  const retained = Math.max(0, weekly - weekAwarded);

  const bytes = await buildWeeklyIndividualPayoutsPdf({
    clubhouseName: clubhouse?.name ?? league.course_name,
    leagueName: league.name,
    weekNumber: event.week_number,
    eventDate: event.event_date,
    startingFund: starting,
    weeklyBudget: weekly,
    awarded: weekAwarded,
    retained,
    remainingFund: remaining,
    rows,
  });

  return new NextResponse(Buffer.from(bytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="week-${event.week_number}-individual-payouts.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
