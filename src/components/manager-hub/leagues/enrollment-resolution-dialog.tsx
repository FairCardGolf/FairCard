"use client";

import { useState, useTransition } from "react";
import { enrollLeaguePlayersAction } from "@/app/dashboard/(hub)/leagues/actions";
import type { LeagueEnrollmentIssue } from "@/lib/schedule/enrollment-types";

export function EnrollmentResolutionDialog({
  leagueId,
  issue,
  onCancel,
  onEnrolled,
}: {
  leagueId: string;
  issue: LeagueEnrollmentIssue;
  onCancel: () => void;
  onEnrolled: () => void | Promise<void>;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function enroll() {
    setError(null);
    startTransition(async () => {
      const result = await enrollLeaguePlayersAction(
        leagueId,
        issue.golfers.map((golfer) => golfer.golferId)
      );
      if (!result.ok) {
        setError(result.message || "Could not enroll the selected golfers.");
        return;
      }
      if ((result.enrolled ?? 0) === 0 && (result.skipped?.length ?? 0) > 0) {
        setError(result.skipped?.join(" ") || "No golfers were enrolled.");
        return;
      }
      await onEnrolled();
    });
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 p-4 sm:items-center">
      <div
        role="dialog"
        aria-labelledby="enrollment-resolution-title"
        className="w-full max-w-lg rounded-2xl bg-card p-5 shadow-xl"
      >
        <h3
          id="enrollment-resolution-title"
          className="text-lg font-bold text-foreground"
        >
          {issue.message}
        </h3>
        <p className="mt-2 text-sm text-muted-foreground">
          Enroll the golfers below to continue. Existing partnerships, team
          numbers, and schedule records stay in place.
        </p>
        <ul className="mt-3 max-h-56 space-y-2 overflow-y-auto">
          {issue.golfers.map((golfer) => (
            <li
              key={golfer.golferId}
              className="rounded-xl border border-border px-3 py-2 text-sm"
            >
              <span className="font-semibold text-foreground">
                {`${golfer.firstName} ${golfer.lastName}`.trim() || "Golfer"}
              </span>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                Player ID {golfer.playerId || "unavailable"}
              </span>
            </li>
          ))}
        </ul>
        {error ? (
          <p className="mt-3 text-sm text-rose-700">{error}</p>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={pending || issue.golfers.length === 0}
            onClick={enroll}
            className="rounded-xl bg-fairway px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            Enroll Golfers
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={onCancel}
            className="rounded-xl border border-border px-4 py-2 text-sm font-semibold"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
