"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MoreHorizontal } from "lucide-react";
import {
  archiveLeagueAction,
  deleteLeagueAction,
  duplicateLeagueAction,
  restoreLeagueAction,
} from "@/app/dashboard/leagues/actions";

export function LeagueOptionsMenu({
  leagueId,
  leagueName,
  archived,
}: {
  leagueId: string;
  leagueName: string;
  archived?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteName, setDeleteName] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onClone() {
    setMessage(null);
    startTransition(async () => {
      const result = await duplicateLeagueAction(leagueId);
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setOpen(false);
      if (result.id) router.push(`/dashboard/leagues/${result.id}/edit`);
      else router.refresh();
    });
  }

  function onArchive() {
    setMessage(null);
    startTransition(async () => {
      const result = await archiveLeagueAction(leagueId);
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setConfirmArchive(false);
      setOpen(false);
      router.refresh();
    });
  }

  function onRestore() {
    setMessage(null);
    startTransition(async () => {
      const result = await restoreLeagueAction(leagueId);
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setOpen(false);
      router.refresh();
    });
  }

  function onDelete() {
    setMessage(null);
    startTransition(async () => {
      const result = await deleteLeagueAction(leagueId, deleteName);
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setConfirmDelete(false);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <div className="relative">
      <button
        type="button"
        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-muted"
        aria-label={`More options for ${leagueName}`}
        aria-expanded={open}
        onClick={() => {
          setOpen((v) => !v);
          setConfirmArchive(false);
          setConfirmDelete(false);
          setDeleteName("");
          setMessage(null);
        }}
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>

      {open ? (
        <>
          <button
            type="button"
            className="fixed inset-0 z-10 cursor-default"
            aria-label="Close menu"
            onClick={() => setOpen(false)}
          />
          <div className="absolute right-0 z-20 mt-1 w-60 rounded-xl border border-border bg-card p-1 shadow-lg">
            <button
              type="button"
              className="block w-full rounded-lg px-3 py-2 text-left text-sm text-foreground hover:bg-muted"
              onClick={() => {
                setOpen(false);
                router.push(`/dashboard/leagues/${leagueId}`);
              }}
            >
              Manage League
            </button>
            <button
              type="button"
              className="block w-full rounded-lg px-3 py-2 text-left text-sm text-muted-foreground hover:bg-muted"
              onClick={() => {
                setOpen(false);
                router.push(`/dashboard/leagues/${leagueId}/edit`);
              }}
            >
              League Settings
            </button>
            <button
              type="button"
              disabled={pending}
              className="block w-full rounded-lg px-3 py-2 text-left text-sm text-muted-foreground hover:bg-muted disabled:opacity-50"
              onClick={onClone}
            >
              Clone League
            </button>
            {!archived ? (
              <button
                type="button"
                className="block w-full rounded-lg px-3 py-2 text-left text-sm text-muted-foreground hover:bg-muted"
                onClick={() => setConfirmArchive(true)}
              >
                Archive League
              </button>
            ) : (
              <button
                type="button"
                disabled={pending}
                className="block w-full rounded-lg px-3 py-2 text-left text-sm text-muted-foreground hover:bg-muted disabled:opacity-50"
                onClick={onRestore}
              >
                Restore League
              </button>
            )}
            <button
              type="button"
              className="block w-full rounded-lg px-3 py-2 text-left text-sm text-rose-700 hover:bg-rose-50"
              onClick={() => setConfirmDelete(true)}
            >
              Delete League
            </button>

            {confirmArchive ? (
              <div className="mt-1 rounded-lg border border-amber-200 bg-amber-50 p-3">
                <p className="text-xs text-amber-950">
                  Archive “{leagueName}”? Historical results, points, and payouts
                  stay preserved and available for cloning.
                </p>
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    disabled={pending}
                    className="rounded-md bg-amber-800 px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50"
                    onClick={onArchive}
                  >
                    Confirm archive
                  </button>
                  <button
                    type="button"
                    className="rounded-md px-2.5 py-1 text-xs font-semibold text-muted-foreground"
                    onClick={() => setConfirmArchive(false)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : null}

            {confirmDelete ? (
              <div className="mt-1 rounded-lg border border-rose-200 bg-rose-50 p-3">
                <p className="text-xs text-rose-800">
                  Permanent delete is only allowed without protected history.
                  Type the league name to confirm.
                </p>
                <input
                  className="mt-2 h-8 w-full rounded-md border border-rose-200 px-2 text-xs"
                  value={deleteName}
                  onChange={(e) => setDeleteName(e.target.value)}
                  placeholder={leagueName}
                  aria-label="Confirm league name"
                />
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    disabled={pending || deleteName.trim() !== leagueName}
                    className="rounded-md bg-rose-700 px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50"
                    onClick={onDelete}
                  >
                    Delete permanently
                  </button>
                  <button
                    type="button"
                    className="rounded-md px-2.5 py-1 text-xs font-semibold text-muted-foreground"
                    onClick={() => setConfirmDelete(false)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : null}

            {message ? (
              <p className="px-3 py-2 text-xs text-rose-700">{message}</p>
            ) : null}
            <p className="px-3 py-2 text-[11px] leading-snug text-muted-foreground">
              Clone creates a new draft league ID and join code. Scores, points,
              payouts, and handicap locks are not copied.
            </p>
          </div>
        </>
      ) : null}
    </div>
  );
}
