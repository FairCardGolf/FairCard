"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CalendarDays,
  ClipboardList,
  Flag,
  Shuffle,
  Users,
} from "lucide-react";
import {
  regenerateJoinCodeAction,
  updateLeagueEventAction,
} from "@/app/dashboard/leagues/actions";
import { JoinCodeBadge } from "@/components/manager-hub/leagues/join-code-badge";
import { StatusBadge } from "@/components/manager-hub/status-badge";
import {
  currentWeekFromEvents,
  formatDisplayDate,
  formatDisplayTime,
} from "@/lib/leagues/schedule";
import type { EventStatus, League } from "@/lib/leagues/types";
import {
  COURSE_SIDE_LABELS,
  SCORING_FORMAT_LABELS,
  STATUS_LABELS,
  WEEKDAY_LABELS,
} from "@/lib/leagues/types";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "players", label: "Players" },
  { id: "schedule", label: "Schedule" },
  { id: "pairings", label: "Pairings" },
  { id: "scoring", label: "Scoring" },
  { id: "standings", label: "Standings" },
  { id: "results", label: "Results" },
  { id: "settings", label: "Settings" },
] as const;

type TabId = (typeof TABS)[number]["id"];

function PlaceholderTab({
  title,
  body,
  nextSteps,
}: {
  title: string;
  body: string;
  nextSteps: string[];
}) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6">
      <p className="text-sm font-semibold uppercase tracking-wide text-amber-700">
        Placeholder — coming next
      </p>
      <h3 className="mt-2 text-xl font-bold text-slate-900">{title}</h3>
      <p className="mt-2 text-sm text-slate-600">{body}</p>
      <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-slate-600">
        {nextSteps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ul>
    </div>
  );
}

export function LeagueDetail({ league }: { league: League }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTab = (searchParams.get("tab") as TabId) || "overview";
  const justCreated = searchParams.get("created") === "1";
  const [tab, setTab] = useState<TabId>(
    TABS.some((t) => t.id === initialTab) ? initialTab : "overview"
  );
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState(league.join_code);

  const events = useMemo(
    () =>
      [...(league.events ?? [])].sort((a, b) => a.week_number - b.week_number),
    [league.events]
  );
  const currentWeek = currentWeekFromEvents(events);
  const nextEvent = events.find(
    (e) => e.status === "scheduled" || e.status === "postponed"
  );

  function selectTab(next: TabId) {
    setTab(next);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    router.replace(`${url.pathname}?${url.searchParams.toString()}`, {
      scroll: false,
    });
  }

  function updateEvent(
    eventId: string,
    patch: {
      event_date?: string;
      start_time?: string;
      holes?: number;
      status?: EventStatus;
      notes?: string;
    }
  ) {
    setMessage(null);
    startTransition(async () => {
      const result = await updateLeagueEventAction(league.id, eventId, patch);
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-sm font-medium text-fairway">
            <Link href="/dashboard/leagues" className="hover:underline">
              Leagues
            </Link>
            <span className="text-slate-400"> / </span>
            Manage
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="text-3xl font-bold tracking-tight text-slate-900">
              {league.name}
            </h1>
            <StatusBadge status={STATUS_LABELS[league.status]} />
          </div>
          <p className="mt-2 text-slate-600">
            {league.season_year} · {WEEKDAY_LABELS[league.recurring_day]}s ·{" "}
            {league.registered_players} players · Week {currentWeek || 0} of{" "}
            {league.scheduled_weeks}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <JoinCodeBadge code={joinCode} size="lg" />
            <button
              type="button"
              disabled={pending}
              className="text-sm font-semibold text-slate-600 underline-offset-2 hover:underline disabled:opacity-50"
              onClick={() => {
                startTransition(async () => {
                  const result = await regenerateJoinCodeAction(league.id);
                  if (!result.ok) {
                    setMessage(result.message);
                    return;
                  }
                  if (result.joinCode) setJoinCode(result.joinCode);
                  router.refresh();
                });
              }}
            >
              Regenerate code
            </button>
          </div>
        </div>
        <Link
          href={`/dashboard/leagues/${league.id}/edit`}
          className="inline-flex h-10 items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Edit settings
        </Link>
      </div>

      {justCreated ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-4 text-sm text-emerald-900">
          <p className="font-semibold">League created</p>
          <p className="mt-1">
            Share join code <span className="font-mono font-bold">{joinCode}</span>{" "}
            with golfers after they have a FairCard account. The code never
            grants manager access.
          </p>
          <div className="mt-3">
            <JoinCodeBadge code={joinCode} />
          </div>
        </div>
      ) : null}

      <div className="overflow-x-auto border-b border-slate-200">
        <nav className="flex min-w-max gap-1" aria-label="League sections">
          {TABS.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTab(item.id)}
                className={
                  active
                    ? "border-b-2 border-fairway px-4 py-3 text-sm font-semibold text-fairway-dark"
                    : "border-b-2 border-transparent px-4 py-3 text-sm font-medium text-slate-500 hover:text-slate-800"
                }
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>

      {message ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {message}
        </div>
      ) : null}

      {tab === "overview" ? (
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              {
                label: "Registered golfers",
                value: league.registered_players,
                icon: Users,
              },
              {
                label: "Current week",
                value: currentWeek || "—",
                icon: Flag,
              },
              {
                label: "Scheduled weeks",
                value: league.scheduled_weeks,
                icon: CalendarDays,
              },
              {
                label: "Scheduled groups",
                value: "—",
                icon: Shuffle,
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.label}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-slate-500">{card.label}</p>
                    <Icon className="h-4 w-4 text-fairway" />
                  </div>
                  <p className="mt-2 text-3xl font-bold text-slate-900">
                    {card.value}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-bold text-slate-900">
                Next league night
              </h2>
              {nextEvent ? (
                <div className="mt-3 space-y-1 text-sm text-slate-700">
                  <p className="text-base font-semibold text-slate-900">
                    Week {nextEvent.week_number} ·{" "}
                    {formatDisplayDate(nextEvent.event_date)}
                  </p>
                  <p>
                    {formatDisplayTime(nextEvent.start_time)} ·{" "}
                    {nextEvent.holes} holes
                  </p>
                  <StatusBadge
                    status={
                      nextEvent.status.charAt(0).toUpperCase() +
                      nextEvent.status.slice(1)
                    }
                  />
                </div>
              ) : (
                <p className="mt-3 text-sm text-slate-600">
                  No upcoming scheduled nights.
                </p>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-bold text-slate-900">Quick actions</h2>
              <div className="mt-4 grid gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => selectTab("players")}
                  className="rounded-xl border border-slate-200 px-3 py-3 text-left text-sm font-semibold text-slate-800 hover:bg-fairway-soft/50"
                >
                  Manage players
                </button>
                <button
                  type="button"
                  onClick={() => selectTab("pairings")}
                  className="rounded-xl border border-slate-200 px-3 py-3 text-left text-sm font-semibold text-slate-800 hover:bg-fairway-soft/50"
                >
                  Create pairings
                </button>
                <button
                  type="button"
                  onClick={() => selectTab("scoring")}
                  className="rounded-xl border border-slate-200 px-3 py-3 text-left text-sm font-semibold text-slate-800 hover:bg-fairway-soft/50"
                >
                  Enter scores
                </button>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-bold text-slate-900">
                Recent league results
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Results will appear here after scoring is connected. No scores
                have been entered for this league yet.
              </p>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-bold text-slate-900">
                Upcoming events
              </h2>
              <ul className="mt-3 space-y-2">
                {events
                  .filter((e) => e.status === "scheduled" || e.status === "postponed")
                  .slice(0, 4)
                  .map((event) => (
                    <li
                      key={event.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 px-3 py-2 text-sm"
                    >
                      <span className="font-medium text-slate-800">
                        Week {event.week_number} ·{" "}
                        {formatDisplayDate(event.event_date)}
                      </span>
                      <span className="text-slate-500">
                        {formatDisplayTime(event.start_time)}
                      </span>
                    </li>
                  ))}
                {events.filter(
                  (e) => e.status === "scheduled" || e.status === "postponed"
                ).length === 0 ? (
                  <li className="text-sm text-slate-600">No upcoming events.</li>
                ) : null}
              </ul>
            </section>
          </div>
        </div>
      ) : null}

      {tab === "schedule" ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Season schedule
              </h2>
              <p className="text-sm text-slate-600">
                Adjust individual nights for holidays, rainouts, or
                postponements. Completed nights keep their history.
              </p>
            </div>
            {pending ? (
              <p className="text-sm text-slate-500">Saving…</p>
            ) : null}
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-2 py-2">Week</th>
                  <th className="px-2 py-2">Date</th>
                  <th className="px-2 py-2">Time</th>
                  <th className="px-2 py-2">Holes</th>
                  <th className="px-2 py-2">Golfers</th>
                  <th className="px-2 py-2">Status</th>
                  <th className="px-2 py-2">Notes</th>
                </tr>
              </thead>
              <tbody>
                {events.map((event) => (
                  <tr
                    key={event.id}
                    className="border-b border-slate-100 last:border-0"
                  >
                    <td className="px-2 py-3 font-semibold text-slate-900">
                      {event.week_number}
                    </td>
                    <td className="px-2 py-3">
                      <input
                        type="date"
                        className="h-9 rounded-lg border border-slate-200 px-2"
                        value={event.event_date}
                        disabled={event.status === "completed"}
                        onChange={(e) =>
                          updateEvent(event.id, {
                            event_date: e.target.value,
                          })
                        }
                      />
                    </td>
                    <td className="px-2 py-3">
                      <input
                        type="time"
                        className="h-9 rounded-lg border border-slate-200 px-2"
                        value={event.start_time}
                        disabled={event.status === "completed"}
                        onChange={(e) =>
                          updateEvent(event.id, {
                            start_time: e.target.value,
                          })
                        }
                      />
                    </td>
                    <td className="px-2 py-3">
                      <select
                        className="h-9 rounded-lg border border-slate-200 px-2"
                        value={event.holes}
                        disabled={event.status === "completed"}
                        onChange={(e) =>
                          updateEvent(event.id, {
                            holes: Number(e.target.value),
                          })
                        }
                      >
                        <option value={9}>9</option>
                        <option value={18}>18</option>
                      </select>
                    </td>
                    <td className="px-2 py-3 text-slate-600">
                      {event.participating_golfers}
                    </td>
                    <td className="px-2 py-3">
                      <select
                        className="h-9 rounded-lg border border-slate-200 px-2"
                        value={event.status}
                        onChange={(e) =>
                          updateEvent(event.id, {
                            status: e.target.value as EventStatus,
                          })
                        }
                      >
                        <option value="scheduled">Scheduled</option>
                        <option value="postponed">Postponed</option>
                        <option value="cancelled">Cancelled</option>
                        <option value="completed">Completed</option>
                      </select>
                    </td>
                    <td className="px-2 py-3">
                      <input
                        type="text"
                        className="h-9 w-full min-w-[8rem] rounded-lg border border-slate-200 px-2"
                        defaultValue={event.notes}
                        key={`${event.id}-${event.updated_at}`}
                        placeholder="Optional note"
                        onBlur={(e) => {
                          if (e.target.value !== event.notes) {
                            updateEvent(event.id, { notes: e.target.value });
                          }
                        }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {tab === "players" ? (
        <PlaceholderTab
          title="League players"
          body="Managers will enroll golfers from the clubhouse roster without creating duplicate FairCard accounts. Clubhouse membership stays separate from league enrollment."
          nextSteps={[
            "Search clubhouse golfers by name, email, or Player Code",
            "Show handicap, rounds played, and eligibility",
            "Enroll and remove golfers for this league only",
          ]}
        />
      ) : null}

      {tab === "pairings" ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-bold text-slate-900">Weekly pairings</h2>
          <p className="mt-1 text-sm text-slate-600">
            Open any league night to generate, edit, save draft, or publish
            pairings. Published groups will be available to the FairCard mobile
            apps. Score entry is limited to golfers in the same published group.
          </p>
          <ul className="mt-4 space-y-2">
            {events.map((event) => (
              <li
                key={event.id}
                className="flex flex-col gap-2 rounded-xl border border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="font-semibold text-slate-900">
                    Week {event.week_number} · {formatDisplayDate(event.event_date)}
                  </p>
                  <p className="text-sm text-slate-500">
                    {formatDisplayTime(
                      event.first_tee_time || event.start_time
                    )}{" "}
                    · {event.holes} holes
                  </p>
                </div>
                <Link
                  href={`/dashboard/leagues/${league.id}/events/${event.id}/pairings`}
                  className="inline-flex h-10 items-center justify-center rounded-xl bg-fairway px-4 text-sm font-semibold text-white"
                >
                  Manage pairings
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {tab === "scoring" ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-bold text-slate-900">League scoring</h2>
          <p className="mt-2 max-w-2xl text-sm text-slate-600">
            Live score entry, review, and corrections for this league use the
            centralized Live Scoring system — the same backend as tournaments.
            Pairings stay on this page; open Live Scoring to monitor groups and
            edit authorized scorecards.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              href={`/dashboard/scoring?kind=league&id=${league.id}`}
              className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
            >
              Open Live Scoring
            </Link>
            <button
              type="button"
              onClick={() => selectTab("pairings")}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
            >
              Manage pairings
            </button>
          </div>
        </section>
      ) : null}

      {tab === "standings" ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-bold text-slate-900">League standings</h2>
          <p className="mt-2 text-sm text-slate-600">
            Weekly boards and exports live on the shared Standings page. Season
            place-points are not configured yet — weekly ranks use entered
            scorecards and the FairCard scoring engine only.
          </p>
          <a
            href={`/dashboard/standings?tab=leagues&league=${league.id}`}
            className="mt-4 inline-flex h-10 items-center rounded-full bg-fairway px-4 text-sm font-semibold text-white hover:brightness-105"
          >
            Open Standings
          </a>
        </section>
      ) : null}

      {tab === "results" ? (
        <PlaceholderTab
          title="League results"
          body="Completed round summaries and skins results will appear here after scoring ships."
          nextSteps={[
            "Week-by-week result cards",
            "Historical preservation when schedules change",
          ]}
        />
      ) : null}

      {tab === "settings" ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-bold text-slate-900">League settings</h2>
          <dl className="mt-4 grid gap-3 sm:grid-cols-2 text-sm">
            {[
              ["Course", league.course_name],
              ["Season", String(league.season_year)],
              ["Day", WEEKDAY_LABELS[league.recurring_day]],
              ["Start time", formatDisplayTime(league.default_start_time)],
              ["Holes", String(league.holes)],
              ["Side", COURSE_SIDE_LABELS[league.course_side]],
              ["Tees", league.tee_selection],
              ["Type", league.competition_type],
              ["Format", SCORING_FORMAT_LABELS[league.scoring_format]],
              ["Basis", league.scoring_basis],
              ["Handicap %", `${league.handicap_allowance_pct}%`],
              ["Skins", league.skins_enabled ? "Enabled (not calculated)" : "Off"],
              ["Start style", league.start_style.replace("_", " ")],
              ["Pairings", league.pairing_mode],
              ["Group size", String(league.default_group_size)],
            ].map(([label, value]) => (
              <div
                key={label}
                className="rounded-xl border border-slate-100 px-3 py-2"
              >
                <dt className="text-xs uppercase tracking-wide text-slate-500">
                  {label}
                </dt>
                <dd className="mt-0.5 font-medium capitalize text-slate-900">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
          {league.description ? (
            <p className="mt-4 text-sm text-slate-600">{league.description}</p>
          ) : null}
          <Link
            href={`/dashboard/leagues/${league.id}/edit`}
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-fairway px-4 text-sm font-semibold text-white"
          >
            <ClipboardList className="h-4 w-4" />
            Edit league settings
          </Link>
        </section>
      ) : null}
    </div>
  );
}
