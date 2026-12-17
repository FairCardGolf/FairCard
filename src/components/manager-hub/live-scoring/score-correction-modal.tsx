"use client";

import { useMemo, useState, useTransition } from "react";
import {
  applyScoreCorrectionAction,
  listCorrectionsAction,
} from "@/app/dashboard/scoring/actions";
import type { LiveScorecardDetail } from "@/lib/live-scoring/types";

export function ScoreCorrectionModal({
  scorecard,
  holeNumber,
  onClose,
  onSaved,
}: {
  scorecard: LiveScorecardDetail;
  holeNumber: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const hole = scorecard.holes.find((h) => h.hole_number === holeNumber);
  const original = hole?.gross ?? null;
  const [corrected, setCorrected] = useState(
    original != null ? String(original) : ""
  );
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<
    Array<{
      id: string;
      holeNumber: number | null;
      originalGross: number | null;
      correctedGross: number | null;
      reason: string;
      createdAt: string;
    }>
  >([]);
  const [pending, startTransition] = useTransition();

  const requiresReason = [
    "submitted",
    "needs_review",
    "returned",
    "reviewed",
    "approved",
    "locked",
  ].includes(scorecard.status);

  const preview = useMemo(() => {
    const next = corrected.trim() === "" ? null : Number(corrected);
    if (next == null || !Number.isFinite(next)) return null;
    const delta =
      original == null ? null : next - original;
    const grossDelta =
      scorecard.grossTotal == null || delta == null
        ? null
        : scorecard.grossTotal + delta;
    return { next, delta, grossDelta };
  }, [corrected, original, scorecard.grossTotal]);

  function loadHistory() {
    startTransition(async () => {
      const result = await listCorrectionsAction({
        competitionType: scorecard.kind,
        competitionId: scorecard.competitionId,
        scorecardId: scorecard.id,
      });
      if (result.ok) setHistory(result.rows);
    });
  }

  function save() {
    setError(null);
    const value = corrected.trim() === "" ? null : Number(corrected);
    if (value != null && (!Number.isFinite(value) || value < 1 || value > 20)) {
      setError("Corrected score must be between 1 and 20.");
      return;
    }
    if (requiresReason && !reason.trim()) {
      setError("A correction reason is required for submitted scorecards.");
      return;
    }
    if (scorecard.finalized) {
      setError(
        "Finalized scores are locked. Historical corrections remain blocked until full recalculation is tested."
      );
      return;
    }
    startTransition(async () => {
      const result = await applyScoreCorrectionAction({
        competitionType: scorecard.kind,
        competitionId: scorecard.competitionId,
        roundOrEventId: scorecard.roundOrEventId,
        scorecardId: scorecard.id,
        holeNumber,
        correctedGross: value,
        reason: reason.trim() || "Manager correction during live scoring",
        expectedRevision: scorecard.revision,
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      onSaved();
    });
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 p-4 sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="score-correction-title"
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-card shadow-xl"
      >
        <div className="border-b border-border px-5 py-4">
          <h2
            id="score-correction-title"
            className="text-lg font-semibold text-foreground"
          >
            Edit Score
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {scorecard.displayName}
            {scorecard.playerCode ? ` · ${scorecard.playerCode}` : ""}
          </p>
        </div>

        <div className="space-y-4 px-5 py-4 text-sm">
          <dl className="grid grid-cols-2 gap-3">
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                Event
              </dt>
              <dd className="font-medium text-foreground">
                {scorecard.kind === "tournament" ? "Tournament" : "League"}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                Hole
              </dt>
              <dd className="font-medium text-foreground">
                {holeNumber}
                {hole ? ` · Par ${hole.par}` : ""}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                Original score
              </dt>
              <dd className="font-medium text-foreground">
                {original ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                Status
              </dt>
              <dd className="font-medium capitalize text-foreground">
                {scorecard.status.replaceAll("_", " ")}
              </dd>
            </div>
          </dl>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">
              Corrected score
            </span>
            <input
              type="number"
              min={1}
              max={20}
              value={corrected}
              onChange={(e) => setCorrected(e.target.value)}
              className="w-full rounded-lg border border-border px-3 py-2 text-foreground outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted-foreground">
              Reason for correction
              {requiresReason ? " (required)" : ""}
            </span>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              placeholder="Golfer reported an incorrect score."
              className="w-full rounded-lg border border-border px-3 py-2 text-foreground outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
            />
          </label>

          {preview ? (
            <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 px-3 py-2 text-emerald-900 dark:border-emerald-800/40 dark:bg-emerald-950/40 dark:text-emerald-300">
              Preview: hole {holeNumber} → {preview.next}
              {preview.grossDelta != null
                ? ` · estimated gross total ${preview.grossDelta}`
                : ""}
              . Rankings recalculate after save.
            </div>
          ) : null}

          {error ? (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-800">
              {error}
            </p>
          ) : null}

          <div>
            <button
              type="button"
              onClick={loadHistory}
              className="text-xs font-medium text-emerald-800 underline-offset-2 hover:underline"
            >
              View correction history
            </button>
            {history.length > 0 ? (
              <ul className="mt-2 max-h-40 space-y-2 overflow-y-auto rounded-lg border border-border p-2">
                {history.map((row) => (
                  <li key={row.id} className="text-xs text-muted-foreground">
                    Hole {row.holeNumber ?? "—"}: {row.originalGross ?? "—"} →{" "}
                    {row.correctedGross ?? "—"} · {row.reason} ·{" "}
                    {new Date(row.createdAt).toLocaleString()}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-border px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-muted"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={save}
            className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            {pending ? "Saving…" : "Save Correction"}
          </button>
        </div>
      </div>
    </div>
  );
}
