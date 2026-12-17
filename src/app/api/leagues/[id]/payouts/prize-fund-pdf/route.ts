import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { requireClubhouseCapability } from "@/lib/auth/require-manager";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { buildPrizeFundSummaryPdf } from "@/lib/leagues/pdf-payouts";
import { getLeaguePrizePot } from "@/lib/leagues/prize-pot";
import { getLeagueForManager } from "@/lib/leagues/store";
import { getSupabaseAdmin } from "@/lib/supabase";

export const instant = false;

export async function GET(
  _request: Request,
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
  const league = await getLeagueForManager(session, leagueId);
  if (!league) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const clubhouse = await resolveClubhouseForManager(session);
  const pot = await getLeaguePrizePot(session, leagueId);
  const supabase = getSupabaseAdmin();

  const weeks: Array<{
    weekNumber: number;
    eventDate: string;
    budget: number;
    awarded: number;
    retained: number;
  }> = [];

  if (supabase && pot) {
    const events = [...(league.events ?? [])].sort(
      (a, b) => a.week_number - b.week_number
    );
    for (const event of events) {
      const { data: records } = await supabase
        .from("league_payout_records")
        .select("amount_cents")
        .eq("league_event_id", event.id)
        .eq("prize_pot_id", pot.id);
      const awarded = (records ?? []).reduce(
        (s, r) => s + Math.floor(Number(r.amount_cents ?? 0) / 100),
        0
      );
      if (awarded <= 0 && !event.finalized_at) continue;
      const budget = pot.weekly_budget_dollars;
      weeks.push({
        weekNumber: event.week_number,
        eventDate: event.event_date,
        budget,
        awarded,
        retained: Math.max(0, budget - awarded),
      });
    }
  }

  const starting = pot?.total_pot_dollars ?? 0;
  const awarded = pot?.awarded_dollars ?? 0;
  const remaining = pot?.remaining_dollars ?? 0;
  const weekly = pot?.weekly_budget_dollars ?? 0;
  const retained = Math.max(0, starting - awarded - remaining);

  const bytes = await buildPrizeFundSummaryPdf({
    clubhouseName: clubhouse?.name ?? league.course_name,
    leagueName: league.name,
    seasonYear: league.season_year,
    startingFund: starting,
    weeklyBudget: weekly,
    awarded,
    remaining,
    retained,
    weeks,
  });

  return new NextResponse(Buffer.from(bytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${league.season_year}-prize-fund.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
