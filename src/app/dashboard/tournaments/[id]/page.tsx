import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { TournamentDetail } from "@/components/manager-hub/tournaments/tournament-detail";
import { getSession } from "@/lib/auth";
import { getTournamentForManager } from "@/lib/tournaments/store";

export const instant = false;

export const metadata = { title: "Manage Tournament | FairCard Manager Hub" };

export default async function TournamentDetailPage({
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
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl text-sm text-slate-500">
          Loading tournament…
        </div>
      }
    >
      <TournamentDetail tournament={tournament} />
    </Suspense>
  );
}
