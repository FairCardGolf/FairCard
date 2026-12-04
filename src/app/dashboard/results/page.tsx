import { PlaceholderPage } from "@/components/manager-hub/placeholder-page";

export const metadata = { title: "Results | FairCard Manager Hub" };

export default function ResultsPage() {
  return (
    <PlaceholderPage
      title="Results"
      description="Completed event results and reports for your course."
      nextSteps={[
        "Final boards by event",
        "Season summaries",
        "Shareable result links",
      ]}
    />
  );
}
