/**
 * Staging check: saved course ratings are visible to future unstarted
 * competitions, while locked handicaps and finalized results stay unchanged.
 * Refuses any database whose name does not include "staging".
 * Does not start weeks, submit scores, or touch production.
 */
import pg from "pg";
import { getPrimaryCourseLayout, saveCourseConfiguration } from "../src/lib/settings/store";
import {
  createTournamentForManager,
  getTournamentForManager,
} from "../src/lib/tournaments/store";
import { resolveRatingsFromLayout } from "../src/lib/tournaments/clubhouse-course";
import type { ManagerSession } from "../src/lib/session";
import type { TournamentInput } from "../src/lib/tournaments/types";

const CLUBHOUSE = "ce70ca28-5ef8-43a4-ade3-6186daa26072";
const TEE_NAME = "[TEST-SEED] White";

async function withClient<T>(fn: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

async function assertStaging() {
  const db = await withClient(async (client) => {
    const { rows } = await client.query("select current_database() as db");
    return String(rows[0]?.db ?? "");
  });
  if (!db.includes("staging")) throw new Error(`Refusing non-staging: ${db}`);
}

async function loadSession(): Promise<ManagerSession> {
  return withClient(async (client) => {
    const { rows } = await client.query(
      `select id, username, email, course_name, first_name, last_name, session_version
       from managers where email = 'seed-manager@seed.fcgtest.faircard.local' limit 1`
    );
    if (!rows[0]) throw new Error("seed manager missing");
    const manager = rows[0];
    return {
      id: String(manager.id),
      username: String(manager.username),
      email: String(manager.email),
      course_name: String(manager.course_name),
      first_name: String(manager.first_name ?? ""),
      last_name: String(manager.last_name ?? ""),
      session_version: Number(manager.session_version ?? 1),
    };
  });
}

async function historyFingerprint() {
  return withClient(async (client) => {
    const { rows } = await client.query(`
      select
        (select count(*)::int from league_event_handicap_snapshots) as snapshots,
        (select md5(coalesce(string_agg(id::text || ':' || coalesce(frozen_handicap_index::text,'') || ':' || coalesce(playing_handicap::text,'') || ':' || coalesce(course_rating::text,'') || ':' || coalesce(slope_rating::text,''), ',' order by id), '')) from league_event_handicap_snapshots) as snapshot_hash,
        (select count(*)::int from league_scorecards where status = 'locked') as locked_cards,
        (select md5(coalesce(string_agg(id::text || ':' || coalesce(gross_total::text,'') || ':' || coalesce(net_total::text,'') || ':' || coalesce(playing_handicap::text,''), ',' order by id), '')) from league_scorecards where status = 'locked') as locked_card_hash,
        (select count(*)::int from league_events where finalized_at is not null) as finalized_weeks,
        (select count(*)::int from handicap_history) as handicap_history,
        (select count(*)::int from league_payout_records) as payouts
    `);
    return rows[0];
  });
}

function tournamentInput(name: string, side: "front_nine" | "back_nine" | "full_course"): TournamentInput {
  const holes = side === "full_course" ? 18 : 9;
  return {
    name,
    description: "Staging rating resolution check",
    status: "upcoming",
    start_date: "2027-06-01",
    end_date: "2027-06-01",
    rounds_count: 1,
    max_golfers: 8,
    holes,
    course_side: side,
    tee_selection: "white",
    competition_type: "individual",
    team_size: 1,
    tournament_format: "stroke_play",
    scoring_basis: "net",
    handicap_allowance_pct: 95,
    start_style: "tee_times",
    first_tee_time: "08:00",
    tee_interval_minutes: 8,
    default_group_size: 4,
    starting_hole: side === "back_nine" ? 10 : 1,
    pairing_mode: "manual",
    skins_enabled: false,
    closest_to_pin_enabled: false,
    longest_drive_enabled: false,
    flights_enabled: false,
    payouts_enabled: false,
    rounds: [
      {
        round_number: 1,
        round_date: "2027-06-01",
        start_time: "08:00",
        first_tee_time: "08:00",
        tee_selection: "white",
        start_style: "tee_times",
        tee_interval_minutes: 8,
        starting_hole: side === "back_nine" ? 10 : 1,
        holes,
      },
    ],
  };
}

async function main() {
  await assertStaging();
  const session = await loadSession();
  const before = await historyFingerprint();
  const layout = await getPrimaryCourseLayout(session);
  if (!layout) throw new Error("course layout missing");

  const front = resolveRatingsFromLayout(layout, "white", "front_nine");
  const back = resolveRatingsFromLayout(layout, "white", "back_nine");
  const full = resolveRatingsFromLayout(layout, "white", "full_course");

  const unstarted = await withClient(async (client) => {
    const { rows } = await client.query(
      `select e.id, e.course_side, e.holes, e.started_at
       from league_events e
       join leagues l on l.id = e.league_id
       where l.clubhouse_id = $1
         and e.started_at is null
         and e.holes = 9
       order by e.course_side
       limit 4`,
      [CLUBHOUSE]
    );
    return rows;
  });

  const createdIds: string[] = [];
  try {
    const frontTournament = await createTournamentForManager(
      session,
      tournamentInput(`[STAGING] Rating Front ${Date.now()}`, "front_nine")
    );
    createdIds.push(frontTournament.id);
    const backTournament = await createTournamentForManager(
      session,
      tournamentInput(`[STAGING] Rating Back ${Date.now()}`, "back_nine")
    );
    createdIds.push(backTournament.id);

    const frontLoaded = await getTournamentForManager(session, frontTournament.id);
    const backLoaded = await getTournamentForManager(session, backTournament.id);
    const frontRound = frontLoaded?.rounds?.[0];
    const backRound = backLoaded?.rounds?.[0];

    const existing = await withClient(async (client) => {
      const { rows } = await client.query(
        `select id, course_rating, slope_rating
         from tournaments
         where clubhouse_id = $1 and name = '[TEST-SEED] FCG Seed Open'`,
        [CLUBHOUSE]
      );
      return rows[0] ?? null;
    });

    const changed = await saveCourseConfiguration(session, {
      layoutId: layout.layout.id,
      layoutName: layout.layout.name,
      holesCount: 18,
      notes: layout.layout.notes,
      tees: layout.tees.map((tee) =>
        tee.name === TEE_NAME
          ? {
              ...tee,
              front_course_rating: 34.9,
              front_slope_rating: 120,
              back_course_rating: 36.1,
              back_slope_rating: 130,
            }
          : tee
      ),
      holes: layout.holes,
    });
    const afterChange = await historyFingerprint();
    const changedFront = resolveRatingsFromLayout(changed, "white", "front_nine");
    const existingAfter = existing
      ? await getTournamentForManager(session, String(existing.id))
      : null;
    const frontAfter = await getTournamentForManager(session, frontTournament.id);

    const checks: Array<[string, boolean]> = [
      [
        "saved_front_ratings_resolve",
        front.course_rating === 35.4 && front.slope_rating === 122 && front.tee_par === 36,
      ],
      [
        "saved_back_ratings_resolve",
        back.course_rating === 35.8 && back.slope_rating === 126 && back.tee_par === 36,
      ],
      [
        "saved_full_ratings_resolve",
        full.course_rating === 71.2 && full.slope_rating === 128 && full.tee_par === 72,
      ],
      ["unstarted_nine_hole_weeks_exist", unstarted.length > 0 && unstarted.every((row) => row.started_at == null)],
      [
        "new_front_tournament_uses_saved_ratings",
        Number(frontRound?.course_rating) === 35.4 &&
          Number(frontRound?.slope_rating) === 122 &&
          Number(frontRound?.tee_par) === 36,
      ],
      [
        "new_back_tournament_uses_saved_ratings",
        Number(backRound?.course_rating) === 35.8 &&
          Number(backRound?.slope_rating) === 126 &&
          Number(backRound?.tee_par) === 36,
      ],
      [
        "later_course_save_updates_future_resolution",
        changedFront.course_rating === 34.9 && changedFront.slope_rating === 120,
      ],
      [
        "existing_unstarted_tournament_ratings_unchanged",
        existingAfter?.course_rating == null && existing?.course_rating == null,
      ],
      [
        "already_created_tournament_keeps_copied_ratings",
        Number(frontAfter?.rounds?.[0]?.course_rating) === 35.4,
      ],
      [
        "locked_handicaps_and_finalized_results_unchanged",
        JSON.stringify(before) === JSON.stringify(afterChange),
      ],
    ];

    let failed = 0;
    for (const [id, ok] of checks) {
      if (ok) console.log(`PASS ${id}`);
      else {
        failed += 1;
        console.error(`FAIL ${id}`);
      }
    }
    if (existing) {
      console.log(
        `NOTE existing unstarted tournament ratings remain ${existing.course_rating ?? "null"}/${existing.slope_rating ?? "null"}`
      );
    }
    if (failed) throw new Error(`${failed} competition rating checks failed`);
    console.log(`RESULT ${checks.length}/${checks.length} passed`);
  } finally {
    const current = await getPrimaryCourseLayout(session);
    if (current) {
      await saveCourseConfiguration(session, {
        layoutId: current.layout.id,
        layoutName: current.layout.name,
        holesCount: 18,
        notes: current.layout.notes,
        tees: current.tees.map((tee) =>
          tee.name === TEE_NAME
            ? {
                ...tee,
                front_course_rating: 35.4,
                front_slope_rating: 122,
                back_course_rating: 35.8,
                back_slope_rating: 126,
              }
            : tee
        ),
        holes: current.holes,
      });
    }
    if (createdIds.length) {
      await withClient(async (client) => {
        await client.query(`delete from tournaments where id = any($1::uuid[])`, [
          createdIds,
        ]);
      });
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
