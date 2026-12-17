"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GolferPicker } from "@/components/manager-hub/partners/golfer-picker";
import { createPartnershipAction } from "@/app/dashboard/(hub)/partners/actions";
import { buildPartnershipName } from "@/lib/partners/naming";
import type { PartnershipGolfer } from "@/lib/partners/types";

/**
 * Create Partners supports consecutive creations without leaving the page.
 * After each success: clear selection, search, and preview; stay on this page.
 * Done returns to Partners. Cancel is shown before the first success.
 */
export function CreatePartnershipForm({
  golfers,
}: {
  golfers: PartnershipGolfer[];
}) {
  const router = useRouter();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pickerKey, setPickerKey] = useState(0);
  const [createdCount, setCreatedCount] = useState(0);
  const [pending, startTransition] = useTransition();

  function resetSelection() {
    setSelectedIds([]);
    setError(null);
    setPickerKey((k) => k + 1);
  }

  useEffect(() => {
    resetSelection();
    setSuccess(null);
    setCreatedCount(0);
    // Fresh open only — do not depend on golfers list refreshes mid-create.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const previewName = useMemo(() => {
    if (selectedIds.length < 2) return "";
    const selected = golfers.filter((g) => selectedIds.includes(g.id));
    return buildPartnershipName(selected);
  }, [golfers, selectedIds]);

  function onSubmit() {
    setError(null);
    setSuccess(null);
    if (selectedIds.length < 2) {
      setError("Select at least two golfers.");
      return;
    }
    const namePreview = previewName;
    startTransition(async () => {
      const result = await createPartnershipAction(selectedIds);
      if (!result.ok) {
        setError(result.message);
        // Preserve selection + search state for retry.
        return;
      }
      setSuccess(
        `${namePreview || "Partnership"} successfully created.`
      );
      setCreatedCount((n) => n + 1);
      resetSelection();
      router.refresh();
    });
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <p className="text-sm font-medium text-fairway">
          <Link href="/dashboard/partners" className="hover:underline">
            Partners
          </Link>
          <span className="text-muted-foreground"> / </span>
          Create
        </p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-foreground">
          Create Partners
        </h1>
        <p className="mt-1 text-muted-foreground">
          Choose golfers from this clubhouse. The partnership name is created
          automatically from last names. You can create multiple partnerships
          without leaving this page.
        </p>
      </div>

      {success ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-800/50 dark:bg-emerald-950/40 dark:text-emerald-200">
          {success}
        </div>
      ) : null}

      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-800/50 dark:bg-rose-950/40 dark:text-rose-200">
          {error}
        </div>
      ) : null}

      {createdCount > 0 ? (
        <p className="text-sm text-muted-foreground">
          Partnerships created this session: {createdCount}
        </p>
      ) : null}

      {previewName ? (
        <p className="text-sm text-muted-foreground">
          Name preview:{" "}
          <span className="font-semibold text-foreground">{previewName}</span>
        </p>
      ) : null}

      <GolferPicker
        key={pickerKey}
        golfers={golfers}
        selectedIds={selectedIds}
        onChange={setSelectedIds}
      />

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending || selectedIds.length < 2}
          onClick={onSubmit}
          className="inline-flex h-11 items-center rounded-xl bg-fairway px-5 text-sm font-semibold text-white disabled:opacity-50"
        >
          {pending ? "Saving…" : "Create Partnership"}
        </button>
        {createdCount === 0 ? (
          <Link
            href="/dashboard/partners"
            onClick={resetSelection}
            className="inline-flex h-11 items-center rounded-xl border border-border px-5 text-sm font-semibold text-muted-foreground"
          >
            Cancel
          </Link>
        ) : (
          <Link
            href="/dashboard/partners"
            className="inline-flex h-11 items-center rounded-xl border border-border px-5 text-sm font-semibold text-foreground"
          >
            Done
          </Link>
        )}
      </div>
    </div>
  );
}
