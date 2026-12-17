"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search, X } from "lucide-react";
import { StatusBadge } from "@/components/manager-hub/status-badge";
import { initialsFromName } from "@/lib/manager-display";
import {
  formatHandicap,
  handicapLabel,
  handicapStatusLabel,
  membershipReviewLabel,
} from "@/lib/handicaps/format";
import type { ClubhousePlayer } from "@/lib/clubhouse/types";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

type SortKey = "name" | "handicap" | "playerId" | "email" | "status";

export function PlayersPage({
  courseName,
  players: initialPlayers,
}: {
  courseName: string;
  players: ClubhousePlayer[];
}) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">(
    "all"
  );
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const players = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = initialPlayers.filter((player) => {
      if (statusFilter !== "all" && player.membership.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        player.golfer.first_name,
        player.golfer.last_name,
        player.golfer.email ?? "",
        player.golfer.faircard_player_id,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });

    list = [...list].sort((a, b) => {
      switch (sortKey) {
        case "handicap": {
          const ah = a.golfer.faircard_handicap ?? 999;
          const bh = b.golfer.faircard_handicap ?? 999;
          return ah - bh;
        }
        case "playerId":
          return a.golfer.faircard_player_id.localeCompare(
            b.golfer.faircard_player_id
          );
        case "email":
          return (a.golfer.email ?? "").localeCompare(b.golfer.email ?? "");
        case "status":
          return a.membership.status.localeCompare(b.membership.status);
        case "name":
        default:
          return `${a.golfer.last_name} ${a.golfer.first_name}`.localeCompare(
            `${b.golfer.last_name} ${b.golfer.first_name}`
          );
      }
    });

    return list;
  }, [initialPlayers, query, sortKey, statusFilter]);

  const selected =
    initialPlayers.find((p) => p.golfer.id === selectedId) ?? null;

  return (
    <div className="w-full space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">
            Players
          </h1>
          <p className="mt-1 text-base text-muted-foreground">
            Golfers associated with the {courseName} clubhouse. Each FairCard
            golfer has one account across clubhouses.
          </p>
        </div>
        <p className="shrink-0 text-sm font-medium text-muted-foreground">
          {players.length} shown · {initialPlayers.length} total
        </p>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-3 shadow-sm sm:p-4 lg:flex-row lg:items-center">
        <label className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by name, email, or FairCard Player ID"
            className="h-10 w-full rounded-xl border border-border bg-background pl-10 pr-3 text-sm text-foreground outline-none focus:border-fairway"
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            Status
            <select
              value={statusFilter}
              onChange={(event) =>
                setStatusFilter(event.target.value as typeof statusFilter)
              }
              className="h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
            >
              <option value="all">All</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            Sort
            <select
              value={sortKey}
              onChange={(event) => setSortKey(event.target.value as SortKey)}
              className="h-10 rounded-xl border border-border bg-background px-3 text-sm text-foreground"
            >
              <option value="name">Name</option>
              <option value="playerId">Player ID</option>
              <option value="handicap">FairCard Handicap</option>
              <option value="email">Email</option>
              <option value="status">Membership status</option>
            </select>
          </label>
        </div>
      </div>

      <div className="w-full overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[44rem] table-fixed text-left text-sm">
            <colgroup>
              <col className="w-[28%]" />
              <col className="w-[16%]" />
              <col className="w-[10%]" />
              <col className="w-[30%]" />
              <col className="w-[16%]" />
            </colgroup>
            <thead className="sticky top-0 bg-muted text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5 font-semibold sm:px-4">Player</th>
                <th className="px-3 py-2.5 font-semibold sm:px-4">Player ID</th>
                <th className="px-3 py-2.5 font-semibold sm:px-4">HCP</th>
                <th className="px-3 py-2.5 font-semibold sm:px-4">Email</th>
                <th className="px-3 py-2.5 font-semibold sm:px-4">
                  Membership Status
                </th>
              </tr>
            </thead>
            <tbody>
              {players.map((player) => {
                const fullName = `${player.golfer.first_name} ${player.golfer.last_name}`;
                const isSelected = selectedId === player.golfer.id;
                return (
                  <tr
                    key={player.golfer.id}
                    className={`cursor-pointer border-t border-border transition-colors ${
                      isSelected ? "bg-fairway-soft/50" : "hover:bg-muted/70"
                    }`}
                    onClick={() => setSelectedId(player.golfer.id)}
                  >
                    <td className="px-3 py-2 sm:px-4">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-fairway-soft text-[11px] font-bold text-fairway-dark">
                          {initialsFromName(fullName)}
                        </span>
                        <span className="truncate font-medium text-foreground">
                          {fullName}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2 font-mono text-xs tracking-wide text-foreground sm:px-4 sm:text-[13px]">
                      <span className="whitespace-nowrap">
                        {player.golfer.faircard_player_id}
                      </span>
                    </td>
                    <td className="px-3 py-2 tabular-nums text-foreground sm:px-4">
                      {formatHandicap(player.golfer.faircard_handicap)}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground sm:px-4">
                      <span className="block truncate" title={player.golfer.email ?? undefined}>
                        {player.golfer.email ?? "—"}
                      </span>
                    </td>
                    <td className="px-3 py-2 sm:px-4">
                      <StatusBadge
                        status={
                          player.membership.status === "active"
                            ? "Active"
                            : "Inactive"
                        }
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {players.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            {initialPlayers.length === 0
              ? "No golfers have joined this clubhouse yet."
              : "No golfers match your search."}
          </p>
        ) : null}
      </div>

      <Sheet
        open={selectedId !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedId(null);
        }}
      >
        <SheetContent
          side="right"
          className="w-full gap-0 overflow-y-auto sm:max-w-md"
          showCloseButton={false}
        >
          {selected ? (
            <PlayerDetail
              player={selected}
              onClose={() => setSelectedId(null)}
            />
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function PlayerDetail({
  player,
  onClose,
}: {
  player: ClubhousePlayer;
  onClose: () => void;
}) {
  const fullName = `${player.golfer.first_name} ${player.golfer.last_name}`;
  return (
    <div className="flex h-full flex-col">
      <SheetHeader className="border-b border-border pr-12">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-fairway text-sm font-bold text-white">
              {initialsFromName(fullName)}
            </span>
            <div>
              <SheetTitle className="text-xl font-bold">{fullName}</SheetTitle>
              <SheetDescription className="font-mono text-xs">
                FairCard Player ID {player.golfer.faircard_player_id}
              </SheetDescription>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="absolute top-3 right-3 inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Close player details"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </SheetHeader>

      <div className="flex-1 space-y-5 p-4">
        <dl className="space-y-3 text-sm">
          <div>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">
              Email
            </dt>
            <dd className="font-medium text-foreground">
              {player.golfer.email ?? "—"}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">
              {handicapLabel(player.golfer.handicap_status)}
            </dt>
            <dd className="font-medium text-foreground">
              {formatHandicap(player.golfer.faircard_handicap)}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">
              Handicap status
            </dt>
            <dd className="font-medium text-foreground">
              {handicapStatusLabel(player.golfer.handicap_status)}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">
              Clubhouse provisional
            </dt>
            <dd className="font-medium text-foreground">
              {formatHandicap(player.membership.provisional_handicap)}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">
              Membership review
            </dt>
            <dd>
              <StatusBadge
                status={membershipReviewLabel(
                  player.membership.handicap_review_status
                )}
              />
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">
              Rounds played
            </dt>
            <dd className="font-medium text-foreground">
              {player.golfer.rounds_played}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">
              Leagues enrolled
            </dt>
            <dd className="font-medium text-foreground">
              {player.leagueNames.length ? player.leagueNames.join(", ") : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">
              Membership
            </dt>
            <dd>
              <StatusBadge
                status={
                  player.membership.status === "active" ? "Active" : "Inactive"
                }
              />
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">
              Joined clubhouse
            </dt>
            <dd className="font-medium text-foreground">
              {new Date(player.membership.joined_at).toLocaleString()}
            </dd>
          </div>
        </dl>

        <p className="rounded-xl border border-border bg-muted p-4 text-xs text-muted-foreground">
          Manager-approved values are FairCard Handicaps. They are not USGA
          Handicap Indexes. Detailed handicap history and adjustments live on
          the Handicaps page.
        </p>

        <div className="flex flex-col gap-2">
          <Link
            href="/dashboard/handicaps"
            className="inline-flex h-10 items-center justify-center rounded-full bg-fairway px-4 text-sm font-semibold text-white hover:bg-fairway-dark"
          >
            Open Handicaps page
          </Link>
          <Link
            href="/dashboard#handicap-review"
            className="inline-flex h-10 items-center justify-center rounded-full border border-border px-4 text-sm font-semibold text-muted-foreground hover:bg-muted"
          >
            Open handicap review
          </Link>
        </div>
      </div>
    </div>
  );
}
