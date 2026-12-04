import { PlaceholderPage } from "@/components/manager-hub/placeholder-page";

export const metadata = { title: "Standings | FairCard Manager Hub" };

export default function StandingsPage() {
  return (
    <PlaceholderPage
      title="Standings"
      description="Full league and tournament standings will update automatically as scores are entered."
      nextSteps={[
        "Live points and ranking tables",
        "Movement indicators",
        "Export and share results",
      ]}
    />
  );
}
