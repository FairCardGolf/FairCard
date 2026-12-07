import { notFound, redirect } from "next/navigation";
import { TournamentForm } from "@/components/manager-hub/tournaments/tournament-form";
import { getSession } from "@/lib/auth";
import { getTournamentForManager } from "@/lib/tournaments/store";

export const instant = false;

export const metadata = { title: "Edit Tournament | FairCard Manager Hub" };

export default async function EditTournamentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { id } = await params;
  const tournament = await getTournamentForManager(session, id);
  if (!tournament) notFound();

  return (
    <TournamentForm
      mode="edit"
      courseName={session.course_name}
      tournament={tournament}
    />
  );
}
