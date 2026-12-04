import { PlaceholderPage } from "@/components/manager-hub/placeholder-page";

export const metadata = { title: "Scoring | FairCard Manager Hub" };

export default function ScoringPage() {
  return (
    <PlaceholderPage
      title="Scoring & Pairings"
      description="Create pairings, assign tee times, and enter or monitor live scores."
      nextSteps={[
        "Select registered golfers and build groups",
        "Assign starting holes and tee times",
        "Auto-generate or manually rearrange pairings",
        "Publish pairings and monitor live group scoring",
        "Enforce group-only score entry and subscription eligibility on the backend",
      ]}
    />
  );
}
