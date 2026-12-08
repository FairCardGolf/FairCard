/**
 * Clubhouse staff capability matrix.
 * Keep in sync with public.clubhouse_manager_has_capability() in SQL migrations.
 */

export type ClubhouseCapability =
  | "clubhouse.settings"
  | "clubhouse.staff"
  | "leagues.manage"
  | "tournaments.manage"
  | "scoring.edit"
  | "handicaps.approve"
  | "account.self";

const ALL_MUTATING: ClubhouseCapability[] = [
  "clubhouse.settings",
  "clubhouse.staff",
  "leagues.manage",
  "tournaments.manage",
  "scoring.edit",
  "handicaps.approve",
  "account.self",
];

/** Normalize legacy `manager` role to course_manager. */
export function normalizeClubhouseRole(role: string | null | undefined): string {
  const value = String(role ?? "")
    .trim()
    .toLowerCase();
  if (value === "manager") return "course_manager";
  return value || "readonly";
}

const ROLE_CAPABILITIES: Record<string, ReadonlySet<ClubhouseCapability>> = {
  owner: new Set(ALL_MUTATING),
  course_manager: new Set([
    "clubhouse.settings",
    "leagues.manage",
    "tournaments.manage",
    "scoring.edit",
    "handicaps.approve",
    "account.self",
  ]),
  league_manager: new Set([
    "leagues.manage",
    "scoring.edit",
    "handicaps.approve",
    "account.self",
  ]),
  tournament_manager: new Set([
    "tournaments.manage",
    "scoring.edit",
    "account.self",
  ]),
  scorekeeper: new Set(["scoring.edit", "account.self"]),
  readonly: new Set(["account.self"]),
};

export function roleHasCapability(
  role: string | null | undefined,
  capability: ClubhouseCapability
): boolean {
  const normalized = normalizeClubhouseRole(role);
  const caps = ROLE_CAPABILITIES[normalized];
  if (!caps) return false;
  return caps.has(capability);
}

export function denialMessage(capability: ClubhouseCapability): string {
  switch (capability) {
    case "clubhouse.settings":
      return "You do not have permission to change clubhouse settings.";
    case "clubhouse.staff":
      return "Only the clubhouse owner can manage staff.";
    case "leagues.manage":
      return "You do not have permission to manage leagues.";
    case "tournaments.manage":
      return "You do not have permission to manage tournaments.";
    case "scoring.edit":
      return "You do not have permission to edit scores.";
    case "handicaps.approve":
      return "You do not have permission to approve handicaps.";
    case "account.self":
      return "You do not have permission to update this account.";
    default:
      return "You do not have permission to perform this action.";
  }
}
