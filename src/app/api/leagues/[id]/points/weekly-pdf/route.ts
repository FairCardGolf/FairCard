import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { requireClubhouseCapability } from "@/lib/auth/require-manager";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { courseSideLabel } from "@/lib/leagues/course-sides";
import { listLeagueDivisions } from "@/lib/leagues/divisions";
import { buildWeeklyPointsPdf } from "@/lib/leagues/pdf-points";
import { getLeagueForManager } from "@/lib/leagues/store";
import { loadWeeklyMatchPoints } from "@/lib/leagues/standings";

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
  const data = await loadWeeklyMatchPoints(
    session,
    leagueId,
    eventId,
    divisionId || null
  );
  let divisionName: string | null = null;
  if (divisionId) {
    const divisions = await listLeagueDivisions(session, leagueId);
    divisionName = divisions.find((d) => d.id === divisionId)?.name ?? null;
  }

  const bytes = await buildWeeklyPointsPdf({
    clubhouseName: clubhouse?.name ?? league.course_name,
    leagueName: league.name,
    divisionName,
    weekNumber: data.event.week_number,
    eventDate: data.event.event_date,
    courseSideLabel: data.event.course_side
      ? courseSideLabel(
          data.event.course_side as "front_nine" | "back_nine" | "full_course"
        )
      : null,
    statusLabel: data.event.competition_phase || data.event.status,
    rows: data.rows,
  });

  return new NextResponse(Buffer.from(bytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="week-${data.event.week_number}-points.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
