"use client";

import { useSearchParams } from "next/navigation";

const HOLES = [
  { n: 1, name: "Opening Drive", par: 4, si: 7 },
  { n: 2, name: "Creek Bend", par: 5, si: 3 },
  { n: 3, name: "Short Iron", par: 3, si: 13 },
  { n: 4, name: "Tree Line", par: 4, si: 1 },
  { n: 5, name: "Fairway Ridge", par: 4, si: 11 },
  { n: 6, name: "Valley", par: 4, si: 5 },
  { n: 7, name: "Long Par 5", par: 5, si: 15 },
  { n: 8, name: "Pond", par: 3, si: 17 },
  { n: 9, name: "Home", par: 4, si: 9 },
];

export function CourseFixtureClient() {
  const params = useSearchParams();
  const editing = params.get("view") === "edit";
  const totalPar = HOLES.reduce((s, h) => s + h.par, 0);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">
          Clubhouse Settings
        </h1>
        <p className="mt-1 text-muted-foreground">Course · fixture layout</p>
      </div>

      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-foreground">
          Golf course configuration
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Hole names, pars, and stroke indexes for this clubhouse. Tee yardages
          stay stored for competitions and are edited outside this table.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className="text-sm font-semibold text-foreground">
            Layout name
            <input
              className="mt-1.5 h-11 w-full rounded-xl border border-border bg-background px-3 disabled:opacity-70"
              defaultValue="Main Course"
              disabled={!editing}
              readOnly={!editing}
            />
          </label>
          <label className="text-sm font-semibold text-foreground">
            Holes
            <select
              className="mt-1.5 h-11 w-full rounded-xl border border-border bg-background px-3 disabled:opacity-70"
              defaultValue={9}
              disabled={!editing}
            >
              <option value={9}>9 holes</option>
              <option value={18}>18 holes</option>
            </select>
          </label>
          <div className="rounded-xl border border-border bg-muted px-3 py-2 text-sm text-muted-foreground">
            <p>Front par {totalPar}</p>
            <p>Back par 0</p>
            <p className="font-semibold text-foreground">
              Total par {totalPar}
            </p>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-2 py-2">Hole</th>
                <th className="px-2 py-2">Name</th>
                <th className="px-2 py-2">Par</th>
                <th className="px-2 py-2">Stroke Index</th>
              </tr>
            </thead>
            <tbody>
              {HOLES.map((h) => (
                <tr key={h.n} className="border-b border-border">
                  <td className="px-2 py-2 font-semibold text-foreground">
                    {h.n}
                  </td>
                  <td className="px-2 py-2">
                    {editing ? (
                      <input
                        className="h-9 w-full min-w-[7rem] rounded-lg border border-border bg-background px-2"
                        defaultValue={h.name}
                      />
                    ) : (
                      <span className="text-foreground">{h.name}</span>
                    )}
                  </td>
                  <td className="px-2 py-2">
                    {editing ? (
                      <input
                        type="number"
                        className="h-9 w-16 rounded-lg border border-border bg-background px-2"
                        defaultValue={h.par}
                      />
                    ) : (
                      <span className="text-foreground">{h.par}</span>
                    )}
                  </td>
                  <td className="px-2 py-2">
                    {editing ? (
                      <input
                        type="number"
                        className="h-9 w-16 rounded-lg border border-border bg-background px-2"
                        defaultValue={h.si}
                      />
                    ) : (
                      <span className="text-foreground">{h.si}</span>
                    )}
                  </td>
                </tr>
              ))}
              <tr className="bg-muted font-semibold">
                <td className="px-2 py-2 text-foreground" colSpan={2}>
                  Totals
                </td>
                <td className="px-2 py-2 text-foreground">{totalPar}</td>
                <td className="px-2 py-2 text-muted-foreground">—</td>
              </tr>
            </tbody>
          </table>
        </div>

      </section>

      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-foreground">
          Tee boxes and course ratings
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Provide Course Rating and Slope together — FairCard never invents
          missing values. Net scoring stays blocked until ratings exist.
        </p>
        <div className="mt-4 space-y-4">
          {[
            {
              name: "Blue",
              color: "#1d4ed8",
              cr: "71.2",
              slope: "128",
            },
            {
              name: "White",
              color: "#e2e8f0",
              cr: "69.4",
              slope: "121",
            },
            {
              name: "Red",
              color: "#dc2626",
              cr: "70.1",
              slope: "119",
            },
          ].map((tee) => (
            <div
              key={tee.name}
              className="rounded-xl border border-border p-4"
            >
              <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  Tee name
                  <input
                    className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-2 text-sm disabled:opacity-70"
                    defaultValue={tee.name}
                    disabled={!editing}
                    readOnly={!editing}
                  />
                </label>
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  Color
                  <input
                    type="color"
                    className="mt-1 h-10 w-full rounded-lg border border-border bg-background disabled:opacity-70"
                    defaultValue={tee.color}
                    disabled={!editing}
                    readOnly={!editing}
                  />
                </label>
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  Course Rating
                  <input
                    className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-2 text-sm disabled:opacity-70"
                    defaultValue={tee.cr}
                    disabled={!editing}
                    readOnly={!editing}
                  />
                </label>
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  Slope
                  <input
                    className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-2 text-sm disabled:opacity-70"
                    defaultValue={tee.slope}
                    disabled={!editing}
                    readOnly={!editing}
                  />
                </label>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                Stored yardage total preserved · Yardages are not edited in the
                hole table.
              </p>
            </div>
          ))}
          {editing ? (
            <button
              type="button"
              className="inline-flex h-10 items-center rounded-xl border border-border px-3 text-sm font-semibold"
            >
              Add tee box
            </button>
          ) : null}
        </div>
      </section>

      <div className="flex flex-wrap gap-2">
        {editing ? (
          <>
            <button
              type="button"
              className="inline-flex h-11 items-center rounded-xl bg-fairway px-4 text-sm font-semibold text-white"
            >
              Save Changes
            </button>
            <button
              type="button"
              className="inline-flex h-11 items-center rounded-xl border border-border px-4 text-sm font-semibold"
            >
              Cancel Changes
            </button>
          </>
        ) : (
          <button
            type="button"
            className="inline-flex h-11 items-center rounded-xl bg-fairway px-4 text-sm font-semibold text-white"
          >
            Edit Course
          </button>
        )}
      </div>
    </div>
  );
}
