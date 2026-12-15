/** Shared markers for FCG Test seed data. Keep these stable for idempotent re-runs. */

export const SEED_VERSION = "FCG_TEST_SEED_V1";

/** Emails are the primary idempotency key. Never use real domains. */
export const EMAIL_DOMAIN = "seed.fcgtest.faircard.local";

/** Display markers so Hub UI clearly labels fictional data. */
export const GOLFER_LAST_NAME_SUFFIX = " (TEST)";
export const LAYOUT_NAME = "[TEST-SEED] Primary 18";
export const LEAGUE_NAME = "[TEST-SEED] FCG Seed League";
export const TOURNAMENT_NAME = "[TEST-SEED] FCG Seed Open";
export const TEE_NAME = "[TEST-SEED] White";

/** Production FCG Test clubhouse (read-only reference; local harness uses same UUID). */
export const FCG_TEST_CLUBHOUSE_ID = "ce70ca28-5ef8-43a4-ade3-6186daa26072";
export const FCG_TEST_CLUBHOUSE_NAME = "FCG Test";

export const GOLFER_COUNT = 40;
export const APPROVED_COUNT = 35;
export const PENDING_COUNT = 5;
export const LEAGUE_ENROLL_COUNT = 32;
export const TOURNAMENT_ENROLL_COUNT = 24;
export const LEAGUE_WEEKS = 4;

/** Player-code alphabet matches Hub allocatePlayerCode (no I,O,0,1). */
export const PLAYER_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function seedEmail(index1Based) {
  const n = String(index1Based).padStart(2, "0");
  return `golfer${n}.${SEED_VERSION.toLowerCase()}@${EMAIL_DOMAIN}`;
}

export function isSeedEmail(email) {
  if (!email) return false;
  const e = String(email).toLowerCase();
  return e.endsWith(`@${EMAIL_DOMAIN}`) && e.includes(SEED_VERSION.toLowerCase());
}
