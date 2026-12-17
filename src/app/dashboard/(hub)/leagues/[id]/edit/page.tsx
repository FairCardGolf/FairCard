import { notFound, redirect } from "next/navigation";
import { LeagueForm } from "@/components/manager-hub/leagues/league-form";
import { getSession } from "@/lib/auth";
import { getLeaguePointsSettings } from "@/lib/leagues/points-settings";
import { getLeaguePrizePot } from "@/lib/leagues/prize-pot";
import { getLeagueForManager } from "@/lib/leagues/store";

export const instant = false;

export const metadata = { title: "Edit League | FairCard Manager Hub" };

export default async function EditLeaguePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { id } = await params;
  const league = await getLeagueForManager(session, id);
  if (!league) notFound();

  const pointsSettings = await getLeaguePointsSettings(session, id, null);
  let prizePot = null;
  try {
    prizePot = await getLeaguePrizePot(session, id);
  } catch {
    prizePot = null;
  }

  return (
    <LeagueForm
      mode="edit"
      courseName={session.course_name}
      league={league}
      initialPointsSettings={pointsSettings}
      initialPrizePot={prizePot}
    />
  );
}
