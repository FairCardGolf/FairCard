import { PlaceholderPage } from "@/components/manager-hub/placeholder-page";

export const metadata = { title: "Tournament Detail | FairCard Manager Hub" };

export default async function TournamentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <PlaceholderPage
      title="Tournament management"
      description={`Detail view for tournament “${id}”.`}
      nextSteps={[
        "Manage field and formats",
        "Track round progress",
        "Publish leaderboard updates",
      ]}
    />
  );
}
