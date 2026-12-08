/**
 * Calculate successive tee times from a first time + interval.
 * Example: 17:00 + 7 minutes → 17:00, 17:07, 17:14, ...
 */
export function addMinutesToTime(hhmm: string, minutes: number): string {
  const [hRaw, mRaw] = hhmm.split(":").map(Number);
  const h = Number.isFinite(hRaw) ? hRaw : 0;
  const m = Number.isFinite(mRaw) ? mRaw : 0;
  const total = h * 60 + m + minutes;
  const normalized = ((total % (24 * 60)) + 24 * 60) % (24 * 60);
  const outH = Math.floor(normalized / 60);
  const outM = normalized % 60;
  return `${String(outH).padStart(2, "0")}:${String(outM).padStart(2, "0")}`;
}

export function calculateGroupCount(options: {
  participatingGolfers: number;
  competitionType: "individual" | "team";
  defaultGroupSize: number;
  playersPerTeam: number;
  groupsOverride?: number | null;
}): number {
  if (options.groupsOverride && options.groupsOverride > 0) {
    return options.groupsOverride;
  }

  const golfers = Math.max(0, options.participatingGolfers);
  if (golfers === 0) {
    // Default preview structure when no enrollments yet
    return options.competitionType === "team" ? 4 : 4;
  }

  if (options.competitionType === "team") {
    const teams = Math.max(
      1,
      Math.ceil(golfers / Math.max(1, options.playersPerTeam))
    );
    // Two teams per tee time by default for 2-person team leagues
    const teamsPerGroup = Math.max(
      1,
      Math.floor(options.defaultGroupSize / Math.max(1, options.playersPerTeam))
    );
    return Math.max(1, Math.ceil(teams / teamsPerGroup));
  }

  return Math.max(
    1,
    Math.ceil(golfers / Math.max(1, options.defaultGroupSize))
  );
}

export type ProposedTeeSlot = {
  groupNumber: number;
  teeTime: string;
  label: string;
};

export function buildTeeTimeSchedule(options: {
  firstTeeTime: string;
  intervalMinutes: number;
  groupCount: number;
  competitionType: "individual" | "team";
  playersPerTeam: number;
  defaultGroupSize: number;
  startStyle: "tee_times" | "shotgun";
  startingHole?: number;
}): ProposedTeeSlot[] {
  const slots: ProposedTeeSlot[] = [];
  const teamsPerGroup =
    options.competitionType === "team"
      ? Math.max(
          1,
          Math.floor(
            options.defaultGroupSize / Math.max(1, options.playersPerTeam)
          )
        )
      : 0;

  for (let i = 0; i < options.groupCount; i += 1) {
    const groupNumber = i + 1;
    const teeTime =
      options.startStyle === "shotgun"
        ? options.firstTeeTime
        : addMinutesToTime(options.firstTeeTime, i * options.intervalMinutes);

    let label = `Group ${groupNumber}`;
    if (options.competitionType === "team") {
      const firstTeam = i * teamsPerGroup + 1;
      const secondTeam = firstTeam + teamsPerGroup - 1;
      label =
        teamsPerGroup <= 1
          ? `Team ${firstTeam}`
          : `Team ${firstTeam} vs. Team ${secondTeam}`;
    }

    if (options.startStyle === "shotgun" && options.startingHole) {
      const hole = ((options.startingHole - 1 + i) % 18) + 1;
      label = `${label} · Hole ${hole}`;
    }

    slots.push({ groupNumber, teeTime, label });
  }

  return slots;
}
