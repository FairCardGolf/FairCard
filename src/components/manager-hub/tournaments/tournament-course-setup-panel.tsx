"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveTournamentCourseSetupAction } from "@/app/dashboard/tournaments/actions";
import { defaultHoleSetup } from "@/lib/scoring/hole-setup";
import type { HoleSetup } from "@/lib/scoring/types";
import type { Tournament } from "@/lib/tournaments/types";

export function TournamentCourseSetupPanel({
  tournament,
  initial,
}: {
  tournament: Tournament;
  initial: {
    course_rating: number | null;
    slope_rating: number | null;
    tee_par: number | null;
    holes: HoleSetup[];
    netReady: boolean;
  };
}) {
  const router = useRouter();
  const [rating, setRating] = useState(
    initial.course_rating != null ? String(initial.course_rating) : ""
  );
  const [slope, setSlope] = useState(
    initial.slope_rating != null ? String(initial.slope_rating) : ""
  );
  const [par, setPar] = useState(
    initial.tee_par != null ? String(initial.tee_par) : ""
  );
  const [holes, setHoles] = useState<HoleSetup[]>(
    initial.holes.length
      ? initial.holes
      : defaultHoleSetup(tournament.holes)
  );
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function patchHole(
    holeNumber: number,
    key: "par" | "stroke_index",
    value: number
  ) {
    setHoles((prev) =>
      prev.map((h) =>
        h.hole_number === holeNumber ? { ...h, [key]: value } : h
      )
    );
  }

  function save() {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const result = await saveTournamentCourseSetupAction(tournament.id, {
        course_rating: rating.trim() ? Number(rating) : null,
        slope_rating: slope.trim() ? Number(slope) : null,
        tee_par: par.trim() ? Number(par) : null,
        holes,
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setMessage("Course setup saved.");
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-foreground">
          Course rating &amp; tees
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Net scoring and FairCard Handicap differentials require course rating,
          slope, and par together. FairCard never substitutes zero values.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <label className="text-sm font-semibold text-foreground">
            Course rating
            <input
              type="number"
              step="0.1"
              className="mt-1.5 h-11 w-full rounded-xl border border-border px-3"
              value={rating}
              onChange={(e) => setRating(e.target.value)}
              placeholder="e.g. 72.1"
            />
          </label>
          <label className="text-sm font-semibold text-foreground">
            Slope rating
            <input
              type="number"
              className="mt-1.5 h-11 w-full rounded-xl border border-border px-3"
              value={slope}
              onChange={(e) => setSlope(e.target.value)}
              placeholder="e.g. 130"
            />
          </label>
          <label className="text-sm font-semibold text-foreground">
            Tee par
            <input
              type="number"
              className="mt-1.5 h-11 w-full rounded-xl border border-border px-3"
              value={par}
              onChange={(e) => setPar(e.target.value)}
              placeholder="e.g. 72"
            />
          </label>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Net scoring status:{" "}
          {initial.netReady
            ? "Ready"
            : "Blocked until rating, slope, and par are saved"}
          . Tee used: {tournament.tee_selection}.
        </p>
      </section>

      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-bold text-foreground">
              Hole pars &amp; stroke indexes
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {tournament.holes}-hole card. Stroke index 1 is hardest.
            </p>
          </div>
          <button
            type="button"
            className="text-sm font-semibold text-fairway hover:underline"
            onClick={() => setHoles(defaultHoleSetup(tournament.holes))}
          >
            Reset to template
          </button>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-2 py-2">Hole</th>
                <th className="px-2 py-2">Par</th>
                <th className="px-2 py-2">Stroke index</th>
              </tr>
            </thead>
            <tbody>
              {holes.map((h) => (
                <tr key={h.hole_number} className="border-b border-border">
                  <td className="px-2 py-2 font-semibold">{h.hole_number}</td>
                  <td className="px-2 py-2">
                    <input
                      type="number"
                      min={3}
                      max={6}
                      className="h-9 w-20 rounded-lg border border-border px-2"
                      value={h.par}
                      onChange={(e) =>
                        patchHole(h.hole_number, "par", Number(e.target.value))
                      }
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      type="number"
                      min={1}
                      max={tournament.holes}
                      className="h-9 w-20 rounded-lg border border-border px-2"
                      value={h.stroke_index}
                      onChange={(e) =>
                        patchHole(
                          h.hole_number,
                          "stroke_index",
                          Number(e.target.value)
                        )
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {error ? (
        <p className="text-sm font-medium text-rose-600">{error}</p>
      ) : null}
      {message ? (
        <p className="text-sm font-medium text-emerald-700">{message}</p>
      ) : null}

      <button
        type="button"
        disabled={pending || Boolean(tournament.finalized_at)}
        onClick={save}
        className="inline-flex h-11 items-center rounded-xl bg-fairway px-4 text-sm font-semibold text-white hover:brightness-105 disabled:opacity-50"
      >
        {pending ? "Saving…" : "Save course setup"}
      </button>
    </div>
  );
}
