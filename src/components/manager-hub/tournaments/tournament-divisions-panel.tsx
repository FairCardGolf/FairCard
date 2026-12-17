"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  createTournamentDivisionAction,
  deleteTournamentDivisionAction,
  updateTournamentDivisionAction,
} from "@/app/dashboard/tournaments/actions";
import type { Tournament } from "@/lib/tournaments/types";
import type { TournamentDivisionRow } from "@/lib/tournaments/divisions";

export function TournamentDivisionsPanel({
  tournament,
  divisions,
}: {
  tournament: Tournament;
  divisions: TournamentDivisionRow[];
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [hMin, setHMin] = useState("");
  const [hMax, setHMax] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const locked = Boolean(tournament.started_at || tournament.finalized_at);

  if (!tournament.flights_enabled) {
    return (
      <div className="rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground shadow-sm">
        Flights are disabled for this tournament. Enable{" "}
        <span className="font-semibold">Flights or divisions</span> in Edit
        Tournament settings, then return here to create handicap bands.
      </div>
    );
  }

  function create() {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await createTournamentDivisionAction(tournament.id, {
        name,
        description: description || undefined,
        handicapMin: hMin.trim() ? Number(hMin) : null,
        handicapMax: hMax.trim() ? Number(hMax) : null,
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setName("");
      setDescription("");
      setHMin("");
      setHMax("");
      setMessage("Flight created.");
      router.refresh();
    });
  }

  function saveRow(division: TournamentDivisionRow, form: FormData) {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const minRaw = String(form.get("handicap_min") ?? "").trim();
      const maxRaw = String(form.get("handicap_max") ?? "").trim();
      const result = await updateTournamentDivisionAction(
        tournament.id,
        division.id,
        {
          name: String(form.get("name") ?? ""),
          description: String(form.get("description") ?? ""),
          handicapMin: minRaw ? Number(minRaw) : null,
          handicapMax: maxRaw ? Number(maxRaw) : null,
          sortOrder: Number(form.get("sort_order") ?? division.sortOrder),
        }
      );
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setMessage("Flight updated.");
      router.refresh();
    });
  }

  function remove(divisionId: string) {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await deleteTournamentDivisionAction(
        tournament.id,
        divisionId
      );
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setMessage("Flight removed.");
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-foreground">
          Flights &amp; divisions
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Optional handicap bands for grouping standings. Create flights before
          the tournament starts.
        </p>

        {!locked ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-sm font-semibold text-foreground sm:col-span-2">
              Name
              <input
                className="mt-1.5 h-11 w-full rounded-xl border border-border px-3"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Championship"
              />
            </label>
            <label className="text-sm font-semibold text-foreground">
              HCP min
              <input
                type="number"
                className="mt-1.5 h-11 w-full rounded-xl border border-border px-3"
                value={hMin}
                onChange={(e) => setHMin(e.target.value)}
              />
            </label>
            <label className="text-sm font-semibold text-foreground">
              HCP max
              <input
                type="number"
                className="mt-1.5 h-11 w-full rounded-xl border border-border px-3"
                value={hMax}
                onChange={(e) => setHMax(e.target.value)}
              />
            </label>
            <label className="text-sm font-semibold text-foreground sm:col-span-2 lg:col-span-4">
              Description
              <input
                className="mt-1.5 h-11 w-full rounded-xl border border-border px-3"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="0–9.9 FairCard Handicap"
              />
            </label>
            <button
              type="button"
              disabled={pending || !name.trim()}
              onClick={create}
              className="inline-flex h-11 items-center justify-center rounded-xl bg-fairway px-4 text-sm font-semibold text-white hover:brightness-105 disabled:opacity-50 sm:col-span-2 lg:col-span-4 lg:w-fit"
            >
              {pending ? "Saving…" : "Add flight"}
            </button>
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">
            Flights are locked after the tournament starts.
          </p>
        )}
      </section>

      <section className="space-y-3">
        {divisions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground">
            No flights yet. Add championship / first / second flight bands if
            you want separate standings.
          </div>
        ) : (
          divisions.map((d) => (
            <form
              key={d.id}
              className="rounded-2xl border border-border bg-card p-4 shadow-sm"
              onSubmit={(e) => {
                e.preventDefault();
                saveRow(d, new FormData(e.currentTarget));
              }}
            >
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
                <label className="text-xs font-semibold uppercase text-muted-foreground lg:col-span-2">
                  Name
                  <input
                    name="name"
                    defaultValue={d.name}
                    disabled={locked}
                    className="mt-1 h-10 w-full rounded-lg border border-border px-2 text-sm font-medium text-foreground"
                  />
                </label>
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  HCP min
                  <input
                    name="handicap_min"
                    type="number"
                    defaultValue={d.handicapMin ?? ""}
                    disabled={locked}
                    className="mt-1 h-10 w-full rounded-lg border border-border px-2 text-sm"
                  />
                </label>
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  HCP max
                  <input
                    name="handicap_max"
                    type="number"
                    defaultValue={d.handicapMax ?? ""}
                    disabled={locked}
                    className="mt-1 h-10 w-full rounded-lg border border-border px-2 text-sm"
                  />
                </label>
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  Sort
                  <input
                    name="sort_order"
                    type="number"
                    defaultValue={d.sortOrder}
                    disabled={locked}
                    className="mt-1 h-10 w-full rounded-lg border border-border px-2 text-sm"
                  />
                </label>
                <label className="text-xs font-semibold uppercase text-muted-foreground lg:col-span-4">
                  Description
                  <input
                    name="description"
                    defaultValue={d.description}
                    disabled={locked}
                    className="mt-1 h-10 w-full rounded-lg border border-border px-2 text-sm"
                  />
                </label>
                <p className="text-xs text-muted-foreground lg:col-span-2 lg:self-end">
                  {d.memberCount} assigned
                </p>
                {!locked ? (
                  <div className="flex flex-wrap gap-2 lg:col-span-6">
                    <button
                      type="submit"
                      disabled={pending}
                      className="inline-flex h-10 items-center rounded-lg bg-foreground px-3 text-sm font-semibold text-background disabled:opacity-50"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => remove(d.id)}
                      className="inline-flex h-10 items-center rounded-lg border border-rose-200 px-3 text-sm font-semibold text-rose-700 disabled:opacity-50"
                    >
                      Delete
                    </button>
                  </div>
                ) : null}
              </div>
            </form>
          ))
        )}
      </section>

      {error ? (
        <p className="text-sm font-medium text-rose-600">{error}</p>
      ) : null}
      {message ? (
        <p className="text-sm font-medium text-emerald-700">{message}</p>
      ) : null}
    </div>
  );
}
