"use client";

import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import type { PartnershipGolfer } from "@/lib/partners/types";
import { buildPartnershipName, sortGolfersByName } from "@/lib/partners/naming";

export function GolferPicker({
  golfers,
  selectedIds,
  onChange,
}: {
  golfers: PartnershipGolfer[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const sorted = useMemo(() => sortGolfersByName(golfers), [golfers]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter((g) => {
      const hay = `${g.first_name} ${g.last_name}`.toLowerCase();
      return hay.includes(q);
    });
  }, [sorted, query]);

  const selectedGolfers = useMemo(
    () => sorted.filter((g) => selectedSet.has(g.id)),
    [sorted, selectedSet]
  );
  const previewName = buildPartnershipName(selectedGolfers);

  function toggle(id: string) {
    if (selectedSet.has(id)) {
      onChange(selectedIds.filter((x) => x !== id));
      return;
    }
    onChange([...selectedIds, id]);
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
        <h3 className="text-base font-semibold text-foreground">
          Clubhouse golfers
        </h3>
        <label className="relative mt-3 block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search first or last name"
            className="h-11 w-full rounded-xl border border-border bg-card pl-10 pr-3 text-sm outline-none focus:border-fairway"
          />
        </label>
        <ul className="mt-3 max-h-80 space-y-1 overflow-y-auto">
          {filtered.length === 0 ? (
            <li className="px-2 py-6 text-center text-sm text-muted-foreground">
              No golfers match this search.
            </li>
          ) : (
            filtered.map((g) => (
              <li key={g.id}>
                <label className="flex cursor-pointer items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-muted">
                  <input
                    type="checkbox"
                    className="h-5 w-5 rounded border-border text-fairway focus:ring-fairway"
                    checked={selectedSet.has(g.id)}
                    onChange={() => toggle(g.id)}
                  />
                  <span className="text-sm font-medium text-foreground">
                    {g.last_name}, {g.first_name}
                  </span>
                </label>
              </li>
            ))
          )}
        </ul>
      </section>

      <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-foreground">
            Selected ({selectedGolfers.length})
          </h3>
          <button
            type="button"
            className="text-sm font-semibold text-muted-foreground hover:text-fairway-dark disabled:opacity-40"
            disabled={selectedGolfers.length === 0}
            onClick={() => onChange([])}
          >
            Clear All
          </button>
        </div>
        <ul className="mt-3 max-h-56 space-y-2 overflow-y-auto">
          {selectedGolfers.length === 0 ? (
            <li className="py-6 text-center text-sm text-muted-foreground">
              Select at least two golfers.
            </li>
          ) : (
            selectedGolfers.map((g) => (
              <li
                key={g.id}
                className="flex items-center justify-between rounded-xl bg-muted px-3 py-2"
              >
                <span className="text-sm font-medium text-foreground">
                  {g.first_name} {g.last_name}
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${g.first_name} ${g.last_name}`}
                  className="rounded-lg p-1 text-muted-foreground hover:bg-card hover:text-rose-700"
                  onClick={() =>
                    onChange(selectedIds.filter((id) => id !== g.id))
                  }
                >
                  <X className="h-4 w-4" />
                </button>
              </li>
            ))
          )}
        </ul>
        <div className="mt-4 rounded-xl border border-fairway/20 bg-fairway-soft/40 px-3 py-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-fairway-dark">
            Partnership name preview
          </p>
          <p className="mt-1 text-sm font-semibold text-foreground">
            {previewName || "—"}
          </p>
        </div>
      </section>
    </div>
  );
}
