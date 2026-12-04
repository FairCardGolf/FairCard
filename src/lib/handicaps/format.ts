/**
 * FairCard Handicap storage uses signed decimals:
 *   12.4  → 12.4
 *   -2.5  → Plus 2.5 (displayed as +2.5)
 *
 * Manager-approved and calculated values are labeled "FairCard Handicap".
 * Only handicap_status === "official" may be labeled "Official Handicap".
 * Never present manager-approved values as USGA Handicap Indexes.
 */

export const HANDICAP_STATUSES = [
  "pending_review",
  "manager_approved",
  "faircard_calculated",
  "official",
] as const;

export type HandicapStatus = (typeof HANDICAP_STATUSES)[number];

export const MEMBERSHIP_REVIEW_STATUSES = [
  "pending_review",
  "manager_approved",
  "not_required",
] as const;

export type MembershipReviewStatus =
  (typeof MEMBERSHIP_REVIEW_STATUSES)[number];

const MIN_HCP = -10;
const MAX_HCP = 54;

export function isEstablishedGlobalHandicap(status: HandicapStatus): boolean {
  return (
    status === "manager_approved" ||
    status === "faircard_calculated" ||
    status === "official"
  );
}

export function handicapLabel(status: HandicapStatus): string {
  switch (status) {
    case "official":
      return "Official Handicap";
    case "faircard_calculated":
      return "FairCard Handicap";
    case "manager_approved":
      return "FairCard Handicap";
    case "pending_review":
    default:
      return "Pending Review";
  }
}

export function handicapStatusLabel(status: HandicapStatus): string {
  switch (status) {
    case "official":
      return "Official Handicap";
    case "faircard_calculated":
      return "FairCard Calculated";
    case "manager_approved":
      return "Manager Approved";
    case "pending_review":
    default:
      return "Pending Review";
  }
}

export function membershipReviewLabel(status: MembershipReviewStatus): string {
  switch (status) {
    case "manager_approved":
      return "Manager Approved";
    case "not_required":
      return "Not Required";
    case "pending_review":
    default:
      return "Pending Review";
  }
}

/** Format stored signed handicap for display (plus handicaps as +N.N). */
export function formatHandicap(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "—";
  }
  const rounded = Math.round(value * 10) / 10;
  if (rounded < 0) {
    return `+${Math.abs(rounded).toFixed(1)}`;
  }
  return rounded.toFixed(1);
}

/**
 * Parse user input supporting decimals and plus handicaps.
 * Accepts: "12.4", "+2.5", "plus 2.5", "-2.5" (same as +2.5).
 */
export function parseHandicapInput(raw: string): number | null {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;

  let text = trimmed.replace(/^plus\s+/, "+");
  // Leading + means plus handicap → store negative
  const isPlus = text.startsWith("+");
  if (isPlus) text = text.slice(1);

  if (!/^-?\d+(\.\d+)?$/.test(text)) return null;
  let value = Number(text);
  if (!Number.isFinite(value)) return null;

  if (isPlus) value = -Math.abs(value);
  // Bare negative also treated as plus handicap
  value = Math.round(value * 10) / 10;

  if (value < MIN_HCP || value > MAX_HCP) return null;
  return value;
}

export function assertHandicapInRange(value: number): void {
  if (value < MIN_HCP || value > MAX_HCP) {
    throw new Error(
      `Handicap must be between +${Math.abs(MIN_HCP).toFixed(1)} and ${MAX_HCP.toFixed(1)}.`
    );
  }
}
