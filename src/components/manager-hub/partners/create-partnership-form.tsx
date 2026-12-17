"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GolferPicker } from "@/components/manager-hub/partners/golfer-picker";
import { createPartnershipAction } from "@/app/dashboard/(hub)/partners/actions";
import type { PartnershipGolfer } from "@/lib/partners/types";

/**
 * Create Partners must always start empty when the page is opened.
 * A remount key forces GolferPicker (including search) to reset even if
 * Next.js soft-navigation reuses the client tree.
 */
export function CreatePartnershipForm({
  golfers,
}: {
  golfers: PartnershipGolfer[];
}) {
  const router = useRouter();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [pickerKey, setPickerKey] = useState(0);
  const [pending, startTransition] = useTransition();

  function resetForm() {
    setSelectedIds([]);
    setMessage(null);
    setPickerKey((k) => k + 1);
  }

  useEffect(() => {
    resetForm();
    // Fresh open only — do not depend on golfers list refreshes mid-create.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onSubmit() {
    setMessage(null);
    if (selectedIds.length < 2) {
      setMessage("Select at least two golfers.");
      return;
    }
    startTransition(async () => {
      const result = await createPartnershipAction(selectedIds);
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      resetForm();
      router.push(
        result.id ? `/dashboard/partners/${result.id}` : "/dashboard/partners"
      );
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
          automatically from last names.
        </p>
      </div>

      {message ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {message}
        </div>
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
          Create Partnership
        </button>
        <Link
          href="/dashboard/partners"
          onClick={resetForm}
          className="inline-flex h-11 items-center rounded-xl border border-border px-5 text-sm font-semibold text-muted-foreground"
        >
          Cancel
        </Link>
      </div>
    </div>
  );
}
