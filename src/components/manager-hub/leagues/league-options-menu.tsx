"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MoreHorizontal } from "lucide-react";
import {
  archiveLeagueAction,
  duplicateLeagueAction,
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
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onDuplicate() {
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
          <div className="absolute right-0 z-20 mt-1 w-56 rounded-xl border border-border bg-card p-1 shadow-lg">
            <button
              type="button"
              className="block w-full rounded-lg px-3 py-2 text-left text-sm text-muted-foreground hover:bg-muted"
              onClick={() => {
                setOpen(false);
                router.push(`/dashboard/leagues/${leagueId}/edit`);
              }}
            >
              Edit league settings
            </button>
            <button
              type="button"
              disabled={pending}
              className="block w-full rounded-lg px-3 py-2 text-left text-sm text-muted-foreground hover:bg-muted disabled:opacity-50"
              onClick={onDuplicate}
            >
              Duplicate settings
            </button>
            {!archived ? (
              <button
                type="button"
                className="block w-full rounded-lg px-3 py-2 text-left text-sm text-rose-700 hover:bg-rose-50"
                onClick={() => setConfirmArchive(true)}
              >
                Archive league
              </button>
            ) : null}
            {confirmArchive ? (
              <div className="mt-1 rounded-lg border border-rose-200 bg-rose-50 p-3">
                <p className="text-xs text-rose-800">
                  Archive “{leagueName}”? Historical results stay saved. This
                  cannot be undone from this menu.
                </p>
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    disabled={pending}
                    className="rounded-md bg-rose-700 px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50"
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
            {message ? (
              <p className="px-3 py-2 text-xs text-rose-700">{message}</p>
            ) : null}
            <p className="px-3 py-2 text-[11px] leading-snug text-muted-foreground">
              Duplicate copies settings and a fresh schedule only — not players
              or scores.
            </p>
          </div>
        </>
      ) : null}
    </div>
  );
}
