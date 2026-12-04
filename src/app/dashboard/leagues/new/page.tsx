import { redirect } from "next/navigation";
import { LeagueForm } from "@/components/manager-hub/leagues/league-form";
import { getSession } from "@/lib/auth";

export const instant = false;

export const metadata = { title: "Create League | FairCard Manager Hub" };

export default async function CreateLeaguePage() {
  const session = await getSession();
  if (!session) redirect("/login");

  return (
    <LeagueForm mode="create" courseName={session.course_name} />
  );
}
