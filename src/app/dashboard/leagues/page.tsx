import { PlaceholderPage } from "@/components/manager-hub/placeholder-page";

export const metadata = { title: "Leagues | FairCard Manager Hub" };

export default function LeaguesPage() {
  return (
    <PlaceholderPage
      title="Leagues"
      description="Create and manage weekly leagues for your course."
      nextSteps={[
        "Create and edit league formats",
        "Schedule weekly rounds",
        "Open a league detail page from the dashboard cards",
      ]}
    />
  );
}
