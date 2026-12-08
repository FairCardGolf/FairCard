"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { StatusBadge } from "@/components/manager-hub/status-badge";
import { initialsFromName } from "@/lib/manager-display";
import {
  formatHandicap,
  handicapLabel,
  handicapStatusLabel,
  membershipReviewLabel,
} from "@/lib/handicaps/format";
import type { ClubhousePlayer } from "@/lib/clubhouse/types";

type SortKey =
  | "name"
  | "handicap"
  | "roundsPlayed"
  | "joinedAt"
  | "status";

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
        case "roundsPlayed":
          return b.golfer.rounds_played - a.golfer.rounds_played;
        case "joinedAt":
          return b.membership.joined_at.localeCompare(a.membership.joined_at);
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
    players.find((p) => p.golfer.id === selectedId) ?? null;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">
            Players
          </h1>
          <p className="mt-1 text-base text-slate-600">
            Golfers associated with the {courseName} clubhouse. Each FairCard
            golfer has one account across clubhouses.
          </p>
        </div>
        <p className="text-sm font-medium text-slate-500">
          {players.length} shown · {initialPlayers.length} total
        </p>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:flex-row lg:items-center">
        <label className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by name, email, or FairCard Player ID"
            className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3 text-sm outline-none focus:border-fairway"
          />
        </label>
        <label className="text-sm text-slate-600">
          Status
          <select
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(event.target.value as typeof statusFilter)
            }
            className="ml-2 h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm"
          >
            <option value="all">All</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </label>
        <label className="text-sm text-slate-600">
          Sort
          <select
            value={sortKey}
            onChange={(event) => setSortKey(event.target.value as SortKey)}
            className="ml-2 h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm"
          >
            <option value="name">Name</option>
            <option value="handicap">FairCard Handicap</option>
            <option value="roundsPlayed">Rounds played</option>
            <option value="joinedAt">Date joined</option>
            <option value="status">Status</option>
          </select>
        </label>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.4fr_0.8fr]">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Player</th>
                  <th className="px-4 py-3 font-semibold">Player ID</th>
                  <th className="px-4 py-3 font-semibold">Email</th>
                  <th className="px-4 py-3 font-semibold">FairCard HCP</th>
                  <th className="px-4 py-3 font-semibold">Rounds</th>
                  <th className="px-4 py-3 font-semibold">Leagues</th>
                  <th className="px-4 py-3 font-semibold">Review</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Joined</th>
                </tr>
              </thead>
              <tbody>
                {players.map((player) => {
                  const fullName = `${player.golfer.first_name} ${player.golfer.last_name}`;
                  const isSelected = selectedId === player.golfer.id;
                  return (
                    <tr
                      key={player.golfer.id}
                      className={`cursor-pointer border-t border-slate-100 ${
                        isSelected ? "bg-fairway-soft/50" : "hover:bg-slate-50"
                      }`}
                      onClick={() => setSelectedId(player.golfer.id)}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-fairway-soft text-xs font-bold text-fairway-dark">
                            {initialsFromName(fullName)}
                          </span>
                          <span className="font-medium text-slate-900">
                            {fullName}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700">
                        {player.golfer.faircard_player_id}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {player.golfer.email ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-slate-800">
                        {formatHandicap(player.golfer.faircard_handicap)}
                      </td>
                      <td className="px-4 py-3 text-slate-800">
                        {player.golfer.rounds_played}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {player.leagueNames.length
                          ? player.leagueNames.join(", ")
                          : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          status={membershipReviewLabel(
                            player.membership.handicap_review_status
                          )}
                        />
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          status={
                            player.membership.status === "active"
                              ? "Active"
                              : "Inactive"
                          }
                        />
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {new Date(player.membership.joined_at).toLocaleDateString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {players.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-slate-500">
              {initialPlayers.length === 0
                ? "No golfers have joined this clubhouse yet."
                : "No golfers match your search."}
            </p>
          ) : null}
        </div>

        <aside className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          {selected ? (
            <PlayerDetail player={selected} />
          ) : (
            <div className="flex h-full min-h-64 flex-col items-center justify-center text-center">
              <p className="text-sm font-semibold text-slate-900">
                Select a golfer
              </p>
              <p className="mt-1 max-w-xs text-sm text-slate-500">
                View FairCard Player ID, FairCard Handicap, and league
                participation for this clubhouse.
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function PlayerDetail({ player }: { player: ClubhousePlayer }) {
  const fullName = `${player.golfer.first_name} ${player.golfer.last_name}`;
  return (
    <div>
      <div className="flex items-center gap-3">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-fairway text-sm font-bold text-white">
          {initialsFromName(fullName)}
        </span>
        <div>
          <h2 className="text-xl font-bold text-slate-900">{fullName}</h2>
          <p className="font-mono text-xs text-slate-500">
            FairCard Player ID {player.golfer.faircard_player_id}
          </p>
        </div>
      </div>

      <dl className="mt-5 space-y-3 text-sm">
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-400">
            Email
          </dt>
          <dd className="font-medium text-slate-800">
            {player.golfer.email ?? "—"}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-400">
            {handicapLabel(player.golfer.handicap_status)}
          </dt>
          <dd className="font-medium text-slate-800">
            {formatHandicap(player.golfer.faircard_handicap)}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-400">
            Handicap status
          </dt>
          <dd className="font-medium text-slate-800">
            {handicapStatusLabel(player.golfer.handicap_status)}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-400">
            Clubhouse provisional
          </dt>
          <dd className="font-medium text-slate-800">
            {formatHandicap(player.membership.provisional_handicap)}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-400">
            Rounds played
          </dt>
          <dd className="font-medium text-slate-800">
            {player.golfer.rounds_played}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-400">
            Leagues enrolled
          </dt>
          <dd className="font-medium text-slate-800">
            {player.leagueNames.length ? player.leagueNames.join(", ") : "—"}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-400">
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
          <dt className="text-xs uppercase tracking-wide text-slate-400">
            Joined clubhouse
          </dt>
          <dd className="font-medium text-slate-800">
            {new Date(player.membership.joined_at).toLocaleString()}
          </dd>
        </div>
      </dl>

      <p className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
        Manager-approved values are FairCard Handicaps. They are not USGA
        Handicap Indexes.
      </p>

      <Link
        href="/dashboard#handicap-review"
        className="mt-4 inline-flex h-10 items-center rounded-full border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
      >
        Open handicap review
      </Link>
    </div>
  );
}
