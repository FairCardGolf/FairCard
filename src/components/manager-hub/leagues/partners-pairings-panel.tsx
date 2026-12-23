"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import {
  generatePartnerPairingsAction,
  previewPartnerPairingsAction,
  setLeaguePartnershipsAction,
} from "@/app/dashboard/leagues/actions";
import type { Partnership, PartnerPairingPreview } from "@/lib/partners/types";
import { EnrollmentResolutionDialog } from "@/components/manager-hub/leagues/enrollment-resolution-dialog";
import type { LeagueEnrollmentIssue } from "@/lib/schedule/enrollment-types";

export function PartnersPairingsPanel({
  leagueId,
  eventId,
  firstTeeTime,
  intervalMinutes,
  partnerships,
  initialSelectedIds,
  hasExistingPairings,
}: {
  leagueId: string;
  eventId: string;
  firstTeeTime: string;
  intervalMinutes: number;
  partnerships: Partnership[];
  initialSelectedIds: string[];
  hasExistingPairings: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>(initialSelectedIds);
  const [message, setMessage] = useState<string | null>(null);
  const [preview, setPreview] = useState<PartnerPairingPreview | null>(null);
  const [enrollmentIssue, setEnrollmentIssue] =
    useState<LeagueEnrollmentIssue | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return partnerships
      .filter((p) => p.status === "active")
      .filter((p) => {
        if (!q) return true;
        const hay = `${p.name} ${p.golfers
          .map((g) => `${g.first_name} ${g.last_name}`)
          .join(" ")}`.toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [partnerships, query]);

  function toggle(id: string) {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
    setPreview(null);
  }

  function runSaveAndPreview() {
    setMessage(null);
    startTransition(async () => {
      const save = await setLeaguePartnershipsAction(leagueId, selected);
      if (!save.ok) {
        if (save.enrollment) {
          setEnrollmentIssue(save.enrollment);
          return;
        }
        setMessage(save.message || "Could not save selections.");
        return;
      }
      const result = await previewPartnerPairingsAction(leagueId, selected);
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setPreview(result.preview);
      if (!result.preview.ok) {
        setMessage(result.preview.message || "Resolve conflicts first.");
      }
      router.refresh();
    });
  }

  function runGenerate() {
    setMessage(null);
    startTransition(async () => {
      if (hasExistingPairings) {
        const ok = window.confirm(
          "Overwrite existing pairings for this night with partnership-based groups?"
        );
        if (!ok) return;
      }
      const result = await generatePartnerPairingsAction(leagueId, eventId, {
        firstTeeTime,
        intervalMinutes,
        overwrite: hasExistingPairings,
        partnershipIds: selected,
      });
      if (!result.ok) {
        setMessage(result.message || "Could not generate pairings.");
        return;
      }
      router.refresh();
    });
  }

  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
      <h2 className="text-lg font-bold text-foreground">
        Clubhouse partnerships
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Select partnerships to keep together when generating tee times. Conflicts
        and group-size issues must be resolved before confirming.
      </p>

      <label className="relative mt-4 block">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search partnerships or golfers"
          className="h-11 w-full rounded-xl border border-border pl-10 pr-3 text-sm outline-none focus:border-fairway"
        />
      </label>

      <ul className="mt-3 max-h-56 space-y-1 overflow-y-auto">
        {filtered.length === 0 ? (
          <li className="py-6 text-center text-sm text-muted-foreground">
            No active partnerships available. Create them under Partners.
          </li>
        ) : (
          filtered.map((p) => (
            <li key={p.id}>
              <label className="flex cursor-pointer items-start gap-3 rounded-xl px-2 py-2.5 hover:bg-muted">
                <input
                  type="checkbox"
                  className="mt-0.5 h-5 w-5 rounded border-border text-fairway"
                  checked={selected.includes(p.id)}
                  onChange={() => toggle(p.id)}
                />
                <span>
                  <span className="block text-sm font-semibold text-foreground">
                    {p.name}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {p.golfers.length} golfers ·{" "}
                    {p.golfers
                      .map((g) => `${g.first_name} ${g.last_name}`)
                      .join(", ")}
                  </span>
                </span>
              </label>
            </li>
          ))
        )}
      </ul>

      {message ? (
        <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
          {message}
        </div>
      ) : null}

      {preview ? (
        <div className="mt-3 space-y-2 rounded-xl border border-border bg-muted p-3 text-sm">
          {preview.conflicts.length > 0 ? (
            <div>
              <p className="font-semibold text-rose-800">Conflicts</p>
              <ul className="mt-1 list-disc pl-5 text-rose-800">
                {preview.conflicts.map((c) => (
                  <li key={c.golferId}>
                    {c.golferName} appears in {c.partnershipNames.join(" and ")}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {preview.capacityIssues.length > 0 ? (
            <div>
              <p className="font-semibold text-amber-900">Group size</p>
              <ul className="mt-1 list-disc pl-5 text-amber-900">
                {preview.capacityIssues.map((c) => (
                  <li key={c.partnershipId}>
                    {c.partnershipName} has {c.memberCount} golfers (max{" "}
                    {c.maxGroupSize})
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {preview.ok ? (
            <div>
              <p className="font-semibold text-foreground">Preview groups</p>
              <ul className="mt-1 space-y-1 text-muted-foreground">
                {preview.groups.map((g) => (
                  <li key={g.partnershipId || g.golferIds.join("-")}>
                    <span className="font-medium">
                      {g.partnershipName || "Group"}:
                    </span>{" "}
                    {g.golferNames.join(", ")}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-muted-foreground">
                {preview.unassignedGolferIds.length} enrolled golfers remain for
                individual groups.
              </p>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={runSaveAndPreview}
          className="inline-flex h-10 items-center rounded-xl border border-border bg-card px-4 text-sm font-semibold text-foreground disabled:opacity-50"
        >
          Preview partner groups
        </button>
        <button
          type="button"
          disabled={pending || !preview?.ok || selected.length === 0}
          onClick={runGenerate}
          className="inline-flex h-10 items-center rounded-xl bg-fairway px-4 text-sm font-semibold text-white disabled:opacity-50"
        >
          Generate tee times with partners
        </button>
      </div>
      {enrollmentIssue ? (
        <EnrollmentResolutionDialog
          leagueId={leagueId}
          issue={enrollmentIssue}
          onCancel={() => setEnrollmentIssue(null)}
          onEnrolled={() => {
            setEnrollmentIssue(null);
            runSaveAndPreview();
          }}
        />
      ) : null}
    </section>
  );
}
