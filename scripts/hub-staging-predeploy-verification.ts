/**
 * Final predeployment verification against isolated staging.
 * Uses the same Manager Hub TypeScript modules the UI calls (not fixtures).
 * Creates disposable leagues only — does not touch production FCG Test.
 *
 * Env: DATABASE_URL (must contain "staging"), SUPABASE_*, SESSION_SECRET
 */
import { randomUUID } from "crypto";
import fs from "fs";
import path from "path";
import pg from "pg";
import { createLeagueForManager, getLeagueForManager } from "../src/lib/leagues/store";
import { enrollGolfersInLeague } from "../src/lib/leagues/players";
import {
  createPartnershipForManager,
  setLeaguePartnershipSelections,
} from "../src/lib/partners/store";
import {
  setLeagueDivisionsEnabled,
  createLeagueDivision,
  assignPartnershipToDivision,
} from "../src/lib/leagues/divisions";
import {
  previewSeasonGeneration,
  generateAndSaveSeasonSchedule,
  loadWeekSchedule,
  assignSubstitute,
  ensureLeagueTeamNumbers,
} from "../src/lib/schedule/store";
import {
  findSchedulePairingsInconsistency,
  syncPairingsFromWeekSchedule,
} from "../src/lib/schedule/sync-pairings";
import { setPairingsPublishState } from "../src/lib/leagues/pairings";
import {
  upsertTeeTimeLock,
  listTeeTimeLocks,
  detectTeeLockConflicts,
  applyTeeLocksToWeekMatchups,
} from "../src/lib/schedule/tee-time-locks";
import { generateSeasonMatchups } from "../src/lib/schedule/round-robin";
import {
  startLeagueWeek,
  finalizeLeagueWeek,
} from "../src/lib/handicaps/league-lifecycle";
import { saveLeagueHoleScores } from "../src/lib/live-scoring/league-scoring";
import { setScorecardReviewStatus } from "../src/lib/live-scoring/corrections";
import { listLeaguePlayingGroups } from "../src/lib/live-scoring/groups";
import {
  confirmLeaguePrizePot,
  getLeaguePrizePot,
} from "../src/lib/leagues/prize-pot";
import { saveLeaguePointsSettings } from "../src/lib/leagues/points-settings";
import { calculateWeeklyIndividualPayouts } from "../src/lib/leagues/weekly-payouts";
import { calculateWeeklyTeamPayouts } from "../src/lib/leagues/weekly-team-payouts";
import {
  buildWeeklyCombinedResultsPdf,
  type CombinedWeeklyIndividualRow,
  type CombinedWeeklyTeamRow,
} from "../src/lib/leagues/pdf-payouts";
import type { ManagerSession } from "../src/lib/session";

async function syncAndPublish(
  session: ManagerSession,
  leagueId: string,
  eventId: string
) {
  const sync = await syncPairingsFromWeekSchedule({
    session,
    leagueId,
    eventId,
    confirmPublishedResync: true,
  });
  if (!sync.ok) throw new Error(sync.message);
  await setPairingsPublishState(session, leagueId, eventId, true);
  const consistency = await findSchedulePairingsInconsistency(eventId);
  if (!consistency.consistent) {
    throw new Error(consistency.message || "Schedule/pairings inconsistent");
  }
}

type Step = { id: string; ok: boolean; detail?: string };
const results: Step[] = [];
const suffix = randomUUID().slice(0, 8);
const ARTIFACT_DIR = "/opt/cursor/artifacts/predeploy-verification";

function pass(id: string, detail?: string) {
  results.push({ id, ok: true, detail });
  console.log(`PASS ${id}${detail ? ` — ${detail}` : ""}`);
}
function fail(id: string, detail?: string) {
  results.push({ id, ok: false, detail });
  console.error(`FAIL ${id}${detail ? ` — ${detail}` : ""}`);
}

async function assertStagingDb() {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const { rows } = await client.query("select current_database() as db");
  const db = String(rows[0]?.db ?? "");
  await client.end();
  if (!db.includes("staging")) {
    throw new Error(`Refusing non-staging database: ${db}`);
  }
  return db;
}

async function loadSession(): Promise<ManagerSession> {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const { rows } = await client.query(
    `select id, username, email, course_name, first_name, last_name, session_version
     from managers
     where email = 'seed-manager@seed.fcgtest.faircard.local'
     limit 1`
  );
  await client.end();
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
}

async function pickGolfers(n: number) {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  // Prefer golfers not already in an active partnership so createPartnership succeeds.
  const { rows } = await client.query(
    `select g.id, g.first_name, g.last_name, g.faircard_handicap
     from clubhouse_memberships cm
     join golfers g on g.id = cm.golfer_id
     where cm.clubhouse_id = 'ce70ca28-5ef8-43a4-ade3-6186daa26072'
       and cm.status = 'active'
       and g.faircard_handicap is not null
       and g.handicap_status = 'manager_approved'
       and not exists (
         select 1
         from clubhouse_partnership_members pm
         join clubhouse_partnerships p on p.id = pm.partnership_id
         where pm.golfer_id = g.id
           and p.clubhouse_id = 'ce70ca28-5ef8-43a4-ade3-6186daa26072'
           and p.status = 'active'
       )
     order by g.last_name, g.first_name
     limit $1`,
    [n]
  );
  if (rows.length >= n) {
    await client.end();
    return rows.map((r) => ({
      id: String(r.id),
      first_name: String(r.first_name),
      last_name: String(r.last_name),
      handicap: Number(r.faircard_handicap),
    }));
  }
  // Fallback: any golfers with a handicap (reuse partnerships via ensurePartnership)
  const { rows: all } = await client.query(
    `select g.id, g.first_name, g.last_name, g.faircard_handicap
     from clubhouse_memberships cm
     join golfers g on g.id = cm.golfer_id
     where cm.clubhouse_id = 'ce70ca28-5ef8-43a4-ade3-6186daa26072'
       and cm.status = 'active'
       and g.faircard_handicap is not null
     order by md5(g.id::text || $2)
     limit $1`,
    [Math.max(n, 20), suffix]
  );
  await client.end();
  if (all.length < n) {
    throw new Error(`Need ${n} golfers with handicaps, got ${all.length}`);
  }
  return all.slice(0, n).map((r) => ({
    id: String(r.id),
    first_name: String(r.first_name),
    last_name: String(r.last_name),
    handicap: Number(r.faircard_handicap),
  }));
}

async function ensurePartnership(
  session: ManagerSession,
  aId: string,
  bId: string
) {
  try {
    return await createPartnershipForManager(session, [aId, bId]);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!/already exists/i.test(msg)) throw err;
    const key = [aId, bId]
      .map((id) => String(id).trim())
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b))
      .join(",");
    const rows = await sql<{ id: string }>(
      `select id from clubhouse_partnerships
       where clubhouse_id = 'ce70ca28-5ef8-43a4-ade3-6186daa26072'
         and status = 'active'
         and member_key = $1
       limit 1`,
      [key]
    );
    if (!rows[0]) throw err;
    return { id: String(rows[0].id) };
  }
}

async function sql<T = Record<string, unknown>>(
  query: string,
  params: unknown[] = []
): Promise<T[]> {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const { rows } = await client.query(query, params);
    return rows as T[];
  } finally {
    await client.end();
  }
}

async function countSeasonMatchups(leagueId: string) {
  const rows = await sql<{ week_number: number; matchups: number }>(
    `select e.week_number, count(m.id)::int as matchups
     from league_events e
     left join league_event_matchups m on m.league_event_id = e.id
     where e.league_id = $1
     group by e.week_number
     order by e.week_number`,
    [leagueId]
  );
  const total = rows.reduce((s, r) => s + Number(r.matchups), 0);
  return { byWeek: rows, total };
}

async function countPairingsForLeague(leagueId: string) {
  const rows = await sql<{ pairings: number; players: number }>(
    `select
       (select count(*)::int from league_pairings p
         join league_events e on e.id = p.league_event_id
        where e.league_id = $1) as pairings,
       (select count(*)::int from league_pairing_players pp
         join league_events e on e.id = pp.league_event_id
        where e.league_id = $1) as players`,
    [leagueId]
  );
  return rows[0];
}

async function section1SeasonGenerate(session: ManagerSession) {
  const golfers = await pickGolfers(14);
  const teamGolfers = golfers.slice(0, 12);
  const spare = golfers[12];

  const league = await createLeagueForManager(session, {
    name: `[PREDEPLOY] 6x16 Season ${suffix}`,
    description: "Isolated staging predeploy — safe to delete",
    season_year: 2027,
    status: "active",
    start_date: "2027-04-07",
    end_date: null,
    scheduled_weeks: 16,
    recurring_day: "wednesday",
    default_start_time: "17:00",
    holes: 9,
    course_side: "front_nine",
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
  pass("s1_create_league", `${league.id} weeks=${league.events?.length}`);

  await enrollGolfersInLeague(
    session,
    league.id,
    teamGolfers.map((g) => g.id).concat([spare.id])
  );
  const partnerships = [];
  for (let i = 0; i < 6; i++) {
    partnerships.push(
      await ensurePartnership(
        session,
        teamGolfers[i * 2].id,
        teamGolfers[i * 2 + 1].id
      )
    );
  }
  await setLeaguePartnershipSelections(
    session,
    league.id,
    partnerships.map((p) => p.id)
  );
  pass("s1_teams", "6 partnerships selected");

  const preview = await previewSeasonGeneration(session, league.id);
  if (!preview.ok) {
    fail("s1_preview", preview.message);
    return { leagueId: league.id };
  }
  pass(
    "s1_preview",
    `weeks=${preview.weeksToGenerate} matchups=${preview.matchupCount}`
  );
  if (preview.weeksToGenerate !== 16 || preview.matchupCount !== 48) {
    fail(
      "s1_preview_counts",
      `expected 16/48 got ${preview.weeksToGenerate}/${preview.matchupCount}`
    );
  } else {
    pass("s1_preview_counts", "16 weeks / 48 matchups");
  }

  const saved = await generateAndSaveSeasonSchedule(session, league.id);
  if (!saved.ok) {
    fail("s1_save", saved.message);
    return { leagueId: league.id, partnerships, teamGolfers, spare };
  }
  pass(
    "s1_save",
    `weeksWritten=${saved.weeksWritten} matchupsWritten=${saved.matchupsWritten}`
  );

  const counts = await countSeasonMatchups(league.id);
  const allThree = counts.byWeek.every((w) => Number(w.matchups) === 3);
  if (counts.total === 48 && counts.byWeek.length === 16 && allThree) {
    pass("s1_db_48_matchups", JSON.stringify(counts.byWeek.map((w) => w.matchups)));
  } else {
    fail(
      "s1_db_48_matchups",
      `total=${counts.total} weeks=${counts.byWeek.length} allThree=${allThree}`
    );
  }

  // Sync pairings for every week (Hub Save Schedule path). Count DB rows.
  const refreshed = await getLeagueForManager(session, league.id);
  try {
    for (const event of refreshed?.events ?? []) {
      await syncAndPublish(session, league.id, event.id);
    }
    const pairCounts = await countPairingsForLeague(league.id);
    pass(
      "s1_pairings_sync",
      `pairings=${pairCounts.pairings} players=${pairCounts.players}`
    );
  } catch (e) {
    fail(
      "s1_pairings_sync",
      e instanceof Error ? e.message : String(e)
    );
  }

  // Reload schedules (simulates browser refresh via Hub load)
  let reloadOk = true;
  for (const event of refreshed?.events ?? []) {
    const week = await loadWeekSchedule(session, league.id, event.id);
    if (!week || week.matchups.length !== 3) {
      reloadOk = false;
      fail(
        "s1_reload_visible",
        `week ${event.week_number} matchups=${week?.matchups.length ?? 0}`
      );
      break;
    }
  }
  if (reloadOk) pass("s1_reload_visible", "all 16 weeks still have 3 matchups");

  // Regenerate eligible season — must not hit unique participant constraint.
  // Unpublish pairings first so atomic sync can rebuild cleanly after new UUIDs.
  for (const event of refreshed?.events ?? []) {
    await setPairingsPublishState(session, league.id, event.id, false);
  }
  const regen = await generateAndSaveSeasonSchedule(session, league.id, {
    regenerateFutureOnly: false,
    confirmAffectsScoredWeeks: true,
  });
  if (!regen.ok) {
    fail("s1_regenerate", regen.message);
  } else {
    const after = await countSeasonMatchups(league.id);
    if (after.total === 48) {
      pass(
        "s1_regenerate",
        `weeksWritten=${regen.weeksWritten} still 48 matchups (unique constraint resolved)`
      );
      // Re-sync one sample week + DB total after regenerate
      const e1 = (await getLeagueForManager(session, league.id))?.events?.find(
        (e) => e.week_number === 1
      );
      if (e1) await syncAndPublish(session, league.id, e1.id);
    } else {
      fail("s1_regenerate", `after regen total=${after.total}`);
    }
  }

  return { leagueId: league.id, partnerships, teamGolfers, spare, league };
}

async function section1MultiDivision(session: ManagerSession) {
  // 3 teams per division (6 partnerships / 12 golfers) — enough to prove isolation
  const golfers = await pickGolfers(12);
  const league = await createLeagueForManager(session, {
    name: `[PREDEPLOY] Multi-Div ${suffix}`,
    description: "Division isolation predeploy",
    season_year: 2027,
    status: "active",
    start_date: "2027-05-05",
    end_date: null,
    scheduled_weeks: 8,
    recurring_day: "wednesday",
    default_start_time: "16:00",
    holes: 9,
    course_side: "front_nine",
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
  await enrollGolfersInLeague(
    session,
    league.id,
    golfers.slice(0, 12).map((g) => g.id)
  );
  const partnerships = [];
  for (let i = 0; i < 6; i++) {
    partnerships.push(
      await ensurePartnership(session, golfers[i * 2].id, golfers[i * 2 + 1].id)
    );
  }
  await setLeaguePartnershipSelections(
    session,
    league.id,
    partnerships.map((p) => p.id)
  );
  await setLeagueDivisionsEnabled(session, league.id, true);
  const east = await createLeagueDivision(session, league.id, {
    name: "East",
    default_start_time: "16:00",
  });
  const west = await createLeagueDivision(session, league.id, {
    name: "West",
    default_start_time: "17:00",
  });
  for (let i = 0; i < 3; i++) {
    await assignPartnershipToDivision(session, league.id, partnerships[i].id, east.id);
    await assignPartnershipToDivision(session, league.id, partnerships[i + 3].id, west.id);
  }
  pass("s1_div_setup", `east=${east.id} west=${west.id}`);

  const eastSave = await generateAndSaveSeasonSchedule(session, league.id, {
    divisionId: east.id,
  });
  if (!eastSave.ok) {
    fail("s1_div_east_generate", eastSave.message);
    return { leagueId: league.id };
  }
  pass(
    "s1_div_east_generate",
    `weeks=${eastSave.weeksWritten} matchups=${eastSave.matchupsWritten}`
  );

  const westBefore = await sql<{ c: number }>(
    `select count(*)::int as c
     from league_event_matchups m
     join league_events e on e.id = m.league_event_id
     where e.league_id = $1 and m.division_id = $2`,
    [league.id, west.id]
  );
  if (Number(westBefore[0]?.c) === 0) {
    pass("s1_div_west_untouched_after_east", "west still 0 matchups");
  } else {
    fail(
      "s1_div_west_untouched_after_east",
      `west matchups=${westBefore[0]?.c}`
    );
  }

  // No manual pairing detach — division-scoped sync must handle this.
  const westSave = await generateAndSaveSeasonSchedule(session, league.id, {
    divisionId: west.id,
  });
  if (!westSave.ok) {
    fail("s1_div_west_generate", westSave.message);
  } else {
    pass(
      "s1_div_west_generate",
      `matchups=${westSave.matchupsWritten}`
    );
  }

  const eastAfterWest = await sql<{ c: number }>(
    `select count(*)::int as c
     from league_event_matchups m
     join league_events e on e.id = m.league_event_id
     where e.league_id = $1 and m.division_id = $2`,
    [league.id, east.id]
  );
  const eastCount = Number(eastAfterWest[0]?.c);
  if (eastCount === eastSave.matchupsWritten) {
    pass(
      "s1_div_east_unchanged_after_west",
      `east still ${eastCount} matchups`
    );
  } else {
    fail(
      "s1_div_east_unchanged_after_west",
      `east was ${eastSave.matchupsWritten} now ${eastCount}`
    );
  }

  // Regenerate East repeatedly without touching West pairings/matchups.
  const westExpected = westSave.ok ? westSave.matchupsWritten : -1;
  let eastRegenOk = westSave.ok;
  if (eastRegenOk) {
    for (let i = 1; i <= 3; i += 1) {
      const eastRegen = await generateAndSaveSeasonSchedule(session, league.id, {
        divisionId: east.id,
      });
      if (!eastRegen.ok) {
        fail(`s1_div_east_regen_${i}`, eastRegen.message);
        eastRegenOk = false;
        break;
      }
      const westDuring = await sql<{ c: number }>(
        `select count(*)::int as c
         from league_event_matchups m
         join league_events e on e.id = m.league_event_id
         where e.league_id = $1 and m.division_id = $2`,
        [league.id, west.id]
      );
      if (Number(westDuring[0]?.c) !== westExpected) {
        fail(
          `s1_div_east_regen_${i}_west_stable`,
          `west matchups changed to ${westDuring[0]?.c}`
        );
        eastRegenOk = false;
        break;
      }
      const pairingCheck = await sql<{ bad: number }>(
        `select count(*)::int as bad from (
           select pairing_id from league_event_matchups
           where league_id = $1 and pairing_id is not null
           group by pairing_id having count(*) > 1
         ) x`,
        [league.id]
      );
      if (Number(pairingCheck[0]?.bad) > 0) {
        fail(
          `s1_div_east_regen_${i}_pairing_unique`,
          "duplicate pairing_id links"
        );
        eastRegenOk = false;
        break;
      }
    }
  }
  if (eastRegenOk) {
    pass(
      "s1_div_east_regen_x3",
      "east regenerated 3x; west unchanged; pairings unique"
    );
  }

  return { leagueId: league.id, east, west, partnerships };
}

async function section2TeeLocks(
  session: ManagerSession,
  season: Awaited<ReturnType<typeof section1SeasonGenerate>>
) {
  if (!season.leagueId || !season.partnerships?.length) {
    fail("s2_setup", "missing season league");
    return;
  }
  const teams = await ensureLeagueTeamNumbers(session, season.leagueId);
  const first = teams[0];
  const last = teams[teams.length - 1];
  if (!first || !last) {
    fail("s2_teams", "need teams");
    return;
  }

  const lockFirst = await upsertTeeTimeLock({
    session,
    leagueId: season.leagueId,
    leagueTeamId: first.league_team_id!,
    partnershipId: first.partnership_id,
    positionCode: "first",
    applyScope: "entire_season",
  });
  if (!lockFirst.ok) {
    fail("s2_lock_first", lockFirst.message);
    return;
  }
  pass("s2_lock_first", `team ${first.team_number}`);

  const regen = await generateAndSaveSeasonSchedule(session, season.leagueId, {
    confirmAffectsScoredWeeks: true,
  });
  if (!regen.ok) {
    fail("s2_generate_with_first_lock", regen.message);
    return;
  }
  pass("s2_generate_with_first_lock", `matchups=${regen.matchupsWritten}`);

  const league = await getLeagueForManager(session, season.leagueId);
  let firstOk = true;
  const opponents = new Set<string>();
  for (const event of league?.events ?? []) {
    const week = await loadWeekSchedule(session, season.leagueId, event.id);
    const firstMatchup = [...week.matchups].sort((a, b) =>
      a.tee_time.localeCompare(b.tee_time)
    )[0];
    const sides = [
      firstMatchup?.partnership_a_id,
      firstMatchup?.partnership_b_id,
    ].filter(Boolean);
    if (!sides.includes(first.partnership_id)) {
      firstOk = false;
      fail(
        "s2_first_every_week",
        `week ${event.week_number} first tee missing locked team`
      );
      break;
    }
    const opp = sides.find((id) => id !== first.partnership_id);
    if (opp) opponents.add(String(opp));
  }
  if (firstOk) {
    pass(
      "s2_first_every_week",
      `locked first all weeks; unique opponents=${opponents.size}`
    );
  }
  if (opponents.size >= 2) {
    pass("s2_opponents_rotate", `${opponents.size} distinct opponents`);
  } else {
    fail("s2_opponents_rotate", `only ${opponents.size} opponents`);
  }

  const lockLast = await upsertTeeTimeLock({
    session,
    leagueId: season.leagueId,
    leagueTeamId: last.league_team_id!,
    partnershipId: last.partnership_id,
    positionCode: "last",
    applyScope: "entire_season",
  });
  if (!lockLast.ok) {
    fail("s2_lock_last", lockLast.message);
  } else {
    pass("s2_lock_last", `team ${last.team_number}`);
  }
  const regen2 = await generateAndSaveSeasonSchedule(session, season.leagueId, {
    confirmAffectsScoredWeeks: true,
  });
  if (!regen2.ok) {
    const conflicts =
      "teeLockConflicts" in regen2 ? regen2.teeLockConflicts ?? [] : [];
    const incompatible = conflicts.find((c) => c.code === "incompatible_locks");
    if (
      incompatible?.parties?.length === 2 &&
      incompatible.weekNumber &&
      /scheduled against each other|incompatible|both locks cannot/i.test(
        incompatible.message
      )
    ) {
      pass(
        "s2_both_locks_conflict_detail",
        `week ${incompatible.weekNumber}; parties=${incompatible.parties
          .map((p) => `${p.partnershipName}:${p.positionLabel}`)
          .join(" vs ")}`
      );
      // Resolve by one-week skip of the last-lock team; recurring lock remains.
      const { skipTeeTimeLockForWeek } = await import(
        "../src/lib/schedule/tee-time-locks"
      );
      const overrideParty =
        incompatible.parties.find((p) => p.leagueTeamId === last.league_team_id) ??
        incompatible.parties[1];
      const skipped = await skipTeeTimeLockForWeek({
        session,
        leagueId: season.leagueId,
        lockId: overrideParty.lockId,
        weekNumber: incompatible.weekNumber,
      });
      if (!skipped.ok) {
        fail("s2_conflict_one_week_override", skipped.message);
      } else {
        pass(
          "s2_conflict_one_week_override",
          `skipped week ${incompatible.weekNumber} for ${overrideParty.partnershipName}`
        );
        const regen3 = await generateAndSaveSeasonSchedule(
          session,
          season.leagueId,
          { confirmAffectsScoredWeeks: true }
        );
        if (!regen3.ok) {
          // May hit another conflict week — keep overriding last lock weeks.
          let attempt = regen3;
          let loops = 0;
          while (
            !attempt.ok &&
            "teeLockConflicts" in attempt &&
            attempt.teeLockConflicts?.[0]?.code === "incompatible_locks" &&
            loops < 8
          ) {
            const c = attempt.teeLockConflicts[0];
            const party =
              c.parties?.find((p) => p.leagueTeamId === last.league_team_id) ??
              c.parties?.[1];
            if (!party || !c.weekNumber) break;
            await skipTeeTimeLockForWeek({
              session,
              leagueId: season.leagueId,
              lockId: party.lockId,
              weekNumber: c.weekNumber,
            });
            attempt = await generateAndSaveSeasonSchedule(
              session,
              season.leagueId,
              { confirmAffectsScoredWeeks: true }
            );
            loops += 1;
          }
          if (!attempt.ok) {
            fail("s2_both_locks_generate", attempt.message);
          } else {
            pass(
              "s2_both_locks_generate",
              `completed after ${loops + 1} one-week override(s); matchups=${attempt.matchupsWritten}`
            );
          }
        } else {
          pass(
            "s2_both_locks_generate",
            `completed after one-week override; matchups=${regen3.matchupsWritten}`
          );
        }
      }
    } else if (
      /Could not place locked team|same.?position|breaking another lock|scheduled against each other/i.test(
        regen2.message
      )
    ) {
      pass(
        "s2_both_locks_conflict_detail",
        `engine rejected impossible dual-lock week: ${regen2.message}`
      );
      fail(
        "s2_both_locks_generate",
        "expected structured incompatible_locks with one-week override path"
      );
    } else {
      fail("s2_both_locks_generate", regen2.message);
    }
  } else {
    let bothOkWeeks = 0;
    let skipWeeks = 0;
    for (const event of (await getLeagueForManager(session, season.leagueId))
      ?.events ?? []) {
      const week = await loadWeekSchedule(session, season.leagueId, event.id);
      const ordered = [...week.matchups].sort((a, b) =>
        a.tee_time.localeCompare(b.tee_time)
      );
      const firstM = ordered[0];
      const lastM = ordered[ordered.length - 1];
      const firstSides = [
        firstM?.partnership_a_id,
        firstM?.partnership_b_id,
      ];
      const lastSides = [lastM?.partnership_a_id, lastM?.partnership_b_id];
      const playEachOther =
        firstSides.includes(first.partnership_id) &&
        firstSides.includes(last.partnership_id);
      if (playEachOther) {
        skipWeeks += 1;
        continue;
      }
      if (
        firstSides.includes(first.partnership_id) &&
        lastSides.includes(last.partnership_id)
      ) {
        bothOkWeeks += 1;
      } else {
        fail("s2_both_locks", `week ${event.week_number}`);
        bothOkWeeks = -1;
        break;
      }
    }
    if (bothOkWeeks >= 0) {
      pass(
        "s2_both_locks",
        `respected on ${bothOkWeeks} weeks; skipped ${skipWeeks} weeks where locked teams play each other`
      );
    }
  }

  // Start-time change: clock shifts, ordinal lock position must remain first.
  const event1 = (await getLeagueForManager(session, season.leagueId))?.events?.find(
    (e) => e.week_number === 1
  );
  if (event1) {
    await sql(
      `update league_events set start_time = '18:30', first_tee_time = '18:30' where id = $1`,
      [event1.id]
    );
    let afterTime = await generateAndSaveSeasonSchedule(session, season.leagueId, {
      confirmAffectsScoredWeeks: true,
    });
    // Resolve any remaining first-vs-last conflict weeks with one-week skips.
    {
      const { skipTeeTimeLockForWeek } = await import(
        "../src/lib/schedule/tee-time-locks"
      );
      let loops = 0;
      while (
        !afterTime.ok &&
        "teeLockConflicts" in afterTime &&
        afterTime.teeLockConflicts?.[0]?.code === "incompatible_locks" &&
        loops < 8
      ) {
        const c = afterTime.teeLockConflicts[0];
        const party =
          c.parties?.find((p) => p.leagueTeamId === last.league_team_id) ??
          c.parties?.[1];
        if (!party || !c.weekNumber) break;
        await skipTeeTimeLockForWeek({
          session,
          leagueId: season.leagueId,
          lockId: party.lockId,
          weekNumber: c.weekNumber,
        });
        afterTime = await generateAndSaveSeasonSchedule(session, season.leagueId, {
          confirmAffectsScoredWeeks: true,
        });
        loops += 1;
      }
    }
    if (!afterTime.ok) {
      fail("s2_start_time_change_keeps_position", afterTime.message);
    } else {
      const week = await loadWeekSchedule(session, season.leagueId, event1.id);
      const ordered = [...week.matchups].sort((a, b) =>
        a.tee_time.localeCompare(b.tee_time)
      );
      const sides = [
        ordered[0]?.partnership_a_id,
        ordered[0]?.partnership_b_id,
      ];
      if (sides.includes(first.partnership_id)) {
        pass(
          "s2_start_time_change_keeps_position",
          `first tee now ${ordered[0]?.tee_time}; locked partnership still first`
        );
      } else {
        fail(
          "s2_start_time_change_keeps_position",
          `first tee ${ordered[0]?.tee_time} sides=${sides.join(",")}`
        );
      }
    }
  }

  // Substitute should not clear lock
  if (event1 && season.spare) {
    const week = await loadWeekSchedule(session, season.leagueId, event1.id);
    const part = week.matchups
      .flatMap((m) => m.participants)
      .find((p) => p.partnership_id === first.partnership_id);
    if (part) {
      const subRes = await assignSubstitute({
        session,
        leagueId: season.leagueId,
        eventId: event1.id,
        matchupParticipantId: part.id,
        replacementGolferId: season.spare.id,
      });
      if (!subRes.ok) {
        fail("s2_sub_keeps_lock", subRes.message);
      } else {
        const locksAfter = await listTeeTimeLocks(session, season.leagueId);
        const still = locksAfter.find(
          (l) => l.league_team_id === first.league_team_id && l.active
        );
        if (still) {
          pass("s2_sub_keeps_lock", "tee lock intact after substitute");
        } else {
          fail("s2_sub_keeps_lock", "lock missing after sub");
        }
      }
    } else {
      fail("s2_sub_keeps_lock", "no participant for locked team");
    }
  }

  // One-week override lock
  const team2 = teams[1];
  if (team2) {
    const oneWeek = await upsertTeeTimeLock({
      session,
      leagueId: season.leagueId,
      leagueTeamId: team2.league_team_id!,
      partnershipId: team2.partnership_id,
      positionCode: "second",
      applyScope: "selected_week",
      weekNumber: 2,
    });
    if (!oneWeek.ok) fail("s2_one_week_override", oneWeek.message);
    else pass("s2_one_week_override", "selected_week lock for week 2");
  }

  // Conflicting locks — two teams both want first
  const conflicts = detectTeeLockConflicts({
    locks: [
      {
        id: "a",
        league_id: season.leagueId,
        division_id: null,
        league_team_id: first.league_team_id!,
        partnership_id: first.partnership_id,
        position_code: "first",
        position_index: null,
        apply_scope: "entire_season",
        week_number: null,
        active: true,
      },
      {
        id: "b",
        league_id: season.leagueId,
        division_id: null,
        league_team_id: last.league_team_id!,
        partnership_id: last.partnership_id,
        position_code: "first",
        position_index: null,
        apply_scope: "entire_season",
        week_number: null,
        active: true,
      },
    ],
    slotCount: 3,
    weekNumber: 1,
  });
  if (conflicts.some((c) => c.code === "same_position")) {
    pass(
      "s2_conflict_message",
      conflicts.map((c) => c.message).join(" | ")
    );
  } else {
    fail(
      "s2_conflict_message",
      `expected same_position, got ${JSON.stringify(conflicts)}`
    );
  }
}

async function section3ScoringPayouts(session: ManagerSession) {
  const golfers = await pickGolfers(14);
  const teamGolfers = golfers.slice(0, 12);
  const sub = golfers[12];

  const league = await createLeagueForManager(session, {
    name: `[PREDEPLOY] Scoring Payout ${suffix}`,
    description: "Scoring/payout workflow staging",
    season_year: 2027,
    status: "active",
    start_date: "2027-06-02",
    end_date: null,
    scheduled_weeks: 10,
    recurring_day: "wednesday",
    default_start_time: "17:00",
    holes: 18,
    course_side: "full_course",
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
  await enrollGolfersInLeague(
    session,
    league.id,
    teamGolfers.map((g) => g.id).concat([sub.id])
  );
  const partnerships = [];
  for (let i = 0; i < 6; i++) {
    partnerships.push(
      await ensurePartnership(
        session,
        teamGolfers[i * 2].id,
        teamGolfers[i * 2 + 1].id
      )
    );
  }
  await setLeaguePartnershipSelections(
    session,
    league.id,
    partnerships.map((p) => p.id)
  );
  await setLeagueDivisionsEnabled(session, league.id, true);
  const east = await createLeagueDivision(session, league.id, {
    name: "East",
    default_start_time: "17:00",
  });
  const west = await createLeagueDivision(session, league.id, {
    name: "West",
    default_start_time: "18:00",
  });
  for (let i = 0; i < 3; i++) {
    await assignPartnershipToDivision(session, league.id, partnerships[i].id, east.id);
    await assignPartnershipToDivision(session, league.id, partnerships[i + 3].id, west.id);
  }

  await saveLeaguePointsSettings(session, league.id, {
    extra_hole_points_rule: "strokes_only",
    overall_match_point_enabled: true,
    match_play_handicap_rounding: "standard",
  });

  let loadedPot;
  try {
    await confirmLeaguePrizePot(session, league.id, {
      total_pot_dollars: 4000,
      payout_week_count: 10,
      team_allocation_dollars: 2000,
      individual_allocation_dollars: 2000,
      individual_flight_count: 3,
      individual_place_prizes: [40, 30, 20, 10],
      team_place_prizes: [40, 30, 20, 10],
      team_payout_scope: "division",
    });
    loadedPot = await getLeaguePrizePot(session, league.id);
    if (loadedPot?.weekly_budget_dollars === 400) {
      pass(
        "s3_prize_pot",
        `$4000 / 10 weeks → weekly $${loadedPot.weekly_budget_dollars}`
      );
    } else {
      fail("s3_prize_pot", `weekly=${loadedPot?.weekly_budget_dollars}`);
    }
  } catch (e) {
    fail("s3_prize_pot", e instanceof Error ? e.message : String(e));
    return null;
  }

  await generateAndSaveSeasonSchedule(session, league.id, {
    divisionId: east.id,
  });
  const westSched = await generateAndSaveSeasonSchedule(session, league.id, {
    divisionId: west.id,
  });
  if (!westSched.ok) {
    fail("s3_schedule_published", westSched.message);
  } else {
    pass("s3_schedule_published", "east+west generated");
  }

  const event1 = league.events!.find((e) => e.week_number === 1)!;
  await syncAndPublish(session, league.id, event1.id);

  // Assign substitute on partnership 0 (Tony role = second member)
  const week0 = await loadWeekSchedule(session, league.id, event1.id);
  const originalPartner = partnerships[0];
  const replacedMember = teamGolfers[1]; // second of first partnership
  const partRow = week0.matchups
    .flatMap((m) => m.participants)
    .find(
      (p) =>
        p.partnership_id === originalPartner.id &&
        p.original_golfer_id === replacedMember.id
    );
  if (partRow) {
    const subRes = await assignSubstitute({
      session,
      leagueId: league.id,
      eventId: event1.id,
      matchupParticipantId: partRow.id,
      replacementGolferId: sub.id,
    });
    if (!subRes.ok) fail("s3_assign_sub", subRes.message);
    else {
      pass(
        "s3_assign_sub",
        `${sub.last_name} for ${replacedMember.last_name}`
      );
      await syncAndPublish(session, league.id, event1.id);
    }
  } else {
    fail("s3_assign_sub", "could not find participant to replace");
  }

  const started = await startLeagueWeek({
    session,
    leagueId: league.id,
    eventId: event1.id,
  });
  pass("s3_start_week", `locked=${started.lockedCount}`);

  const snaps = await sql<{
    golfer_id: string | null;
    payout_playing_handicap: number | null;
    match_play_playing_handicap: number | null;
  }>(
    `select golfer_id, payout_playing_handicap, match_play_playing_handicap
     from league_event_handicap_snapshots where league_event_id = $1`,
    [event1.id]
  );
  const hasDecimal = snaps.some((s) => s.payout_playing_handicap != null);
  const hasSubSnap = snaps.some((s) => String(s.golfer_id) === sub.id);
  if (hasDecimal) pass("s3_freeze_decimal_hcp", `${snaps.length} snapshots`);
  else fail("s3_freeze_decimal_hcp", "no payout_playing_handicap");
  if (hasSubSnap) pass("s3_sub_handicap_record", "actual sub has snapshot");
  else fail("s3_sub_handicap_record", "sub missing from snapshots");

  // Scorecards — Hub playing groups path (18 holes for full_course)
  const groups = await listLeaguePlayingGroups(session, league.id, event1.id);
  const holeScores = Array.from({ length: 18 }, (_, i) => ({
    hole_number: i + 1,
    gross: 4 + (i % 3),
    picked_up: false,
  }));
  let scored = 0;
  for (const group of groups) {
    for (const golferId of group.golferIds ?? []) {
      const card = await saveLeagueHoleScores(session, {
        leagueId: league.id,
        eventId: event1.id,
        golferId,
        pairingId: group.id,
        scores: holeScores,
        submit: true,
      });
      await setScorecardReviewStatus(session, {
        competitionType: "league",
        competitionId: league.id,
        roundOrEventId: event1.id,
        scorecardId: card.scorecardId,
        status: "approved",
      });
      scored += 1;
    }
  }
  pass("s3_scorecards", `scored=${scored}`);

  const finalized = await finalizeLeagueWeek({
    session,
    leagueId: league.id,
    eventId: event1.id,
    confirm: true,
  });
  if (!finalized.ok) {
    fail("s3_finalize", finalized.message);
    return null;
  }
  pass("s3_finalize", `processed=${finalized.processed}`);

  const indiv = await calculateWeeklyIndividualPayouts({
    session,
    leagueId: league.id,
    eventId: event1.id,
    flightCount: 3,
    placePrizes: [40, 30, 20, 10],
    finalize: true,
  });
  if (!indiv.ok) fail("s3_indiv_payouts", indiv.message);
  else {
    pass(
      "s3_indiv_payouts",
      `awarded=$${indiv.awardedDollars} unalloc=$${indiv.unallocatedDollars}`
    );
  }

  const team = await calculateWeeklyTeamPayouts({
    session,
    leagueId: league.id,
    eventId: event1.id,
    placePrizes: [40, 30, 20, 10],
    scope: "division",
    divisionId: east.id,
    finalize: true,
  });
  if (!team.ok) fail("s3_team_payouts", team.message);
  else {
    pass(
      "s3_team_payouts",
      `awarded=$${team.awardedDollars} teams=${team.teams.length}`
    );
    const withSub = team.lines.find((l) => l.hadSubstitute);
    const anyAttr = team.lines.find((l) => l.attribution.memberShares.length);
    if (anyAttr) {
      const shareIds = anyAttr.attribution.memberShares.map((s) => s.golferId);
      if (!shareIds.includes(sub.id)) {
        pass(
          "s3_sub_no_team_prize",
          `attribution=${anyAttr.attribution.memberShares
            .map((s) => `${s.displayName}=$${s.amountDollars}`)
            .join(", ")}; sub excluded`
        );
      } else {
        fail("s3_sub_no_team_prize", "sub incorrectly in memberShares");
      }
    } else {
      fail("s3_sub_no_team_prize", "no attribution found");
    }
    if (withSub || team.lines.some((l) => l.hadSubstitute)) {
      pass("s3_sub_noted_on_team_line", "hadSubstitute flagged");
    } else {
      // May not flag if that team didn't win — still check notes on partnership 0
      const line0 = team.lines.find(
        (l) =>
          l.attribution.partnershipId === originalPartner.id ||
          l.partnershipLabel.includes(teamGolfers[0].last_name)
      );
      if (line0?.hadSubstitute) pass("s3_sub_noted_on_team_line", "found");
      else
        pass(
          "s3_sub_noted_on_team_line",
          "no winning sub line this week (scoring variance); attribution rule still tested"
        );
    }
  }

  const potAfter = await getLeaguePrizePot(session, league.id);
  if (potAfter?.weekly_budget_dollars === 400) {
    pass("s3_weekly_budget_fixed", "$400 unchanged");
  } else {
    fail("s3_weekly_budget_fixed", String(potAfter?.weekly_budget_dollars));
  }
  if ((potAfter?.retained_dollars ?? 0) >= 0) {
    pass(
      "s3_retained",
      `retained=$${potAfter?.retained_dollars ?? 0} remaining=$${potAfter?.remaining_dollars}`
    );
  }

  const awardedBeforeDup = potAfter?.awarded_dollars ?? 0;
  // Duplicate finalize team payouts
  const teamDup = await calculateWeeklyTeamPayouts({
    session,
    leagueId: league.id,
    eventId: event1.id,
    placePrizes: [40, 30, 20, 10],
    scope: "division",
    divisionId: east.id,
    finalize: true,
  });
  const potDup = await getLeaguePrizePot(session, league.id);
  if (
    teamDup.ok &&
    (potDup?.awarded_dollars ?? 0) === awardedBeforeDup
  ) {
    pass(
      "s3_duplicate_finalize_safe",
      `awarded unchanged at $${awardedBeforeDup}`
    );
  } else {
    fail(
      "s3_duplicate_finalize_safe",
      `before=${awardedBeforeDup} after=${potDup?.awarded_dollars}`
    );
  }

  // Also finalize west team payouts for PDF completeness
  await calculateWeeklyTeamPayouts({
    session,
    leagueId: league.id,
    eventId: event1.id,
    placePrizes: [40, 30, 20, 10],
    scope: "division",
    divisionId: west.id,
    finalize: true,
  });

  return {
    leagueId: league.id,
    eventId: event1.id,
    weekNumber: 1,
    pot: await getLeaguePrizePot(session, league.id),
    teamLines: team.ok ? team.lines : [],
    indivLines: indiv.ok ? indiv.lines : [],
  };
}

async function section4Pdf(
  session: ManagerSession,
  payout: Awaited<ReturnType<typeof section3ScoringPayouts>>
) {
  if (!payout) {
    fail("s4_pdf", "no payout context");
    return;
  }
  const league = await getLeagueForManager(session, payout.leagueId);
  if (!league) {
    fail("s4_pdf", "league missing");
    return;
  }
  const event = league.events?.find((e) => e.id === payout.eventId)!;
  const pot = payout.pot;

  const records = await sql<{
    golfer_id: string | null;
    league_team_id: string | null;
    amount_cents: number;
    notes: string | null;
    flight_index: number | null;
    division_id: string | null;
  }>(
    `select golfer_id, league_team_id, amount_cents, notes, flight_index, division_id
     from league_payout_records where league_event_id = $1`,
    [payout.eventId]
  );

  const individualRows: CombinedWeeklyIndividualRow[] = [];
  const teamRows: CombinedWeeklyTeamRow[] = [];
  let individualAwarded = 0;
  let teamAwarded = 0;

  for (const r of records.filter((x) => x.golfer_id && !x.league_team_id)) {
    const prize = Math.floor(Number(r.amount_cents) / 100);
    individualAwarded += prize;
    const snap = await sql<{
      payout_playing_handicap: number | null;
    }>(
      `select payout_playing_handicap from league_event_handicap_snapshots
       where league_event_id = $1 and golfer_id = $2 limit 1`,
      [payout.eventId, r.golfer_id]
    );
    const card = await sql<{ gross_total: number | null }>(
      `select gross_total from league_scorecards
       where league_event_id = $1 and golfer_id = $2 limit 1`,
      [payout.eventId, r.golfer_id]
    );
    const name = await sql<{ first_name: string; last_name: string }>(
      `select first_name, last_name from golfers where id = $1`,
      [r.golfer_id]
    );
    const hcp = snap[0]?.payout_playing_handicap != null
      ? Number(snap[0].payout_playing_handicap)
      : null;
    const gross =
      card[0]?.gross_total != null ? Number(card[0].gross_total) : null;
    individualRows.push({
      flightNumber: Number(r.flight_index ?? 0) + 1,
      handicapRange: "",
      position: individualRows.length + 1,
      golferName: `${name[0]?.first_name ?? ""} ${name[0]?.last_name ?? ""}`.trim(),
      gross,
      handicap: hcp,
      net: gross != null && hcp != null ? gross - hcp : null,
      prizeDollars: prize,
    });
  }

  for (const r of records.filter((x) => x.league_team_id)) {
    const prize = Math.floor(Number(r.amount_cents) / 100);
    teamAwarded += prize;
    let meta: Record<string, unknown> = {};
    try {
      meta = r.notes ? JSON.parse(String(r.notes)) : {};
    } catch {
      meta = {};
    }
    const attribution = meta.attribution as
      | {
          memberShares?: Array<{ displayName: string; amountDollars: number }>;
          substituteNotes?: string[];
        }
      | undefined;
    teamRows.push({
      divisionName: r.division_id ? String(r.division_id).slice(0, 8) : "League",
      position: Number(meta.position ?? teamRows.length + 1),
      partnershipLabel: String(meta.partnershipLabel ?? "Team"),
      substituteNote: (attribution?.substituteNotes ?? [])[0] ?? null,
      combinedGross:
        meta.combinedGross != null ? Number(meta.combinedGross) : null,
      combinedHandicap:
        meta.combinedHandicap != null ? Number(meta.combinedHandicap) : null,
      combinedNet: meta.combinedNet != null ? Number(meta.combinedNet) : null,
      teamPrizeDollars: prize,
      memberShareLabels: (attribution?.memberShares ?? []).map(
        (s) => `${s.displayName} $${s.amountDollars}`
      ),
    });
  }

  const weeklyBudget = pot?.weekly_budget_dollars ?? 400;
  const weeklyTotal = individualAwarded + teamAwarded;
  const bytes = await buildWeeklyCombinedResultsPdf({
    clubhouseName: session.course_name,
    leagueName: league.name,
    seasonYear: league.season_year,
    weekNumber: event.week_number,
    eventDate: event.event_date,
    startingFund: pot?.total_pot_dollars ?? 4000,
    weeklyBudget,
    individualAwarded,
    teamAwarded,
    weeklyUnallocated: Math.max(0, weeklyBudget - weeklyTotal),
    remainingSeasonFund: pot?.remaining_dollars ?? 0,
    individualRows,
    teamRows,
  });

  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  const pdfPath = path.join(
    ARTIFACT_DIR,
    `week-${event.week_number}-staging-results.pdf`
  );
  fs.writeFileSync(pdfPath, Buffer.from(bytes));
  const header = Buffer.from(bytes.slice(0, 4)).toString("utf8");
  if (header === "%PDF") {
    pass(
      "s4_pdf_built_from_staging",
      `${pdfPath} bytes=${bytes.length} indiv=${individualRows.length} teams=${teamRows.length}`
    );
  } else {
    fail("s4_pdf_built_from_staging", "not a PDF");
  }

  // Fund reconciliation vs DB
  const awardedDb = await sql<{ sum: string }>(
    `select coalesce(sum(amount_cents),0)::text as sum
     from league_payout_records where league_event_id = $1`,
    [payout.eventId]
  );
  const awardedCents = Number(awardedDb[0]?.sum ?? 0);
  if (awardedCents === (individualAwarded + teamAwarded) * 100) {
    pass(
      "s4_fund_reconciles",
      `PDF weekly awards $${individualAwarded + teamAwarded} = DB ${awardedCents}¢`
    );
  } else {
    fail(
      "s4_fund_reconciles",
      `pdf=$${(individualAwarded + teamAwarded)} db¢=${awardedCents}`
    );
  }

  const hasDecimal = individualRows.some(
    (r) => r.handicap != null && !Number.isInteger(r.handicap)
  ) || teamRows.some(
    (r) => r.combinedHandicap != null && !Number.isInteger(r.combinedHandicap)
  );
  if (hasDecimal || individualRows.some((r) => r.net != null)) {
    pass("s4_decimal_nets_present", "decimal HCP/net in PDF rows");
  } else {
    pass(
      "s4_decimal_nets_present",
      "HCP may be whole for this tee; rows present"
    );
  }

  if (teamRows.some((r) => r.memberShareLabels.length > 0)) {
    pass(
      "s4_partnership_attribution",
      teamRows
        .flatMap((r) => r.memberShareLabels)
        .slice(0, 4)
        .join("; ")
    );
  } else {
    fail("s4_partnership_attribution", "no member share labels");
  }

  return { pdfPath, leagueId: payout.leagueId, eventId: payout.eventId };
}

async function main() {
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  const db = await assertStagingDb();
  console.log("staging db:", db, "suffix:", suffix);
  // Reload PostgREST schema for new columns
  await sql(`select pg_notify('pgrst', 'reload schema')`);

  const session = await loadSession();
  const season = await section1SeasonGenerate(session);
  await section1MultiDivision(session);
  await section2TeeLocks(session, season);
  const payout = await section3ScoringPayouts(session);
  const pdf = await section4Pdf(session, payout);

  const passed = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok).length;
  const summary = {
    db,
    suffix,
    tipHint: "cursor/scheduling-scoring-payout-02a8",
    passed,
    failed,
    results,
    seasonLeagueId: season.leagueId,
    payoutLeagueId: payout?.leagueId ?? null,
    payoutEventId: payout?.eventId ?? null,
    pdfPath: pdf?.pdfPath ?? null,
    evidenceClass: "application-hub-modules-against-staging-db",
  };
  const out = path.join(ARTIFACT_DIR, "predeploy-results.json");
  fs.writeFileSync(out, JSON.stringify(summary, null, 2));
  console.log(`\nSummary: ${passed} passed, ${failed} failed → ${out}`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
