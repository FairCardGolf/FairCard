"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search, UsersRound } from "lucide-react";
import type { Partnership, PartnershipStats } from "@/lib/partners/types";

export function PartnersPage({
  courseName,
  stats,
  partnerships,
}: {
  courseName: string;
  stats: PartnershipStats;
  partnerships: Partnership[];
}) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "archived">(
    "all"
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return partnerships
      .filter((p) => {
        if (statusFilter !== "all" && p.status !== statusFilter) return false;
        if (!q) return true;
        const names = p.golfers
          .map((g) => `${g.first_name} ${g.last_name}`)
          .join(" ");
        return `${p.name} ${names}`.toLowerCase().includes(q);
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [partnerships, query, statusFilter]);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">
            Partners
          </h1>
          <p className="mt-1 text-base text-muted-foreground">
            Clubhouse-wide partnerships for {courseName}. Reuse them across
            leagues without recreating groups each season.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/dashboard/partners/create"
            className="inline-flex h-11 items-center rounded-xl bg-fairway px-4 text-sm font-semibold text-white"
          >
            Create Partners
          </Link>
          <Link
            href="/dashboard/partners?mode=edit"
            className="inline-flex h-11 items-center rounded-xl border border-border bg-card px-4 text-sm font-semibold text-foreground"
          >
            Edit Partners
          </Link>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Total partnerships" value={stats.total} />
        <StatCard label="Active partnerships" value={stats.active} />
        <StatCard
          label="Unique golfers in partnerships"
          value={stats.uniqueGolfers}
        />
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm sm:flex-row sm:items-center">
        <label className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by partnership or golfer name"
            className="h-11 w-full rounded-xl border border-border pl-10 pr-3 text-sm outline-none focus:border-fairway"
          />
        </label>
        <label className="text-sm text-muted-foreground">
          Status
          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as typeof statusFilter)
            }
            className="ml-2 h-11 rounded-xl border border-border px-3 text-sm"
          >
            <option value="all">All</option>
            <option value="active">Active</option>
            <option value="archived">Archived</option>
          </select>
        </label>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-muted px-6 py-16 text-center">
          <UsersRound className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="mt-3 text-base font-semibold text-foreground">
            {partnerships.length === 0
              ? "No partnerships yet"
              : "No partnerships match this search"}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Create a partnership with two or more clubhouse golfers to get
            started.
          </p>
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {filtered.map((p) => (
            <li key={p.id}>
              <Link
                href={`/dashboard/partners/${p.id}`}
                className="block rounded-2xl border border-border bg-card p-4 shadow-sm transition hover:border-fairway/40 hover:shadow"
              >
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-lg font-bold text-foreground">{p.name}</h2>
                  <span
                    className={
                      p.status === "active"
                        ? "rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                        : "rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground"
                    }
                  >
                    {p.status === "active" ? "Active" : "Archived"}
                  </span>
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  {p.golfers
                    .map((g) => `${g.first_name} ${g.last_name}`)
                    .join(", ")}
                </p>
                <p className="mt-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {p.golfers.length} golfers
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="mt-2 text-3xl font-bold text-foreground">{value}</p>
    </div>
  );
}
