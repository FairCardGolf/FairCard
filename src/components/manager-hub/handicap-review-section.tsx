"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, X } from "lucide-react";
import { approveHandicapAction } from "@/app/dashboard/actions";
import { StatusBadge } from "@/components/manager-hub/status-badge";
import { formatHandicap } from "@/lib/handicaps/format";
import type { PendingHandicapReview } from "@/lib/clubhouse/types";

function formatJoined(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function HandicapReviewSection({
  pendingReviews,
}: {
  pendingReviews: PendingHandicapReview[];
}) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [startingHandicap, setStartingHandicap] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const selected = useMemo(
    () => pendingReviews.find((r) => r.membershipId === selectedId) ?? null,
    [pendingReviews, selectedId]
  );

  function openReview(item: PendingHandicapReview) {
    setSelectedId(item.membershipId);
    setStartingHandicap(
      item.selfReportedHandicap != null
        ? formatHandicap(item.selfReportedHandicap)
        : item.existingFaircardHandicap != null
          ? formatHandicap(item.existingFaircardHandicap)
          : ""
    );
    setNotes("");
    setError(null);
  }

  function closeReview() {
    setSelectedId(null);
    setError(null);
  }

  function onApprove() {
    if (!selected) return;
    setError(null);
    startTransition(async () => {
      const result = await approveHandicapAction({
        membershipId: selected.membershipId,
        startingHandicap,
        notes,
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      closeReview();
      router.refresh();
    });
  }

  return (
    <section
      id="handicap-review"
      className="rounded-2xl border border-border bg-card p-5 shadow-sm"
    >
      <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-foreground">
            New Players — Handicap Review
          </h2>
          <p className="text-sm text-muted-foreground">
            Assign an initial FairCard Handicap. This is not a USGA Handicap
            Index.
          </p>
        </div>
        <p className="text-sm font-semibold text-muted-foreground">
          {pendingReviews.length} awaiting review
        </p>
      </div>

      {pendingReviews.length === 0 ? (
        <div className="flex items-start gap-3 rounded-xl border border-emerald-100 bg-emerald-50/70 px-4 py-5 text-sm text-emerald-900 dark:border-emerald-800/40 dark:bg-emerald-950/40 dark:text-emerald-300">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
          <p>
            You&apos;re all caught up. No new players require handicap review.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-2 py-2 font-semibold">Golfer</th>
                <th className="px-2 py-2 font-semibold">Player ID</th>
                <th className="px-2 py-2 font-semibold">Joined</th>
                <th className="px-2 py-2 font-semibold">League</th>
                <th className="px-2 py-2 font-semibold">Self-reported</th>
                <th className="px-2 py-2 font-semibold">Status</th>
                <th className="px-2 py-2 font-semibold"> </th>
              </tr>
            </thead>
            <tbody>
              {pendingReviews.map((row) => (
                <tr
                  key={row.membershipId}
                  className="border-b border-border last:border-0"
                >
                  <td className="px-2 py-3 font-semibold text-foreground">
                    {row.fullName}
                  </td>
                  <td className="px-2 py-3 font-mono text-xs text-muted-foreground">
                    {row.faircardPlayerId}
                  </td>
                  <td className="px-2 py-3 text-muted-foreground">
                    {formatJoined(row.joinedAt)}
                  </td>
                  <td className="px-2 py-3 text-muted-foreground">
                    {row.leagueJoined ?? "—"}
                  </td>
                  <td className="px-2 py-3 text-muted-foreground">
                    {formatHandicap(row.selfReportedHandicap)}
                  </td>
                  <td className="px-2 py-3">
                    <StatusBadge status="Pending Review" />
                  </td>
                  <td className="px-2 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => openReview(row)}
                      className="rounded-lg bg-fairway px-3 py-1.5 text-xs font-semibold text-white hover:bg-fairway-dark"
                    >
                      Review
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selected ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="handicap-review-title"
            className="w-full max-w-lg rounded-2xl bg-card p-5 shadow-xl"
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h3
                  id="handicap-review-title"
                  className="text-lg font-bold text-foreground"
                >
                  Review FairCard Handicap
                </h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Manager-approved values are labeled FairCard Handicap, not
                  Official USGA Handicap Indexes.
                </p>
              </div>
              <button
                type="button"
                onClick={closeReview}
                className="rounded-lg p-2 text-muted-foreground hover:bg-muted"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <dl className="grid gap-3 rounded-xl border border-border bg-muted p-4 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Golfer</dt>
                <dd className="font-semibold text-foreground">
                  {selected.fullName}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">FairCard Player ID</dt>
                <dd className="font-mono text-xs font-semibold text-foreground">
                  {selected.faircardPlayerId}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Self-reported</dt>
                <dd className="font-medium text-foreground">
                  {formatHandicap(selected.selfReportedHandicap)}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Existing FairCard Handicap</dt>
                <dd className="font-medium text-foreground">
                  {formatHandicap(selected.existingFaircardHandicap)}
                </dd>
              </div>
            </dl>

            <label className="mt-4 block text-sm font-semibold text-foreground">
              Starting FairCard Handicap
              <input
                value={startingHandicap}
                onChange={(e) => setStartingHandicap(e.target.value)}
                placeholder="e.g. 12.4 or +2.5"
                className="mt-1.5 h-11 w-full rounded-xl border border-border px-3 text-sm outline-none focus:border-fairway"
              />
            </label>
            <p className="mt-1 text-xs text-muted-foreground">
              Decimals and plus handicaps are supported (enter +2.5 for a plus
              handicap).
            </p>

            <label className="mt-4 block text-sm font-semibold text-foreground">
              Manager notes (optional)
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                className="mt-1.5 w-full rounded-xl border border-border px-3 py-2 text-sm outline-none focus:border-fairway"
                placeholder="Reason for this starting handicap"
              />
            </label>

            {error ? (
              <p className="mt-3 text-sm font-medium text-rose-600">{error}</p>
            ) : null}

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={closeReview}
                disabled={isPending}
                className="rounded-xl border border-border px-4 py-2.5 text-sm font-semibold text-muted-foreground hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onApprove}
                disabled={isPending || !startingHandicap.trim()}
                className="rounded-xl bg-fairway px-4 py-2.5 text-sm font-semibold text-white hover:bg-fairway-dark disabled:opacity-60"
              >
                {isPending ? "Saving…" : "Approve Handicap"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
