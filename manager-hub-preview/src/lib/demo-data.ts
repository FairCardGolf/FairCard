/** Isolated fixture data for Manager Hub preview. Never production. */

export type ChecklistItem = {
  id: string;
  label: string;
  section: string;
};

export const CHECKLIST: ChecklistItem[] = [
  { id: "partners-reset", label: "Create Partners reset behavior", section: "Partners" },
  { id: "weekly-edit", label: "Weekly schedule editing", section: "Schedule" },
  { id: "season-gen", label: "Automatic season generation", section: "Schedule" },
  { id: "dnd", label: "Drag-and-drop scheduling", section: "Schedule" },
  { id: "dup-golfer", label: "Duplicate golfer prevention", section: "Schedule" },
  { id: "subs", label: "Substitute assignments", section: "Schedule" },
  { id: "guests", label: "Guest Golfers", section: "Guests" },
  { id: "start-week", label: "Start Week", section: "League lifecycle" },
  { id: "finalize-week", label: "Finalize Week", section: "League lifecycle" },
  { id: "multi-day", label: "Multi-day tournament setup", section: "Tournaments" },
  { id: "hcp-dash", label: "Handicaps dashboard", section: "Handicaps" },
  { id: "hcp-hist", label: "Individual handicap history", section: "Handicaps" },
  { id: "manual-adj", label: "Manual adjustments", section: "Handicaps" },
  { id: "locks", label: "Active handicap locks", section: "Handicaps" },
  { id: "issues", label: "Processing issues", section: "Handicaps" },
  { id: "pdf-week", label: "Weekly schedule PDF", section: "Exports" },
  { id: "pdf-season", label: "Full-season schedule PDF", section: "Exports" },
  { id: "hcp-export", label: "Handicap PDF and CSV exports", section: "Exports" },
];

export const SAMPLE_GOLFERS = [
  { id: "g1", name: "Alex Rivera", hcp: 8.4 },
  { id: "g2", name: "Jordan Lee", hcp: 12.3 },
  { id: "g3", name: "Sam Patel", hcp: 15.1 },
  { id: "g4", name: "Casey Nguyen", hcp: 6.2 },
];

export const SAMPLE_GUESTS = [
  { id: "guest1", name: "Morgan Guest", hcp: 14.0 },
  { id: "guest2", name: "Riley Visitor", hcp: 18.5 },
];

export const SAMPLE_TOURNAMENT = {
  name: "Lakeside Two-Day Classic",
  rounds: [
    {
      round: 1,
      date: "2026-07-11",
      time: "08:00",
      tee: "Blue",
      holes: 18,
      rating: 72.4,
      slope: 135,
      par: 72,
      playingHcpExample: 15,
    },
    {
      round: 2,
      date: "2026-07-12",
      time: "07:30",
      tee: "White",
      holes: 18,
      rating: 70.1,
      slope: 122,
      par: 72,
      playingHcpExample: 12,
    },
  ],
  frozenIndex: 12.3,
};

export const SAMPLE_HISTORY = [
  { at: "2026-03-01", source: "manager_approval", value: 15.0, reason: "Starting handicap" },
  { at: "2026-04-12", source: "manual_adjustment", value: 12.4, reason: "Committee review" },
  { at: "2026-05-03", source: "league_finalization", value: 11.8, reason: "Week 4 eligible rounds" },
  { at: "2026-06-01", source: "tournament_finalization", value: 11.5, reason: "Spring Open" },
];

export const SAMPLE_LOCKS = [
  { kind: "League week 6", frozen: 11.8, playing: 12 },
  { kind: "Tournament R1 (Blue)", frozen: 11.8, playing: 14 },
  { kind: "Tournament R2 (White)", frozen: 11.8, playing: 11 },
];

export const SAMPLE_MATCHUPS = [
  { id: "m1", tee: "08:00", a: "Alex Rivera / Jordan Lee", b: "Sam Patel / Casey Nguyen" },
  { id: "m2", tee: "08:10", a: "Open slot", b: "Open slot" },
  { id: "m3", tee: "08:20", a: "Morgan Guest (sub)", b: "Riley Visitor (guest)" },
];
