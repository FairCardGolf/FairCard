/**
 * Demonstration data for the Manager Hub until live Supabase
 * league/tournament/player integrations are wired.
 * Production UI labels this as sample data and shows empty states when unused.
 */

export type DemoLeague = {
  id: string;
  name: string;
  description: string;
  week: number;
  totalRounds: number;
  startTime: string;
  holes: number;
  status: "Live" | "Upcoming" | "In Progress" | "Completed";
};

export type DemoTournament = {
  id: string;
  name: string;
  format: string;
  golfers: number;
  round: string;
  status: "Live" | "Upcoming" | "In Progress" | "Completed";
};

export type DemoStanding = {
  rank: number;
  name: string;
  events: number;
  points: number;
  movement: "up" | "down" | "same";
};

export type DemoEvent = {
  id: string;
  date: string;
  name: string;
  time: string;
  course: string;
  holes: number;
  type: "League" | "Tournament";
};

export type DemoPlayer = {
  id: string;
  firstName: string;
  lastName: string;
  playerCode: string;
  email: string;
  handicap: number;
  roundsPlayed: number;
  leagues: string[];
  status: "Active" | "Inactive";
  joinedAt: string;
  lastRound: string;
};

export const DEMO_LEAGUES: DemoLeague[] = [
  {
    id: "lg-tuesday",
    name: "Tuesday Night League",
    description: "18-hole stroke play for regulars",
    week: 6,
    totalRounds: 12,
    startTime: "5:30 PM",
    holes: 18,
    status: "Live",
  },
  {
    id: "lg-twilight",
    name: "Twilight Scramble",
    description: "9-hole team scramble series",
    week: 3,
    totalRounds: 8,
    startTime: "6:00 PM",
    holes: 9,
    status: "In Progress",
  },
  {
    id: "lg-senior",
    name: "Senior Thursday",
    description: "Morning league for 55+",
    week: 1,
    totalRounds: 10,
    startTime: "8:00 AM",
    holes: 18,
    status: "Upcoming",
  },
];

export const DEMO_TOURNAMENTS: DemoTournament[] = [
  {
    id: "tn-club-champ",
    name: "Club Championship",
    format: "Stroke play",
    golfers: 64,
    round: "Round 2 of 3",
    status: "In Progress",
  },
  {
    id: "tn-member-guest",
    name: "Member–Guest Invitational",
    format: "Best ball",
    golfers: 48,
    round: "Round 1 of 2",
    status: "Upcoming",
  },
];

export const DEMO_STANDINGS: DemoStanding[] = [
  { rank: 1, name: "Jordan Reeves", events: 6, points: 42, movement: "same" },
  { rank: 2, name: "Sam Ortiz", events: 6, points: 38, movement: "up" },
  { rank: 3, name: "Casey Nguyen", events: 5, points: 35, movement: "down" },
  { rank: 4, name: "Alex Morgan", events: 6, points: 31, movement: "up" },
  { rank: 5, name: "Taylor Brooks", events: 5, points: 28, movement: "same" },
];

export const DEMO_EVENTS: DemoEvent[] = [
  {
    id: "ev-1",
    date: "Thu, Apr 10",
    name: "Tuesday Night League — Week 7",
    time: "5:30 PM",
    course: "Front nine / Back nine rotate",
    holes: 18,
    type: "League",
  },
  {
    id: "ev-2",
    date: "Sat, Apr 12",
    name: "Club Championship — Round 2",
    time: "7:30 AM",
    course: "Championship tees",
    holes: 18,
    type: "Tournament",
  },
  {
    id: "ev-3",
    date: "Thu, Apr 17",
    name: "Twilight Scramble — Week 4",
    time: "6:00 PM",
    course: "Back nine",
    holes: 9,
    type: "League",
  },
];

export const DEMO_PLAYERS: DemoPlayer[] = [
  {
    id: "pl-1",
    firstName: "Jordan",
    lastName: "Reeves",
    playerCode: "JR4K2M",
    email: "jordan.reeves@email.com",
    handicap: 8.2,
    roundsPlayed: 24,
    leagues: ["Tuesday Night League"],
    status: "Active",
    joinedAt: "2025-03-12",
    lastRound: "2026-04-01",
  },
  {
    id: "pl-2",
    firstName: "Sam",
    lastName: "Ortiz",
    playerCode: "SO9P1Q",
    email: "sam.ortiz@email.com",
    handicap: 12.4,
    roundsPlayed: 18,
    leagues: ["Tuesday Night League", "Twilight Scramble"],
    status: "Active",
    joinedAt: "2025-04-02",
    lastRound: "2026-04-01",
  },
  {
    id: "pl-3",
    firstName: "Casey",
    lastName: "Nguyen",
    playerCode: "CN7T3A",
    email: "casey.nguyen@email.com",
    handicap: 5.1,
    roundsPlayed: 30,
    leagues: ["Tuesday Night League"],
    status: "Active",
    joinedAt: "2024-11-18",
    lastRound: "2026-03-25",
  },
  {
    id: "pl-4",
    firstName: "Alex",
    lastName: "Morgan",
    playerCode: "AM2H8R",
    email: "alex.morgan@email.com",
    handicap: 15.6,
    roundsPlayed: 12,
    leagues: ["Twilight Scramble"],
    status: "Active",
    joinedAt: "2025-06-20",
    lastRound: "2026-03-28",
  },
  {
    id: "pl-5",
    firstName: "Taylor",
    lastName: "Brooks",
    playerCode: "TB5W4D",
    email: "taylor.brooks@email.com",
    handicap: 10.0,
    roundsPlayed: 21,
    leagues: ["Senior Thursday"],
    status: "Active",
    joinedAt: "2025-01-09",
    lastRound: "2026-03-27",
  },
  {
    id: "pl-6",
    firstName: "Riley",
    lastName: "Patel",
    playerCode: "RP8L6C",
    email: "riley.patel@email.com",
    handicap: 18.3,
    roundsPlayed: 9,
    leagues: ["Twilight Scramble"],
    status: "Inactive",
    joinedAt: "2025-08-14",
    lastRound: "2026-02-11",
  },
  {
    id: "pl-7",
    firstName: "Morgan",
    lastName: "Lee",
    playerCode: "ML1N9E",
    email: "morgan.lee@email.com",
    handicap: 6.7,
    roundsPlayed: 27,
    leagues: ["Tuesday Night League", "Senior Thursday"],
    status: "Active",
    joinedAt: "2024-09-03",
    lastRound: "2026-04-01",
  },
];

export function displayManagerName(username: string) {
  return username
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function initialsFromName(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "FC";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
