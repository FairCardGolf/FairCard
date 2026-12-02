const standings = [
  { place: "1", name: "River Oaks A", pts: "42" },
  { place: "2", name: "Tuesday Night", pts: "38" },
  { place: "3", name: "Fairway Five", pts: "35" },
  { place: "4", name: "Twilight Crew", pts: "31" },
];

export function DeviceMockup() {
  return (
    <div className="relative mx-auto w-full max-w-[280px] sm:max-w-[300px]">
      <div className="absolute -inset-6 rounded-[2.5rem] bg-fairway/15 blur-2xl" />
      <div className="relative overflow-hidden rounded-[2rem] border border-fairway-dark/10 bg-fairway-dark p-2.5 shadow-2xl shadow-fairway-dark/20">
        <div className="overflow-hidden rounded-[1.5rem] bg-cream">
          <div className="flex items-center justify-between bg-moss px-4 py-3 text-white">
            <div>
              <p className="text-[10px] font-medium uppercase tracking-wider text-white/75">
                League night
              </p>
              <p className="text-sm font-bold">Standings</p>
            </div>
            <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-medium">
              Live
            </span>
          </div>

          <div className="space-y-2 px-3 py-3">
            {standings.map((row) => (
              <div
                key={row.place}
                className="flex items-center gap-3 rounded-xl bg-white px-3 py-2.5 shadow-sm ring-1 ring-border"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-fairway-soft text-xs font-semibold text-fairway-dark">
                  {row.place}
                </span>
                <span className="flex-1 text-sm font-medium text-fairway-dark">
                  {row.name}
                </span>
                <span className="text-sm font-semibold text-fairway">
                  {row.pts}
                </span>
              </div>
            ))}
          </div>

          <div className="border-t border-border bg-white px-4 py-3">
            <div className="h-2 w-full overflow-hidden rounded-full bg-fairway-soft">
              <div className="h-full w-2/3 rounded-full bg-fairway" />
            </div>
            <p className="mt-2 text-center text-[10px] text-muted-foreground">
              Week 6 of 10 complete
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
