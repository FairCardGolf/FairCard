import { randomUUID } from "crypto";
import type { ManagerSession } from "@/lib/session";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import {
  buildMemberKey,
  buildPartnershipName,
  sortGolfersByName,
} from "@/lib/partners/naming";
import type {
  DeletePartnershipPlan,
  Partnership,
  PartnershipGolfer,
  PartnershipStats,
  PartnershipStatus,
} from "@/lib/partners/types";

function requireSupabase() {
  if (!isSupabaseConfigured()) {
    throw new Error("Database is not configured.");
  }
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");
  return supabase;
}

async function requireClubhouseId(session: ManagerSession): Promise<string> {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) throw new Error("Clubhouse not found for this manager.");
  return clubhouse.id;
}

function mapPartnership(
  row: Record<string, unknown>,
  golfers: PartnershipGolfer[]
): Partnership {
  return {
    id: String(row.id),
    clubhouse_id: String(row.clubhouse_id),
    name: String(row.name),
    status: row.status as PartnershipStatus,
    member_key: String(row.member_key),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    archived_at: row.archived_at ? String(row.archived_at) : null,
    archived_reason: row.archived_reason
      ? String(row.archived_reason)
      : null,
    golfers: sortGolfersByName(golfers),
  };
}

async function loadGolfersByIds(
  golferIds: string[]
): Promise<Map<string, PartnershipGolfer>> {
  const supabase = requireSupabase();
  const map = new Map<string, PartnershipGolfer>();
  if (!golferIds.length) return map;
  const { data, error } = await supabase
    .from("golfers")
    .select("id, first_name, last_name")
    .in("id", golferIds);
  if (error) {
    console.error("loadGolfersByIds:", error);
    throw new Error("Could not load golfers.");
  }
  for (const g of data ?? []) {
    map.set(String(g.id), {
      id: String(g.id),
      first_name: String(g.first_name ?? ""),
      last_name: String(g.last_name ?? ""),
    });
  }
  return map;
}

async function assertGolfersInClubhouse(
  clubhouseId: string,
  golferIds: string[]
): Promise<PartnershipGolfer[]> {
  const unique = [...new Set(golferIds)];
  if (unique.length < 2) {
    throw new Error("Select at least two golfers for a partnership.");
  }
  const supabase = requireSupabase();
  const { data: memberships, error } = await supabase
    .from("clubhouse_memberships")
    .select("golfer_id")
    .eq("clubhouse_id", clubhouseId)
    .eq("status", "active")
    .in("golfer_id", unique);
  if (error) {
    console.error("assertGolfersInClubhouse:", error);
    throw new Error("Could not verify clubhouse golfers.");
  }
  const allowed = new Set((memberships ?? []).map((m) => String(m.golfer_id)));
  for (const id of unique) {
    if (!allowed.has(id)) {
      throw new Error(
        "Every golfer must be an active member of this clubhouse."
      );
    }
  }
  const golferMap = await loadGolfersByIds(unique);
  const golfers = unique.map((id) => {
    const g = golferMap.get(id);
    if (!g) throw new Error("Golfer account not found.");
    return g;
  });
  return sortGolfersByName(golfers);
}

async function attachMembers(
  rows: Record<string, unknown>[]
): Promise<Partnership[]> {
  const supabase = requireSupabase();
  const ids = rows.map((r) => String(r.id));
  if (!ids.length) return [];
  const { data: members, error } = await supabase
    .from("clubhouse_partnership_members")
    .select("partnership_id, golfer_id")
    .in("partnership_id", ids);
  if (error) {
    console.error("attachMembers:", error);
    throw new Error("Could not load partnership members.");
  }
  const byPartnership = new Map<string, string[]>();
  const allGolferIds = new Set<string>();
  for (const m of members ?? []) {
    const pid = String(m.partnership_id);
    const gid = String(m.golfer_id);
    allGolferIds.add(gid);
    const list = byPartnership.get(pid) ?? [];
    list.push(gid);
    byPartnership.set(pid, list);
  }
  const golferMap = await loadGolfersByIds([...allGolferIds]);
  return rows.map((row) => {
    const gids = byPartnership.get(String(row.id)) ?? [];
    const golfers = gids
      .map((id) => golferMap.get(id))
      .filter((g): g is PartnershipGolfer => Boolean(g));
    return mapPartnership(row, golfers);
  });
}

export async function getPartnershipStatsForManager(
  session: ManagerSession
): Promise<PartnershipStats> {
  const clubhouseId = await requireClubhouseId(session);
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from("clubhouse_partnerships")
    .select("id, status")
    .eq("clubhouse_id", clubhouseId);
  if (error) {
    console.error("getPartnershipStatsForManager:", error);
    throw new Error("Could not load partnership stats.");
  }
  const rows = data ?? [];
  const activeIds = rows
    .filter((r) => r.status === "active")
    .map((r) => String(r.id));
  let uniqueGolfers = 0;
  if (activeIds.length) {
    const { data: members } = await supabase
      .from("clubhouse_partnership_members")
      .select("golfer_id")
      .in("partnership_id", activeIds);
    uniqueGolfers = new Set(
      (members ?? []).map((m) => String(m.golfer_id))
    ).size;
  }
  return {
    total: rows.length,
    active: activeIds.length,
    uniqueGolfers,
  };
}

export async function listPartnershipsForManager(
  session: ManagerSession,
  options?: { status?: PartnershipStatus | "all" }
): Promise<Partnership[]> {
  const clubhouseId = await requireClubhouseId(session);
  const supabase = requireSupabase();
  let query = supabase
    .from("clubhouse_partnerships")
    .select("*")
    .eq("clubhouse_id", clubhouseId)
    .order("name", { ascending: true });
  if (options?.status && options.status !== "all") {
    query = query.eq("status", options.status);
  }
  const { data, error } = await query;
  if (error) {
    console.error("listPartnershipsForManager:", error);
    throw new Error("Could not load partnerships.");
  }
  return attachMembers((data ?? []) as Record<string, unknown>[]);
}

export async function getPartnershipForManager(
  session: ManagerSession,
  partnershipId: string
): Promise<Partnership | null> {
  const clubhouseId = await requireClubhouseId(session);
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from("clubhouse_partnerships")
    .select("*")
    .eq("id", partnershipId)
    .eq("clubhouse_id", clubhouseId)
    .maybeSingle();
  if (error) {
    console.error("getPartnershipForManager:", error);
    throw new Error("Could not load partnership.");
  }
  if (!data) return null;
  const [mapped] = await attachMembers([data as Record<string, unknown>]);
  return mapped ?? null;
}

export async function createPartnershipForManager(
  session: ManagerSession,
  golferIds: string[]
): Promise<Partnership> {
  const clubhouseId = await requireClubhouseId(session);
  const golfers = await assertGolfersInClubhouse(clubhouseId, golferIds);
  const memberKey = buildMemberKey(golfers.map((g) => g.id));
  const name = buildPartnershipName(golfers);
  const supabase = requireSupabase();

  const { data: dup } = await supabase
    .from("clubhouse_partnerships")
    .select("id")
    .eq("clubhouse_id", clubhouseId)
    .eq("status", "active")
    .eq("member_key", memberKey)
    .maybeSingle();
  if (dup) {
    throw new Error(
      "An active partnership with these exact golfers already exists."
    );
  }

  const id = randomUUID();
  const now = new Date().toISOString();
  const { error: insertError } = await supabase
    .from("clubhouse_partnerships")
    .insert({
      id,
      clubhouse_id: clubhouseId,
      name,
      status: "active",
      member_key: memberKey,
      created_by_manager_id: session.id,
      created_at: now,
      updated_at: now,
    });
  if (insertError) {
    if (insertError.code === "23505") {
      throw new Error(
        "An active partnership with these exact golfers already exists."
      );
    }
    console.error("createPartnershipForManager:", insertError);
    throw new Error("Could not create partnership.");
  }

  const { error: memError } = await supabase
    .from("clubhouse_partnership_members")
    .insert(
      golfers.map((g) => ({
        partnership_id: id,
        golfer_id: g.id,
        created_at: now,
      }))
    );
  if (memError) {
    await supabase.from("clubhouse_partnerships").delete().eq("id", id);
    console.error("createPartnership members:", memError);
    throw new Error("Could not save partnership members.");
  }

  const created = await getPartnershipForManager(session, id);
  if (!created) throw new Error("Partnership created but could not be loaded.");
  return created;
}

export async function updatePartnershipMembersForManager(
  session: ManagerSession,
  partnershipId: string,
  golferIds: string[]
): Promise<Partnership> {
  const existing = await getPartnershipForManager(session, partnershipId);
  if (!existing) throw new Error("Partnership not found.");
  if (existing.status !== "active") {
    throw new Error("Archived partnerships cannot be edited.");
  }
  const clubhouseId = existing.clubhouse_id;
  const golfers = await assertGolfersInClubhouse(clubhouseId, golferIds);
  const memberKey = buildMemberKey(golfers.map((g) => g.id));
  const name = buildPartnershipName(golfers);
  const supabase = requireSupabase();

  const { data: dup } = await supabase
    .from("clubhouse_partnerships")
    .select("id")
    .eq("clubhouse_id", clubhouseId)
    .eq("status", "active")
    .eq("member_key", memberKey)
    .neq("id", partnershipId)
    .maybeSingle();
  if (dup) {
    throw new Error(
      "Another active partnership already has these exact golfers."
    );
  }

  const now = new Date().toISOString();
  const { error: updError } = await supabase
    .from("clubhouse_partnerships")
    .update({ name, member_key: memberKey, updated_at: now })
    .eq("id", partnershipId)
    .eq("clubhouse_id", clubhouseId)
    .eq("status", "active");
  if (updError) {
    if (updError.code === "23505") {
      throw new Error(
        "Another active partnership already has these exact golfers."
      );
    }
    console.error("updatePartnershipMembers:", updError);
    throw new Error("Could not update partnership.");
  }

  await supabase
    .from("clubhouse_partnership_members")
    .delete()
    .eq("partnership_id", partnershipId);
  const { error: memError } = await supabase
    .from("clubhouse_partnership_members")
    .insert(
      golfers.map((g) => ({
        partnership_id: partnershipId,
        golfer_id: g.id,
        created_at: now,
      }))
    );
  if (memError) {
    console.error("updatePartnership members:", memError);
    throw new Error("Could not update partnership members.");
  }

  const updated = await getPartnershipForManager(session, partnershipId);
  if (!updated) throw new Error("Partnership updated but could not be loaded.");
  return updated;
}

export async function planDeletePartnershipForManager(
  session: ManagerSession,
  partnershipId: string
): Promise<DeletePartnershipPlan> {
  const existing = await getPartnershipForManager(session, partnershipId);
  if (!existing) throw new Error("Partnership not found.");
  const supabase = requireSupabase();
  const labels: string[] = [];

  const { count: pairingUse } = await supabase
    .from("league_pairing_players")
    .select("id", { count: "exact", head: true })
    .eq("partnership_id", partnershipId);
  if ((pairingUse ?? 0) > 0) labels.push("league pairings");

  const { count: snapshots } = await supabase
    .from("clubhouse_partnership_member_snapshots")
    .select("id", { count: "exact", head: true })
    .eq("partnership_id", partnershipId);
  if ((snapshots ?? 0) > 0) labels.push("historical pairing snapshots");

  const { count: leagueSel } = await supabase
    .from("league_partnership_selections")
    .select("league_id", { count: "exact", head: true })
    .eq("partnership_id", partnershipId);
  if ((leagueSel ?? 0) > 0) labels.push("league partnership selections");

  if (labels.length === 0) {
    return {
      mode: "delete",
      message:
        "This partnership has never been used in pairings or leagues. It will be permanently deleted.",
      dependencyLabels: [],
    };
  }
  return {
    mode: "archive",
    message: `This partnership is linked to ${labels.join(
      ", "
    )}. It will be archived so historical results stay intact. Archived partnerships cannot be selected for new pairings.`,
    dependencyLabels: labels,
  };
}

export async function deleteOrArchivePartnershipForManager(
  session: ManagerSession,
  partnershipId: string
): Promise<{ mode: "delete" | "archive" }> {
  const plan = await planDeletePartnershipForManager(session, partnershipId);
  const existing = await getPartnershipForManager(session, partnershipId);
  if (!existing) throw new Error("Partnership not found.");
  const supabase = requireSupabase();

  if (plan.mode === "delete") {
    const { error } = await supabase
      .from("clubhouse_partnerships")
      .delete()
      .eq("id", partnershipId)
      .eq("clubhouse_id", existing.clubhouse_id);
    if (error) {
      console.error("deletePartnership:", error);
      throw new Error("Could not delete partnership.");
    }
    return { mode: "delete" };
  }

  const now = new Date().toISOString();
  const { error } = await supabase
    .from("clubhouse_partnerships")
    .update({
      status: "archived",
      archived_at: now,
      archived_reason: plan.dependencyLabels.join(", "),
      updated_at: now,
    })
    .eq("id", partnershipId)
    .eq("clubhouse_id", existing.clubhouse_id);
  if (error) {
    console.error("archivePartnership:", error);
    throw new Error("Could not archive partnership.");
  }
  // Remove from future league selections
  await supabase
    .from("league_partnership_selections")
    .delete()
    .eq("partnership_id", partnershipId);
  return { mode: "archive" };
}

export async function listActivePartnershipsForClubhouse(
  session: ManagerSession
): Promise<Partnership[]> {
  return listPartnershipsForManager(session, { status: "active" });
}

export async function setLeaguePartnershipSelections(
  session: ManagerSession,
  leagueId: string,
  partnershipIds: string[]
): Promise<void> {
  const clubhouseId = await requireClubhouseId(session);
  const supabase = requireSupabase();
  const { data: league, error: leagueError } = await supabase
    .from("leagues")
    .select("id, clubhouse_id")
    .eq("id", leagueId)
    .eq("clubhouse_id", clubhouseId)
    .maybeSingle();
  if (leagueError || !league) {
    throw new Error("League not found for this clubhouse.");
  }

  const unique = [...new Set(partnershipIds)];
  if (unique.length) {
    const { data: partnerships, error } = await supabase
      .from("clubhouse_partnerships")
      .select("id, status")
      .eq("clubhouse_id", clubhouseId)
      .in("id", unique);
    if (error) throw new Error("Could not verify partnerships.");
    if ((partnerships ?? []).length !== unique.length) {
      throw new Error("One or more partnerships are not in this clubhouse.");
    }
    if ((partnerships ?? []).some((p) => p.status !== "active")) {
      throw new Error("Only active partnerships can be selected for a league.");
    }
    const { assertPartnershipsEnrolled } = await import(
      "@/lib/schedule/enrollment"
    );
    await assertPartnershipsEnrolled(leagueId, unique);
  }

  const { error: replaceError } = await supabase.rpc(
    "faircard_replace_league_partnership_selections",
    {
      p_manager_id: session.id,
      p_league_id: leagueId,
      p_partnership_ids: unique,
    }
  );
  if (replaceError) {
    console.error("setLeaguePartnershipSelections:", replaceError);
    if (String(replaceError.message ?? "").includes("faircard_enrollment")) {
      const { LeagueEnrollmentError, partnershipIdsEnrollmentIssue } =
        await import("@/lib/schedule/enrollment");
      const issue = await partnershipIdsEnrollmentIssue(leagueId, unique);
      if (issue) throw new LeagueEnrollmentError(issue);
    }
    throw new Error("Could not save league partnership selections.");
  }
}

export async function listLeaguePartnershipSelections(
  session: ManagerSession,
  leagueId: string
): Promise<string[]> {
  const clubhouseId = await requireClubhouseId(session);
  const supabase = requireSupabase();
  const { data: league } = await supabase
    .from("leagues")
    .select("id")
    .eq("id", leagueId)
    .eq("clubhouse_id", clubhouseId)
    .maybeSingle();
  if (!league) throw new Error("League not found for this clubhouse.");
  const { data, error } = await supabase
    .from("league_partnership_selections")
    .select("partnership_id")
    .eq("league_id", leagueId);
  if (error) {
    console.error("listLeaguePartnershipSelections:", error);
    throw new Error("Could not load league partnership selections.");
  }
  return (data ?? []).map((r) => String(r.partnership_id));
}
