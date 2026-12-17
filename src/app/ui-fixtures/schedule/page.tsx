export const instant = false;

/**
 * Fixture demonstrations of the redesigned League Schedule tee sheet.
 * Not live application data — used for layout / dark-mode QA screenshots.
 */
export default function ScheduleFixturePage() {
  const filled = [
    {
      time: "5:00 PM",
      a: "J. Mitchell / R. Hayes",
      b: "M. Turner / W. Brooks",
    },
    {
      time: "5:07 PM",
      a: "D. Coleman / J. Keller",
      b: "K. Barrett / T. Griffin",
    },
    {
      time: "5:14 PM",
      a: "B. Pratt / S. Patterson",
      b: "R. Wilson / D. Anderson",
    },
    { time: "5:21 PM", a: "Unassigned", b: "Unassigned" },
  ];

  return (
    <div className="space-y-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">
          Fixture demonstration — not live league data
        </p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-foreground">
          League Schedule tee sheet
        </h1>
        <p className="mt-1 text-muted-foreground">
          Wednesday Night League · Week 1 · redesigned Manager Hub layout
        </p>
      </div>

      {/* Controls row */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-wrap items-end gap-3">
          {[
            ["Week", "Week 1"],
            ["Date", "2027-06-16"],
            ["First tee time", "17:00"],
            ["Interval (min)", "7"],
          ].map(([label, value]) => (
            <label key={label} className="text-sm">
              <span className="mb-1 block font-medium text-muted-foreground">
                {label}
              </span>
              <div className="flex h-10 items-center rounded-xl border border-border bg-background px-3 text-sm font-medium text-foreground">
                {value}
              </div>
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="inline-flex rounded-xl border border-border p-0.5">
            <span className="rounded-[10px] bg-fairway px-3 py-2 text-sm font-semibold text-white">
              Weekly Schedule
            </span>
            <span className="rounded-[10px] px-3 py-2 text-sm font-semibold text-muted-foreground">
              Full Season Schedule
            </span>
          </div>
          <span className="inline-flex h-10 items-center rounded-xl border border-border px-3 text-sm font-semibold text-foreground">
            Print / Export
          </span>
        </div>
      </div>

      {/* Filled weekly sheet */}
      <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-foreground">
              Week 1 Schedule
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Wednesday, June 16, 2027 · scheduled
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Assigned <span className="font-semibold text-foreground">12</span>
              {" · "}
              Unassigned{" "}
              <span className="font-semibold text-foreground">4</span>
            </p>
          </div>
          <span className="inline-flex h-10 items-center rounded-xl bg-fairway px-4 text-sm font-semibold text-white">
            Edit Schedule
          </span>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Tee Time</th>
                <th className="px-3 py-2">Team 1</th>
                <th className="px-3 py-2 text-center">VS.</th>
                <th className="px-3 py-2">Team 2</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filled.map((row) => (
                <tr key={row.time} className="border-b border-border last:border-0">
                  <td className="px-3 py-3 font-semibold text-foreground">
                    {row.time}
                  </td>
                  <td className="px-3 py-3 font-medium text-foreground">
                    {row.a}
                  </td>
                  <td className="px-3 py-3 text-center font-semibold text-muted-foreground">
                    VS.
                  </td>
                  <td className="px-3 py-3 font-medium text-foreground">
                    {row.b}
                  </td>
                  <td className="px-3 py-3 text-xs text-muted-foreground">
                    Add SUB
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-4">
          <span className="inline-flex h-10 items-center rounded-xl border border-border px-4 text-sm font-semibold">
            Add Tee Time
          </span>
        </div>
      </section>

      {/* Empty week */}
      <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
        <h2 className="text-lg font-bold text-foreground">Week 2 Schedule</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Wednesday, June 23, 2027
        </p>
        <p className="mt-8 text-center text-sm text-muted-foreground">
          No tee times yet. Add a tee time to build this week manually, or
          generate a schedule below.
        </p>
        <div className="mt-4 flex justify-center gap-2">
          <span className="inline-flex h-10 items-center rounded-xl border border-border px-4 text-sm font-semibold">
            Add Tee Time
          </span>
          <span className="inline-flex h-10 items-center rounded-xl border border-border px-4 text-sm font-semibold">
            Generate selected week
          </span>
        </div>
      </section>

      {/* Unassigned + edit mode snippet */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-border bg-card shadow-sm">
          <div className="flex items-center justify-between px-4 py-3">
            <span className="text-sm font-semibold text-foreground">
              Unassigned Golfers (4)
            </span>
          </div>
          <div className="border-t border-border px-4 py-3">
            <ul className="flex flex-wrap gap-2">
              {["L. Foster", "P. Nguyen", "C. Diaz", "A. Brooks"].map((n) => (
                <li
                  key={n}
                  className="rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-medium"
                >
                  {n}
                </li>
              ))}
            </ul>
          </div>
        </section>
        <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <h3 className="text-sm font-semibold text-foreground">
            Edit Schedule mode
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Save Schedule · Cancel · drag rows · trash · Insert after
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <span className="rounded-xl bg-fairway px-3 py-2 text-sm font-semibold text-white">
              Save Schedule
            </span>
            <span className="rounded-xl border border-border px-3 py-2 text-sm font-semibold">
              Cancel
            </span>
          </div>
        </section>
      </div>

      {/* Assign dialogs */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <h3 className="text-lg font-bold text-foreground">
            Assign Team 1 — Partnerships
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Available partnerships appear immediately.
          </p>
          <ul className="mt-3 space-y-1">
            {[
              "#1 J. Mitchell / R. Hayes",
              "#3 D. Coleman / J. Keller",
              "#5 B. Pratt / S. Patterson",
            ].map((row) => (
              <li
                key={row}
                className="rounded-xl border border-border px-3 py-2 text-sm font-semibold"
              >
                {row}
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
          <h3 className="text-lg font-bold text-foreground">
            Assign — Golfers
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Search by name or FairCard Player ID (optional).
          </p>
          <ul className="mt-3 space-y-1">
            {[
              ["L. Foster", "FCG-10421"],
              ["P. Nguyen", "FCG-10488"],
              ["C. Diaz", "FCG-10502"],
            ].map(([name, id]) => (
              <li
                key={id}
                className="flex items-center justify-between rounded-xl border border-border px-3 py-2 text-sm"
              >
                <span className="font-semibold">{name}</span>
                <span className="text-xs text-muted-foreground">{id}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Remove options */}
      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h3 className="text-lg font-bold text-foreground">
          Remove 5:07 PM
        </h3>
        <p className="mt-2 text-sm text-muted-foreground">
          Assigned golfers will become unassigned for this week. They stay
          enrolled in the league.
        </p>
        <div className="mt-3 space-y-2">
          <div className="rounded-xl border border-border px-4 py-3 text-sm">
            <p className="font-semibold text-foreground">
              Keep remaining tee times
            </p>
            <p className="mt-1 text-muted-foreground">
              Later times stay where they are (default).
            </p>
          </div>
          <div className="rounded-xl border border-border px-4 py-3 text-sm">
            <p className="font-semibold text-foreground">
              Shift remaining tee times
            </p>
            <p className="mt-1 text-muted-foreground">
              Later groups move earlier by the week interval.
            </p>
          </div>
        </div>
      </section>

      {/* Scoring relocation fixture */}
      <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h2 className="text-lg font-bold text-foreground">League scoring</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Start Week and Finalize Week live on the Scoring tab.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <span className="rounded-xl border border-border px-4 py-2 text-sm font-semibold">
            Start Week
          </span>
          <span className="rounded-xl bg-fairway px-4 py-2 text-sm font-semibold text-white">
            Finalize Week
          </span>
        </div>
      </section>
    </div>
  );
}
