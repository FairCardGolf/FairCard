"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CalendarDays,
  Calculator,
  Flag,
  LayoutDashboard,
  LogOut,
  Settings,
  Trophy,
  Users,
  UsersRound,
  ClipboardList,
  BarChart3,
  Medal,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

type NavItem = {
  href: string;
  label: string;
  icon?: LucideIcon;
  exact?: boolean;
  live?: boolean;
};

const nav: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/dashboard/leagues", label: "Leagues", icon: Flag },
  { href: "/dashboard/tournaments", label: "Tournaments", icon: Trophy },
  { href: "/dashboard/players", label: "Players", icon: Users },
  { href: "/dashboard/partners", label: "Partners", icon: UsersRound },
  { href: "/dashboard/handicaps", label: "Handicaps", icon: Calculator },
  { href: "/dashboard/scoring", label: "Scoring", icon: ClipboardList },
  { href: "/dashboard/standings", label: "Standings", icon: BarChart3 },
  { href: "/dashboard/results", label: "Results", icon: Medal },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
  {
    href: "/dashboard/live-tv",
    label: "Live TV Standings",
    live: true,
  },
];

export function HubSidebar({
  courseName,
  mobileOpen,
  onClose,
}: {
  courseName: string;
  mobileOpen: boolean;
  onClose: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();

  async function onLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  return (
    <>
      {mobileOpen ? (
        <button
          type="button"
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          aria-label="Close navigation"
          onClick={onClose}
        />
      ) : null}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-border bg-card transition-transform lg:static lg:translate-x-0",
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="border-b border-border px-5 py-5 lg:hidden">
          <p className="text-sm font-semibold text-foreground">Manager Hub</p>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Manager">
          {nav.map((item) => {
            const Icon = item.icon;
            const active = item.exact
              ? pathname === item.href
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClose}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition",
                  active
                    ? "bg-fairway-soft text-fairway-dark"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                {item.live ? (
                  <span
                    className="live-tv-indicator inline-flex h-2.5 w-2.5 shrink-0 rounded-full bg-red-500"
                    aria-hidden
                  />
                ) : Icon ? (
                  <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                ) : null}
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-border p-4">
          <div className="rounded-2xl bg-muted p-3">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-fairway text-white">
                <Flag className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-foreground">
                  {courseName}
                </p>
                <p className="text-xs text-muted-foreground">Course Manager</p>
              </div>
            </div>
            <label className="mt-3 block text-xs font-medium text-muted-foreground">
              Course
              <select
                className="mt-1 w-full rounded-lg border border-border bg-card px-2.5 py-2 text-sm text-foreground outline-none focus:border-fairway"
                defaultValue={courseName}
                aria-label="Select course"
              >
                <option value={courseName}>{courseName}</option>
              </select>
            </label>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-border px-3 py-2.5 text-sm font-semibold text-muted-foreground transition hover:bg-muted"
          >
            <LogOut className="h-4 w-4" />
            Log Out
          </button>

          <Link
            href="/"
            onClick={onClose}
            className="mt-2 flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-muted-foreground hover:text-fairway-dark"
          >
            <CalendarDays className="h-3.5 w-3.5" />
            Public website
          </Link>
        </div>
      </aside>
    </>
  );
}
