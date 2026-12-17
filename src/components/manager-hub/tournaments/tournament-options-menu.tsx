"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MoreHorizontal } from "lucide-react";
import {
  archiveTournamentAction,
  duplicateTournamentAction,
} from "@/app/dashboard/tournaments/actions";

export function TournamentOptionsMenu({
  tournamentId,
  name,
}: {
  tournamentId: string;
  name: string;
}) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  function onDuplicate() {
    setMessage(null);
    startTransition(async () => {
      const result = await duplicateTournamentAction(tournamentId);
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setOpen(false);
      if (result.id) router.push(`/dashboard/tournaments/${result.id}/edit`);
      router.refresh();
    });
  }

  function onArchive() {
    if (
      !window.confirm(
        `Archive “${name}”? Golfers will no longer be able to join with its code. Scores and registrations stay saved.`
      )
    ) {
      return;
    }
    setMessage(null);
    startTransition(async () => {
      const result = await archiveTournamentAction(tournamentId);
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-label="Tournament options"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border text-muted-foreground hover:bg-muted"
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {open ? (
        <div className="absolute right-0 z-20 mt-1 w-48 overflow-hidden rounded-xl border border-border bg-card shadow-lg">
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              setOpen(false);
              router.push(`/dashboard/tournaments/${tournamentId}/edit`);
            }}
            className="block w-full px-3 py-2 text-left text-sm text-muted-foreground hover:bg-muted"
          >
            Edit
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={onDuplicate}
            className="block w-full px-3 py-2 text-left text-sm text-muted-foreground hover:bg-muted"
          >
            Duplicate settings
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={onArchive}
            className="block w-full px-3 py-2 text-left text-sm text-rose-700 hover:bg-rose-50"
          >
            Archive
          </button>
          {message ? (
            <p className="border-t border-border px-3 py-2 text-xs text-rose-600">
              {message}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
