export const instant = false;

export default function HandicapsFixturePage() {
  const rows = [
    { name: "Jordan Lee", hcp: "8.1", delta: "−0.3", up: false },
    { name: "Alex Morgan", hcp: "12.4", delta: "+0.2", up: true },
    { name: "Casey Nguyen", hcp: "22.7", delta: "−0.1", up: false },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">
          Handicaps
        </h1>
        <p className="mt-1 text-muted-foreground">
          Clubhouse handicap overview · fixture for dark-mode QA
        </p>
      </div>
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-2.5">Golfer</th>
              <th className="px-4 py-2.5">FairCard HCP</th>
              <th className="px-4 py-2.5">Recent change</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.name} className="border-t border-border hover:bg-muted/70">
                <td className="px-4 py-2.5 font-medium text-foreground">
                  {row.name}
                </td>
                <td className="px-4 py-2.5 tabular-nums text-foreground">
                  {row.hcp}
                </td>
                <td
                  className={`px-4 py-2.5 font-semibold ${
                    row.up
                      ? "text-rose-700 dark:text-rose-300"
                      : "text-emerald-700 dark:text-emerald-300"
                  }`}
                >
                  {row.delta}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <h2 className="text-sm font-semibold text-foreground">
          Handicap history (sample)
        </h2>
        <svg viewBox="0 0 320 120" className="mt-3 h-28 w-full text-fairway">
          <polyline
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            points="10,80 60,70 110,75 160,55 210,60 260,40 310,45"
          />
          <line
            x1="10"
            y1="100"
            x2="310"
            y2="100"
            className="stroke-border"
            stroke="currentColor"
            strokeWidth="1"
            opacity="0.5"
          />
        </svg>
        <p className="text-xs text-muted-foreground">
          Sample trend line using theme tokens — printable reports stay light.
        </p>
      </div>
    </div>
  );
}
