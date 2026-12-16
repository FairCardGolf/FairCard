"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GolferPicker } from "@/components/manager-hub/partners/golfer-picker";
import {
  deletePartnershipAction,
  planDeletePartnershipAction,
  updatePartnershipAction,
} from "@/app/dashboard/(hub)/partners/actions";
import type { Partnership, PartnershipGolfer } from "@/lib/partners/types";

export function EditPartnershipForm({
  partnership,
  golfers,
}: {
  partnership: Partnership;
  golfers: PartnershipGolfer[];
}) {
  const router = useRouter();
  const [selectedIds, setSelectedIds] = useState(
    partnership.golfers.map((g) => g.id)
  );
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const archived = partnership.status === "archived";

  function onSave() {
    setMessage(null);
    if (selectedIds.length < 2) {
      setMessage("An active partnership needs at least two golfers.");
      return;
    }
    startTransition(async () => {
      const result = await updatePartnershipAction(partnership.id, selectedIds);
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      router.refresh();
      setMessage("Changes saved.");
    });
  }

  function onDelete() {
    setMessage(null);
    startTransition(async () => {
      const plan = await planDeletePartnershipAction(partnership.id);
      if (!plan.ok) {
        setMessage(plan.message);
        return;
      }
      const confirmed = window.confirm(plan.plan.message + "\n\nContinue?");
      if (!confirmed) return;
      const result = await deletePartnershipAction(partnership.id);
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      router.push("/dashboard/partners");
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
          <span className="text-slate-400"> / </span>
          {partnership.name}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">
            {partnership.name}
          </h1>
          <span
            className={
              partnership.status === "active"
                ? "rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800"
                : "rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600"
            }
          >
            {partnership.status === "active" ? "Active" : "Archived"}
          </span>
        </div>
        <p className="mt-1 text-slate-600">
          {partnership.golfers.length} golfers · Editing updates the live
          roster only. Historical pairings stay unchanged.
        </p>
      </div>

      {message ? (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            message === "Changes saved."
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          {message}
        </div>
      ) : null}

      {archived ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
          This partnership is archived and cannot be edited. It will not appear
          when generating new pairings.
        </div>
      ) : (
        <GolferPicker
          golfers={golfers}
          selectedIds={selectedIds}
          onChange={setSelectedIds}
        />
      )}

      <div className="flex flex-wrap gap-2">
        {!archived ? (
          <button
            type="button"
            disabled={pending || selectedIds.length < 2}
            onClick={onSave}
            className="inline-flex h-11 items-center rounded-xl bg-fairway px-5 text-sm font-semibold text-white disabled:opacity-50"
          >
            Save Changes
          </button>
        ) : null}
        <Link
          href="/dashboard/partners"
          className="inline-flex h-11 items-center rounded-xl border border-slate-200 px-5 text-sm font-semibold text-slate-700"
        >
          Cancel
        </Link>
        <button
          type="button"
          disabled={pending}
          onClick={onDelete}
          className="inline-flex h-11 items-center rounded-xl border border-rose-300 bg-rose-50 px-5 text-sm font-semibold text-rose-800 disabled:opacity-50"
        >
          Delete Partnership
        </button>
      </div>
    </div>
  );
}
