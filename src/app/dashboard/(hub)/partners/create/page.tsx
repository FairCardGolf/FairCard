import { redirect } from "next/navigation";
import { CreatePartnershipForm } from "@/components/manager-hub/partners/create-partnership-form";
import { getSession } from "@/lib/auth";
import { listClubhousePlayersForManager } from "@/lib/clubhouse/golfers";
import type { PartnershipGolfer } from "@/lib/partners/types";

export const instant = false;

export const metadata = {
  title: "Create Partners | FairCard Manager Hub",
};

export default async function CreatePartnersPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const players = await listClubhousePlayersForManager(session);
  const golfers: PartnershipGolfer[] = players
    .filter((p) => p.membership.status === "active")
    .map((p) => ({
      id: p.golfer.id,
      first_name: p.golfer.first_name,
      last_name: p.golfer.last_name,
    }));
  return <CreatePartnershipForm golfers={golfers} />;
}
