import { loadTvDisplayPayload } from "@/lib/standings/tv-payload";
import { TvStandingsClient } from "@/components/manager-hub/standings/tv-standings";

export const instant = false;

export const metadata = {
  title: "FairCard Clubhouse Display",
  robots: { index: false, follow: false },
};

export default async function StandingsTvPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const payload = await loadTvDisplayPayload(token);

  // Always render the TV shell — invalid/revoked tokens show Display unavailable.
  return <TvStandingsClient token={token} initial={payload} />;
}
