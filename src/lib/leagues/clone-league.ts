/**
 * Full Clone League workflow — atomic create with cascade delete on failure.
 * Never copies scores, handicap locks, points, standings, payouts, guests, or finalizations.
 */
import { randomUUID } from "crypto";
import type { ManagerSession } from "@/lib/session";
import {
  createLeagueForManager,
  getLeagueForManager,
} from "@/lib/leagues/store";
import { listLeagueDivisions } from "@/lib/leagues/divisions";
import { getLeaguePointsSettings } from "@/lib/leagues/points-settings";
import type { CourseSide, League, LeagueInput, Weekday } from "@/lib/leagues/types";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import {
  countScheduledOccurrences,
  generateWeeklySchedule,
  MAX_SCHEDULED_WEEKS,
} from "@/lib/leagues/schedule";
import {
  alternateSideForWeek,
  applyCourseSide,
} from "@/lib/leagues/course-sides";

function requireSupabase() {
  if (!isSupabaseConfigured()) throw new Error("Database is not configured.");
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");
  return supabase;
}

export type CloneCopyOptions = {
  golfer_enrollment: boolean;
  partnerships: boolean;
  league_teams: boolean;
  divisions: boolean;
  division_assignments: boolean;
  division_settings: boolean;
  course_tee_settings: boolean;
  alternating_course_sides: boolean;
  points_configuration: boolean;
  payout_configuration: boolean;
  existing_schedule: boolean;
  /** Recurring partnership tee time position locks. */
  tee_time_locks: boolean;
};

export type CloneScheduleMode = "copy" | "generate" | "empty";

export type CloneLeagueInput = {
  name: string;
  season_year: number;
  start_date: string;
  /** Required end date — scheduled weeks are derived from the date range. */
  end_date: string;
  /** Derived / display only; server recalculates from start/end/day. */
  scheduled_weeks?: number;
  recurring_day: Weekday;
  default_start_time: string;
  tee_interval_minutes: number;
  copy: CloneCopyOptions;
  schedule_mode: CloneScheduleMode;
  /** Required confirmation of the new season prize pot (whole dollars). */
  prize_pot_dollars: number;
  team_allocation_dollars?: number;
  individual_allocation_dollars?: number;
  weekly_budget_dollars?: number;
};

export type CloneLeaguePreview = {
  source: { id: string; name: string; season_year: number };
  target: {
    name: string;
    season_year: number;
    start_date: string;
    scheduled_weeks: number;
    recurring_day: Weekday;
  };
  copy: CloneCopyOptions;
  schedule_mode: CloneScheduleMode;
  prize_pot_dollars: number;
  warnings: string[];
  counts: {
    golfers: number;
    partnerships: number;
    divisions: number;
    schedule_weeks: number;
  };
};

export const DEFAULT_CLONE_COPY: CloneCopyOptions = {
  golfer_enrollment: true,
  partnerships: true,
  league_teams: true,
  divisions: true,
  division_assignments: true,
  division_settings: true,
  course_tee_settings: true,
  alternating_course_sides: true,
  points_configuration: true,
  payout_configuration: true,
  existing_schedule: true,
  tee_time_locks: false,
};

export async function previewCloneLeague(
  session: ManagerSession,
  sourceLeagueId: string,
  input: CloneLeagueInput
): Promise<CloneLeaguePreview> {
  const source = await getLeagueForManager(session, sourceLeagueId);
  if (!source) throw new Error("Source league not found.");
  const supabase = requireSupabase();
  const warnings: string[] = [];

  const { count: golferCount } = await supabase
    .from("league_memberships")
    .select("id", { count: "exact", head: true })
    .eq("league_id", sourceLeagueId)
    .eq("status", "active");
  const { count: partnershipCount } = await supabase
    .from("league_partnership_selections")
    .select("partnership_id", { count: "exact", head: true })
    .eq("league_id", sourceLeagueId);
  const divisions = await listLeagueDivisions(session, sourceLeagueId, {
    includeArchived: false,
  });

  if (input.prize_pot_dollars < 0 || !Number.isFinite(input.prize_pot_dollars)) {
    throw new Error("Confirm a non-negative season prize pot.");
  }
  if (!input.name.trim()) throw new Error("New league name is required.");
  if (!input.end_date || !/^\d{4}-\d{2}-\d{2}$/.test(input.end_date)) {
    throw new Error("End date is required.");
  }
  if (input.end_date < input.start_date) {
    throw new Error("End date must be on or after the start date.");
  }
  const scheduledWeeks = countScheduledOccurrences({
    startDate: input.start_date,
    endDate: input.end_date,
    recurringDay: input.recurring_day,
    maxWeeks: MAX_SCHEDULED_WEEKS,
  });
  if (scheduledWeeks < 1) {
    throw new Error(
      "No scheduled nights fall on the selected day between these dates."
    );
  }

  if (input.copy.golfer_enrollment && (golferCount ?? 0) === 0) {
    warnings.push("No active golfers to enroll.");
  }
  if (input.copy.divisions && divisions.length === 0) {
    warnings.push("Source has no active divisions to copy.");
  }
  if (input.schedule_mode === "copy" && !input.copy.existing_schedule) {
    warnings.push("Schedule mode is Copy but existing schedule copy is off.");
  }

  return {
    source: {
      id: source.id,
      name: source.name,
      season_year: source.season_year,
    },
    target: {
      name: input.name.trim(),
      season_year: input.season_year,
      start_date: input.start_date,
      scheduled_weeks: scheduledWeeks,
      recurring_day: input.recurring_day,
    },
    copy: input.copy,
    schedule_mode: input.schedule_mode,
    prize_pot_dollars: Math.floor(input.prize_pot_dollars),
    warnings,
    counts: {
      golfers: golferCount ?? 0,
      partnerships: partnershipCount ?? 0,
      divisions: divisions.length,
      schedule_weeks: scheduledWeeks,
    },
  };
}

async function deleteLeagueCascade(leagueId: string) {
  const supabase = requireSupabase();
  await supabase.from("leagues").delete().eq("id", leagueId);
}

export async function cloneLeagueForManager(
  session: ManagerSession,
  sourceLeagueId: string,
  input: CloneLeagueInput
): Promise<League> {
  const preview = await previewCloneLeague(session, sourceLeagueId, input);
  const source = await getLeagueForManager(session, sourceLeagueId);
  if (!source) throw new Error("Source league not found.");
  const supabase = requireSupabase();

  const copy = input.copy;
  const scheduledWeeks = countScheduledOccurrences({
    startDate: input.start_date,
    endDate: input.end_date,
    recurringDay: input.recurring_day,
    maxWeeks: MAX_SCHEDULED_WEEKS,
  });
  const leagueInput: LeagueInput = {
    name: input.name.trim(),
    description: source.description,
    season_year: input.season_year,
    status: "draft",
    start_date: input.start_date,
    end_date: input.end_date,
    scheduled_weeks: scheduledWeeks,
    recurring_day: input.recurring_day,
    default_start_time: input.default_start_time,
    holes: source.holes as 9 | 18,
    course_side: copy.course_tee_settings
      ? source.course_side
      : source.course_side,
    course_side_mode:
      copy.alternating_course_sides
        ? source.course_side_mode
        : "static",
    alternate_start_side: copy.alternating_course_sides
      ? source.alternate_start_side
      : null,
    tee_selection: copy.course_tee_settings
      ? source.tee_selection
      : source.tee_selection,
    competition_type: source.competition_type,
    scoring_format: source.scoring_format,
    scoring_basis: source.scoring_basis,
    handicap_allowance_pct: source.handicap_allowance_pct,
    skins_enabled: source.skins_enabled,
    start_style: source.start_style,
    pairing_mode: source.pairing_mode,
    default_group_size: source.default_group_size,
    tee_interval_minutes: input.tee_interval_minutes,
    players_per_team: source.players_per_team,
    groups_count_override: source.groups_count_override,
    starting_hole: source.starting_hole,
  };

  // Build schedule overrides when copying or generating dates
  if (input.schedule_mode !== "empty") {
    const base = generateWeeklySchedule({
      startDate: input.start_date,
      recurringDay: input.recurring_day,
      startTime: input.default_start_time,
      holes: leagueInput.holes,
      weekCount: scheduledWeeks,
      endDate: input.end_date,
    });
    leagueInput.schedule_overrides = base.map((e) => {
      let side: CourseSide = leagueInput.course_side;
      if (leagueInput.course_side_mode === "alternate") {
        side = alternateSideForWeek(
          e.week_number,
          leagueInput.alternate_start_side === "back_nine"
            ? "back_nine"
            : "front_nine"
        );
      }
      const applied = applyCourseSide(side);
      return {
        week_number: e.week_number,
        event_date: e.event_date,
        start_time: e.start_time,
        holes: applied.holes,
        course_side: side,
        notes: "",
      };
    });
  }

  const created = await createLeagueForManager(session, leagueInput);
  const newId = created.id;

  try {
    // Divisions
    const divisionIdMap = new Map<string, string>();
    if (copy.divisions) {
      const sourceDivs = await listLeagueDivisions(session, sourceLeagueId, {
        includeArchived: false,
      });
      for (const d of sourceDivs) {
        const newDivId = randomUUID();
        const { error } = await supabase.from("league_divisions").insert({
          id: newDivId,
          league_id: newId,
          name: d.name,
          sort_order: d.sort_order,
          default_start_time: copy.division_settings
            ? d.default_start_time
            : input.default_start_time,
          tee_interval_minutes: copy.division_settings
            ? d.tee_interval_minutes
            : input.tee_interval_minutes,
          starting_hole: copy.division_settings
            ? d.starting_hole
            : source.starting_hole,
        });
        if (error) throw new Error(`Could not clone division ${d.name}.`);
        divisionIdMap.set(d.id, newDivId);
      }
      if (divisionIdMap.size > 0) {
        await supabase
          .from("leagues")
          .update({ divisions_enabled: true })
          .eq("id", newId);
      }
    }

    // Golfer enrollment
    if (copy.golfer_enrollment) {
      const { data: memberships } = await supabase
        .from("league_memberships")
        .select("golfer_id, player_id, division_id, eligibility_status")
        .eq("league_id", sourceLeagueId)
        .eq("status", "active");
      for (const m of memberships ?? []) {
        if (!m.golfer_id && !m.player_id) continue;
        const divId =
          copy.division_assignments && m.division_id
            ? divisionIdMap.get(String(m.division_id)) ?? null
            : null;
        const { error } = await supabase.from("league_memberships").insert({
          league_id: newId,
          golfer_id: m.golfer_id,
          player_id: m.player_id,
          division_id: divId,
          eligibility_status: m.eligibility_status ?? "eligible",
          status: "active",
        });
        if (error && error.code !== "23505") {
          throw new Error("Could not clone golfer enrollment.");
        }
      }
    }

    // Partnerships / teams
    if (copy.partnerships || copy.league_teams) {
      const { data: selections } = await supabase
        .from("league_partnership_selections")
        .select("partnership_id, division_id")
        .eq("league_id", sourceLeagueId);
      for (const s of selections ?? []) {
        const divId =
          copy.division_assignments && s.division_id
            ? divisionIdMap.get(String(s.division_id)) ?? null
            : null;
        await supabase.from("league_partnership_selections").upsert(
          {
            league_id: newId,
            partnership_id: s.partnership_id,
            division_id: divId,
            created_by_manager_id: session.id,
          },
          { onConflict: "league_id,partnership_id" }
        );
      }

      if (copy.league_teams) {
        const { data: teams } = await supabase
          .from("league_teams")
          .select("*")
          .eq("league_id", sourceLeagueId)
          .is("archived_at", null);
        for (const t of teams ?? []) {
          const divId =
            copy.division_assignments && t.division_id
              ? divisionIdMap.get(String(t.division_id)) ?? null
              : null;
          await supabase.from("league_teams").insert({
            id: randomUUID(),
            league_id: newId,
            division_id: divId,
            partnership_id: t.partnership_id,
            team_number: t.team_number,
            display_name: t.display_name,
          });
          await supabase.from("league_partnership_team_numbers").upsert(
            {
              league_id: newId,
              partnership_id: t.partnership_id,
              team_number: t.team_number,
            },
            { onConflict: "league_id,partnership_id" }
          );
        }
      }
    }

    // Points configuration (never freeze / results)
    if (copy.points_configuration) {
      const settings = await getLeaguePointsSettings(
        session,
        sourceLeagueId,
        null
      );
      await supabase.from("league_points_settings").insert({
        league_id: newId,
        division_id: null,
        format: settings.format,
        extra_hole_points_rule: settings.extra_hole_points_rule,
        overall_match_point_enabled: settings.overall_match_point_enabled,
        include_unenrolled_registered_subs:
          settings.include_unenrolled_registered_subs,
        include_guest_subs: settings.include_guest_subs,
        notes: settings.notes,
      });
    }

    // Prize pot (new balances only)
    if (copy.payout_configuration || input.prize_pot_dollars >= 0) {
      const totalCents = Math.floor(input.prize_pot_dollars) * 100;
      const teamCents = Math.floor(input.team_allocation_dollars ?? 0) * 100;
      const indivCents =
        Math.floor(input.individual_allocation_dollars ?? 0) * 100;
      const weeklyCents = Math.floor(input.weekly_budget_dollars ?? 0) * 100;
      if (teamCents + indivCents > totalCents) {
        throw new Error(
          "Team + individual prize allocations cannot exceed the season pot."
        );
      }
      const { error: potErr } = await supabase.from("league_prize_pots").insert({
        league_id: newId,
        season_year: input.season_year,
        total_pot_cents: totalCents,
        team_allocation_cents: teamCents,
        individual_allocation_cents: indivCents,
        weekly_budget_cents: weeklyCents,
        awarded_cents: 0,
        confirmed_at: new Date().toISOString(),
        confirmed_by_manager_id: session.id,
        notes: "Confirmed during Clone League",
      });
      if (potErr) throw new Error("Could not create the new season prize pot.");
    }

    // Schedule matchups copy (relative dates already applied via event creation)
    if (
      input.schedule_mode === "copy" &&
      copy.existing_schedule &&
      created.events?.length
    ) {
      const sourceEvents = [...(source.events ?? [])].sort(
        (a, b) => a.week_number - b.week_number
      );
      const newEvents = [...(created.events ?? [])].sort(
        (a, b) => a.week_number - b.week_number
      );
      const weekMap = new Map<number, string>();
      for (const ne of newEvents) weekMap.set(ne.week_number, ne.id);

      const { data: sourceTeams } = await supabase
        .from("league_teams")
        .select("id, partnership_id, division_id")
        .eq("league_id", sourceLeagueId)
        .is("archived_at", null);
      const { data: newTeams } = await supabase
        .from("league_teams")
        .select("id, partnership_id, division_id")
        .eq("league_id", newId)
        .is("archived_at", null);
      const teamMap = new Map<string, string>();
      for (const st of sourceTeams ?? []) {
        const match = (newTeams ?? []).find(
          (nt) =>
            String(nt.partnership_id) === String(st.partnership_id) &&
            (st.division_id
              ? String(nt.division_id) ===
                (divisionIdMap.get(String(st.division_id)) ?? "")
              : !nt.division_id)
        );
        if (match) teamMap.set(String(st.id), String(match.id));
      }

      for (const se of sourceEvents) {
        const newEventId = weekMap.get(se.week_number);
        if (!newEventId) continue;
        const { data: matchups } = await supabase
          .from("league_event_matchups")
          .select("*")
          .eq("league_event_id", se.id)
          .order("slot_index");
        for (const m of matchups ?? []) {
          const newMatchupId = randomUUID();
          const newDiv =
            m.division_id && copy.divisions
              ? divisionIdMap.get(String(m.division_id)) ?? null
              : null;
          await supabase.from("league_event_matchups").insert({
            id: newMatchupId,
            league_id: newId,
            league_event_id: newEventId,
            session_index: m.session_index,
            slot_index: m.slot_index,
            tee_time: m.tee_time,
            partnership_a_id: m.partnership_a_id,
            partnership_b_id: m.partnership_b_id,
            is_bye: m.is_bye,
            label: m.label,
            division_id: newDiv,
            team_a_id: m.team_a_id
              ? teamMap.get(String(m.team_a_id)) ?? null
              : null,
            team_b_id: m.team_b_id
              ? teamMap.get(String(m.team_b_id)) ?? null
              : null,
          });

          const { data: parts } = await supabase
            .from("league_event_matchup_participants")
            .select("*")
            .eq("matchup_id", m.id)
            .eq("is_substitute", false);
          for (const p of parts ?? []) {
            // Skip guests and temporary substitutes — never copy
            if (p.guest_golfer_id || p.is_substitute) continue;
            await supabase.from("league_event_matchup_participants").insert({
              id: randomUUID(),
              matchup_id: newMatchupId,
              league_event_id: newEventId,
              side: p.side,
              partnership_id: p.partnership_id,
              original_golfer_id: p.original_golfer_id,
              actual_golfer_id: p.actual_golfer_id ?? p.original_golfer_id,
              guest_golfer_id: null,
              is_substitute: false,
              replaced_golfer_id: null,
              handicap_snapshot: null,
              display_first_name: p.display_first_name,
              display_last_name: p.display_last_name,
            });
          }
        }
      }
    }

    if (copy.tee_time_locks && (copy.league_teams || copy.partnerships)) {
      const { data: sourceTeams } = await supabase
        .from("league_teams")
        .select("id, partnership_id, division_id")
        .eq("league_id", sourceLeagueId)
        .is("archived_at", null);
      const { data: newTeams } = await supabase
        .from("league_teams")
        .select("id, partnership_id, division_id")
        .eq("league_id", newId)
        .is("archived_at", null);
      const teamMap = new Map<string, string>();
      for (const st of sourceTeams ?? []) {
        const match = (newTeams ?? []).find(
          (nt) =>
            String(nt.partnership_id) === String(st.partnership_id) &&
            (st.division_id
              ? String(nt.division_id) ===
                (divisionIdMap.get(String(st.division_id)) ?? "")
              : !nt.division_id)
        );
        if (match) teamMap.set(String(st.id), String(match.id));
      }

      const { data: sourceLocks } = await supabase
        .from("league_tee_time_locks")
        .select("*")
        .eq("league_id", sourceLeagueId)
        .eq("active", true);
      for (const lock of sourceLocks ?? []) {
        const newTeamId = teamMap.get(String(lock.league_team_id));
        if (!newTeamId) continue;
        const newDiv =
          lock.division_id && copy.divisions
            ? divisionIdMap.get(String(lock.division_id)) ?? null
            : null;
        await supabase.from("league_tee_time_locks").insert({
          id: randomUUID(),
          league_id: newId,
          division_id: newDiv,
          league_team_id: newTeamId,
          partnership_id: lock.partnership_id,
          position_code: lock.position_code,
          position_index: lock.position_index,
          apply_scope: lock.apply_scope,
          week_number: lock.week_number,
          active: true,
          created_by_manager_id: session.id,
        });
      }
    }

    const fresh = await getLeagueForManager(session, newId);
    if (!fresh) throw new Error("Cloned league missing after create.");
    // Sanity: source unchanged
    const sourceCheck = await getLeagueForManager(session, sourceLeagueId);
    if (!sourceCheck || sourceCheck.name !== preview.source.name) {
      throw new Error("Source league integrity check failed.");
    }
    return fresh;
  } catch (err) {
    await deleteLeagueCascade(newId);
    throw err instanceof Error ? err : new Error("Clone failed and was rolled back.");
  }
}
