import { AppearanceSettingsPanel } from "@/components/manager-hub/theme/appearance-toggle";

export const instant = false;

export default function AppearanceFixturePage() {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">
          Settings
        </h1>
        <p className="mt-1 text-muted-foreground">
          Appearance controls (synced with the header sun/moon menu).
        </p>
      </div>
      <AppearanceSettingsPanel />
    </div>
  );
}
