import { redirect } from "next/navigation";
import { TournamentForm } from "@/components/manager-hub/tournaments/tournament-form";
import { getSession } from "@/lib/auth";

export const instant = false;

export const metadata = { title: "Create Tournament | FairCard Manager Hub" };

export default async function CreateTournamentPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  return (
    <TournamentForm mode="create" courseName={session.course_name} />
  );
}
