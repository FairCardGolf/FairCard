import { HubShell } from "@/components/manager-hub/hub-shell";
import { HUB_THEME_BOOTSTRAP_SCRIPT } from "@/lib/theme/appearance";
import { notFound } from "next/navigation";

export const instant = false;

/**
 * Gated fixture shell for visual QA screenshots of real Manager Hub components.
 * Enable with UI_FIXTURES=1. Not linked from production navigation.
 */
export default function UiFixturesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (process.env.UI_FIXTURES !== "1") notFound();

  return (
    <>
      <script
        dangerouslySetInnerHTML={{ __html: HUB_THEME_BOOTSTRAP_SCRIPT }}
      />
      <HubShell
        displayName="Preview Manager"
        courseName="FCG Test"
        notifications={[]}
        unreadCount={0}
      >
        <div className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-sm text-amber-900 dark:text-amber-200">
          Fixture screenshot mode — sample data, not a live clubhouse session.
        </div>
        {children}
      </HubShell>
    </>
  );
}
