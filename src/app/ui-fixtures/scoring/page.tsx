export const instant = false;

export default function ScoringFixturePage() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">
          Live scoring
        </h1>
        <p className="mt-1 text-muted-foreground">
          Fixture groups view for dark-mode QA
        </p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {["Group A · 4:30", "Group B · 4:40"].map((title) => (
          <div
            key={title}
            className="rounded-2xl border border-border bg-card p-4 shadow-sm"
          >
            <h2 className="font-semibold text-foreground">{title}</h2>
            <ul className="mt-3 space-y-2 text-sm">
              <li className="flex items-center justify-between rounded-lg border border-border bg-background px-3 py-2">
                <span className="text-foreground">Alex Morgan</span>
                <span className="tabular-nums text-muted-foreground">Thru 6</span>
              </li>
              <li className="flex items-center justify-between rounded-lg border border-border bg-background px-3 py-2">
                <span className="text-foreground">Jordan Lee</span>
                <span className="tabular-nums text-muted-foreground">Thru 6</span>
              </li>
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
