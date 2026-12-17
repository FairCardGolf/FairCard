import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { formatHandicap, handicapStatusLabel } from "@/lib/handicaps/format";
import type { HandicapStatus, MembershipReviewStatus } from "@/lib/handicaps/format";
import { getLeagueForManager } from "@/lib/leagues/store";
import { recordClubhouseActivity } from "@/lib/clubhouse/activity";

function requireSupabase() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database is not configured.");
  return supabase;
}

export type LeaguePlayerRow = {
  membershipId: string;
  golferId: string;
  firstName: string;
  lastName: string;
  displayName: string;
  playerCode: string;
  email: string | null;
  currentHandicap: number | null;
  currentHandicapLabel: string;
  eligibility: string;
  eligibilityStatus: "eligible" | "ineligible" | "pending";
  status: "active" | "left";
  /** Permanent division assignment from league_memberships.division_id. */
  divisionId: string | null;
};

export type LeagueEnrollmentCandidate = {
  id: string;
  displayName: string;
  lastName: string;
  firstName: string;
  playerCode: string;
  email: string | null;
  handicapLabel: string;
  currentHandicap: number | null;
  alreadyEnrolled: boolean;
  selectable: boolean;
  eligibilityLabel: string;
  blockReason: string | null;
};

export type LeagueRemovalImpact = {
  inPartnership: boolean;
  partnershipNames: string[];
  scheduledWeeks: number;
  completedOrScoredWeeks: number;
  warnings: string[];
  requiresConfirmation: boolean;
};

function eligibilityForGolfer(options: {
  membershipStatus: string | null | undefined;
  membershipReview: MembershipReviewStatus | string | null | undefined;
  handicapStatus: HandicapStatus | string | null | undefined;
}): {
  status: "eligible" | "ineligible" | "pending";
  label: string;
  selectable: boolean;
  blockReason: string | null;
} {
  if (options.membershipStatus !== "active") {
    return {
      status: "ineligible",
      label: options.membershipStatus
        ? `Membership: ${options.membershipStatus}`
        : "No active clubhouse membership",
      selectable: false,
      blockReason: "Golfer must have an active clubhouse membership.",
    };
  }
  if (options.membershipReview === "pending_review") {
    return {
      status: "pending",
      label: "Pending handicap approval",
      selectable: false,
      blockReason: "Complete handicap approval before enrolling this golfer.",
    };
  }
  if (options.handicapStatus === "pending_review") {
    return {
      status: "pending",
      label: "Pending handicap approval",
      selectable: false,
      blockReason: "Complete handicap approval before enrolling this golfer.",
    };
  }
  return {
    status: "eligible",
    label: "Eligible clubhouse member",
    selectable: true,
    blockReason: null,
  };
}

export async function listLeaguePlayers(
  session: ManagerSession,
  leagueId: string
): Promise<LeaguePlayerRow[]> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  if (!isSupabaseConfigured()) return [];

  const supabase = requireSupabase();
  const clubhouse = await resolveClubhouseForManager(session);

  const { data: memberships, error } = await supabase
    .from("league_memberships")
    .select(
      "id, player_id, golfer_id, eligibility_status, status, enrolled_at, division_id"
    )
    .eq("league_id", leagueId)
    .or("status.eq.active,status.is.null")
    .order("enrolled_at", { ascending: true });

  if (error) {
    console.error("listLeaguePlayers:", error);
    throw new Error("Could not load league players.");
  }

  const golferIds = (memberships ?? [])
    .map((m) => String(m.golfer_id ?? m.player_id))
    .filter(Boolean);
  if (golferIds.length === 0) return [];

  const [{ data: golfers }, membershipByGolfer] = await Promise.all([
    supabase
      .from("golfers")
      .select(
        "id, first_name, last_name, faircard_player_id, email, faircard_handicap, handicap_status"
      )
      .in("id", golferIds),
    (async () => {
      const map = new Map<
        string,
        { status: string; review: string }
      >();
      if (!clubhouse?.id) return map;
      const { data } = await supabase
        .from("clubhouse_memberships")
        .select("golfer_id, status, handicap_review_status")
        .eq("clubhouse_id", clubhouse.id)
        .in("golfer_id", golferIds);
      for (const row of data ?? []) {
        map.set(String(row.golfer_id), {
          status: String(row.status),
          review: String(row.handicap_review_status ?? ""),
        });
      }
      return map;
    })(),
  ]);

  const golferMap = new Map(
    (golfers ?? []).map((g) => [String(g.id), g] as const)
  );

  return (memberships ?? [])
    .map((m) => {
      const golferId = String(m.golfer_id ?? m.player_id);
      const g = golferMap.get(golferId);
      if (!g) return null;
      const firstName = String(g.first_name ?? "");
      const lastName = String(g.last_name ?? "");
      const membership = membershipByGolfer.get(golferId);
      const stored = String(m.eligibility_status ?? "eligible") as
        | "eligible"
        | "ineligible"
        | "pending";
      const derived = eligibilityForGolfer({
        membershipStatus: membership?.status,
        membershipReview: membership?.review,
        handicapStatus: String(g.handicap_status ?? "pending_review"),
      });
      return {
        membershipId: String(m.id),
        golferId,
        firstName,
        lastName,
        displayName: `${firstName} ${lastName}`.trim() || "Golfer",
        playerCode: String(g.faircard_player_id ?? ""),
        email: g.email ? String(g.email) : null,
        currentHandicap:
          g.faircard_handicap == null ? null : Number(g.faircard_handicap),
        currentHandicapLabel: handicapStatusLabel(
          String(g.handicap_status ?? "pending_review") as HandicapStatus
        ),
        eligibility:
          stored === "ineligible"
            ? "Ineligible"
            : stored === "pending"
              ? "Pending"
              : derived.label,
        eligibilityStatus: stored === "eligible" ? derived.status : stored,
        status: (m.status ? String(m.status) : "active") as "active" | "left",
        divisionId: m.division_id ? String(m.division_id) : null,
      } satisfies LeaguePlayerRow;
    })
    .filter((row): row is LeaguePlayerRow => row !== null)
    .sort((a, b) => {
      const last = a.lastName.localeCompare(b.lastName, undefined, {
        sensitivity: "base",
      });
      if (last !== 0) return last;
      return a.firstName.localeCompare(b.firstName, undefined, {
        sensitivity: "base",
      });
    });
}

export async function listClubhouseCandidatesForLeague(
  session: ManagerSession,
  leagueId: string
): Promise<LeagueEnrollmentCandidate[]> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  if (!isSupabaseConfigured()) return [];

  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse?.id) return [];

  const supabase = requireSupabase();
  const { data: memberships, error } = await supabase
    .from("clubhouse_memberships")
    .select("golfer_id, status, handicap_review_status")
    .eq("clubhouse_id", clubhouse.id);
  if (error) {
    console.error("listClubhouseCandidatesForLeague:", error);
    throw new Error("Could not load clubhouse golfers.");
  }

  const golferIds = (memberships ?? []).map((m) => String(m.golfer_id));
  if (golferIds.length === 0) return [];

  const membershipMap = new Map(
    (memberships ?? []).map((m) => [
      String(m.golfer_id),
      {
        status: String(m.status),
        review: String(m.handicap_review_status ?? ""),
      },
    ])
  );

  const [{ data: golfers }, { data: enrollments }] = await Promise.all([
    supabase
      .from("golfers")
      .select(
        "id, first_name, last_name, faircard_player_id, email, faircard_handicap, handicap_status"
      )
      .in("id", golferIds),
    supabase
      .from("league_memberships")
      .select("player_id, golfer_id, status")
      .eq("league_id", leagueId),
  ]);

  const enrolled = new Set(
    (enrollments ?? [])
      .filter((e) => !e.status || e.status === "active")
      .map((e) => String(e.golfer_id ?? e.player_id))
  );

  return (golfers ?? [])
    .map((g) => {
      const id = String(g.id);
      const firstName = String(g.first_name ?? "");
      const lastName = String(g.last_name ?? "");
      const displayName = `${firstName} ${lastName}`.trim() || "Golfer";
      const membership = membershipMap.get(id);
      const alreadyEnrolled = enrolled.has(id);
      const derived = eligibilityForGolfer({
        membershipStatus: membership?.status,
        membershipReview: membership?.review,
        handicapStatus: String(g.handicap_status ?? "pending_review"),
      });
      return {
        id,
        displayName,
        firstName,
        lastName,
        playerCode: String(g.faircard_player_id ?? ""),
        email: g.email ? String(g.email) : null,
        handicapLabel: formatHandicap(
          g.faircard_handicap == null ? null : Number(g.faircard_handicap)
        ),
        currentHandicap:
          g.faircard_handicap == null ? null : Number(g.faircard_handicap),
        alreadyEnrolled,
        selectable: !alreadyEnrolled && derived.selectable,
        eligibilityLabel: alreadyEnrolled
          ? "Already enrolled"
          : derived.label,
        blockReason: alreadyEnrolled
          ? "Already enrolled in this league."
          : derived.blockReason,
      } satisfies LeagueEnrollmentCandidate;
    })
    .sort((a, b) => {
      const last = a.lastName.localeCompare(b.lastName, undefined, {
        sensitivity: "base",
      });
      if (last !== 0) return last;
      return a.firstName.localeCompare(b.firstName, undefined, {
        sensitivity: "base",
      });
    });
}

export async function enrollGolfersInLeague(
  session: ManagerSession,
  leagueId: string,
  golferIds: string[]
): Promise<{ enrolled: number; skipped: string[] }> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  if (league.status === "archived" || league.status === "completed") {
    throw new Error("Cannot enroll golfers after the league has ended.");
  }

  const uniqueIds = [...new Set(golferIds.map((id) => id.trim()).filter(Boolean))];
  if (uniqueIds.length === 0) {
    throw new Error("Select at least one golfer to enroll.");
  }

  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse?.id) throw new Error("Clubhouse not found.");

  const candidates = await listClubhouseCandidatesForLeague(session, leagueId);
  const byId = new Map(candidates.map((c) => [c.id, c]));
  const supabase = requireSupabase();
  const skipped: string[] = [];
  let enrolled = 0;

  for (const golferId of uniqueIds) {
    const candidate = byId.get(golferId);
    if (!candidate) {
      skipped.push(`${golferId}: not in this clubhouse`);
      continue;
    }
    if (candidate.alreadyEnrolled) {
      skipped.push(`${candidate.displayName}: already enrolled`);
      continue;
    }
    if (!candidate.selectable) {
      skipped.push(
        `${candidate.displayName}: ${candidate.blockReason ?? "not eligible"}`
      );
      continue;
    }

    // Soft re-activate prior leave when present
    const { data: existing } = await supabase
      .from("league_memberships")
      .select("id, status")
      .eq("league_id", leagueId)
      .eq("player_id", golferId)
      .maybeSingle();

    if (existing?.id && String(existing.status) === "left") {
      const { error } = await supabase
        .from("league_memberships")
        .update({
          status: "active",
          left_at: null,
          golfer_id: golferId,
          eligibility_status: "eligible",
          enrolled_at: new Date().toISOString(),
        })
        .eq("id", existing.id)
        .eq("league_id", leagueId);
      if (error) {
        console.error("enrollGolfersInLeague reactivate:", error);
        skipped.push(`${candidate.displayName}: could not re-enroll`);
        continue;
      }
      enrolled += 1;
      continue;
    }

    const { error } = await supabase.from("league_memberships").insert({
      league_id: leagueId,
      player_id: golferId,
      golfer_id: golferId,
      eligibility_status: "eligible",
      status: "active",
    });

    if (error) {
      if (error.code === "23505") {
        skipped.push(`${candidate.displayName}: already enrolled`);
        continue;
      }
      console.error("enrollGolfersInLeague:", error);
      skipped.push(`${candidate.displayName}: could not enroll`);
      continue;
    }
    enrolled += 1;
  }

  if (enrolled > 0) {
    await recordClubhouseActivity(clubhouse.id, {
      activityType: "golfer_joined_league",
      title: `${enrolled} golfer${enrolled === 1 ? "" : "s"} enrolled in ${league.name}`,
      summary: "Manager enrollment from League Players",
      href: `/dashboard/leagues/${leagueId}?tab=players`,
      leagueId,
    });
  }

  if (enrolled === 0 && skipped.length > 0) {
    throw new Error(skipped[0] ?? "Could not enroll selected golfers.");
  }

  return { enrolled, skipped };
}

export async function assessLeaguePlayerRemoval(
  session: ManagerSession,
  leagueId: string,
  golferId: string
): Promise<LeagueRemovalImpact> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse?.id) throw new Error("Clubhouse not found.");

  const supabase = requireSupabase();
  const warnings: string[] = [];

  const { data: memberships } = await supabase
    .from("clubhouse_partnership_members")
    .select("partnership_id")
    .eq("golfer_id", golferId);
  const partnershipIds = (memberships ?? []).map((m) => String(m.partnership_id));
  let partnershipNames: string[] = [];
  if (partnershipIds.length > 0) {
    const { data: partnerships } = await supabase
      .from("clubhouse_partnerships")
      .select("id, name, status, clubhouse_id")
      .in("id", partnershipIds)
      .eq("clubhouse_id", clubhouse.id)
      .eq("status", "active");
    partnershipNames = (partnerships ?? []).map((p) => String(p.name));
  }
  const inPartnership = partnershipNames.length > 0;
  if (inPartnership) {
    warnings.push(
      `This golfer is in partnership${partnershipNames.length === 1 ? "" : "s"}: ${partnershipNames.join(", ")}. League removal does not dissolve the partnership.`
    );
  }

  const eventIds = (league.events ?? []).map((e) => e.id);
  let scheduledWeeks = 0;
  let completedOrScoredWeeks = 0;
  if (eventIds.length > 0) {
    const { data: parts } = await supabase
      .from("league_event_matchup_participants")
      .select("id, league_event_id, original_golfer_id, actual_golfer_id")
      .in("league_event_id", eventIds)
      .or(
        `original_golfer_id.eq.${golferId},actual_golfer_id.eq.${golferId}`
      );
    const weekIds = new Set(
      (parts ?? []).map((p) => String(p.league_event_id))
    );
    scheduledWeeks = weekIds.size;

    const completedIds = new Set(
      (league.events ?? [])
        .filter((e) => e.status === "completed")
        .map((e) => e.id)
    );
    const { count } = await supabase
      .from("league_scorecards")
      .select("id", { count: "exact", head: true })
      .in("league_event_id", eventIds)
      .eq("golfer_id", golferId);

    for (const id of weekIds) {
      if (completedIds.has(id)) completedOrScoredWeeks += 1;
    }
    if ((count ?? 0) > 0) {
      completedOrScoredWeeks = Math.max(completedOrScoredWeeks, 1);
      warnings.push(
        "This golfer has scored rounds in this league. Historical scorecards and results will be preserved."
      );
    } else if (scheduledWeeks > 0) {
      warnings.push(
        `This golfer appears in ${scheduledWeeks} scheduled week${scheduledWeeks === 1 ? "" : "s"}. Existing tee assignments are not removed automatically.`
      );
    }
  }

  return {
    inPartnership,
    partnershipNames,
    scheduledWeeks,
    completedOrScoredWeeks,
    warnings,
    requiresConfirmation:
      inPartnership || scheduledWeeks > 0 || completedOrScoredWeeks > 0,
  };
}

export async function removeGolferFromLeague(
  session: ManagerSession,
  leagueId: string,
  golferId: string,
  options?: { confirmImpact?: boolean }
): Promise<{ ok: true } | { ok: false; message: string; impact?: LeagueRemovalImpact }> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) return { ok: false, message: "League not found." };

  const impact = await assessLeaguePlayerRemoval(session, leagueId, golferId);
  if (impact.requiresConfirmation && !options?.confirmImpact) {
    return {
      ok: false,
      message:
        impact.warnings[0] ??
        "Confirm removal. Historical schedule and scoring records will be preserved.",
      impact,
    };
  }

  const supabase = requireSupabase();
  const now = new Date().toISOString();
  const { data: row } = await supabase
    .from("league_memberships")
    .select("id, status")
    .eq("league_id", leagueId)
    .eq("player_id", golferId)
    .maybeSingle();

  if (!row?.id) {
    return { ok: false, message: "Golfer is not enrolled in this league." };
  }

  const { error } = await supabase
    .from("league_memberships")
    .update({
      status: "left",
      left_at: now,
    })
    .eq("id", row.id)
    .eq("league_id", leagueId);

  if (error) {
    // Fall back to delete when soft-leave columns are unavailable
    if (/column|status|left_at/i.test(error.message)) {
      const { error: deleteError } = await supabase
        .from("league_memberships")
        .delete()
        .eq("id", row.id)
        .eq("league_id", leagueId);
      if (deleteError) {
        console.error("removeGolferFromLeague delete:", deleteError);
        return { ok: false, message: "Could not remove the golfer." };
      }
    } else {
      console.error("removeGolferFromLeague:", error);
      return { ok: false, message: "Could not remove the golfer." };
    }
  }

  const clubhouse = await resolveClubhouseForManager(session);
  if (clubhouse?.id) {
    await recordClubhouseActivity(clubhouse.id, {
      activityType: "general",
      title: `Golfer removed from ${league.name}`,
      summary:
        "League enrollment only — clubhouse membership and history preserved",
      href: `/dashboard/leagues/${leagueId}?tab=players`,
      golferId,
      leagueId,
    });
  }

  return { ok: true };
}

export type GuestAssignmentTarget = {
  eventId: string;
  weekNumber: number;
  eventDate: string;
  matchupParticipantId: string;
  matchupId: string;
  teeTime: string | null;
  partnershipId: string | null;
  partnershipLabel: string | null;
  side: string;
  originalGolferId: string;
  originalGolferName: string;
  alreadyHasSubstitute: boolean;
};

export async function listGuestAssignmentTargets(
  session: ManagerSession,
  leagueId: string,
  eventId: string
): Promise<GuestAssignmentTarget[]> {
  const league = await getLeagueForManager(session, leagueId);
  if (!league) throw new Error("League not found.");
  const event = league.events?.find((e) => e.id === eventId);
  if (!event) throw new Error("League week not found.");

  const supabase = requireSupabase();
  const { data: matchups } = await supabase
    .from("league_event_matchups")
    .select("id, tee_time, partnership_a_id, partnership_b_id, label, is_bye")
    .eq("league_event_id", eventId);
  const matchupIds = (matchups ?? []).map((m) => String(m.id));
  if (matchupIds.length === 0) return [];

  const { data: parts } = await supabase
    .from("league_event_matchup_participants")
    .select("*")
    .in("matchup_id", matchupIds);

  const golferIds = [
    ...new Set(
      (parts ?? [])
        .map((p) => String(p.original_golfer_id ?? ""))
        .filter(Boolean)
    ),
  ];
  const golferMap = new Map<string, { first: string; last: string }>();
  if (golferIds.length > 0) {
    const { data: golfers } = await supabase
      .from("golfers")
      .select("id, first_name, last_name")
      .in("id", golferIds);
    for (const g of golfers ?? []) {
      golferMap.set(String(g.id), {
        first: String(g.first_name ?? ""),
        last: String(g.last_name ?? ""),
      });
    }
  }

  const partnershipIds = [
    ...new Set(
      (matchups ?? [])
        .flatMap((m) => [m.partnership_a_id, m.partnership_b_id])
        .filter(Boolean)
        .map(String)
    ),
  ];
  const partnershipNames = new Map<string, string>();
  if (partnershipIds.length > 0) {
    const { data: partnerships } = await supabase
      .from("clubhouse_partnerships")
      .select("id, name")
      .in("id", partnershipIds);
    for (const p of partnerships ?? []) {
      partnershipNames.set(String(p.id), String(p.name));
    }
  }

  const matchupById = new Map(
    (matchups ?? []).map((m) => [String(m.id), m] as const)
  );

  return (parts ?? [])
    .map((p) => {
      const originalId = p.original_golfer_id
        ? String(p.original_golfer_id)
        : "";
      if (!originalId) return null;
      const matchup = matchupById.get(String(p.matchup_id));
      if (!matchup || matchup.is_bye) return null;
      const g = golferMap.get(originalId);
      const partnershipId =
        p.side === "b"
          ? matchup.partnership_b_id
            ? String(matchup.partnership_b_id)
            : null
          : matchup.partnership_a_id
            ? String(matchup.partnership_a_id)
            : p.partnership_id
              ? String(p.partnership_id)
              : null;
      return {
        eventId,
        weekNumber: event.week_number,
        eventDate: event.event_date,
        matchupParticipantId: String(p.id),
        matchupId: String(p.matchup_id),
        teeTime: matchup.tee_time ? String(matchup.tee_time) : null,
        partnershipId,
        partnershipLabel: partnershipId
          ? partnershipNames.get(partnershipId) ?? null
          : matchup.label
            ? String(matchup.label)
            : null,
        side: String(p.side ?? ""),
        originalGolferId: originalId,
        originalGolferName: g
          ? `${g.first} ${g.last}`.trim()
          : "Scheduled golfer",
        alreadyHasSubstitute: Boolean(p.is_substitute),
      } satisfies GuestAssignmentTarget;
    })
    .filter((row): row is GuestAssignmentTarget => row !== null)
    .sort((a, b) =>
      a.originalGolferName.localeCompare(b.originalGolferName, undefined, {
        sensitivity: "base",
      })
    );
}
