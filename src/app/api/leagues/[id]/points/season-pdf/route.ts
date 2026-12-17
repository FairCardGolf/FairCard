import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { requireClubhouseCapability } from "@/lib/auth/require-manager";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { listLeagueDivisions } from "@/lib/leagues/divisions";
import { buildSeasonPointsPdf } from "@/lib/leagues/pdf-points";
import { getLeagueForManager } from "@/lib/leagues/store";
import { loadDivisionStandings } from "@/lib/leagues/standings";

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
  const divisionId = url.searchParams.get("divisionId");

  const league = await getLeagueForManager(session, leagueId);
  if (!league) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const clubhouse = await resolveClubhouseForManager(session);
  const rows = await loadDivisionStandings(
    session,
    leagueId,
    divisionId || null
  );
  let divisionName: string | null = null;
  if (divisionId) {
    const divisions = await listLeagueDivisions(session, leagueId);
    divisionName = divisions.find((d) => d.id === divisionId)?.name ?? null;
  }

  const weekCount = Math.max(
    league.scheduled_weeks,
    ...(league.events ?? []).map((e) => e.week_number),
    1
  );

  const bytes = await buildSeasonPointsPdf({
    clubhouseName: clubhouse?.name ?? league.course_name,
    leagueName: league.name,
    divisionName,
    weekCount,
    rows,
  });

  return new NextResponse(Buffer.from(bytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${league.season_year}-season-points.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
