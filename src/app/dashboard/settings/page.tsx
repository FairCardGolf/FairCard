import { PlaceholderPage } from "@/components/manager-hub/placeholder-page";

export const metadata = { title: "Settings | FairCard Manager Hub" };

export default function SettingsPage() {
  return (
    <PlaceholderPage
      title="Settings"
      description="Account and course settings for authorized managers. Manager Hub access stays free for golf courses."
      nextSteps={[
        "Update email without losing course data",
        "Manage course profile and staff access",
        "Notification preferences",
      ]}
    />
  );
}
