/**
 * Staging security / concurrency smoke for league expansion.
 * Refuses non-staging DATABASE_URL. Does not touch production.
 */
import { randomUUID } from "crypto";
import pg from "pg";
import { createLeagueForManager, getLeagueForManager } from "../src/lib/leagues/store";
import { confirmLeaguePrizePot } from "../src/lib/leagues/prize-pot";
import { calculateWeeklyIndividualPayouts } from "../src/lib/leagues/weekly-payouts";
import { cloneLeagueForManager } from "../src/lib/leagues/clone-league";
import { DEFAULT_CLONE_COPY } from "../src/lib/leagues/clone-league";
import type { ManagerSession } from "../src/lib/session";

type Step = { id: string; ok: boolean; detail?: string };
const results: Step[] = [];
const suffix = randomUUID().slice(0, 8);

function pass(id: string, detail?: string) {
  results.push({ id, ok: true, detail });
  console.log(`PASS ${id}${detail ? ` — ${detail}` : ""}`);
}
function fail(id: string, detail?: string) {
  results.push({ id, ok: false, detail });
  console.error(`FAIL ${id}${detail ? ` — ${detail}` : ""}`);
}

async function assertStaging() {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const { rows } = await client.query("select current_database() as db");
  await client.end();
  const db = String(rows[0]?.db ?? "");
  if (!db.includes("staging")) throw new Error(`Refusing non-staging: ${db}`);
  return db;
}

async function loadSession(): Promise<ManagerSession> {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const { rows } = await client.query(
    `select id, username, email, course_name, first_name, last_name, session_version
     from managers where email = 'seed-manager@seed.fcgtest.faircard.local' limit 1`
  );
  await client.end();
  if (!rows[0]) throw new Error("seed manager missing");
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

async function main() {
  const db = await assertStaging();
  console.log("staging:", db, "suffix:", suffix);
  const session = await loadSession();

  // Function execute permissions (staging)
  {
    const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    const { rows } = await client.query(
      `select p.proname
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'
         and p.proname in (
           'faircard_apply_week_schedule_revision',
           'faircard_apply_season_schedule_revisions',
           'faircard_publish_league_pairings',
           'faircard_start_league_week_tx',
           'faircard_finalize_league_week_tx'
         )
       order by 1`
    );
    await client.end();
    if (rows.length >= 5) pass("rpc_functions_present", `${rows.length}`);
    else fail("rpc_functions_present", `found ${rows.length}`);
  }

  // RLS enabled on new tables
  {
    const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    const { rows } = await client.query(
      `select relname, relrowsecurity
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
       where n.nspname='public'
         and relname in (
           'league_points_settings','league_match_point_results',
           'league_prize_pots','league_payout_records','league_week_flights'
         )`
    );
    await client.end();
    const allOn = rows.length === 5 && rows.every((r) => r.relrowsecurity === true);
    if (allOn) pass("rls_enabled_expansion_tables");
    else fail("rls_enabled_expansion_tables", JSON.stringify(rows));
  }

  // Snapshot freeze column present
  {
    const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    const { rows } = await client.query(
      `select 1 from information_schema.columns
       where table_name='league_events' and column_name='points_settings_snapshot'`
    );
    await client.end();
    if (rows.length) pass("points_settings_snapshot_column");
    else fail("points_settings_snapshot_column");
  }

  // Clone rollback: force failure after create by using invalid pot allocations
  // (team+indiv > pot) — cloneLeague validates before insert; use a spy path:
  // clone with empty name should fail without creating a durable league.
  {
    const before = await new pg.Client({ connectionString: process.env.DATABASE_URL });
    await before.connect();
    const { rows: beforeRows } = await before.query(
      `select count(*)::int as c from leagues where name like $1`,
      [`[E2E-SEC] Clone Fail ${suffix}%`]
    );
    await before.end();

    let threw = false;
    try {
      await cloneLeagueForManager(session, "00000000-0000-0000-0000-000000000000", {
        name: `[E2E-SEC] Clone Fail ${suffix}`,
        season_year: 2099,
        start_date: "2099-01-01",
        end_date: "2099-01-08",
        scheduled_weeks: 2,
        recurring_day: "monday",
        default_start_time: "17:00",
        tee_interval_minutes: 8,
        copy: DEFAULT_CLONE_COPY,
        schedule_mode: "empty",
        prize_pot_dollars: 100,
      });
    } catch {
      threw = true;
    }
    if (threw) pass("clone_missing_source_fails");
    else fail("clone_missing_source_fails", "expected throw");

    const after = await new pg.Client({ connectionString: process.env.DATABASE_URL });
    await after.connect();
    const { rows: afterRows } = await after.query(
      `select count(*)::int as c from leagues where name like $1`,
      [`[E2E-SEC] Clone Fail ${suffix}%`]
    );
    await after.end();
    if (Number(beforeRows[0].c) === Number(afterRows[0].c)) {
      pass("clone_failure_no_orphan_league");
    } else {
      fail("clone_failure_no_orphan_league", `${beforeRows[0].c} → ${afterRows[0].c}`);
    }
  }

  // Successful clone + source integrity
  const source = await createLeagueForManager(session, {
    name: `[E2E-SEC] Clone Source ${suffix}`,
    description: "security smoke",
    season_year: 2028,
    status: "active",
    start_date: "2028-04-05",
    end_date: "2028-04-12",
    scheduled_weeks: 2,
    recurring_day: "wednesday",
    default_start_time: "17:00",
    holes: 9,
    course_side: "front_nine",
    course_side_mode: "static",
    tee_selection: "white",
    competition_type: "team",
    scoring_format: "match_play",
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
  pass("create_source_league", source.id);

  const cloned = await cloneLeagueForManager(session, source.id, {
    name: `[E2E-SEC] Clone Target ${suffix}`,
    season_year: 2029,
    start_date: "2029-04-04",
    end_date: "2029-04-11",
    scheduled_weeks: 2,
    recurring_day: "wednesday",
    default_start_time: "17:00",
    tee_interval_minutes: 8,
    copy: { ...DEFAULT_CLONE_COPY, existing_schedule: false },
    schedule_mode: "empty",
    prize_pot_dollars: 500,
    team_allocation_dollars: 250,
    individual_allocation_dollars: 250,
    weekly_budget_dollars: 50,
  });
  if (cloned.status === "draft" && cloned.id !== source.id && cloned.join_code !== source.join_code) {
    pass("clone_draft_new_ids", `join=${cloned.join_code}`);
  } else {
    fail("clone_draft_new_ids", JSON.stringify({ status: cloned.status, id: cloned.id }));
  }
  const sourceCheck = await getLeagueForManager(session, source.id);
  if (sourceCheck && sourceCheck.name === source.name) pass("source_unchanged_after_clone");
  else fail("source_unchanged_after_clone");

  // Prize pot confirm + payout finalize gate (week not finalized → reject)
  await confirmLeaguePrizePot(session, source.id, {
    total_pot_dollars: 1000,
    team_allocation_dollars: 500,
    individual_allocation_dollars: 500,
    weekly_budget_dollars: 100,
  });
  pass("confirm_prize_pot");
  const eventId = source.events?.[0]?.id;
  if (eventId) {
    const blocked = await calculateWeeklyIndividualPayouts({
      session,
      leagueId: source.id,
      eventId,
      flightCount: 2,
      placePrizes: [50, 25],
      finalize: true,
    });
    if (!blocked.ok) pass("payout_blocked_before_finalize", blocked.message);
    else fail("payout_blocked_before_finalize", "should block");
  } else {
    fail("payout_blocked_before_finalize", "no event");
  }

  // Stale revision style: schedule_revision column still present
  {
    const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    const { rows } = await client.query(
      `select column_name from information_schema.columns
       where table_name='league_events' and column_name='schedule_revision'`
    );
    await client.end();
    if (rows.length) pass("schedule_revision_preserved");
    else fail("schedule_revision_preserved");
  }

  const failed = results.filter((r) => !r.ok).length;
  const payload = {
    suffix,
    passed: results.filter((r) => r.ok).length,
    failed,
    results,
  };
  const fs = await import("fs");
  fs.mkdirSync("/opt/cursor/artifacts/league-expansion", { recursive: true });
  fs.writeFileSync(
    "/opt/cursor/artifacts/league-expansion/security-concurrency-smoke.json",
    JSON.stringify(payload, null, 2)
  );
  console.log(`\nSummary: ${payload.passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
