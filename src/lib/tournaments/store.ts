import { randomUUID } from "crypto";
import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { recordClubhouseActivity } from "@/lib/clubhouse/activity";
import {
  allocateUniqueJoinCode,
  buildTournamentJoinCodeCandidate,
} from "@/lib/join-codes";
import { defaultHoleSetup } from "@/lib/scoring/hole-setup";
import { getPrimaryCourseLayout } from "@/lib/settings/store";
import {
  applyCourseSide,
  holeSetupFromLayout,
  inferRoundCourseSide,
  resolveRatingsFromLayout,
} from "@/lib/tournaments/clubhouse-course";
import type {
  CourseSide,
  TeeSelection,
  Tournament,
  TournamentInput,
  TournamentListFilters,
  TournamentRound,
  TournamentStats,
  TournamentStatus,
} from "@/lib/tournaments/types";

function requireSupabase() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database is not configured.");
  return supabase;
}

/**
 * Clubhouse isolation: permanent clubhouse UUID only.
 * Course name never grants tournament access.
 */
function canAccessTournament(
  row: { clubhouse_id?: string | null },
  clubhouseId: string
) {
  return Boolean(row.clubhouse_id) && String(row.clubhouse_id) === clubhouseId;
}

async function requireManagerClubhouseId(session: ManagerSession) {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse?.id) {
    throw new Error("Clubhouse not found for this manager.");
  }
  return clubhouse;
}

function mapRound(row: Record<string, unknown>): TournamentRound {
  return {
    id: String(row.id),
    tournament_id: String(row.tournament_id),
    round_number: Number(row.round_number),
    round_date: String(row.round_date),
    start_time: String(row.start_time),
    first_tee_time: row.first_tee_time ? String(row.first_tee_time) : null,
    tee_selection: row.tee_selection
      ? (String(row.tee_selection) as TournamentRound["tee_selection"])
      : null,
    start_style: row.start_style
      ? (String(row.start_style) as TournamentRound["start_style"])
      : null,
    tee_interval_minutes:
      row.tee_interval_minutes == null ? null : Number(row.tee_interval_minutes),
    starting_hole: row.starting_hole == null ? null : Number(row.starting_hole),
    holes: row.holes == null ? null : (Number(row.holes) as 9 | 18),
    course_rating:
      row.course_rating == null ? null : Number(row.course_rating),
    slope_rating: row.slope_rating == null ? null : Number(row.slope_rating),
    tee_par: row.tee_par == null ? null : Number(row.tee_par),
    status: String(row.status) as TournamentRound["status"],
    groups_count_override:
      row.groups_count_override == null
        ? null
        : Number(row.groups_count_override),
    notes: String(row.notes ?? ""),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

function mapTournament(
  row: Record<string, unknown>,
  registeredGolfers: number,
  scheduledGroups = 0
): Tournament {
  return {
    id: String(row.id),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    manager_id: String(row.manager_id),
    clubhouse_id: row.clubhouse_id ? String(row.clubhouse_id) : null,
    course_name: String(row.course_name),
    name: String(row.name),
    description: String(row.description ?? ""),
    status: String(row.status) as TournamentStatus,
    start_date: String(row.start_date),
    end_date: row.end_date ? String(row.end_date) : null,
    rounds_count: Number(row.rounds_count),
    max_golfers: Number(row.max_golfers),
    holes: Number(row.holes) as 9 | 18,
    course_side: row.course_side as Tournament["course_side"],
    tee_selection: row.tee_selection as Tournament["tee_selection"],
    competition_type: row.competition_type as Tournament["competition_type"],
    team_size: Number(row.team_size),
    tournament_format: row.tournament_format as Tournament["tournament_format"],
    scoring_basis: row.scoring_basis as Tournament["scoring_basis"],
    handicap_allowance_pct: Number(row.handicap_allowance_pct),
    start_style: row.start_style as Tournament["start_style"],
    first_tee_time: String(row.first_tee_time),
    tee_interval_minutes: Number(row.tee_interval_minutes),
    default_group_size: Number(row.default_group_size),
    starting_hole: Number(row.starting_hole),
    pairing_mode: row.pairing_mode as Tournament["pairing_mode"],
    skins_enabled: Boolean(row.skins_enabled),
    closest_to_pin_enabled: Boolean(row.closest_to_pin_enabled),
    longest_drive_enabled: Boolean(row.longest_drive_enabled),
    flights_enabled: Boolean(row.flights_enabled),
    payouts_enabled: Boolean(row.payouts_enabled),
    join_code: String(row.join_code ?? ""),
    handicaps_locked_at: row.handicaps_locked_at
      ? String(row.handicaps_locked_at)
      : null,
    started_at: row.started_at ? String(row.started_at) : null,
    finalized_at: row.finalized_at ? String(row.finalized_at) : null,
    archived_at: row.archived_at ? String(row.archived_at) : null,
    registered_golfers: registeredGolfers,
    scheduled_groups: scheduledGroups,
    course_rating:
      row.course_rating == null ? null : Number(row.course_rating),
    slope_rating: row.slope_rating == null ? null : Number(row.slope_rating),
    tee_par: row.tee_par == null ? null : Number(row.tee_par),
    match_allow_ties:
      row.match_allow_ties == null ? true : Boolean(row.match_allow_ties),
  };
}

function inferStatus(input: TournamentInput): TournamentStatus {
  if (input.status === "draft") return "draft";
  const today = new Date().toISOString().slice(0, 10);
  if (input.status === "active") return "active";
  if (input.start_date > today) return "upcoming";
  if (input.end_date && input.end_date < today) return "completed";
  return input.status;
}

export function isTournamentDatabaseConfigured() {
  return isSupabaseConfigured();
}

export async function listTournamentsForManager(
  session: ManagerSession,
  filters?: TournamentListFilters
): Promise<Tournament[]> {
  if (!isSupabaseConfigured()) return [];
  const clubhouse = await requireManagerClubhouseId(session);
  const supabase = requireSupabase();

  let query = supabase
    .from("tournaments")
    .select("*")
    .eq("clubhouse_id", clubhouse.id)
    .order("start_date", { ascending: false })
    .order("name", { ascending: true });

  if (filters?.status && filters.status !== "all") {
    query = query.eq("status", filters.status);
  }

  const { data, error } = await query;
  if (error) {
    console.error("listTournamentsForManager:", error);
    // Table may not exist until migration runs
    if (error.code === "42P01" || /does not exist/i.test(error.message)) {
      return [];
    }
    throw new Error("Could not load tournaments.");
  }

  const rows = (data ?? []).filter((row) =>
    canAccessTournament(
      row as { clubhouse_id?: string | null },
      clubhouse.id
    )
  );

  const ids = rows.map((r) => String(r.id));
  const counts = new Map<string, number>();
  if (ids.length > 0) {
    const { data: regs } = await supabase
      .from("tournament_registrations")
      .select("tournament_id")
      .in("tournament_id", ids)
      .eq("status", "registered");
    for (const r of regs ?? []) {
      const id = String(r.tournament_id);
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }

  let tournaments = rows.map((row) =>
    mapTournament(row as Record<string, unknown>, counts.get(String(row.id)) ?? 0)
  );

  if (filters?.year && filters.year !== "all") {
    const year = String(filters.year);
    tournaments = tournaments.filter((t) => t.start_date.startsWith(year));
  }
  if (filters?.format && filters.format !== "all") {
    tournaments = tournaments.filter(
      (t) => t.tournament_format === filters.format
    );
  }
  if (filters?.query?.trim()) {
    const q = filters.query.trim().toLowerCase();
    tournaments = tournaments.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.join_code.toLowerCase().includes(q)
    );
  }

  return tournaments;
}

export async function getTournamentStatsForManager(
  session: ManagerSession
): Promise<TournamentStats> {
  const tournaments = await listTournamentsForManager(session);
  return {
    total: tournaments.filter((t) => t.status !== "archived").length,
    active: tournaments.filter((t) => t.status === "active").length,
    upcoming: tournaments.filter((t) => t.status === "upcoming").length,
    completed: tournaments.filter((t) => t.status === "completed").length,
  };
}

export async function getTournamentForManager(
  session: ManagerSession,
  tournamentId: string
): Promise<Tournament | null> {
  if (!isSupabaseConfigured()) return null;
  const clubhouse = await requireManagerClubhouseId(session);
  const supabase = requireSupabase();

  const query = supabase
    .from("tournaments")
    .select("*")
    .eq("id", tournamentId)
    .eq("clubhouse_id", clubhouse.id);

  const { data, error } = await query.maybeSingle();
  if (error) {
    console.error("getTournamentForManager:", error);
    if (error.code === "42P01" || /does not exist/i.test(error.message)) {
      return null;
    }
    throw new Error("Could not load the tournament.");
  }
  if (
    !data ||
    !canAccessTournament(
      data as { clubhouse_id?: string | null },
      clubhouse.id
    )
  ) {
    return null;
  }

  const [{ data: regs }, { data: rounds }, { data: pairings }] =
    await Promise.all([
      supabase
        .from("tournament_registrations")
        .select("id")
        .eq("tournament_id", tournamentId)
        .eq("status", "registered"),
      supabase
        .from("tournament_rounds")
        .select("*")
        .eq("tournament_id", tournamentId)
        .order("round_number", { ascending: true }),
      supabase
        .from("tournament_pairings")
        .select("id")
        .eq("tournament_id", tournamentId),
    ]);

  return {
    ...mapTournament(
      data as Record<string, unknown>,
      regs?.length ?? 0,
      pairings?.length ?? 0
    ),
    rounds: (rounds ?? []).map((r) => mapRound(r as Record<string, unknown>)),
  };
}

export async function createTournamentForManager(
  session: ManagerSession,
  input: TournamentInput
): Promise<Tournament> {
  const supabase = requireSupabase();
  const clubhouse = await requireManagerClubhouseId(session);
  const status = inferStatus(input);
  const now = new Date().toISOString();
  const provisionalId = randomUUID();
  const join_code = await allocateUniqueJoinCode({
    codeType: "tournament",
    ownerTable: "tournaments",
    ownerId: provisionalId,
    buildCandidate: buildTournamentJoinCodeCandidate,
  });

  const insertRow: Record<string, unknown> = {
    id: provisionalId,
    manager_id: session.id,
    clubhouse_id: clubhouse.id,
    course_name: session.course_name,
    name: input.name,
    description: input.description,
    status,
    start_date: input.start_date,
    end_date: input.end_date,
    rounds_count: input.rounds_count,
    max_golfers: input.max_golfers,
    holes: input.holes,
    course_side: input.course_side,
    tee_selection: input.tee_selection,
    competition_type: input.competition_type,
    team_size: input.team_size,
    tournament_format: input.tournament_format,
    scoring_basis: input.scoring_basis,
    handicap_allowance_pct: input.handicap_allowance_pct,
    start_style: input.start_style,
    first_tee_time: input.first_tee_time,
    tee_interval_minutes: input.tee_interval_minutes,
    default_group_size: input.default_group_size,
    starting_hole: input.starting_hole,
    pairing_mode: input.pairing_mode,
    skins_enabled: input.skins_enabled,
    closest_to_pin_enabled: input.closest_to_pin_enabled,
    longest_drive_enabled: input.longest_drive_enabled,
    flights_enabled: input.flights_enabled,
    payouts_enabled: input.payouts_enabled,
    join_code,
    created_at: now,
    updated_at: now,
  };

  const { data: tournamentRow, error: createError } = await supabase
    .from("tournaments")
    .insert(insertRow)
    .select("*")
    .single();

  if (createError || !tournamentRow) {
    console.error("createTournament:", createError);
    throw new Error("Could not create the tournament.");
  }

  const layout = await getPrimaryCourseLayout(session).catch(() => null);

  const roundRows = input.rounds.map((r) => {
    const side = inferRoundCourseSide({
      holes: r.holes ?? input.holes,
      starting_hole: r.starting_hole ?? input.starting_hole,
      tournamentSide: input.course_side,
    });
    const auto = resolveRatingsFromLayout(
      layout,
      r.tee_selection ?? input.tee_selection,
      side
    );
    // Prefer explicit round overrides when the manager supplied a complete set.
    const hasOverride =
      r.course_rating != null && r.slope_rating != null && r.tee_par != null;
    return {
      id: randomUUID(),
      tournament_id: tournamentRow!.id,
      round_number: r.round_number,
      round_date: r.round_date,
      start_time: r.start_time,
      first_tee_time: r.first_tee_time ?? r.start_time,
      tee_selection: r.tee_selection,
      start_style: r.start_style,
      tee_interval_minutes: r.tee_interval_minutes,
      starting_hole: r.starting_hole,
      holes: r.holes,
      course_rating: hasOverride ? r.course_rating! : auto.course_rating,
      slope_rating: hasOverride ? r.slope_rating! : auto.slope_rating,
      tee_par: hasOverride ? r.tee_par! : auto.tee_par,
      status: "scheduled",
      notes: "",
    };
  });

  const { error: roundsError } = await supabase
    .from("tournament_rounds")
    .insert(roundRows);

  if (roundsError) {
    console.error("createTournament rounds:", roundsError);
    await supabase
      .from("tournaments")
      .delete()
      .eq("id", tournamentRow.id)
      .eq("clubhouse_id", clubhouse.id);
    throw new Error("Could not create tournament rounds.");
  }

  // Seed tournament hole snapshot from clubhouse Settings → Course when available.
  // Do not overwrite later; this is a one-time snapshot for scoring.
  const clubhouseHoles =
    layout && layout.holes.length > 0
      ? holeSetupFromLayout(layout.holes, input.course_side)
      : [];
  const seedHoles =
    clubhouseHoles.length === input.holes
      ? clubhouseHoles
      : defaultHoleSetup(input.holes);

  // Also seed tournament-level ratings from the default tee when unset.
  const tournamentAuto = resolveRatingsFromLayout(
    layout,
    input.tee_selection,
    input.course_side
  );
  if (
    tournamentAuto.course_rating != null &&
    tournamentAuto.slope_rating != null &&
    tournamentAuto.tee_par != null
  ) {
    await supabase
      .from("tournaments")
      .update({
        course_rating: tournamentAuto.course_rating,
        slope_rating: tournamentAuto.slope_rating,
        tee_par: tournamentAuto.tee_par,
      })
      .eq("id", tournamentRow.id)
      .eq("clubhouse_id", clubhouse.id);
  }

  const holeRows = seedHoles.map((h) => ({
    id: randomUUID(),
    tournament_id: tournamentRow!.id,
    hole_number: h.hole_number,
    par: h.par,
    stroke_index: h.stroke_index,
  }));
  const { error: holesError } = await supabase
    .from("tournament_holes")
    .insert(holeRows);
  if (holesError) {
    // Table may not exist until 20260408 migration runs — tournament still usable for settings.
    console.error("createTournament holes:", holesError);
  }

  await recordClubhouseActivity(clubhouse.id, {
    activityType: "tournament_created",
    title: `Tournament created: ${input.name}`,
    summary: `${input.rounds_count}-round ${input.tournament_format.replace(/_/g, " ")}`,
    href: `/dashboard/tournaments/${tournamentRow.id}`,
    managerId: session.id,
  });

  return {
    ...mapTournament(tournamentRow, 0),
    rounds: roundRows.map((r) =>
      mapRound({
        ...r,
        created_at: now,
        updated_at: now,
        groups_count_override: null,
      })
    ),
  };
}

export async function updateTournamentForManager(
  session: ManagerSession,
  tournamentId: string,
  input: TournamentInput
): Promise<void> {
  const existing = await getTournamentForManager(session, tournamentId);
  if (!existing) throw new Error("Tournament not found.");
  if (existing.finalized_at) {
    throw new Error("Finalized tournaments cannot be edited.");
  }

  const supabase = requireSupabase();
  const clubhouse = await requireManagerClubhouseId(session);
  const status = inferStatus(input);
  const now = new Date().toISOString();

  const { error } = await supabase
    .from("tournaments")
    .update({
      name: input.name,
      description: input.description,
      status,
      start_date: input.start_date,
      end_date: input.end_date,
      rounds_count: input.rounds_count,
      max_golfers: input.max_golfers,
      holes: input.holes,
      course_side: input.course_side,
      tee_selection: input.tee_selection,
      competition_type: input.competition_type,
      team_size: input.team_size,
      tournament_format: input.tournament_format,
      scoring_basis: input.scoring_basis,
      handicap_allowance_pct: input.handicap_allowance_pct,
      start_style: input.start_style,
      first_tee_time: input.first_tee_time,
      tee_interval_minutes: input.tee_interval_minutes,
      default_group_size: input.default_group_size,
      starting_hole: input.starting_hole,
      pairing_mode: input.pairing_mode,
      skins_enabled: input.skins_enabled,
      closest_to_pin_enabled: input.closest_to_pin_enabled,
      longest_drive_enabled: input.longest_drive_enabled,
      flights_enabled: input.flights_enabled,
      payouts_enabled: input.payouts_enabled,
      updated_at: now,
    })
    .eq("id", tournamentId)
    .eq("clubhouse_id", clubhouse.id);
  if (error) {
    console.error("updateTournament:", error);
    throw new Error("Could not update the tournament.");
  }

  // Replace round schedule (settings only — does not touch scores)
  await supabase
    .from("tournament_rounds")
    .delete()
    .eq("tournament_id", tournamentId);

  const layout = await getPrimaryCourseLayout(session).catch(() => null);
  const { error: roundsError } = await supabase.from("tournament_rounds").insert(
    input.rounds.map((r) => {
      const side = inferRoundCourseSide({
        holes: r.holes ?? input.holes,
        starting_hole: r.starting_hole ?? input.starting_hole,
        tournamentSide: input.course_side,
      });
      const auto = resolveRatingsFromLayout(
        layout,
        r.tee_selection ?? input.tee_selection,
        side
      );
      const hasOverride =
        r.course_rating != null && r.slope_rating != null && r.tee_par != null;
      return {
        tournament_id: tournamentId,
        round_number: r.round_number,
        round_date: r.round_date,
        start_time: r.start_time,
        first_tee_time: r.first_tee_time ?? r.start_time,
        tee_selection: r.tee_selection,
        start_style: r.start_style,
        tee_interval_minutes: r.tee_interval_minutes,
        starting_hole: r.starting_hole,
        holes: r.holes,
        course_rating: hasOverride ? r.course_rating! : auto.course_rating,
        slope_rating: hasOverride ? r.slope_rating! : auto.slope_rating,
        tee_par: hasOverride ? r.tee_par! : auto.tee_par,
        status: "scheduled",
        notes: "",
      };
    })
  );

  if (roundsError) {
    console.error("updateTournament rounds:", roundsError);
    throw new Error("Could not update tournament rounds.");
  }
}

export type TournamentRoundConfigInput = {
  round_date: string;
  start_time: string;
  tee_selection: TeeSelection;
  holes: 9 | 18;
  course_side: CourseSide;
  start_style?: TournamentRound["start_style"];
  /** Authorized override — when all three set, keep instead of clubhouse auto. */
  course_rating?: number | null;
  slope_rating?: number | null;
  tee_par?: number | null;
};

/**
 * Update a single round's schedule/tee/side. Auto-fills CR/Slope/par from
 * Settings → Course unless a complete authorized override is provided.
 * Does not rewrite tournament_holes snapshots once the tournament has started.
 */
export async function updateTournamentRoundConfig(
  session: ManagerSession,
  tournamentId: string,
  roundId: string,
  input: TournamentRoundConfigInput
): Promise<void> {
  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) throw new Error("Tournament not found.");
  if (tournament.finalized_at) {
    throw new Error("Finalized tournaments cannot change round course settings.");
  }

  const round = tournament.rounds?.find((r) => r.id === roundId);
  if (!round) throw new Error("Tournament round not found.");

  await requireManagerClubhouseId(session);
  const sideConfig = applyCourseSide(input.course_side);
  const layout = await getPrimaryCourseLayout(session).catch(() => null);
  const auto = resolveRatingsFromLayout(
    layout,
    input.tee_selection,
    input.course_side
  );

  const hasOverride =
    input.course_rating != null &&
    input.slope_rating != null &&
    input.tee_par != null;

  const course_rating = hasOverride
    ? input.course_rating!
    : auto.course_rating;
  const slope_rating = hasOverride ? input.slope_rating! : auto.slope_rating;
  const tee_par = hasOverride ? input.tee_par! : auto.tee_par;

  if (
    slope_rating != null &&
    (slope_rating < 55 || slope_rating > 155)
  ) {
    throw new Error("Slope rating must be between 55 and 155.");
  }

  // Preserve tournament_holes and historical rating snapshots. Per-round tee /
  // side / ratings live on tournament_rounds only — clubhouse edits later must
  // not rewrite active or completed tournament hole cards.

  const supabase = requireSupabase();
  const { error } = await supabase
    .from("tournament_rounds")
    .update({
      round_date: input.round_date,
      start_time: input.start_time,
      first_tee_time: input.start_time,
      tee_selection: input.tee_selection,
      holes: sideConfig.holes,
      starting_hole: sideConfig.starting_hole,
      start_style: input.start_style ?? round.start_style,
      course_rating,
      slope_rating,
      tee_par,
      updated_at: new Date().toISOString(),
    })
    .eq("id", roundId)
    .eq("tournament_id", tournamentId);

  if (error) {
    console.error("updateTournamentRoundConfig:", error);
    throw new Error("Could not update tournament round.");
  }
}

/** Duplicate settings only — no registrations, scores, or results. */
export async function duplicateTournamentForManager(
  session: ManagerSession,
  tournamentId: string
): Promise<Tournament> {
  const source = await getTournamentForManager(session, tournamentId);
  if (!source) throw new Error("Tournament not found.");

  const input: TournamentInput = {
    name: `${source.name} (Copy)`,
    description: source.description,
    status: "draft",
    start_date: source.start_date,
    end_date: source.end_date,
    rounds_count: source.rounds_count,
    max_golfers: source.max_golfers,
    holes: source.holes,
    course_side: source.course_side,
    tee_selection: source.tee_selection,
    competition_type: source.competition_type,
    team_size: source.team_size,
    tournament_format: source.tournament_format,
    scoring_basis: source.scoring_basis,
    handicap_allowance_pct: source.handicap_allowance_pct,
    start_style: source.start_style,
    first_tee_time: source.first_tee_time,
    tee_interval_minutes: source.tee_interval_minutes,
    default_group_size: source.default_group_size,
    starting_hole: source.starting_hole,
    pairing_mode: source.pairing_mode,
    skins_enabled: source.skins_enabled,
    closest_to_pin_enabled: source.closest_to_pin_enabled,
    longest_drive_enabled: source.longest_drive_enabled,
    flights_enabled: source.flights_enabled,
    payouts_enabled: source.payouts_enabled,
    rounds: (source.rounds ?? []).map((r) => ({
      round_number: r.round_number,
      round_date: r.round_date,
      start_time: r.start_time,
      first_tee_time: r.first_tee_time,
      tee_selection: r.tee_selection,
      start_style: r.start_style,
      tee_interval_minutes: r.tee_interval_minutes,
      starting_hole: r.starting_hole,
      holes: r.holes,
    })),
  };

  return createTournamentForManager(session, input);
}

export async function archiveTournamentForManager(
  session: ManagerSession,
  tournamentId: string
): Promise<void> {
  const existing = await getTournamentForManager(session, tournamentId);
  if (!existing) throw new Error("Tournament not found.");
  const clubhouse = await requireManagerClubhouseId(session);
  const supabase = requireSupabase();
  const now = new Date().toISOString();

  const { error } = await supabase
    .from("tournaments")
    .update({
      status: "archived",
      archived_at: now,
      updated_at: now,
    })
    .eq("id", tournamentId)
    .eq("clubhouse_id", clubhouse.id);

  if (error) {
    console.error("archiveTournament:", error);
    throw new Error("Could not archive the tournament.");
  }
}

/** Join codes are permanent — regeneration is intentionally disabled. */
export async function regenerateTournamentJoinCode(
  _session: ManagerSession,
  _tournamentId: string
): Promise<string> {
  throw new Error(
    "Tournament join codes are permanent and cannot be changed or regenerated."
  );
}
