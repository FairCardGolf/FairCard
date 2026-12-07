import { redirect } from "next/navigation";
import { TournamentForm } from "@/components/manager-hub/tournaments/tournament-form";
import { getSession } from "@/lib/auth";
import {
  getCompetitionDefaults,
  listConfiguredTees,
} from "@/lib/settings/store";

export const instant = false;

export const metadata = { title: "Create Tournament | FairCard Manager Hub" };

export default async function CreateTournamentPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const [tees, defaults] = await Promise.all([
    listConfiguredTees(session).catch(() => []),
    getCompetitionDefaults(session).catch(() => null),
  ]);
  const defaultTee = tees.find((t) => t.id === defaults?.default_tee_id);

  return (
    <TournamentForm
      mode="create"
      courseName={session.course_name}
      configuredTees={tees}
      competitionDefaults={
        defaults
          ? {
              ...defaults,
              default_tee_name: defaultTee?.name ?? null,
            }
          : undefined
      }
    />
  );
}
