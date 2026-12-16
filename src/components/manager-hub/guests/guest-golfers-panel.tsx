"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  createGuestGolferAction,
  updateGuestGolferAction,
} from "@/app/dashboard/(hub)/players/guest-actions";
import type { GuestGolfer } from "@/lib/guests/types";

export function GuestGolfersPanel({ guests }: { guests: GuestGolfer[] }) {
  const router = useRouter();
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [handicap, setHandicap] = useState("");
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const filtered = guests.filter((g) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return `${g.first_name} ${g.last_name}`.toLowerCase().includes(q);
  });

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Guest Golfers</h2>
          <p className="mt-1 text-sm text-slate-600">
            Unregistered substitutes for this clubhouse only. No email, password,
            or FairCard account required. Handicaps are managed manually.
          </p>
        </div>
      </div>

      {message ? (
        <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
          {message}
        </div>
      ) : null}

      <div className="mt-4 grid gap-3 rounded-xl border border-slate-100 bg-slate-50/60 p-4 sm:grid-cols-4">
        <input
          className="h-10 rounded-xl border border-slate-200 px-3 text-sm"
          placeholder="First name"
          value={first}
          onChange={(e) => setFirst(e.target.value)}
        />
        <input
          className="h-10 rounded-xl border border-slate-200 px-3 text-sm"
          placeholder="Last name"
          value={last}
          onChange={(e) => setLast(e.target.value)}
        />
        <input
          className="h-10 rounded-xl border border-slate-200 px-3 text-sm"
          placeholder="Handicap (optional)"
          inputMode="decimal"
          value={handicap}
          onChange={(e) => setHandicap(e.target.value)}
        />
        <button
          type="button"
          disabled={pending}
          className="h-10 rounded-xl bg-fairway text-sm font-semibold text-white disabled:opacity-50"
          onClick={() => {
            startTransition(async () => {
              const result = await createGuestGolferAction({
                first_name: first,
                last_name: last,
                handicap: handicap.trim() === "" ? null : Number(handicap),
              });
              if (!result.ok) {
                setMessage(result.message);
                return;
              }
              setFirst("");
              setLast("");
              setHandicap("");
              setMessage(`Created guest ${result.guest.first_name} ${result.guest.last_name}.`);
              router.refresh();
            });
          }}
        >
          Add guest
        </button>
      </div>

      <label className="mt-4 block">
        <input
          className="h-10 w-full max-w-md rounded-xl border border-slate-200 px-3 text-sm"
          placeholder="Search guests"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>

      <ul className="mt-4 divide-y divide-slate-100">
        {filtered.length === 0 ? (
          <li className="py-8 text-center text-sm text-slate-500">
            No guest golfers yet.
          </li>
        ) : (
          filtered.map((g) => (
            <li
              key={g.id}
              className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <p className="font-semibold text-slate-900">
                  {g.last_name}, {g.first_name}
                </p>
                <p className="text-xs text-slate-500">
                  Handicap{" "}
                  {g.handicap === null || g.handicap === undefined
                    ? "—"
                    : g.handicap}{" "}
                  · {g.status}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold"
                  onClick={() => {
                    const next = window.prompt(
                      "Update guest handicap",
                      g.handicap == null ? "" : String(g.handicap)
                    );
                    if (next === null) return;
                    startTransition(async () => {
                      const result = await updateGuestGolferAction(g.id, {
                        handicap: next.trim() === "" ? null : Number(next),
                      });
                      if (!result.ok) setMessage(result.message);
                      else router.refresh();
                    });
                  }}
                >
                  Edit handicap
                </button>
                {g.status === "active" ? (
                  <button
                    type="button"
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-rose-700"
                    onClick={() => {
                      startTransition(async () => {
                        const result = await updateGuestGolferAction(g.id, {
                          status: "archived",
                        });
                        if (!result.ok) setMessage(result.message);
                        else router.refresh();
                      });
                    }}
                  >
                    Archive
                  </button>
                ) : (
                  <button
                    type="button"
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold"
                    onClick={() => {
                      startTransition(async () => {
                        const result = await updateGuestGolferAction(g.id, {
                          status: "active",
                        });
                        if (!result.ok) setMessage(result.message);
                        else router.refresh();
                      });
                    }}
                  >
                    Restore
                  </button>
                )}
              </div>
            </li>
          ))
        )}
      </ul>
    </section>
  );
}
