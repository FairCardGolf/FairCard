"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { StatusBadge } from "@/components/manager-hub/status-badge";
import {
  DEMO_PLAYERS,
  initialsFromName,
  type DemoPlayer,
} from "@/lib/manager-demo-data";

type SortKey =
  | "name"
  | "handicap"
  | "roundsPlayed"
  | "joinedAt"
  | "lastRound"
  | "status";

export function PlayersPage({ courseName }: { courseName: string }) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "Active" | "Inactive">(
    "all"
  );
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const players = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = DEMO_PLAYERS.filter((player) => {
      if (statusFilter !== "all" && player.status !== statusFilter) return false;
      if (!q) return true;
      const haystack = [
        player.firstName,
        player.lastName,
        player.email,
        player.playerCode,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });

    list = [...list].sort((a, b) => {
      switch (sortKey) {
        case "handicap":
          return a.handicap - b.handicap;
        case "roundsPlayed":
          return b.roundsPlayed - a.roundsPlayed;
        case "joinedAt":
          return a.joinedAt.localeCompare(b.joinedAt);
        case "lastRound":
          return b.lastRound.localeCompare(a.lastRound);
        case "status":
          return a.status.localeCompare(b.status);
        case "name":
        default:
          return `${a.lastName} ${a.firstName}`.localeCompare(
            `${b.lastName} ${b.firstName}`
          );
      }
    });

    return list;
  }, [query, sortKey, statusFilter]);

  const selected = players.find((p) => p.id === selectedId) ?? null;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">
            Players
          </h1>
          <p className="mt-1 text-base text-slate-600">
            Golfers who joined the {courseName} clubhouse through FairCard.
          </p>
        </div>
        <p className="text-sm font-medium text-slate-500">
          {players.length} shown · {DEMO_PLAYERS.length} total
        </p>
      </div>

      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        Sample demonstration players for this course. Live clubhouse memberships
        will replace this list when connected.
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:flex-row lg:items-center">
        <label className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by name, email, or Player Code"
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
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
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
            <option value="handicap">Handicap</option>
            <option value="roundsPlayed">Rounds played</option>
            <option value="joinedAt">Date joined</option>
            <option value="lastRound">Most recent round</option>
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
                  <th className="px-4 py-3 font-semibold">Player Code</th>
                  <th className="px-4 py-3 font-semibold">Email</th>
                  <th className="px-4 py-3 font-semibold">HCP</th>
                  <th className="px-4 py-3 font-semibold">Rounds</th>
                  <th className="px-4 py-3 font-semibold">Leagues</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Joined</th>
                  <th className="px-4 py-3 font-semibold">Last round</th>
                </tr>
              </thead>
              <tbody>
                {players.map((player) => {
                  const fullName = `${player.firstName} ${player.lastName}`;
                  const selected = selectedId === player.id;
                  return (
                    <tr
                      key={player.id}
                      className={`cursor-pointer border-t border-slate-100 ${
                        selected ? "bg-fairway-soft/50" : "hover:bg-slate-50"
                      }`}
                      onClick={() => setSelectedId(player.id)}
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
                        {player.playerCode}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{player.email}</td>
                      <td className="px-4 py-3 text-slate-800">
                        {player.handicap.toFixed(1)}
                      </td>
                      <td className="px-4 py-3 text-slate-800">
                        {player.roundsPlayed}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {player.leagues.join(", ")}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={player.status} />
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {player.joinedAt}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {player.lastRound}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {players.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-slate-500">
              No golfers match your search.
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
                View clubhouse details, score history placeholders, handicap
                history, and league participation.
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function PlayerDetail({ player }: { player: DemoPlayer }) {
  const fullName = `${player.firstName} ${player.lastName}`;
  return (
    <div>
      <div className="flex items-center gap-3">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-fairway text-sm font-bold text-white">
          {initialsFromName(fullName)}
        </span>
        <div>
          <h2 className="text-xl font-bold text-slate-900">{fullName}</h2>
          <p className="font-mono text-xs text-slate-500">
            FairCard Player Code {player.playerCode}
          </p>
        </div>
      </div>

      <dl className="mt-5 space-y-3 text-sm">
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-400">
            Email
          </dt>
          <dd className="font-medium text-slate-800">{player.email}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-400">
            Current handicap
          </dt>
          <dd className="font-medium text-slate-800">
            {player.handicap.toFixed(1)}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-400">
            Rounds played
          </dt>
          <dd className="font-medium text-slate-800">{player.roundsPlayed}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-400">
            Leagues enrolled
          </dt>
          <dd className="font-medium text-slate-800">
            {player.leagues.join(", ")}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-400">
            Membership
          </dt>
          <dd>
            <StatusBadge status={player.status} />
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-400">
            Joined clubhouse
          </dt>
          <dd className="font-medium text-slate-800">{player.joinedAt}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-slate-400">
            Most recent round
          </dt>
          <dd className="font-medium text-slate-800">{player.lastRound}</dd>
        </div>
      </dl>

      <div className="mt-6 space-y-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">
        <p className="font-semibold text-slate-800">Coming next</p>
        <p>Score history, handicap history, and cross-course FairCard account linking will appear here.</p>
      </div>

      <Link
        href="/dashboard/scoring"
        className="mt-4 inline-flex h-10 items-center rounded-full border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
      >
        Open scoring tools
      </Link>
    </div>
  );
}
