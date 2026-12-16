import { notFound, redirect } from "next/navigation";
import { PairingsEditor } from "@/components/manager-hub/leagues/pairings-editor";
import { getSession } from "@/lib/auth";
import { listPairingsForEvent } from "@/lib/leagues/pairings";
import {
  listActivePartnershipsForClubhouse,
  listLeaguePartnershipSelections,
} from "@/lib/partners/store";

export const instant = false;

export const metadata = { title: "League Pairings | FairCard Manager Hub" };

export default async function LeagueEventPairingsPage({
  params,
}: {
  params: Promise<{ id: string; eventId: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { id, eventId } = await params;
  try {
    const { league, event, pairings } = await listPairingsForEvent(
      session,
      id,
      eventId
    );
    let partnerships: Awaited<
      ReturnType<typeof listActivePartnershipsForClubhouse>
    > = [];
    let selectedPartnershipIds: string[] = [];
    try {
      [partnerships, selectedPartnershipIds] = await Promise.all([
        listActivePartnershipsForClubhouse(session),
        listLeaguePartnershipSelections(session, id),
      ]);
    } catch (error) {
      console.error("pairings partners load:", error);
    }
    return (
      <PairingsEditor
        league={league}
        event={event}
        pairings={pairings}
        partnerships={partnerships}
        selectedPartnershipIds={selectedPartnershipIds}
      />
    );
  } catch {
    notFound();
  }
}
