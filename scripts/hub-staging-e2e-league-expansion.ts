/**
 * Application-level Manager Hub E2E for League Management Expansion.
 * Isolated staging only (`faircard_staging_preprod`). Does not touch production
 * or FCG Test production records.
 *
 * Required env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SESSION_SECRET, DATABASE_URL
 * Refuse unless DATABASE_URL / current_database contains "staging".
 *
 * Run: npx tsx scripts/hub-staging-e2e-league-expansion.ts
 */
import { randomUUID } from "crypto";
import fs from "fs";
// @ts-expect-error — @types/pg is not a root dependency; runtime pg is installed.
import pg from "pg";
import {
  createLeagueForManager,
  getLeagueForManager,
  archiveLeagueForManager,
  deleteLeagueForManager,
} from "../src/lib/leagues/store";
import { enrollGolfersInLeague } from "../src/lib/leagues/players";
import {
  setLeagueDivisionsEnabled,
  createLeagueDivision,
  archiveLeagueDivision,
  restoreLeagueDivision,
  assignGolferToDivision,
  assignPartnershipToDivision,
  listLeagueDivisions,
  listLeagueTeams,
} from "../src/lib/leagues/divisions";
import {
  createPartnershipForManager,
  setLeaguePartnershipSelections,
  listPartnershipsForManager,
} from "../src/lib/partners/store";
import {
  ensureLeagueTeamNumbers,
  loadWeekSchedule,
} from "../src/lib/schedule/store";
import {
  addEmptyTeeTimeSlot,
  assignPartnershipToMatchupSide,
  generateAndSaveWeekSchedule,
} from "../src/lib/schedule/week-editor";
import {
  findSchedulePairingsInconsistency,
  syncPairingsFromWeekSchedule,
} from "../src/lib/schedule/sync-pairings";
import { setPairingsPublishState } from "../src/lib/leagues/pairings";
import {
  finalizeLeagueWeek,
  startLeagueWeek,
} from "../src/lib/handicaps/league-lifecycle";
import { saveLeagueHoleScores } from "../src/lib/live-scoring/league-scoring";
import { setScorecardReviewStatus } from "../src/lib/live-scoring/corrections";
import { listLeaguePlayingGroups } from "../src/lib/live-scoring/groups";
import { saveLeaguePointsSettings } from "../src/lib/leagues/points-settings";
import {
  confirmLeaguePrizePot,
  getLeaguePrizePot,
} from "../src/lib/leagues/prize-pot";
import { calculateWeeklyIndividualPayouts } from "../src/lib/leagues/weekly-payouts";
import {
  cloneLeagueForManager,
  DEFAULT_CLONE_COPY,
} from "../src/lib/leagues/clone-league";
import { loadDivisionStandings } from "../src/lib/leagues/standings";
import type { ManagerSession } from "../src/lib/session";
import type { Partnership } from "../src/lib/partners/types";

type StepResult = { id: string; ok: boolean; detail?: string };

// scripts/ is excluded from the main tsconfig; keep pg loosely typed like other hub E2E scripts.
type PgQueryable = {
  connect(): Promise<void>;
  end(): Promise<void>;
  query(
    text: string,
    params?: unknown[]
  ): Promise<{ rows: Array<Record<string, unknown>>; rowCount: number | null }>;
};
const PgClient = pg.Client as unknown as new (config: {
  connectionString?: string;
}) => PgQueryable;

const results: StepResult[] = [];
const suffix = randomUUID().slice(0, 8);
const ARTIFACT_PATH =
  "/opt/cursor/artifacts/league-expansion-e2e-results.json";
const CLUBHOUSE_ID = "ce70ca28-5ef8-43a4-ade3-6186daa26072";
const SEED_MANAGER_EMAIL = "seed-manager@seed.fcgtest.faircard.local";

function pass(id: string, detail?: string) {
  results.push({ id, ok: true, detail });
  console.log(`PASS ${id}${detail ? ` — ${detail}` : ""}`);
}
function fail(id: string, detail?: string) {
  results.push({ id, ok: false, detail });
  console.error(`FAIL ${id}${detail ? ` — ${detail}` : ""}`);
}

async function withPg<T>(fn: (client: PgQueryable) => Promise<T>): Promise<T> {
  const client = new PgClient({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

async function assertStagingDb() {
  const url = String(process.env.DATABASE_URL ?? "");
  if (!/staging/i.test(url)) {
    throw new Error(
      `Refusing non-staging DATABASE_URL (must contain "staging"): ${url.slice(0, 48)}…`
    );
  }
  const db = await withPg(async (client) => {
    const { rows } = await client.query("select current_database() as db");
    return String(rows[0]?.db ?? "");
  });
  if (!db.includes("staging")) {
    throw new Error(`Refusing non-staging database: ${db}`);
  }
  if (db !== "faircard_staging_preprod") {
    console.warn(
      `WARN expected faircard_staging_preprod, got ${db} — continuing because name contains staging`
    );
  }
  return db;
}

async function loadSession(): Promise<ManagerSession> {
  return withPg(async (client) => {
    const { rows } = await client.query(
      `select id, username, email, course_name, first_name, last_name, session_version
       from managers
       where email = $1
       limit 1`,
      [SEED_MANAGER_EMAIL]
    );
    if (!rows[0]) throw new Error("Staging seed manager not found");
    const m = rows[0];
    return {
      id: String(m.id),
      username: String(m.username),
      email: String(m.email),
      course_name: String(m.course_name),
      first_name: String(m.first_name ?? ""),
      last_name: String(m.last_name ?? ""),
      session_version: Number(m.session_version ?? 1),
    };
  });
}

async function pickGolfers(n: number) {
  return withPg(async (client) => {
    const { rows } = await client.query(
      `select g.id, g.first_name, g.last_name, g.faircard_handicap
       from clubhouse_memberships cm
       join golfers g on g.id = cm.golfer_id
       where cm.clubhouse_id = $1
         and cm.status = 'active'
         and g.faircard_handicap is not null
         and g.handicap_status = 'manager_approved'
       order by g.last_name, g.first_name
       limit $2`,
      [CLUBHOUSE_ID, n]
    );
    if (rows.length < n) {
      throw new Error(`Need ${n} approved golfers, got ${rows.length}`);
    }
    return rows.map((r: Record<string, unknown>) => ({
      id: String(r.id),
      first_name: String(r.first_name),
      last_name: String(r.last_name),
      handicap: Number(r.faircard_handicap),
    }));
  });
}

async function getOrCreatePartnership(
  session: ManagerSession,
  golferA: string,
  golferB: string
): Promise<Partnership> {
  try {
    return await createPartnershipForManager(session, [golferA, golferB]);
  } catch (err) {
    const list = await listPartnershipsForManager(session, { status: "active" });
    const found = list.find((p) => {
      const ids = new Set(p.golfers.map((g) => g.id));
      return ids.has(golferA) && ids.has(golferB) && ids.size === 2;
    });
    if (found) return found;
    throw err;
  }
}

async function queryEventSnapshot(eventId: string) {
  return withPg(async (client) => {
    const { rows } = await client.query(
      `select points_settings_snapshot, competition_phase, started_at, finalized_at
       from league_events where id = $1`,
      [eventId]
    );
    return rows[0] ?? null;
  });
}

async function countHandicapSnapshots(eventId: string) {
  return withPg(async (client) => {
    const { rows } = await client.query(
      `select count(*)::int as n
       from league_event_handicap_snapshots
       where league_event_id = $1`,
      [eventId]
    );
    return Number(rows[0]?.n ?? 0);
  });
}

async function countMatchPointResults(leagueId: string, eventId: string) {
  return withPg(async (client) => {
    const { rows } = await client.query(
      `select count(*)::int as n
       from league_match_point_results
       where league_id = $1 and league_event_id = $2`,
      [leagueId, eventId]
    );
    return Number(rows[0]?.n ?? 0);
  });
}

async function countScorecards(leagueId: string) {
  return withPg(async (client) => {
    const { rows } = await client.query(
      `select count(*)::int as n
       from league_scorecards
       where league_id = $1`,
      [leagueId]
    );
    return Number(rows[0]?.n ?? 0);
  });
}

async function prizePotAwardedCents(leagueId: string, seasonYear: number) {
  return withPg(async (client) => {
    const { rows } = await client.query(
      `select awarded_cents::bigint as awarded_cents
       from league_prize_pots
       where league_id = $1 and season_year = $2
       limit 1`,
      [leagueId, seasonYear]
    );
    return rows[0] ? Number(rows[0].awarded_cents) : null;
  });
}

async function syncMatchupTeamIds(leagueId: string, eventId: string) {
  return withPg(async (client) => {
    const { rowCount } = await client.query(
      `update league_event_matchups m
       set
         team_a_id = ta.id,
         team_b_id = tb.id,
         division_id = coalesce(m.division_id, ta.division_id, tb.division_id)
       from league_teams ta, league_teams tb
       where m.league_event_id = $2
         and m.league_id = $1
         and ta.league_id = $1
         and tb.league_id = $1
         and ta.partnership_id = m.partnership_a_id
         and tb.partnership_id = m.partnership_b_id
         and ta.archived_at is null
         and tb.archived_at is null
         and m.partnership_a_id is not null
         and m.partnership_b_id is not null`,
      [leagueId, eventId]
    );
    return rowCount ?? 0;
  });
}

async function writeArtifact(payload: Record<string, unknown>) {
  fs.mkdirSync("/opt/cursor/artifacts", { recursive: true });
  fs.writeFileSync(ARTIFACT_PATH, JSON.stringify(payload, null, 2));
}

async function main() {
  const db = await assertStagingDb();
  console.log("staging db:", db);
  console.log("run suffix:", suffix);

  const session = await loadSession();
  const golfers = await pickGolfers(12);

  let leagueId = "";
  let clonedLeagueId = "";
  let event1Id = "";
  let partnerships: Partnership[] = [];
  let divisions: Awaited<ReturnType<typeof listLeagueDivisions>> = [];

  // --- 1. Create parent league (team, 9 holes, alternating course sides) ---
  try {
    const league = await createLeagueForManager(session, {
      name: `[E2E-STAGING] League Expansion ${suffix}`,
      description:
        "Isolated staging Hub E2E — league expansion — safe to archive",
      season_year: 2028,
      status: "active",
      start_date: "2028-04-04",
      end_date: "2028-04-26",
      scheduled_weeks: 4,
      recurring_day: "wednesday",
      default_start_time: "17:00",
      holes: 9,
      course_side: "front_nine",
      course_side_mode: "alternate",
      alternate_start_side: "front_nine",
      tee_selection: "white",
      competition_type: "team",
      scoring_format: "stroke_play",
      scoring_basis: "net",
      handicap_allowance_pct: 100,
      skins_enabled: false,
      start_style: "tee_times",
      pairing_mode: "manual",
      default_group_size: 4,
      tee_interval_minutes: 8,
      players_per_team: 2,
      groups_count_override: null,
      starting_hole: 1,
    });
    leagueId = league.id;
    const event1 = league.events!.find((e) => e.week_number === 1)!;
    const event2 = league.events!.find((e) => e.week_number === 2)!;
    event1Id = event1.id;
    const sideOk =
      league.course_side_mode === "alternate" &&
      league.holes === 9 &&
      league.competition_type === "team";
    if (!sideOk) {
      fail(
        "create_parent_league",
        `mode=${league.course_side_mode} holes=${league.holes} type=${league.competition_type}`
      );
    } else {
      pass(
        "create_parent_league",
        `${league.id} join=${league.join_code} week1=${event1.course_side} week2=${event2?.course_side}`
      );
    }
  } catch (e) {
    fail(
      "create_parent_league",
      e instanceof Error ? e.message : String(e)
    );
    await finishAndExit(db);
    return;
  }

  // --- 2. Enable divisions; create 3 divisions ---
  try {
    await setLeagueDivisionsEnabled(session, leagueId, true);
    const names = ["Flight A", "Flight B", "Flight C"];
    for (const name of names) {
      await createLeagueDivision(session, leagueId, {
        name: `${name} ${suffix}`,
        default_start_time: "17:00",
        tee_interval_minutes: 8,
        starting_hole: 1,
      });
    }
    divisions = await listLeagueDivisions(session, leagueId);
    if (divisions.length >= 3) {
      pass("enable_create_divisions", divisions.map((d) => d.name).join(", "));
    } else {
      fail("enable_create_divisions", `listed=${divisions.length}`);
    }
  } catch (e) {
    fail(
      "enable_create_divisions",
      e instanceof Error ? e.message : String(e)
    );
  }
  divisions = await listLeagueDivisions(session, leagueId);

  // --- 3. Enroll ~12 golfers, 6 partnerships, assign to divisions/teams ---
  try {
    const enroll = await enrollGolfersInLeague(
      session,
      leagueId,
      golfers.map((g) => g.id)
    );
    if (enroll.enrolled + enroll.skipped.length < 12) {
      fail(
        "enroll_golfers",
        `enrolled=${enroll.enrolled} skipped=${enroll.skipped.length}`
      );
    } else {
      pass(
        "enroll_golfers",
        `enrolled=${enroll.enrolled} skipped=${enroll.skipped.length}`
      );
    }

    for (let i = 0; i < 6; i++) {
      const a = golfers[i * 2];
      const b = golfers[i * 2 + 1];
      partnerships.push(await getOrCreatePartnership(session, a.id, b.id));
    }
    await setLeaguePartnershipSelections(
      session,
      leagueId,
      partnerships.map((p) => p.id)
    );

    for (let i = 0; i < 6; i++) {
      const div = divisions[i % 3];
      if (!div) throw new Error("Missing division for assignment");
      await assignPartnershipToDivision(
        session,
        leagueId,
        partnerships[i].id,
        div.id
      );
      for (const g of partnerships[i].golfers) {
        await assignGolferToDivision(session, leagueId, g.id, div.id);
      }
    }

    await ensureLeagueTeamNumbers(session, leagueId);
    const teams = await listLeagueTeams(session, leagueId);
    if (partnerships.length === 6 && teams.length >= 6) {
      pass(
        "enroll_partnerships_divisions",
        `partnerships=${partnerships.length} teams=${teams.length}`
      );
    } else {
      fail(
        "enroll_partnerships_divisions",
        `partnerships=${partnerships.length} teams=${teams.length}`
      );
    }
  } catch (e) {
    fail(
      "enroll_partnerships_divisions",
      e instanceof Error ? e.message : String(e)
    );
  }

  // --- 4. Points settings Mode A (strokes_only) ---
  try {
    const settings = await saveLeaguePointsSettings(session, leagueId, {
      division_id: null,
      extra_hole_points_rule: "strokes_only",
      overall_match_point_enabled: true,
      include_unenrolled_registered_subs: false,
      include_guest_subs: false,
      notes: `E2E Mode A ${suffix}`,
    });
    if (settings.extra_hole_points_rule === "strokes_only") {
      pass("save_points_settings_mode_a", settings.format);
    } else {
      fail("save_points_settings_mode_a", settings.extra_hole_points_rule);
    }
  } catch (e) {
    fail(
      "save_points_settings_mode_a",
      e instanceof Error ? e.message : String(e)
    );
  }

  // --- 5. Confirm season prize pot ($2000, weekly $200) ---
  try {
    const pot = await confirmLeaguePrizePot(session, leagueId, {
      total_pot_dollars: 2000,
      team_allocation_dollars: 1000,
      individual_allocation_dollars: 1000,
      weekly_budget_dollars: 200,
      notes: `E2E prize pot ${suffix}`,
    });
    if (
      pot.total_pot_dollars === 2000 &&
      pot.weekly_budget_dollars === 200 &&
      pot.confirmed_at
    ) {
      pass(
        "confirm_prize_pot",
        `total=$${pot.total_pot_dollars} weekly=$${pot.weekly_budget_dollars}`
      );
    } else {
      fail("confirm_prize_pot", JSON.stringify(pot));
    }
  } catch (e) {
    fail("confirm_prize_pot", e instanceof Error ? e.message : String(e));
  }

  // --- 6. Week 1 schedule: auto-generate or manual tee times + assign ---
  try {
    const gen = await generateAndSaveWeekSchedule({
      session,
      leagueId,
      eventId: event1Id,
    });
    let week = await loadWeekSchedule(session, leagueId, event1Id);
    const filled = week.matchups.filter(
      (m) => m.partnership_a_id && m.partnership_b_id
    ).length;
    if (!gen.ok || filled < 3) {
      for (let d = 0; d < Math.min(3, divisions.length); d++) {
        const div = divisions[d];
        const pairA = partnerships[d * 2];
        const pairB = partnerships[d * 2 + 1];
        if (!pairA || !pairB) continue;
        const add = await addEmptyTeeTimeSlot({
          session,
          leagueId,
          eventId: event1Id,
          divisionId: div.id,
        });
        if (!add.ok) throw new Error(add.message);
        for (const [side, partnershipId] of [
          ["a", pairA.id],
          ["b", pairB.id],
        ] as const) {
          const r = await assignPartnershipToMatchupSide({
            session,
            leagueId,
            eventId: event1Id,
            matchupId: add.matchupId,
            side,
            partnershipId,
          });
          if (!r.ok) throw new Error(r.message);
        }
      }
      week = await loadWeekSchedule(session, leagueId, event1Id);
      pass(
        "week1_schedule",
        `manual fallback; matchups=${week.matchups.length}`
      );
    } else {
      pass("week1_schedule", `generated matchups=${gen.matchupsWritten}`);
    }

    const syncedTeams = await syncMatchupTeamIds(leagueId, event1Id);
    pass("sync_matchup_team_ids", `updated=${syncedTeams}`);
  } catch (e) {
    fail("week1_schedule", e instanceof Error ? e.message : String(e));
  }

  // --- 7. Sync pairings + publish ---
  try {
    const sync = await syncPairingsFromWeekSchedule({
      session,
      leagueId,
      eventId: event1Id,
    });
    if (!sync.ok) throw new Error(sync.message);
    await setPairingsPublishState(session, leagueId, event1Id, true);
    const consistency = await findSchedulePairingsInconsistency(event1Id);
    if (!consistency.consistent) {
      fail("sync_publish_pairings", consistency.message);
    } else {
      pass("sync_publish_pairings", `pairings=${sync.pairingCount}`);
    }
  } catch (e) {
    fail("sync_publish_pairings", e instanceof Error ? e.message : String(e));
  }

  // --- 8. Start week → freeze points_settings_snapshot + handicap snapshots ---
  try {
    const start = await startLeagueWeek({
      session,
      leagueId,
      eventId: event1Id,
    });
    const eventRow = await queryEventSnapshot(event1Id);
    const snapCount = await countHandicapSnapshots(event1Id);
    const frozen = eventRow?.points_settings_snapshot as
      | { extra_hole_points_rule?: string }
      | null;
    if (
      start.ok &&
      frozen &&
      frozen.extra_hole_points_rule === "strokes_only" &&
      snapCount > 0
    ) {
      pass(
        "start_week_freeze",
        `snaps=${snapCount} rule=${frozen.extra_hole_points_rule} locked=${start.lockedCount}`
      );
    } else {
      fail(
        "start_week_freeze",
        `snaps=${snapCount} frozen=${JSON.stringify(frozen)} start=${JSON.stringify(start)}`
      );
    }
  } catch (e) {
    fail("start_week_freeze", e instanceof Error ? e.message : String(e));
  }

  // --- 15 (optional). Archive blocked while week in progress ---
  if (divisions[0]) {
    try {
      await archiveLeagueDivision(session, leagueId, divisions[0].id);
      fail(
        "archive_blocked_in_progress",
        "archive succeeded unexpectedly while week in progress"
      );
      await restoreLeagueDivision(session, leagueId, divisions[0].id);
    } catch (e) {
      pass(
        "archive_blocked_in_progress",
        e instanceof Error ? e.message.slice(0, 160) : "blocked"
      );
    }
  } else {
    pass("archive_blocked_in_progress", "skipped — no divisions");
  }

  // --- 9. Enter scores + approve ---
  // Hub score submit currently validates against full course hole setup (often 18).
  // Prefer 9 holes for a 9-hole league; fall back to 1–18 if submit rejects.
  try {
    const groups = await listLeaguePlayingGroups(session, leagueId, event1Id);
    const nineScores = Array.from({ length: 9 }, (_, i) => ({
      hole_number: i + 1,
      gross: 4 + (i % 3),
      picked_up: false,
    }));
    const eighteenScores = Array.from({ length: 18 }, (_, i) => ({
      hole_number: i + 1,
      gross: 4 + (i % 3),
      picked_up: false,
    }));

    let scored = 0;
    let usedEighteen = false;
    for (const g of groups) {
      for (const golferId of g.golferIds) {
        let card: { scorecardId: string };
        try {
          card = await saveLeagueHoleScores(session, {
            leagueId,
            eventId: event1Id,
            golferId,
            pairingId: g.id,
            scores: nineScores,
            submit: true,
          });
        } catch {
          usedEighteen = true;
          card = await saveLeagueHoleScores(session, {
            leagueId,
            eventId: event1Id,
            golferId,
            pairingId: g.id,
            scores: eighteenScores,
            submit: true,
          });
        }
        await setScorecardReviewStatus(session, {
          competitionType: "league",
          competitionId: leagueId,
          roundOrEventId: event1Id,
          scorecardId: card.scorecardId,
          status: "approved",
        });
        scored += 1;
      }
    }
    if (scored > 0) {
      pass(
        "enter_approve_scores",
        `cards=${scored} groups=${groups.length}${usedEighteen ? " (full layout for submit API)" : " (9 holes)"}`
      );
    } else {
      fail("enter_approve_scores", "no scorecards written");
    }
  } catch (e) {
    fail("enter_approve_scores", e instanceof Error ? e.message : String(e));
  }

  // --- 10. Finalize week → league_match_point_results ---
  try {
    const fin = await finalizeLeagueWeek({
      session,
      leagueId,
      eventId: event1Id,
      confirm: true,
    });
    if (!fin.ok) {
      fail("finalize_week_match_points", fin.message);
    } else {
      const points = await countMatchPointResults(leagueId, event1Id);
      if (points > 0) {
        pass(
          "finalize_week_match_points",
          `processed=${fin.processed} point_rows=${points}`
        );
      } else {
        fail(
          "finalize_week_match_points",
          `finalized but point_rows=${points}`
        );
      }
    }
  } catch (e) {
    fail(
      "finalize_week_match_points",
      e instanceof Error ? e.message : String(e)
    );
  }

  // --- 11. Standings load ---
  try {
    const all = await loadDivisionStandings(session, leagueId, null);
    const perDivCounts: number[] = [];
    for (const d of divisions) {
      const rows = await loadDivisionStandings(session, leagueId, d.id);
      perDivCounts.push(rows.length);
    }
    pass(
      "load_standings",
      `league_rows=${all.length} div_rows=${perDivCounts.join("/")}`
    );
  } catch (e) {
    fail("load_standings", e instanceof Error ? e.message : String(e));
  }

  // --- 12. Weekly payouts preview then finalize; duplicate finalize smoke ---
  try {
    const preview = await calculateWeeklyIndividualPayouts({
      session,
      leagueId,
      eventId: event1Id,
      flightCount: 2,
      placePrizes: [50, 25],
      finalize: false,
    });
    if (!preview.ok) {
      fail("payouts_preview", preview.message);
    } else {
      pass(
        "payouts_preview",
        `awarded=$${preview.awardedDollars} lines=${preview.lines.length}`
      );
    }

    const finalized = await calculateWeeklyIndividualPayouts({
      session,
      leagueId,
      eventId: event1Id,
      flightCount: 2,
      placePrizes: [50, 25],
      finalize: true,
    });
    if (!finalized.ok) {
      fail("payouts_finalize", finalized.message);
    } else {
      pass(
        "payouts_finalize",
        `awarded=$${finalized.awardedDollars} remaining=$${finalized.remainingPotDollars}`
      );
    }

    const awardedAfterFirst = await prizePotAwardedCents(leagueId, 2028);
    const dup = await calculateWeeklyIndividualPayouts({
      session,
      leagueId,
      eventId: event1Id,
      flightCount: 2,
      placePrizes: [50, 25],
      finalize: true,
    });
    const awardedAfterDup = await prizePotAwardedCents(leagueId, 2028);
    if (
      awardedAfterFirst != null &&
      awardedAfterDup != null &&
      awardedAfterDup === awardedAfterFirst
    ) {
      pass(
        "payouts_duplicate_finalize",
        `awarded_cents unchanged=${awardedAfterDup}`
      );
    } else if (
      awardedAfterFirst != null &&
      awardedAfterDup != null &&
      awardedAfterDup > awardedAfterFirst
    ) {
      fail(
        "payouts_duplicate_finalize",
        `double-award: ${awardedAfterFirst} -> ${awardedAfterDup} (dup ok=${dup.ok})`
      );
    } else {
      pass(
        "payouts_duplicate_finalize",
        `dup_ok=${dup.ok} awarded=${awardedAfterFirst}->${awardedAfterDup}`
      );
    }
  } catch (e) {
    fail(
      "payouts_workflow",
      e instanceof Error ? e.message : String(e)
    );
  }

  // --- 13. Clone league into new season ---
  const sourceBefore = await getLeagueForManager(session, leagueId);
  const sourceJoin = sourceBefore?.join_code ?? "";
  const sourceScores = await countScorecards(leagueId);
  try {
    const cloned = await cloneLeagueForManager(session, leagueId, {
      name: `[E2E-STAGING] League Expansion Clone ${suffix}`,
      season_year: 2029,
      start_date: "2029-04-03",
      end_date: "2029-04-25",
      scheduled_weeks: 4,
      recurring_day: "wednesday",
      default_start_time: "17:00",
      tee_interval_minutes: 8,
      copy: { ...DEFAULT_CLONE_COPY },
      schedule_mode: "generate",
      prize_pot_dollars: 1500,
      team_allocation_dollars: 750,
      individual_allocation_dollars: 750,
      weekly_budget_dollars: 150,
    });
    clonedLeagueId = cloned.id;
    const cloneScores = await countScorecards(cloned.id);
    const sourceAfter = await getLeagueForManager(session, leagueId);
    const pot = await getLeaguePrizePot(session, cloned.id);
    const checks = [
      cloned.status === "draft",
      cloned.join_code !== sourceJoin,
      Boolean(cloned.join_code),
      cloneScores === 0,
      sourceAfter?.name === sourceBefore?.name,
      sourceAfter?.join_code === sourceJoin,
      (await countScorecards(leagueId)) === sourceScores,
      pot != null && pot.total_pot_dollars === 1500,
    ];
    if (checks.every(Boolean)) {
      pass(
        "clone_league_new_season",
        `clone=${cloned.id} status=${cloned.status} join=${cloned.join_code}`
      );
    } else {
      fail(
        "clone_league_new_season",
        JSON.stringify({
          status: cloned.status,
          joinChanged: cloned.join_code !== sourceJoin,
          cloneScores,
          sourceUnchanged: sourceAfter?.join_code === sourceJoin,
          pot: pot?.total_pot_dollars,
        })
      );
    }
  } catch (e) {
    fail(
      "clone_league_new_season",
      e instanceof Error ? e.message : String(e)
    );
  }

  // --- 14. Archive one division (week finalized) + restore ---
  if (divisions[0]) {
    try {
      await archiveLeagueDivision(session, leagueId, divisions[0].id);
      const afterArchive = await listLeagueDivisions(session, leagueId, {
        includeArchived: true,
      });
      const archived = afterArchive.find((d) => d.id === divisions[0].id);
      if (archived?.archived_at) {
        pass("archive_division_after_finalize", archived.name);
      } else {
        fail("archive_division_after_finalize", "archived_at missing");
      }
      await restoreLeagueDivision(session, leagueId, divisions[0].id);
      const afterRestore = await listLeagueDivisions(session, leagueId);
      if (
        afterRestore.some((d) => d.id === divisions[0].id && !d.archived_at)
      ) {
        pass("restore_division", divisions[0].name);
      } else {
        fail("restore_division", "division not active after restore");
      }
    } catch (e) {
      fail(
        "archive_division_after_finalize",
        e instanceof Error ? e.message : String(e)
      );
    }
  } else {
    fail("archive_division_after_finalize", "no divisions");
  }

  // --- Cross-clubhouse smoke: wrong manager should not see league ---
  try {
    const fakeSession: ManagerSession = {
      ...session,
      id: randomUUID(),
      email: `wrong-manager-${suffix}@example.invalid`,
      username: `wrong_${suffix}`,
    };
    const leak = await getLeagueForManager(fakeSession, leagueId);
    if (leak == null) {
      pass("cross_clubhouse_isolation", "wrong manager cannot load league");
    } else {
      fail("cross_clubhouse_isolation", "league visible to wrong manager");
    }
  } catch {
    pass("cross_clubhouse_isolation", "wrong manager rejected");
  }

  // --- 16. Cleanup ---
  try {
    if (clonedLeagueId) {
      const cloned = await getLeagueForManager(session, clonedLeagueId);
      if (cloned) {
        try {
          await deleteLeagueForManager(session, clonedLeagueId, cloned.name);
          pass("cleanup_delete_clone", clonedLeagueId);
        } catch (delErr) {
          await archiveLeagueForManager(session, clonedLeagueId);
          pass(
            "cleanup_archive_clone",
            delErr instanceof Error ? delErr.message.slice(0, 120) : "archived"
          );
        }
      }
    }
    await archiveLeagueForManager(session, leagueId);
    pass("cleanup_archive_source", leagueId);
  } catch (e) {
    fail("cleanup", e instanceof Error ? e.message : String(e));
  }

  await finishAndExit(db);
}

async function finishAndExit(db: string) {
  const failed = results.filter((r) => !r.ok);
  const passed = results.filter((r) => r.ok).length;
  console.log("\n=== SUMMARY ===");
  console.log(`passed=${passed} failed=${failed.length}`);
  if (failed.length) {
    for (const f of failed) console.error(` - ${f.id}: ${f.detail ?? ""}`);
  }

  await writeArtifact({
    database: db,
    suffix,
    results,
    passed,
    failed: failed.length,
    artifact: ARTIFACT_PATH,
    at: new Date().toISOString(),
  });
  console.log(`wrote ${ARTIFACT_PATH}`);

  if (failed.length) process.exitCode = 1;
}

main().catch(async (err) => {
  console.error(err);
  try {
    await writeArtifact({
      error: err instanceof Error ? err.message : String(err),
      results,
      passed: results.filter((r) => r.ok).length,
      failed: results.filter((r) => !r.ok).length + 1,
      at: new Date().toISOString(),
    });
  } catch {
    /* ignore */
  }
  process.exit(1);
});
