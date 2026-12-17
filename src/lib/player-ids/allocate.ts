import { randomInt } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildPlayerId, normalizePlayerId } from "./format";
import {
  PLAYER_ID_CAPACITY_WARN_THRESHOLD,
  PLAYER_ID_DIGIT_CAPACITY,
  resolvePlayerIdPrefix,
} from "./prefix";

export class PlayerIdCapacityError extends Error {
  constructor(
    public readonly prefix: string,
    public readonly usedCount: number
  ) {
    super(
      `Player ID prefix "${prefix}" is near capacity (${usedCount}/${PLAYER_ID_DIGIT_CAPACITY}). ` +
        `Do not silently change the ID format — expand capacity with an approved migration.`
    );
    this.name = "PlayerIdCapacityError";
  }
}

export function generateNumericSuffix(): string {
  return String(randomInt(0, PLAYER_ID_DIGIT_CAPACITY)).padStart(5, "0");
}

export async function countPlayerIdsForPrefix(
  supabase: SupabaseClient,
  prefix: string
): Promise<number> {
  const p = prefix.toUpperCase();
  const { count, error } = await supabase
    .from("golfers")
    .select("id", { count: "exact", head: true })
    .ilike("faircard_player_id", `${p}%`);
  if (error) throw error;
  return count ?? 0;
}

/**
 * Allocate a new FairCard Player ID for a golfer's original clubhouse.
 * Retries on collision. Never reuses IDs. Does not mutate existing golfer IDs.
 */
export async function allocatePlayerId(
  supabase: SupabaseClient,
  options: {
    clubhouseName: string;
    playerIdPrefix?: string | null;
    joinCodePrefix?: string | null;
    maxAttempts?: number;
  }
): Promise<string> {
  const prefix = resolvePlayerIdPrefix({
    clubhouseName: options.clubhouseName,
    playerIdPrefix: options.playerIdPrefix,
    joinCodePrefix: options.joinCodePrefix,
  });

  const used = await countPlayerIdsForPrefix(supabase, prefix);
  if (used >= PLAYER_ID_CAPACITY_WARN_THRESHOLD) {
    throw new PlayerIdCapacityError(prefix, used);
  }

  const maxAttempts = options.maxAttempts ?? 40;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const candidate = buildPlayerId(prefix, generateNumericSuffix());
    const normalized = normalizePlayerId(candidate);

    const { data: golferHit, error: golferError } = await supabase
      .from("golfers")
      .select("id")
      .ilike("faircard_player_id", normalized)
      .maybeSingle();
    if (golferError) throw golferError;
    if (golferHit) continue;

    // Prefer issued registry when migration is applied; ignore missing-table errors.
    const { data: issuedHit, error: issuedError } = await supabase
      .from("issued_faircard_player_ids")
      .select("faircard_player_id")
      .ilike("faircard_player_id", normalized)
      .maybeSingle();
    if (issuedError && !/does not exist|Could not find|PGRST/i.test(issuedError.message ?? "")) {
      throw issuedError;
    }
    if (issuedHit) continue;

    return candidate;
  }

  throw new Error(
    `Could not allocate a unique Player ID for prefix ${prefix} after ${maxAttempts} attempts.`
  );
}

/** Persist a newly issued Player ID so it can never be reused after deletion. */
export async function registerIssuedPlayerId(
  supabase: SupabaseClient,
  options: { faircardPlayerId: string; golferId: string }
): Promise<void> {
  const faircardPlayerId = normalizePlayerId(options.faircardPlayerId);
  const { error } = await supabase.from("issued_faircard_player_ids").insert({
    faircard_player_id: faircardPlayerId,
    golfer_id: options.golferId,
  });
  if (error) {
    if (/does not exist|Could not find|PGRST/i.test(error.message ?? "")) return;
    if (error.code === "23505") return; // already registered
    throw error;
  }
}

/**
 * Sync / test helper: allocate without a live DB by checking a Set of taken IDs.
 */
export function allocatePlayerIdAgainstSet(
  taken: Set<string>,
  options: {
    clubhouseName: string;
    playerIdPrefix?: string | null;
    joinCodePrefix?: string | null;
    maxAttempts?: number;
    usedCount?: number;
  }
): string {
  const prefix = resolvePlayerIdPrefix({
    clubhouseName: options.clubhouseName,
    playerIdPrefix: options.playerIdPrefix,
    joinCodePrefix: options.joinCodePrefix,
  });
  const usedCount = options.usedCount ?? [...taken].filter((id) =>
    id.toUpperCase().startsWith(prefix)
  ).length;
  if (usedCount >= PLAYER_ID_CAPACITY_WARN_THRESHOLD) {
    throw new PlayerIdCapacityError(prefix, usedCount);
  }
  const maxAttempts = options.maxAttempts ?? 40;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const candidate = buildPlayerId(prefix, generateNumericSuffix());
    const key = normalizePlayerId(candidate);
    if (!taken.has(key)) {
      taken.add(key);
      return candidate;
    }
  }
  throw new Error(`Could not allocate unique Player ID for ${prefix}`);
}
