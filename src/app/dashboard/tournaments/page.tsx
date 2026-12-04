import { PlaceholderPage } from "@/components/manager-hub/placeholder-page";

export const metadata = { title: "Tournaments | FairCard Manager Hub" };

export default function TournamentsPage() {
  return (
    <PlaceholderPage
      title="Tournaments"
      description="Run club championships and special events."
      nextSteps={[
        "Create tournament brackets and formats",
        "Track field size and rounds",
        "Publish results",
      ]}
    />
  );
}
