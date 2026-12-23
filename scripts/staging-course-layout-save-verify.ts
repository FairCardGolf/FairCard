/**
 * Staging verification for updating an existing course layout in place.
 * Refuses any database whose name does not include "staging".
 * Restores the seed layout ratings after the check.
 */
import pg from "pg";
import { getPrimaryCourseLayout, saveCourseConfiguration } from "../src/lib/settings/store";
import type { ManagerSession } from "../src/lib/session";

const CLUBHOUSE = "ce70ca28-5ef8-43a4-ade3-6186daa26072";
const LAYOUT = "7f18f545-2a97-4bcb-817f-7b987ba27dd5";
const TEE = "1d78e1c5-d5de-407c-8832-267e98cfe2ff";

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
  return db;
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

async function snapshot() {
  return withClient(async (client) => {
    const layout = await client.query(
      `select id, name, holes, is_primary from course_layouts where id = $1`,
      [LAYOUT]
    );
    const holes = await client.query(
      `select id, hole_number, par, stroke_index from course_holes where layout_id = $1 order by hole_number`,
      [LAYOUT]
    );
    const tee = await client.query(
      `select id, name from course_tees where id = $1`,
      [TEE]
    );
    const ratings = await client.query(
      `select course_rating, slope_rating, front_course_rating, front_slope_rating, back_course_rating, back_slope_rating
       from course_tee_ratings where tee_id = $1 and rating_category = 'all'`,
      [TEE]
    );
    const yardages = await client.query(
      `select count(*)::int as n from course_tee_yardages where tee_id = $1`,
      [TEE]
    );
    const history = await client.query(`
      select
        (select count(*)::int from league_scorecards) as scorecards,
        (select count(*)::int from handicap_history) as handicaps,
        (select coalesce(sum(points_a + points_b), 0)::numeric from league_match_point_results) as points,
        (select count(*)::int from league_payout_records) as payouts
    `);
    return {
      layout: layout.rows[0],
      holes: holes.rows,
      tee: tee.rows[0],
      ratings: ratings.rows[0],
      yardages: yardages.rows[0].n as number,
      history: history.rows[0],
    };
  });
}

async function main() {
  const db = await assertStaging();
  console.log("staging:", db);
  const session = await loadSession();

  await withClient(async (client) => {
    await client.query(
      `update course_layouts set is_primary = false where id = $1 and clubhouse_id = $2`,
      [LAYOUT, CLUBHOUSE]
    );
  });

  const before = await snapshot();
  const current = await getPrimaryCourseLayout(session);
  if (!current || current.layout.id !== LAYOUT) {
    throw new Error("Settings loader did not return the existing seed layout.");
  }

  let rejected = "";
  try {
    await saveCourseConfiguration(session, {
      layoutId: LAYOUT,
      layoutName: current.layout.name,
      holesCount: 18,
      tees: current.tees.map((tee) => ({
        ...tee,
        front_course_rating: 35.4,
        front_slope_rating: null,
      })),
      holes: current.holes,
    });
  } catch (error) {
    rejected = error instanceof Error ? error.message : String(error);
  }
  if (!rejected.includes("Front Course Rating and Front Slope")) {
    throw new Error(`Expected a nine-hole validation message, got: ${rejected}`);
  }
  const afterReject = await snapshot();
  if (
    String(afterReject.ratings.front_course_rating ?? "") !==
      String(before.ratings.front_course_rating ?? "") ||
    String(afterReject.ratings.front_slope_rating ?? "") !==
      String(before.ratings.front_slope_rating ?? "") ||
    String(afterReject.ratings.back_course_rating ?? "") !==
      String(before.ratings.back_course_rating ?? "") ||
    String(afterReject.ratings.back_slope_rating ?? "") !==
      String(before.ratings.back_slope_rating ?? "")
  ) {
    throw new Error("Rejected save changed stored ratings.");
  }

  const saved = await saveCourseConfiguration(session, {
    layoutId: current.layout.id,
    layoutName: current.layout.name,
    holesCount: 18,
    notes: current.layout.notes,
    tees: current.tees.map((tee) => ({
      ...tee,
      front_course_rating: 35.4,
      front_slope_rating: 122,
      back_course_rating: 35.8,
      back_slope_rating: 126,
    })),
    holes: current.holes,
  });

  const after = await snapshot();
  const sameHoles =
    before.holes.length === after.holes.length &&
    before.holes.every(
      (hole, index) =>
        hole.id === after.holes[index]?.id &&
        Number(hole.par) === Number(after.holes[index]?.par) &&
        Number(hole.stroke_index) === Number(after.holes[index]?.stroke_index)
    );

  const checks: Array<[string, boolean, string?]> = [
    ["layout_id_preserved", after.layout.id === before.layout.id],
    ["tee_id_preserved", after.tee.id === before.tee.id && saved.tees[0]?.id === TEE],
    ["hole_ids_and_setup_preserved", sameHoles],
    ["yardage_count_preserved", after.yardages === before.yardages],
    [
      "nine_hole_ratings_saved",
      Number(after.ratings.front_course_rating) === 35.4 &&
        Number(after.ratings.front_slope_rating) === 122 &&
        Number(after.ratings.back_course_rating) === 35.8 &&
        Number(after.ratings.back_slope_rating) === 126 &&
        Number(after.ratings.course_rating) === 71.2 &&
        Number(after.ratings.slope_rating) === 128,
    ],
    [
      "historical_records_unchanged",
      before.history.scorecards === after.history.scorecards &&
        before.history.handicaps === after.history.handicaps &&
        String(before.history.points) === String(after.history.points) &&
        before.history.payouts === after.history.payouts,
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

  await withClient(async (client) => {
    await client.query(
      `update course_tee_ratings
       set course_rating = $2,
           slope_rating = $3,
           front_course_rating = $4,
           front_slope_rating = $5,
           back_course_rating = $6,
           back_slope_rating = $7,
           updated_at = now()
       where tee_id = $1 and rating_category = 'all'`,
      [
        TEE,
        before.ratings.course_rating,
        before.ratings.slope_rating,
        before.ratings.front_course_rating,
        before.ratings.front_slope_rating,
        before.ratings.back_course_rating,
        before.ratings.back_slope_rating,
      ]
    );
    await client.query(
      `update course_layouts set is_primary = $2 where id = $1`,
      [LAYOUT, before.layout.is_primary]
    );
  });

  if (failed) {
    throw new Error(`${failed} course layout checks failed`);
  }
  console.log(`RESULT ${checks.length}/${checks.length} passed`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
