import { normalizePlayerIdPrefix } from "./prefix";

/** New FairCard Player ID: PREFIX (2–5) + exactly 5 digits. */
export const PLAYER_ID_PATTERN = /^[A-Z]{2,5}\d{5}$/;

/** Legacy FairCard Player IDs: FC + 6–12 alphanumeric (pre-migration). */
export const LEGACY_PLAYER_ID_PATTERN = /^FC[A-Z0-9]{6,12}$/;

export function normalizePlayerId(raw: string): string {
  return raw.trim().toUpperCase();
}

export function isNewFormatPlayerId(id: string): boolean {
  return PLAYER_ID_PATTERN.test(normalizePlayerId(id));
}

export function isLegacyFormatPlayerId(id: string): boolean {
  const n = normalizePlayerId(id);
  return LEGACY_PLAYER_ID_PATTERN.test(n) && !PLAYER_ID_PATTERN.test(n);
}

export function isAcceptedPlayerId(id: string): boolean {
  const n = normalizePlayerId(id);
  return PLAYER_ID_PATTERN.test(n) || LEGACY_PLAYER_ID_PATTERN.test(n);
}

export function buildPlayerId(prefix: string, digits: string): string {
  const p = normalizePlayerIdPrefix(prefix);
  if (!/^\d{5}$/.test(digits)) {
    throw new Error("Player ID numeric portion must be exactly five digits.");
  }
  return `${p}${digits}`;
}

export function parsePlayerId(id: string): { prefix: string; digits: string } | null {
  const n = normalizePlayerId(id);
  const match = /^([A-Z]{2,5})(\d{5})$/.exec(n);
  if (!match) return null;
  return { prefix: match[1]!, digits: match[2]! };
}
