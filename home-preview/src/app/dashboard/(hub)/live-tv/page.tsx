import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { LiveTvPageClient } from "@/components/manager-hub/standings/live-tv-page";
import {
  listLiveTvCompetitions,
  type LiveTvFilter,
} from "@/app/dashboard/live-tv/actions";

export const instant = false;

export const metadata = {
  title: "Live TV Standings | FairCard Manager Hub",
};

export default async function LiveTvPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const initialFilter: LiveTvFilter = "current_leagues";
  const initialItems = await listLiveTvCompetitions(initialFilter, "");

  return (
    <div className="px-4 py-6 sm:px-6 lg:px-8">
      <LiveTvPageClient
        initialItems={initialItems}
        initialFilter={initialFilter}
      />
    </div>
  );
}
