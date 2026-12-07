const SKIP_WORDS = new Set([
  "the",
  "and",
  "of",
  "at",
  "a",
  "an",
]);

/** Suggest a 3-letter clubhouse abbreviation from the course name. */
export function suggestCourseCodePrefix(courseName: string): string {
  const words = courseName
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/[^A-Za-z]/g, ""))
    .filter(Boolean);

  let prefix = "";
  for (const word of words) {
    if (SKIP_WORDS.has(word.toLowerCase())) continue;
    prefix += word[0]!.toUpperCase();
    if (prefix.length >= 3) break;
  }

  if (prefix.length < 3) {
    const letters = courseName.replace(/[^A-Za-z]/g, "").toUpperCase();
    prefix = (prefix + letters).slice(0, 3);
  }

  while (prefix.length < 3) prefix += "X";
  return prefix.slice(0, 3).toUpperCase();
}

export function normalizeJoinCodePrefix(raw: string): string {
  return raw.replace(/[^A-Za-z]/g, "").toUpperCase().slice(0, 3);
}

export function normalizeJoinCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function isValidJoinCode(code: string): boolean {
  const normalized = normalizeJoinCode(code);
  // New league format L###### plus legacy AAA#### for backward compatibility
  return (
    /^L[0-9]{6}$/.test(normalized) || /^[A-Z]{3}[0-9]{4}$/.test(normalized)
  );
}

export function isValidCourseCodePrefix(prefix: string): boolean {
  return /^[A-Z]{3}$/.test(normalizeJoinCodePrefix(prefix));
}

function randomFourDigits(): string {
  return String(Math.floor(Math.random() * 10000)).padStart(4, "0");
}

/** Build a 7-character join code: AAA#### */
export function buildJoinCodeCandidate(prefix: string): string {
  const normalized = normalizeJoinCodePrefix(prefix);
  const safe =
    normalized.length === 3
      ? normalized
      : suggestCourseCodePrefix(normalized || "FCX");
  return `${safe}${randomFourDigits()}`;
}
