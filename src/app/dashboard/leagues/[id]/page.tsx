import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { LeagueDetail } from "@/components/manager-hub/leagues/league-detail";
import { getSession } from "@/lib/auth";
import { getLeagueForManager } from "@/lib/leagues/store";

export const instant = false;

export const metadata = { title: "Manage League | FairCard Manager Hub" };

export default async function LeagueDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { id } = await params;
  const league = await getLeagueForManager(session, id);
  if (!league) notFound();

  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl text-sm text-slate-500">
          Loading league…
        </div>
      }
    >
      <LeagueDetail league={league} />
    </Suspense>
  );
}
