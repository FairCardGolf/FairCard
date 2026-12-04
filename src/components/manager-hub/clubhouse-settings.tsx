"use client";

import { useState, useTransition } from "react";
import { updateCourseCodePrefixAction } from "@/app/dashboard/leagues/actions";
import { suggestCourseCodePrefix } from "@/lib/leagues/join-codes";

export function ClubhouseSettings({
  courseName,
  initialPrefix,
}: {
  courseName: string;
  initialPrefix: string;
}) {
  const suggested = suggestCourseCodePrefix(courseName);
  const [prefix, setPrefix] = useState(initialPrefix || suggested);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">
          Settings
        </h1>
        <p className="mt-1 text-slate-600">
          Clubhouse settings for {courseName}. Manager Hub access stays free.
        </p>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-bold text-slate-900">
          League join code prefix
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          New leagues use this three-letter clubhouse abbreviation plus four
          random digits (example: ACC7861). Suggested from your course name;
          customize if needed.
        </p>
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="block flex-1 text-sm font-medium text-slate-700">
            Three-letter prefix
            <input
              value={prefix}
              maxLength={3}
              onChange={(e) =>
                setPrefix(e.target.value.replace(/[^A-Za-z]/g, "").toUpperCase())
              }
              className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3 font-mono text-lg tracking-widest"
            />
          </label>
          <button
            type="button"
            className="h-11 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700"
            onClick={() => setPrefix(suggested)}
          >
            Use suggestion ({suggested})
          </button>
          <button
            type="button"
            disabled={pending || prefix.length !== 3}
            className="h-11 rounded-xl bg-fairway px-4 text-sm font-semibold text-white disabled:opacity-50"
            onClick={() => {
              setMessage(null);
              setError(null);
              startTransition(async () => {
                const result = await updateCourseCodePrefixAction(prefix);
                if (!result.ok) {
                  setError(result.message);
                  return;
                }
                setMessage(`Saved prefix ${result.joinCode}.`);
              });
            }}
          >
            Save prefix
          </button>
        </div>
        {message ? (
          <p className="mt-3 text-sm text-emerald-700">{message}</p>
        ) : null}
        {error ? <p className="mt-3 text-sm text-rose-700">{error}</p> : null}
      </section>

      <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-5">
        <p className="text-sm font-semibold uppercase tracking-wide text-amber-700">
          Coming next
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li>Update email without losing course data</li>
          <li>Manage staff access</li>
          <li>Notification preferences</li>
        </ul>
      </section>
    </div>
  );
}
