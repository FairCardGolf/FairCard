import { randomInt, randomBytes } from "crypto";
import { getSupabaseAdmin } from "@/lib/supabase";
import { suggestCourseCodePrefix } from "@/lib/leagues/join-codes";

export type JoinCodeType =
  | "clubhouse"
  | "league"
  | "tournament"
  | "player"
  | "legacy";

export {
  suggestCourseCodePrefix,
  normalizeJoinCodePrefix,
  normalizeJoinCode,
  isValidCourseCodePrefix,
} from "@/lib/leagues/join-codes";

export function isClubhouseJoinCode(code: string): boolean {
  return /^[A-Z]{3}[0-9]{4}$/.test(code.trim().toUpperCase());
}

export function isLeagueJoinCode(code: string): boolean {
  const c = code.trim().toUpperCase();
  return /^L[0-9]{6}$/.test(c) || isClubhouseJoinCode(c); // legacy AAA####
}

export function isTournamentJoinCode(code: string): boolean {
  const c = code.trim().toUpperCase();
  return /^T[0-9]{6}$/.test(c) || isClubhouseJoinCode(c); // legacy AAA####
}

export function isPlayerCode(code: string): boolean {
  return /^[A-Z0-9]{6}$/.test(code.trim().toUpperCase());
}

function randomDigits(length: number): string {
  const max = 10 ** length;
  return String(randomInt(0, max)).padStart(length, "0");
}

const PLAYER_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function buildClubhouseJoinCodeCandidate(prefix: string): string {
  const safe = prefix.replace(/[^A-Za-z]/g, "").toUpperCase().slice(0, 3);
  const normalized =
    safe.length === 3 ? safe : suggestCourseCodePrefix(safe || "FCX");
  return `${normalized}${randomDigits(4)}`;
}

export function buildLeagueJoinCodeCandidate(): string {
  return `L${randomDigits(6)}`;
}

export function buildTournamentJoinCodeCandidate(): string {
  return `T${randomDigits(6)}`;
}

export function buildPlayerCodeCandidate(): string {
  let out = "";
  const bytes = randomBytes(6);
  for (let i = 0; i < 6; i += 1) {
    out += PLAYER_ALPHABET[bytes[i]! % PLAYER_ALPHABET.length];
  }
  return out;
}

export async function isJoinCodeTaken(code: string): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database is not configured.");
  const normalized = code.trim().toUpperCase();

  const { data: issued } = await supabase
    .from("issued_join_codes")
    .select("code")
    .eq("code", normalized)
    .maybeSingle();
  if (issued) return true;

  // Fallback checks while migration rolls out
  const [{ data: club }, { data: league }, { data: tournament }, { data: golfer }] =
    await Promise.all([
      supabase
        .from("clubhouses")
        .select("id")
        .ilike("join_code", normalized)
        .maybeSingle(),
      supabase
        .from("leagues")
        .select("id")
        .ilike("join_code", normalized)
        .maybeSingle(),
      supabase
        .from("tournaments")
        .select("id")
        .ilike("join_code", normalized)
        .maybeSingle(),
      supabase
        .from("golfers")
        .select("id")
        .ilike("player_code", normalized)
        .maybeSingle(),
    ]);

  return Boolean(club || league || tournament || golfer);
}

export async function registerIssuedJoinCode(options: {
  code: string;
  codeType: JoinCodeType;
  ownerTable: string;
  ownerId: string;
}): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database is not configured.");
  const code = options.code.trim().toUpperCase();
  const { error } = await supabase.from("issued_join_codes").insert({
    code,
    code_type: options.codeType,
    owner_table: options.ownerTable,
    owner_id: options.ownerId,
  });
  if (error) {
    if (error.code === "23505") {
      throw new Error("That join code is already issued.");
    }
    // Table may not exist yet in environments mid-migration
    if (error.code === "42P01") return;
    throw new Error("Could not register join code.");
  }
}

export async function retireIssuedJoinCode(code: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  await supabase
    .from("issued_join_codes")
    .update({ retired_at: new Date().toISOString() })
    .eq("code", code.trim().toUpperCase())
    .is("retired_at", null);
  // Note: retired codes remain in the table and still block reassignment
  // via primary key — we never delete rows.
}

/**
 * Allocate a unique code with automatic retry on collisions.
 * Registers the code in the global issued registry when possible.
 */
export async function allocateUniqueJoinCode(options: {
  codeType: Exclude<JoinCodeType, "legacy">;
  ownerTable: string;
  ownerId: string;
  buildCandidate: () => string;
  maxAttempts?: number;
}): Promise<string> {
  const max = options.maxAttempts ?? 40;
  for (let attempt = 0; attempt < max; attempt += 1) {
    const candidate = options.buildCandidate().toUpperCase();
    const taken = await isJoinCodeTaken(candidate);
    if (taken) continue;
    try {
      await registerIssuedJoinCode({
        code: candidate,
        codeType: options.codeType,
        ownerTable: options.ownerTable,
        ownerId: options.ownerId,
      });
      return candidate;
    } catch {
      continue;
    }
  }
  throw new Error(
    "Join code space appears exhausted or temporarily unavailable. FairCard will not recycle historical codes — try again later or contact support."
  );
}

/** Deep link prepared for future FairCard mobile app integration. */
export function clubhouseJoinDeepLink(code: string): string {
  return `https://faircardgolf.com/join/clubhouse/${encodeURIComponent(
    code.trim().toUpperCase()
  )}`;
}

/** First-party QR image URL — does not leak join codes to third-party hosts. */
export function clubhouseJoinQrUrl(code: string): string {
  return `/api/clubhouse/join-qr?code=${encodeURIComponent(
    code.trim().toUpperCase()
  )}`;
}
