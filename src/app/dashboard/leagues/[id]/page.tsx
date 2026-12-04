import { PlaceholderPage } from "@/components/manager-hub/placeholder-page";

export const metadata = { title: "League Detail | FairCard Manager Hub" };

export default async function LeagueDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <PlaceholderPage
      title="League management"
      description={`Detail view for league “${id}”. Pairings, live scoring, and standings for this league will live here.`}
      nextSteps={[
        "Create weekly pairings and tee times",
        "Publish pairings to the golfer app",
        "Monitor group live scoring",
      ]}
    />
  );
}
