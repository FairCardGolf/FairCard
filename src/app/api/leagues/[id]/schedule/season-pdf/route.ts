import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { requireClubhouseCapability } from "@/lib/auth/require-manager";
import { getLeagueForManager } from "@/lib/leagues/store";
import { buildFullSeasonSchedulePdf } from "@/lib/schedule/pdf-season";
import { buildFullSeasonView } from "@/lib/schedule/store";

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

  const view = await buildFullSeasonView(session, leagueId);
  const bytes = await buildFullSeasonSchedulePdf(view);

  return new NextResponse(Buffer.from(bytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${league.season_year}-season-schedule.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
