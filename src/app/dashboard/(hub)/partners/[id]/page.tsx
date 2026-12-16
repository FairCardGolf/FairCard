import { notFound, redirect } from "next/navigation";
import { EditPartnershipForm } from "@/components/manager-hub/partners/edit-partnership-form";
import { getSession } from "@/lib/auth";
import { listClubhousePlayersForManager } from "@/lib/clubhouse/golfers";
import { getPartnershipForManager } from "@/lib/partners/store";
import type { PartnershipGolfer } from "@/lib/partners/types";

export const instant = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return { title: `Partnership | FairCard Manager Hub` };
}

export default async function PartnershipDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { id } = await params;
  const partnership = await getPartnershipForManager(session, id);
  if (!partnership) notFound();
  const players = await listClubhousePlayersForManager(session);
  const golfers: PartnershipGolfer[] = players
    .filter((p) => p.membership.status === "active")
    .map((p) => ({
      id: p.golfer.id,
      first_name: p.golfer.first_name,
      last_name: p.golfer.last_name,
    }));
  return (
    <EditPartnershipForm partnership={partnership} golfers={golfers} />
  );
}
