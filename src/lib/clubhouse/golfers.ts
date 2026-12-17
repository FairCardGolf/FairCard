import { randomBytes } from "crypto";
import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { recordClubhouseActivity } from "@/lib/clubhouse/activity";
import { notifyClubhouseManagers } from "@/lib/clubhouse/notifications";
import type {
  ClubhousePlayer,
  Golfer,
  PendingHandicapReview,
} from "@/lib/clubhouse/types";
import {
  handicapStatusLabel,
  type HandicapStatus,
  type MembershipReviewStatus,
} from "@/lib/handicaps/format";
import { allocatePlayerId, registerIssuedPlayerId } from "@/lib/player-ids";

function mapGolfer(row: Record<string, unknown>): Golfer {
  return {
    id: String(row.id),
    faircard_player_id: String(row.faircard_player_id),
    player_code: row.player_code ? String(row.player_code) : null,
    email: row.email == null ? null : String(row.email),
    first_name: String(row.first_name),
    last_name: String(row.last_name),
    faircard_handicap:
      row.faircard_handicap == null ? null : Number(row.faircard_handicap),
    handicap_status: String(row.handicap_status) as HandicapStatus,
    self_reported_handicap:
      row.self_reported_handicap == null
        ? null
        : Number(row.self_reported_handicap),
    rounds_played: Number(row.rounds_played ?? 0),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function allocatePlayerCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(6);
  let out = "";
  for (let i = 0; i < 6; i += 1) {
    out += alphabet[bytes[i]! % alphabet.length];
  }
  return out;
}

export async function findGolferByEmail(email: string): Promise<Golfer | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;
  const normalized = email.trim().toLowerCase();
  const { data, error } = await supabase
    .from("golfers")
    .select("*")
    .ilike("email", normalized)
    .maybeSingle();
  if (error) {
    console.error("findGolferByEmail:", error);
    return null;
  }
  return data ? mapGolfer(data as Record<string, unknown>) : null;
}

/**
 * Create or reuse a FairCard golfer account.
 *
 * Player IDs use the golfer's original clubhouse prefix + five digits and are
 * permanent. Pass clubhouse context whenever a new account may be created.
 *
 * Mobile-app registration without a clubhouse is not yet supported for ID
 * assignment — a different format would need explicit product approval.
 */
export async function findOrCreateGolfer(input: {
  email?: string | null;
  firstName: string;
  lastName: string;
  selfReportedHandicap?: number | null;
  /** Original clubhouse for new Player ID allocation (required for new golfers). */
  clubhouseId?: string | null;
  clubhouseName?: string | null;
  playerIdPrefix?: string | null;
  joinCodePrefix?: string | null;
}): Promise<Golfer> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");

  if (input.email) {
    const existing = await findGolferByEmail(input.email);
    if (existing) return existing;
  }

  let clubhouseName = input.clubhouseName?.trim() || "";
  let playerIdPrefix = input.playerIdPrefix ?? null;
  let joinCodePrefix = input.joinCodePrefix ?? null;
  const originalClubhouseId = input.clubhouseId?.trim() || null;

  if (originalClubhouseId && (!clubhouseName || !playerIdPrefix)) {
    // player_id_prefix / original_clubhouse_id require migration 20260424
    const { data: clubhouse } = await supabase
      .from("clubhouses")
      .select("name, join_code_prefix")
      .eq("id", originalClubhouseId)
      .maybeSingle();
    if (clubhouse) {
      clubhouseName = clubhouseName || String(clubhouse.name ?? "");
      joinCodePrefix =
        joinCodePrefix ??
        (clubhouse.join_code_prefix
          ? String(clubhouse.join_code_prefix)
          : null);
    }
    const { data: prefixRow } = await supabase
      .from("clubhouses")
      .select("player_id_prefix")
      .eq("id", originalClubhouseId)
      .maybeSingle();
    if (prefixRow?.player_id_prefix && !playerIdPrefix) {
      playerIdPrefix = String(prefixRow.player_id_prefix);
    }
  }

  if (!clubhouseName) {
    throw new Error(
      "Original clubhouse is required to allocate a FairCard Player ID. " +
        "Registration without a clubhouse needs a separately approved ID format."
    );
  }

  const now = new Date().toISOString();
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const faircardPlayerId = await allocatePlayerId(supabase, {
      clubhouseName,
      playerIdPrefix,
      joinCodePrefix,
    });
    const playerCode = allocatePlayerCode();
    const insertPayload: Record<string, unknown> = {
      faircard_player_id: faircardPlayerId,
      player_code: playerCode,
      email: input.email?.trim().toLowerCase() || null,
      first_name: input.firstName.trim(),
      last_name: input.lastName.trim(),
      faircard_handicap: null,
      handicap_status: "pending_review",
      self_reported_handicap: input.selfReportedHandicap ?? null,
      rounds_played: 0,
      created_at: now,
      updated_at: now,
    };
    if (originalClubhouseId) {
      insertPayload.original_clubhouse_id = originalClubhouseId;
    }

    const { data, error } = await supabase
      .from("golfers")
      .insert(insertPayload)
      .select("*")
      .single();

    // Retry without original_clubhouse_id if the proposed migration is not applied yet.
    if (error && originalClubhouseId && /original_clubhouse_id/i.test(error.message ?? "")) {
      delete insertPayload.original_clubhouse_id;
      const retry = await supabase
        .from("golfers")
        .insert(insertPayload)
        .select("*")
        .single();
      if (!retry.error && retry.data) {
        try {
          await registerIssuedPlayerId(supabase, {
            faircardPlayerId: faircardPlayerId,
            golferId: String(retry.data.id),
          });
        } catch (regError) {
          console.error("registerIssuedPlayerId:", regError);
        }
        return mapGolfer(retry.data as Record<string, unknown>);
      }
    }

    if (!error && data) {
      try {
        await registerIssuedPlayerId(supabase, {
          faircardPlayerId: faircardPlayerId,
          golferId: String(data.id),
        });
      } catch (regError) {
        console.error("registerIssuedPlayerId:", regError);
      }
      // Best-effort register in global join-code registry
      try {
        const { registerIssuedJoinCode } = await import("@/lib/join-codes");
        await registerIssuedJoinCode({
          code: playerCode,
          codeType: "player",
          ownerTable: "golfers",
          ownerId: String(data.id),
        });
      } catch {
        // Registry may not exist until migration is applied
      }
      return mapGolfer(data as Record<string, unknown>);
    }
    if (error?.code === "23505") {
      if (input.email) {
        const raced = await findGolferByEmail(input.email);
        if (raced) return raced;
      }
      continue;
    }
    console.error("findOrCreateGolfer:", error);
    throw new Error("Could not create golfer account.");
  }
  throw new Error("Could not allocate a FairCard Player ID.");
}

/**
 * Associate an existing golfer with a clubhouse (no duplicate memberships).
 * Creates pending handicap review + notifications when newly joined.
 */
export async function ensureClubhouseMembership(input: {
  clubhouseId: string;
  golferId: string;
  selfReportedHandicap?: number | null;
  leagueName?: string | null;
  leagueId?: string | null;
}): Promise<{ membershipId: string; created: boolean }> {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");

  const { data: existing } = await supabase
    .from("clubhouse_memberships")
    .select("id")
    .eq("clubhouse_id", input.clubhouseId)
    .eq("golfer_id", input.golferId)
    .maybeSingle();

  if (existing) {
    return { membershipId: String(existing.id), created: false };
  }

  const now = new Date().toISOString();
  const { data: golfer } = await supabase
    .from("golfers")
    .select("*")
    .eq("id", input.golferId)
    .maybeSingle();

  if (!golfer) throw new Error("Golfer not found.");

  // Stamp original clubhouse once — never rewrite Player ID or original clubhouse.
  if (!golfer.original_clubhouse_id) {
    await supabase
      .from("golfers")
      .update({
        original_clubhouse_id: input.clubhouseId,
        updated_at: now,
      })
      .eq("id", input.golferId)
      .is("original_clubhouse_id", null);
  }

  const globalStatus = String(golfer.handicap_status) as HandicapStatus;
  const hasEstablished =
    globalStatus === "manager_approved" ||
    globalStatus === "faircard_calculated" ||
    globalStatus === "official";

  const { data: membership, error } = await supabase
    .from("clubhouse_memberships")
    .insert({
      clubhouse_id: input.clubhouseId,
      golfer_id: input.golferId,
      joined_at: now,
      status: "active",
      handicap_review_status: hasEstablished
        ? "not_required"
        : "pending_review",
      self_reported_handicap:
        input.selfReportedHandicap ?? golfer.self_reported_handicap ?? null,
      provisional_handicap: null,
      review_notes: "",
      reviewed_by_manager_id: null,
      reviewed_at: hasEstablished ? now : null,
      created_at: now,
      updated_at: now,
    })
    .select("id")
    .single();

  if (error) {
    if (error.code === "23505") {
      const { data: raced } = await supabase
        .from("clubhouse_memberships")
        .select("id")
        .eq("clubhouse_id", input.clubhouseId)
        .eq("golfer_id", input.golferId)
        .maybeSingle();
      if (raced) return { membershipId: String(raced.id), created: false };
    }
    console.error("ensureClubhouseMembership:", error);
    throw new Error("Could not join the clubhouse.");
  }

  const fullName = `${golfer.first_name} ${golfer.last_name}`.trim();

  await recordClubhouseActivity(input.clubhouseId, {
    activityType: "golfer_joined_clubhouse",
    title: `${fullName} joined the clubhouse`,
    summary: input.leagueName
      ? `Joined via ${input.leagueName}`
      : "New clubhouse membership",
    href: "/dashboard/players",
    golferId: input.golferId,
    leagueId: input.leagueId ?? null,
  });

  await notifyClubhouseManagers(input.clubhouseId, {
    type: "golfer_joined_clubhouse",
    title: "New golfer joined",
    body: `${fullName} joined your clubhouse.`,
    href: "/dashboard/players",
    relatedGolferId: input.golferId,
    relatedLeagueId: input.leagueId ?? null,
  });

  if (!hasEstablished) {
    await notifyClubhouseManagers(input.clubhouseId, {
      type: "handicap_review_required",
      title: "Handicap review required",
      body: `${fullName} needs an initial FairCard Handicap review.`,
      href: "/dashboard#handicap-review",
      relatedGolferId: input.golferId,
    });
  }

  return { membershipId: String(membership.id), created: true };
}

export async function listClubhousePlayersForManager(
  session: ManagerSession
): Promise<ClubhousePlayer[]> {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) return [];

  const supabase = getSupabaseAdmin();
  if (!supabase) return [];

  const { data: memberships, error } = await supabase
    .from("clubhouse_memberships")
    .select("*")
    .eq("clubhouse_id", clubhouse.id)
    .order("joined_at", { ascending: false });

  if (error) {
    console.error("listClubhousePlayersForManager:", error);
    return [];
  }
  if (!memberships?.length) return [];

  const golferIds = memberships.map((m) => String(m.golfer_id));
  const { data: golfers } = await supabase
    .from("golfers")
    .select("*")
    .in("id", golferIds);

  const golferMap = new Map(
    (golfers ?? []).map((g) => [
      String(g.id),
      mapGolfer(g as Record<string, unknown>),
    ])
  );

  const { data: leagues } = await supabase
    .from("leagues")
    .select("id, name")
    .eq("clubhouse_id", clubhouse.id);

  const leagueIds = (leagues ?? []).map((l) => String(l.id));
  const leagueNameById = new Map(
    (leagues ?? []).map((l) => [String(l.id), String(l.name)])
  );

  const leagueNamesByGolfer = new Map<string, string[]>();
  if (leagueIds.length > 0) {
    const { data: enrollments } = await supabase
      .from("league_memberships")
      .select("league_id, player_id")
      .in("league_id", leagueIds)
      .in("player_id", golferIds);

    for (const row of enrollments ?? []) {
      const gid = String(row.player_id);
      const name = leagueNameById.get(String(row.league_id));
      if (!name) continue;
      const list = leagueNamesByGolfer.get(gid) ?? [];
      list.push(name);
      leagueNamesByGolfer.set(gid, list);
    }
  }

  return memberships
    .map((m) => {
      const golfer = golferMap.get(String(m.golfer_id));
      if (!golfer) return null;
      return {
        membership: {
          id: String(m.id),
          clubhouse_id: String(m.clubhouse_id),
          golfer_id: String(m.golfer_id),
          joined_at: String(m.joined_at),
          status: m.status as "active" | "inactive",
          handicap_review_status: String(
            m.handicap_review_status
          ) as MembershipReviewStatus,
          self_reported_handicap:
            m.self_reported_handicap == null
              ? null
              : Number(m.self_reported_handicap),
          provisional_handicap:
            m.provisional_handicap == null
              ? null
              : Number(m.provisional_handicap),
          review_notes: String(m.review_notes ?? ""),
          reviewed_by_manager_id: m.reviewed_by_manager_id
            ? String(m.reviewed_by_manager_id)
            : null,
          reviewed_at: m.reviewed_at ? String(m.reviewed_at) : null,
          created_at: String(m.created_at),
          updated_at: String(m.updated_at),
        },
        golfer,
        leagueNames: leagueNamesByGolfer.get(String(m.golfer_id)) ?? [],
      } satisfies ClubhousePlayer;
    })
    .filter((p): p is ClubhousePlayer => p !== null);
}

export async function listPendingHandicapReviews(
  session: ManagerSession
): Promise<PendingHandicapReview[]> {
  const players = await listClubhousePlayersForManager(session);
  return players
    .filter((p) => p.membership.handicap_review_status === "pending_review")
    .map((p) => ({
      membershipId: p.membership.id,
      golferId: p.golfer.id,
      fullName: `${p.golfer.first_name} ${p.golfer.last_name}`.trim(),
      faircardPlayerId: p.golfer.faircard_player_id,
      joinedAt: p.membership.joined_at,
      leagueJoined: p.leagueNames[0] ?? null,
      selfReportedHandicap:
        p.membership.self_reported_handicap ??
        p.golfer.self_reported_handicap,
      existingFaircardHandicap: p.golfer.faircard_handicap,
      globalHandicapStatus: p.golfer.handicap_status,
      handicapStatusLabel: handicapStatusLabel(p.golfer.handicap_status),
    }));
}

export async function countClubhouseGolfers(
  session: ManagerSession
): Promise<number> {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) return 0;
  const supabase = getSupabaseAdmin();
  if (!supabase) return 0;

  const { count, error } = await supabase
    .from("clubhouse_memberships")
    .select("id", { count: "exact", head: true })
    .eq("clubhouse_id", clubhouse.id)
    .eq("status", "active");

  if (error) {
    console.error("countClubhouseGolfers:", error);
    return 0;
  }
  return count ?? 0;
}
