import { notFound, redirect } from "next/navigation";
import { PairingsEditor } from "@/components/manager-hub/leagues/pairings-editor";
import { getSession } from "@/lib/auth";
import { listPairingsForEvent } from "@/lib/leagues/pairings";
import {
  listActivePartnershipsForClubhouse,
  listLeaguePartnershipSelections,
} from "@/lib/partners/store";
import { getSupabaseAdmin } from "@/lib/supabase";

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

    let scheduleManaged = false;
    const supabase = getSupabaseAdmin();
    if (supabase) {
      const { count } = await supabase
        .from("league_event_matchups")
        .select("id", { count: "exact", head: true })
        .eq("league_event_id", eventId);
      scheduleManaged = (count ?? 0) > 0;
    }

    return (
      <PairingsEditor
        league={league}
        event={event}
        pairings={pairings}
        partnerships={partnerships}
        selectedPartnershipIds={selectedPartnershipIds}
        scheduleManaged={scheduleManaged}
      />
    );
  } catch {
    notFound();
  }
}
