import { notFound, redirect } from "next/navigation";
import { CloneLeagueWizard } from "@/components/manager-hub/leagues/clone-league-wizard";
import { getSession } from "@/lib/auth";
import { getLeagueForManager } from "@/lib/leagues/store";

export const instant = false;

export const metadata = { title: "Clone League | FairCard Manager Hub" };

export default async function CloneLeaguePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { id } = await params;
  const league = await getLeagueForManager(session, id);
  if (!league) notFound();

  return <CloneLeagueWizard source={league} />;
}
