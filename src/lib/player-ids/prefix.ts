/**
 * FairCard Player ID clubhouse prefixes.
 * Separate from clubhouse join-code prefixes (always 3 letters for AAA####).
 * Player ID format: PREFIX (2–5 letters) + 5 digits, e.g. FCC12345, SFGC72915.
 */

const SKIP_WORDS = new Set([
  "the",
  "and",
  "of",
  "at",
  "a",
  "an",
  "for",
  "to",
]);

/**
 * Derive a stable 2–5 letter Player ID prefix from a clubhouse name.
 * Uses the first letter of each significant word; falls back to letters
 * from the name when fewer than two initials are available.
 */
export function suggestPlayerIdPrefix(clubhouseName: string): string {
  const words = clubhouseName
    .trim()
    .split(/[\s/_-]+/)
    .map((w) => w.replace(/[^A-Za-z]/g, ""))
    .filter(Boolean);

  let prefix = "";
  for (const word of words) {
    if (SKIP_WORDS.has(word.toLowerCase())) continue;
    // Acronym tokens (e.g. "FCG" in "FCG Test") contribute all letters.
    const isAcronym =
      word.length >= 2 &&
      word.length <= 4 &&
      word === word.toUpperCase();
    const chunk = isAcronym ? word.toUpperCase() : word[0]!.toUpperCase();
    prefix += chunk;
    if (prefix.length >= 5) break;
  }

  if (prefix.length < 2) {
    const letters = clubhouseName.replace(/[^A-Za-z]/g, "").toUpperCase();
    prefix = (prefix + letters).slice(0, Math.max(3, prefix.length));
  }

  while (prefix.length < 2) prefix += "X";
  return prefix.slice(0, 5).toUpperCase();
}

export function normalizePlayerIdPrefix(raw: string): string {
  const cleaned = raw.replace(/[^A-Za-z]/g, "").toUpperCase();
  if (cleaned.length < 2) return cleaned.padEnd(2, "X");
  return cleaned.slice(0, 5);
}

export function isValidPlayerIdPrefix(prefix: string): boolean {
  return /^[A-Z]{2,5}$/.test(normalizePlayerIdPrefix(prefix));
}

/**
 * Prefer an explicit stored player_id_prefix, then a compatible join_code_prefix
 * only when the name-derived suggestion is exactly that 3-letter prefix;
 * otherwise use the name-derived suggestion (allows SFGC / FCGT).
 */
export function resolvePlayerIdPrefix(options: {
  clubhouseName: string;
  playerIdPrefix?: string | null;
  joinCodePrefix?: string | null;
}): string {
  if (options.playerIdPrefix && isValidPlayerIdPrefix(options.playerIdPrefix)) {
    return normalizePlayerIdPrefix(options.playerIdPrefix);
  }
  const suggested = suggestPlayerIdPrefix(options.clubhouseName);
  const join = options.joinCodePrefix
    ? options.joinCodePrefix.replace(/[^A-Za-z]/g, "").toUpperCase()
    : "";
  if (join.length === 3 && suggested === join) {
    return join;
  }
  if (join.length === 3 && suggested.startsWith(join) === false && suggested.length === 3) {
    // Compatible 3-letter join prefix when name also yields 3 letters
    // Prefer name suggestion for distinctiveness; keep join only if equal.
  }
  return suggested;
}

export const PLAYER_ID_DIGIT_CAPACITY = 100_000;
export const PLAYER_ID_CAPACITY_WARN_THRESHOLD = 90_000;
