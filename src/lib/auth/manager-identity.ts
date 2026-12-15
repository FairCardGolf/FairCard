import { createHash, randomBytes } from "crypto";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NAME_RE = /^[\p{L}\p{M}][\p{L}\p{M}'’.\- ]{0,79}$/u;

/** Trim + lowercase for case-insensitive email matching. */
export function normalizeManagerEmail(raw: string) {
  return raw.trim().toLowerCase();
}

export function isValidManagerEmail(email: string) {
  return EMAIL_RE.test(email);
}

export function normalizePersonName(raw: string) {
  return raw.trim().replace(/\s+/g, " ");
}

export function isValidPersonName(name: string) {
  if (!name || name.length < 1 || name.length > 80) return false;
  return NAME_RE.test(name);
}

/**
 * Allocate a legacy internal username that satisfies managers_username_format
 * and uniqueness. Not shown as a login identifier.
 */
export function allocateLegacyUsername(email: string) {
  const local = email
    .split("@")[0]
    ?.toLowerCase()
    .replace(/[^a-z0-9_]/g, "")
    .replace(/^_+|_+$/g, "")
    .slice(0, 18);
  const base = local && local.length >= 2 ? local : "mgr";
  const suffix = randomBytes(3).toString("hex"); // 6 hex chars
  const candidate = `${base}_${suffix}`.slice(0, 32);
  if (candidate.length < 3) {
    return `mgr_${suffix}`.slice(0, 32);
  }
  return candidate;
}

/** Stable greeting for transactional emails (never expose legacy username). */
export function managerGreetingName(options: {
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
}) {
  const first = (options.firstName ?? "").trim();
  if (first) return first;
  const email = (options.email ?? "").trim();
  if (email.includes("@")) return email.split("@")[0] || "there";
  return "there";
}

export function managerDisplayName(options: {
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  username?: string | null;
}) {
  const full = `${options.firstName ?? ""} ${options.lastName ?? ""}`
    .trim()
    .replace(/\s+/g, " ");
  if (full) return full;
  const email = (options.email ?? "").trim();
  if (email) return email;
  const username = (options.username ?? "").trim();
  if (!username) return "Manager";
  return username
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/** Deterministic fingerprint for tests (not a secret). */
export function emailFingerprint(email: string) {
  return createHash("sha256")
    .update(normalizeManagerEmail(email))
    .digest("hex")
    .slice(0, 12);
}
