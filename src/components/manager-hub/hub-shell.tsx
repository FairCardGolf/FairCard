"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu } from "lucide-react";
import { HubSidebar } from "@/components/manager-hub/hub-sidebar";
import { HubBrandLogo } from "@/components/manager-hub/hub-brand-logo";
import { ProfileMenu } from "@/components/manager-hub/profile-menu";
import { NotificationBell } from "@/components/manager-hub/notification-bell";
import { AppearanceMenuButton } from "@/components/manager-hub/theme/appearance-toggle";
import { HubThemeProvider } from "@/components/manager-hub/theme/hub-theme-provider";
import type { ManagerNotification } from "@/lib/clubhouse/types";

export function HubShell({
  displayName,
  courseName,
  notifications,
  unreadCount,
  children,
}: {
  displayName: string;
  courseName: string;
  notifications: ManagerNotification[];
  unreadCount: number;
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <HubThemeProvider>
      <div className="flex min-h-full flex-1 bg-background">
        <HubSidebar
          courseName={courseName}
          mobileOpen={mobileOpen}
          onClose={() => setMobileOpen(false)}
        />

        <div className="flex min-w-0 flex-1 flex-col">
          {/*
            Sticky at the top of the scrolling viewport only. shrink-0 keeps the
            bar from collapsing; isolate + solid bg prevent mid-page stacking
            artifacts when long pages scroll under the chrome.
          */}
          <header className="sticky top-0 z-30 isolate shrink-0 border-b border-border bg-card">
            <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6">
              <div className="flex min-w-0 items-center gap-3">
                <button
                  type="button"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border text-muted-foreground lg:hidden"
                  aria-label="Open navigation"
                  onClick={() => setMobileOpen(true)}
                >
                  <Menu className="h-5 w-5" />
                </button>
                <div className="min-w-0">
                  <Link href="/dashboard" className="inline-flex items-center">
                    <HubBrandLogo className="h-7 sm:h-8" />
                  </Link>
                  <p className="hidden text-xs text-muted-foreground sm:block">
                    Golf League Management
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 sm:gap-3">
                <AppearanceMenuButton />
                <NotificationBell
                  notifications={notifications}
                  unreadCount={unreadCount}
                />
                <ProfileMenu displayName={displayName} courseName={courseName} />
              </div>
            </div>
          </header>

          <main className="relative z-0 min-h-0 flex-1 overflow-x-hidden px-4 py-6 sm:px-6 lg:px-8">
            {children}
          </main>
        </div>
      </div>
    </HubThemeProvider>
  );
}
