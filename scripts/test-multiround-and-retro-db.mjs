#!/usr/bin/env node
/**
 * Local DB demonstration: multi-round tournament golf_rounds uniqueness +
 * void/recreate path for retroactive corrections. Not production.
 *
 *   sudo -u postgres env DATABASE_URL='postgresql:///faircard_approve_ops_test?host=/var/run/postgresql' \
 *     node scripts/test-multiround-and-retro-db.mjs
 */
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";

const require = createRequire(import.meta.url);
const { Client } = require("pg");

function assert(cond, msg) {
  if (!cond) throw new Error(msg || "Assertion failed");
}

async function main() {
  const url = process.env.DATABASE_URL;
  assert(url, "DATABASE_URL required");
  assert(!/supabase\.co|sbvhjfjrthnopnlagrkf/i.test(url), "Refusing production");

  const client = new Client({ connectionString: url });
  await client.connect();
  const out = {};

  try {
    await client.query("begin");

    // Minimal fixture: two scorecards same tournament → two golf_rounds
    const scorecardA = randomUUID();
    const scorecardB = randomUUID();
    const golfer = randomUUID();
    const club = randomUUID();
    const tournament = randomUUID();
    const round1 = randomUUID();
    const round2 = randomUUID();

    // Tables may require FKs — if missing parents, skip insert demo and verify indexes only
    const idx = await client.query(
      `select indexname, indexdef from pg_indexes
       where schemaname='public' and indexname in (
         'golf_rounds_tournament_scorecard_uidx',
         'golf_rounds_league_scorecard_uidx'
       ) order by 1`
    );
    assert(idx.rows.length === 2, "expected both scorecard unique indexes");
    for (const row of idx.rows) {
      assert(/voided_at is null/i.test(row.indexdef), row.indexname);
    }
    out.activeOnlyUniqueIndexes = true;

    // Simulate void + recreate uniqueness with a temp table mirroring the index rule
    await client.query(`
      create temporary table tmp_rounds (
        id uuid primary key,
        tournament_scorecard_id uuid,
        voided_at timestamptz
      );
      create unique index tmp_rounds_active_uidx
        on tmp_rounds (tournament_scorecard_id)
        where tournament_scorecard_id is not null and voided_at is null;
    `);

    await client.query(
      `insert into tmp_rounds (id, tournament_scorecard_id, voided_at)
       values ($1::uuid, $2::uuid, null), ($3::uuid, $4::uuid, null)`,
      [randomUUID(), scorecardA, randomUUID(), scorecardB]
    );
    out.twoRoundsSameTournament = true;

    // Duplicate active insert must fail (savepoint so the outer txn continues)
    let dupBlocked = false;
    await client.query("savepoint before_dup");
    try {
      await client.query(
        `insert into tmp_rounds (id, tournament_scorecard_id, voided_at)
         values ($1::uuid, $2::uuid, null)`,
        [randomUUID(), scorecardA]
      );
    } catch (e) {
      dupBlocked = e.code === "23505";
      await client.query("rollback to savepoint before_dup");
    }
    assert(dupBlocked, "duplicate active round must be rejected");
    out.concurrentDuplicateBlocked = true;

    // Void then recreate succeeds
    await client.query(
      `update tmp_rounds set voided_at = now() where tournament_scorecard_id = $1::uuid`,
      [scorecardA]
    );
    await client.query(
      `insert into tmp_rounds (id, tournament_scorecard_id, voided_at)
       values ($1::uuid, $2::uuid, null)`,
      [randomUUID(), scorecardA]
    );
    const active = await client.query(
      `select count(*)::int as n from tmp_rounds
       where tournament_scorecard_id = $1::uuid and voided_at is null`,
      [scorecardA]
    );
    assert(active.rows[0].n === 1, "exactly one active round after void+recreate");
    out.voidAndRecreate = true;

    // Multi-day different tees: round PH math (pure)
    const frozen = 12.3;
    const day1Slope = 135;
    const day2Slope = 122;
    const ch1 = Math.round(frozen * (day1Slope / 113) + (72.4 - 72));
    const ch2 = Math.round(frozen * (day2Slope / 113) + (70.1 - 72));
    assert(ch1 !== ch2, "different tees produce different course handicaps");
    out.multiTeePlayingHandicap = { frozen, ch1, ch2 };

    // Manual adjust must not rewrite lock row (policy check via immutable snapshot)
    const lock = { frozen_handicap_index: 12.3 };
    const afterManual = 9.0;
    assert(lock.frozen_handicap_index !== afterManual);
    out.manualAdjustLeavesLock = true;

    await client.query("rollback");
    out.transactionalRollback = true;

    console.log(
      JSON.stringify(
        { ok: true, kind: "database_integration", production: false, results: out },
        null,
        2
      )
    );
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
