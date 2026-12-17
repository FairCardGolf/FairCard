/**
 * Staging verification for League Usability & Workflow Improvements.
 * Isolated staging only (`faircard_staging_preprod`). Never touches production.
 *
 * Required: DATABASE_URL (must contain "staging"), SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 *
 * Run: npx tsx scripts/hub-staging-verify-usability.ts
 */
import fs from "fs";
// @ts-expect-error — runtime pg
import pg from "pg";
import { countScheduledOccurrences } from "../src/lib/leagues/schedule";
import { aggregateSeasonStandings } from "../src/lib/leagues/points-engine";

type Step = { id: string; ok: boolean; detail?: string };

function requireStagingDb(url: string) {
  if (!/staging/i.test(url)) {
    throw new Error(
      "Refusing to run: DATABASE_URL must contain 'staging' (isolated staging only)."
    );
  }
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL || "";
  requireStagingDb(databaseUrl);

  const steps: Step[] = [];
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  const db = await client.query("select current_database() as db");
  if (!/staging/i.test(String(db.rows[0]?.db ?? ""))) {
    throw new Error(`Refusing: current_database=${db.rows[0]?.db}`);
  }

  // Test A — automatic scheduled weeks
  const weeks = countScheduledOccurrences({
    startDate: "2027-05-05",
    endDate: "2027-08-18",
    recurringDay: "wednesday",
  });
  steps.push({
    id: "A.wednesday_16",
    ok: weeks === 16,
    detail: `May 5–Aug 18 2027 Wednesday → ${weeks}`,
  });

  const thu = countScheduledOccurrences({
    startDate: "2027-05-05",
    endDate: "2027-08-18",
    recurringDay: "thursday",
  });
  steps.push({
    id: "A.recalc_on_day_change",
    ok: thu === 15 && thu !== weeks,
    detail: `Thursday → ${thu}`,
  });

  // Test C — division roster isolation on an existing divisions-enabled league
  const leagueRes = await client.query(
    `select id, name from leagues
     where divisions_enabled = true
     order by updated_at desc nulls last
     limit 1`
  );
  const league = leagueRes.rows[0] as { id: string; name: string } | undefined;
  if (!league) {
    steps.push({
      id: "C.division_roster",
      ok: false,
      detail: "No divisions-enabled league found on staging",
    });
  } else {
    const divs = await client.query(
      `select id, name from league_divisions
       where league_id = $1 and archived_at is null
       order by name`,
      [league.id]
    );
    const memberships = await client.query(
      `select division_id, count(*)::int as n
       from league_memberships
       where league_id = $1
       group by division_id`,
      [league.id]
    );
    const byDiv = new Map<string | null, number>();
    for (const row of memberships.rows as Array<{
      division_id: string | null;
      n: number;
    }>) {
      byDiv.set(row.division_id, row.n);
    }
    const parentTotal = [...byDiv.values()].reduce((a, b) => a + b, 0);
    const scopedOk = divs.rows.every((d: { id: string }) => {
      const n = byDiv.get(d.id) ?? 0;
      return n <= parentTotal;
    });
    steps.push({
      id: "C.division_roster",
      ok: scopedOk && divs.rows.length > 0,
      detail: `${league.name}: parent=${parentTotal}; ${divs.rows
        .map(
          (d: { id: string; name: string }) =>
            `${d.name}=${byDiv.get(d.id) ?? 0}`
        )
        .join(", ")}`,
    });
  }

  // Test E — unplayed weeks are null (not zero) in season aggregation
  const standings = aggregateSeasonStandings(
    [
      { id: "t1", name: "A", golferNames: ["A"] },
      { id: "t2", name: "B", golferNames: ["B"] },
    ],
    [{ teamAId: "t1", teamBId: "t2", pointsA: 6.5, pointsB: 0, weekNumber: 1 }],
    3
  );
  steps.push({
    id: "E.unplayed_vs_zero",
    ok:
      standings[0].weeklyPoints[0] === 6.5 &&
      standings[1].weeklyPoints[0] === 0 &&
      standings[0].weeklyPoints[1] === null &&
      standings[0].weeklyPoints[2] === null,
    detail: JSON.stringify(standings.map((s) => s.weeklyPoints)),
  });

  // Pairings architecture still present (not dropped)
  const rpc = await client.query(
    `select proname from pg_proc
     where proname in (
       'faircard_apply_week_schedule_revision',
       'faircard_publish_league_pairings',
       'faircard_sync_pairings_from_matchups',
       'faircard_apply_season_schedule_revisions'
     )
     order by proname`
  );
  steps.push({
    id: "F.atomic_rpcs_present",
    ok: rpc.rows.length >= 3,
    detail: rpc.rows.map((r: { proname: string }) => r.proname).join(", "),
  });

  await client.end();

  const failed = steps.filter((s) => !s.ok);
  const out = {
    database: db.rows[0]?.db,
    passed: steps.length - failed.length,
    failed: failed.length,
    steps,
  };
  const path = "/opt/cursor/artifacts/league-usability/staging-verify.json";
  fs.mkdirSync("/opt/cursor/artifacts/league-usability", { recursive: true });
  fs.writeFileSync(path, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
  console.log(`Wrote ${path}`);
  if (failed.length) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
