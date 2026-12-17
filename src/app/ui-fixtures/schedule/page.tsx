export const instant = false;

export default function ScheduleFixturePage() {
  const slots = [
    { time: "4:30", a: "Alex Morgan", b: "Jordan Lee" },
    { time: "4:40", a: "Casey Nguyen", b: "Sam Patel" },
    { time: "4:50", a: "Riley Chen", b: "Taylor Brooks" },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">
          League scheduling
        </h1>
        <p className="mt-1 text-muted-foreground">
          Tuesday Men’s League · Week 7 · fixture layout for dark-mode QA
        </p>
      </div>
      <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
        <div className="mb-3 flex flex-wrap gap-2">
          <span className="rounded-full bg-fairway-soft px-3 py-1 text-xs font-semibold text-fairway-dark">
            Drag-and-drop ready
          </span>
          <span className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground">
            Substitutes available
          </span>
        </div>
        <div className="space-y-2">
          {slots.map((slot) => (
            <div
              key={slot.time}
              className="grid grid-cols-[4.5rem_1fr_auto_1fr] items-center gap-3 rounded-xl border border-border bg-background px-3 py-3 hover:bg-muted/60"
            >
              <span className="font-mono text-sm font-semibold text-foreground">
                {slot.time}
              </span>
              <span className="truncate text-sm font-medium text-foreground">
                {slot.a}
              </span>
              <span className="text-xs text-muted-foreground">vs</span>
              <span className="truncate text-sm font-medium text-foreground">
                {slot.b}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
