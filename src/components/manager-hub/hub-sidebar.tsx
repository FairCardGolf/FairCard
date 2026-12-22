"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CalendarDays,
  Calculator,
  Flag,
  LayoutDashboard,
  LogOut,
  Pin,
  PinOff,
  Settings,
  Trophy,
  Tv,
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
  shortLabel?: string;
  icon?: LucideIcon;
  exact?: boolean;
  live?: boolean;
};

const STORAGE_KEY = "faircard.hub.sidebarPinned";

function fixtureNavPath(pathname: string) {
  if (!pathname.startsWith("/ui-fixtures")) return pathname;
  if (
    pathname.startsWith("/ui-fixtures/schedule") ||
    pathname.startsWith("/ui-fixtures/league-players")
  ) {
    return "/dashboard/leagues";
  }
  if (pathname.startsWith("/ui-fixtures/scoring")) return "/dashboard/scoring";
  if (pathname.startsWith("/ui-fixtures/players")) return "/dashboard/players";
  if (pathname.startsWith("/ui-fixtures/tournament")) {
    return "/dashboard/tournaments";
  }
  if (pathname.startsWith("/ui-fixtures/handicaps")) {
    return "/dashboard/handicaps";
  }
  if (
    pathname.startsWith("/ui-fixtures/appearance") ||
    pathname.startsWith("/ui-fixtures/course")
  ) {
    return "/dashboard/settings";
  }
  return "/dashboard";
}

const nav: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", shortLabel: "Home", icon: LayoutDashboard, exact: true },
  { href: "/dashboard/leagues", label: "Leagues", icon: Flag },
  { href: "/dashboard/tournaments", label: "Tournaments", shortLabel: "Events", icon: Trophy },
  { href: "/dashboard/players", label: "Players", icon: Users },
  { href: "/dashboard/partners", label: "Partners", icon: UsersRound },
  { href: "/dashboard/handicaps", label: "Handicaps", shortLabel: "HCP", icon: Calculator },
  { href: "/dashboard/scoring", label: "Scoring", icon: ClipboardList },
  { href: "/dashboard/standings", label: "Standings", icon: BarChart3 },
  { href: "/dashboard/results", label: "Results", icon: Medal },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
  {
    href: "/dashboard/live-tv",
    label: "Live TV",
    shortLabel: "Live TV",
    live: true,
    icon: Tv,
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
  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      setPinned(stored === "1");
    } catch {
      /* ignore */
    }
    setReady(true);
  }, []);

  function togglePin() {
    setPinned((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  async function onLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  const expanded = pinned || hovered;
  // Collapsed rail ~56px; expanded overlay ~120px on desktop.
  const desktopWidth = expanded ? "lg:w-[120px]" : "lg:w-14";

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

      {/* Spacer so main content does not constantly resize with hover expand */}
      <div
        className={cn(
          "hidden shrink-0 transition-[width] duration-200 ease-out lg:block",
          pinned ? "lg:w-[120px]" : "lg:w-14"
        )}
        aria-hidden
      />

      <aside
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex flex-col border-r border-border bg-card transition-[width,transform] duration-200 ease-out",
          "w-72 lg:overflow-hidden",
          desktopWidth,
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
          ready ? "opacity-100" : "opacity-0 lg:opacity-100"
        )}
      >
        <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-4">
          <div className={cn("min-w-0", expanded ? "opacity-100" : "lg:opacity-0")}>
            <p className="truncate text-sm font-semibold text-foreground">
              Manager Hub
            </p>
            <p className="truncate text-[11px] text-muted-foreground lg:hidden">
              {courseName}
            </p>
          </div>
          <button
            type="button"
            onClick={togglePin}
            className="hidden h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-muted lg:inline-flex"
            aria-label={pinned ? "Unpin sidebar" : "Pin sidebar expanded"}
            aria-pressed={pinned}
          >
            {pinned ? (
              <PinOff className="h-3.5 w-3.5" />
            ) : (
              <Pin className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        <nav
          className="flex-1 space-y-1 overflow-y-auto px-2 py-3"
          aria-label="Manager"
        >
          {nav.map((item) => {
            const Icon = item.icon;
            const currentPath = fixtureNavPath(pathname);
            const active = item.exact
              ? currentPath === item.href
              : currentPath === item.href || currentPath.startsWith(`${item.href}/`);
            const label = item.shortLabel ?? item.label;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClose}
                title={item.label}
                className={cn(
                  "group flex items-center gap-2 rounded-xl px-2.5 py-2.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fairway",
                  active
                    ? "bg-primary/10 text-foreground ring-1 ring-inset ring-primary"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  expanded ? "justify-start" : "lg:justify-center"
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
                <span
                  className={cn(
                    "truncate transition-opacity duration-200",
                    expanded ? "opacity-100" : "lg:sr-only lg:opacity-0"
                  )}
                >
                  {label}
                </span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-border p-2">
          <div
            className={cn(
              "rounded-xl bg-muted p-2",
              expanded ? "block" : "lg:flex lg:justify-center"
            )}
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-fairway text-white">
              <Flag className="h-4 w-4" />
            </span>
            {expanded ? (
              <div className="mt-2 min-w-0">
                <p className="truncate text-xs font-semibold text-foreground">
                  {courseName}
                </p>
                <label className="mt-1 block text-[10px] font-medium text-muted-foreground">
                  Course
                  <select
                    className="mt-0.5 w-full rounded-lg border border-border bg-card px-2 py-1.5 text-xs text-foreground outline-none focus:border-fairway"
                    defaultValue={courseName}
                    aria-label="Select course"
                  >
                    <option value={courseName}>{courseName}</option>
                  </select>
                </label>
              </div>
            ) : null}
          </div>

          <button
            type="button"
            onClick={onLogout}
            title="Log Out"
            className={cn(
              "mt-2 flex w-full items-center gap-2 rounded-xl border border-border px-2.5 py-2 text-sm font-semibold text-muted-foreground transition hover:bg-muted",
              expanded ? "justify-start" : "lg:justify-center"
            )}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span className={cn(expanded ? "inline" : "lg:sr-only")}>
              Log Out
            </span>
          </button>

          <Link
            href="/"
            onClick={onClose}
            title="Public website"
            className={cn(
              "mt-1 flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-muted-foreground hover:text-fairway-dark",
              expanded ? "justify-start" : "lg:justify-center"
            )}
          >
            <CalendarDays className="h-3.5 w-3.5 shrink-0" />
            <span className={cn(expanded ? "inline" : "lg:sr-only")}>
              Public site
            </span>
          </Link>
        </div>
      </aside>
    </>
  );
}
