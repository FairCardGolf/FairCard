import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";

export const instant = false;

export const metadata = { title: "League Schedule | FairCard Manager Hub" };

/**
 * Legacy Pairings bookmarks redirect to Schedule.
 * Pairing records and atomic Schedule→Pairings sync remain unchanged.
 */
export default async function LeagueEventPairingsRedirectPage({
  params,
}: {
  params: Promise<{ id: string; eventId: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { id, eventId } = await params;
  redirect(
    `/dashboard/leagues/${id}?tab=schedule&eventId=${encodeURIComponent(eventId)}`
  );
}
