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

const TEES = [
  {
    name: "White",
    color: "#e2e8f0",
    cr: "71.2",
    slope: "128",
    frontCr: "35.1",
    frontSlope: "125",
    backCr: "36.1",
    backSlope: "131",
  },
  {
    name: "Blue",
    color: "#3b82f6",
    cr: "72.4",
    slope: "135",
    frontCr: "35.8",
    frontSlope: "132",
    backCr: "36.6",
    backSlope: "138",
  },
];

function EditControls({
  editing,
  placement,
}: {
  editing: boolean;
  placement: "top" | "bottom";
}) {
  if (editing) {
    return (
      <div
        className={
          placement === "top"
            ? "flex flex-wrap items-center justify-end gap-2"
            : "flex flex-wrap gap-2"
        }
      >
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
          Cancel
        </button>
      </div>
    );
  }
  if (placement === "top") {
    return (
      <div className="flex justify-end">
        <button
          type="button"
          className="inline-flex h-11 items-center rounded-xl bg-fairway px-4 text-sm font-semibold text-white"
        >
          Edit Course
        </button>
      </div>
    );
  }
  return null;
}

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
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-foreground">
              Golf course configuration
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Hole names, pars, and stroke indexes for this clubhouse. Tee
              yardages stay stored for competitions and are edited outside this
              table.
            </p>
          </div>
          <div className="shrink-0">
            <EditControls editing={editing} placement="top" />
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className="text-sm font-semibold text-foreground">
            Layout name
            <input
              className={`mt-1.5 h-11 w-full rounded-xl border px-3 disabled:opacity-70 ${
                editing
                  ? "border-fairway/40 bg-background ring-1 ring-fairway/20"
                  : "border-border bg-muted/40"
              }`}
              defaultValue="Main Course"
              disabled={!editing}
              readOnly={!editing}
            />
          </label>
          <label className="text-sm font-semibold text-foreground">
            Holes
            <select
              className={`mt-1.5 h-11 w-full rounded-xl border px-3 disabled:opacity-70 ${
                editing
                  ? "border-fairway/40 bg-background ring-1 ring-fairway/20"
                  : "border-border bg-muted/40"
              }`}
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
                        className="h-9 w-full min-w-[7rem] rounded-lg border border-fairway/40 bg-background px-2 ring-1 ring-fairway/20"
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
                        className="h-9 w-16 rounded-lg border border-fairway/40 bg-background px-2 ring-1 ring-fairway/20"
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
                        className="h-9 w-16 rounded-lg border border-fairway/40 bg-background px-2 ring-1 ring-fairway/20"
                        defaultValue={h.si}
                      />
                    ) : (
                      <span className="text-foreground">{h.si}</span>
                    )}
                  </td>
                </tr>
              ))}
              <tr className="bg-muted font-semibold">
                <td className="px-2 py-2" colSpan={2}>
                  Totals
                </td>
                <td className="px-2 py-2">{totalPar}</td>
                <td className="px-2 py-2">—</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-foreground">
          Tee Boxes and Course Ratings
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Course Rating, Slope, and front/back nine ratings per tee.
        </p>
        <div className="mt-4 space-y-4">
          {TEES.map((tee) => (
            <div
              key={tee.name}
              className="rounded-xl border border-border bg-background p-4"
            >
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  Front CR
                  <input
                    className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-2 text-sm disabled:opacity-70"
                    defaultValue={tee.frontCr}
                    disabled={!editing}
                    readOnly={!editing}
                  />
                </label>
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  Front Slope
                  <input
                    className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-2 text-sm disabled:opacity-70"
                    defaultValue={tee.frontSlope}
                    disabled={!editing}
                    readOnly={!editing}
                  />
                </label>
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  Back CR
                  <input
                    className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-2 text-sm disabled:opacity-70"
                    defaultValue={tee.backCr}
                    disabled={!editing}
                    readOnly={!editing}
                  />
                </label>
                <label className="text-xs font-semibold uppercase text-muted-foreground">
                  Back Slope
                  <input
                    className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-2 text-sm disabled:opacity-70"
                    defaultValue={tee.backSlope}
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

      <EditControls editing={editing} placement="bottom" />
    </div>
  );
}
