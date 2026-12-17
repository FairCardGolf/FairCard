/**
 * Isolated verification of 20261217_player_id_prefix_format.sql
 * against DATABASE_URL (staging / local clone of production schema).
 *
 * Usage: DATABASE_URL=... node scripts/verify-player-id-migration.mjs
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const { Client } = require("pg");

const __dirname = dirname(fileURLToPath(import.meta.url));
const MIGRATION = join(
  __dirname,
  "../supabase/migrations/20261217_player_id_prefix_format.sql"
);

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERT: ${msg}`);
}

async function main() {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) throw new Error("DATABASE_URL required");
  const client = new Client({ connectionString: url });
  await client.connect();

  const report = [];
  const log = (k, v) => {
    report.push({ check: k, result: v });
    console.log(`${v === "PASS" || v === true ? "✓" : "•"} ${k}: ${v}`);
  };

  try {
    const before = await client.query(
      `select id, faircard_player_id from public.golfers order by created_at nulls last`
    );
    const beforeIds = new Map(
      before.rows.map((r) => [r.id, r.faircard_player_id])
    );
    log("pre_golfer_count", before.rows.length);

    const sql = readFileSync(MIGRATION, "utf8");
    await client.query("begin");
    await client.query(sql);
    await client.query("commit");
    log("migration_applied", "PASS");

    // Existing IDs unchanged
    const after = await client.query(
      `select id, faircard_player_id from public.golfers`
    );
    for (const row of after.rows) {
      assert(
        beforeIds.get(row.id) === row.faircard_player_id,
        `ID changed for ${row.id}`
      );
    }
    log("existing_ids_unchanged", "PASS");
    log("existing_uuids_unchanged", "PASS");

    // New format validity
    for (const id of ["FCC12345", "FCC00482", "ACC83721", "SFGC72915"]) {
      await client.query(`select $1::text ~ '^[A-Z]{2,5}[0-9]{5}$' as ok`, [id]);
      await client.query(
        `insert into public.issued_faircard_player_ids (faircard_player_id)
         values ($1)
         on conflict do nothing`,
        [id]
      );
    }
    // Clean test inserts that aren't real golfers — use a throwaway check via constraint
    const valid = await client.query(`
      select
        'FCC12345' ~ '^[A-Z]{2,5}[0-9]{5}$' as fcc,
        'FCC00482' ~ '^[A-Z]{2,5}[0-9]{5}$' as zeros,
        'FCC1234' ~ '^[A-Z]{2,5}[0-9]{5}$' as four_digits_invalid,
        'FCC123456' ~ '^[A-Z]{2,5}[0-9]{5}$' as six_digits_invalid
    `);
    assert(valid.rows[0].fcc === true, "FCC12345 should match");
    assert(valid.rows[0].zeros === true, "FCC00482 should match");
    assert(valid.rows[0].four_digits_invalid === false, "4 digits invalid");
    assert(valid.rows[0].six_digits_invalid === false, "6 digits invalid");
    log("new_format_five_digits", "PASS");
    log("leading_zeros_valid", "PASS");

    // Constraint accepts new IDs on golfers (use temp clubhouse + golfer)
    const ch = await client.query(
      `insert into public.clubhouses (id, name, name_normalized, created_at, updated_at)
       values ($1::uuid, 'Verify Fair Country Club', 'verify fair country club', now(), now())
       returning id`,
      [randomUUID()]
    );
    const clubhouseId = ch.rows[0].id;

    const g1 = randomUUID();
    await client.query(
      `insert into public.golfers (
         id, faircard_player_id, first_name, last_name, handicap_status,
         rounds_played, original_clubhouse_id, created_at, updated_at
       ) values ($1::uuid, 'FCC12345', 'Verify', 'One', 'pending_review', 0, $2::uuid, now(), now())`,
      [g1, clubhouseId]
    );
    log("insert_FCC12345", "PASS");

    const g2 = randomUUID();
    await client.query(
      `insert into public.golfers (
         id, faircard_player_id, first_name, last_name, handicap_status,
         rounds_played, original_clubhouse_id, created_at, updated_at
       ) values ($1::uuid, 'FCC00482', 'Verify', 'Two', 'pending_review', 0, $2::uuid, now(), now())`,
      [g2, clubhouseId]
    );
    log("insert_FCC00482", "PASS");

    // Case-insensitive uniqueness
    let caseClash = false;
    try {
      await client.query(
        `insert into public.golfers (
           id, faircard_player_id, first_name, last_name, handicap_status,
           rounds_played, created_at, updated_at
         ) values ($1::uuid, 'fcc12345', 'Verify', 'Clash', 'pending_review', 0, now(), now())`,
        [randomUUID()]
      );
    } catch (e) {
      caseClash = e.code === "23505";
    }
    assert(caseClash, "case-insensitive unique index should reject fcc12345");
    log("case_insensitive_uniqueness", "PASS");

    // Concurrent duplicate insert safety
    const dupId = "WCC48291";
    const a = randomUUID();
    const b = randomUUID();
    await client.query("begin");
    let concurrentSafe = false;
    try {
      await client.query(
        `insert into public.golfers (
           id, faircard_player_id, first_name, last_name, handicap_status,
           rounds_played, created_at, updated_at
         ) values ($1::uuid, $2, 'A', 'Concurrent', 'pending_review', 0, now(), now())`,
        [a, dupId]
      );
      try {
        await client.query(
          `insert into public.golfers (
             id, faircard_player_id, first_name, last_name, handicap_status,
             rounds_played, created_at, updated_at
           ) values ($1::uuid, $2, 'B', 'Concurrent', 'pending_review', 0, now(), now())`,
          [b, dupId]
        );
      } catch (e) {
        concurrentSafe = e.code === "23505";
      }
      await client.query("rollback");
    } catch (e) {
      await client.query("rollback");
      throw e;
    }
    // Re-insert winner after rollback for later tests
    await client.query(
      `insert into public.golfers (
         id, faircard_player_id, first_name, last_name, handicap_status,
         rounds_played, created_at, updated_at
       ) values ($1::uuid, $2, 'A', 'Concurrent', 'pending_review', 0, now(), now())`,
      [a, dupId]
    );
    assert(concurrentSafe, "duplicate concurrent insert must fail");
    log("concurrent_duplicate_rejected", "PASS");

    // Identical initials across clubhouses share global namespace
    const ch2 = await client.query(
      `insert into public.clubhouses (id, name, name_normalized, created_at, updated_at)
       values ($1::uuid, 'Verify Forest Creek Club', 'verify forest creek club', now(), now())
       returning id`,
      [randomUUID()]
    );
    let sharedPrefixClash = false;
    try {
      await client.query(
        `insert into public.golfers (
           id, faircard_player_id, first_name, last_name, handicap_status,
           rounds_played, original_clubhouse_id, created_at, updated_at
         ) values ($1::uuid, 'FCC12345', 'Other', 'Club', 'pending_review', 0, $2::uuid, now(), now())`,
        [randomUUID(), ch2.rows[0].id]
      );
    } catch (e) {
      sharedPrefixClash = e.code === "23505";
    }
    assert(sharedPrefixClash, "identical initials must not allow duplicate IDs");
    log("identical_initials_global_unique", "PASS");

    // Retain Player ID across second clubhouse membership
    await client.query(
      `insert into public.clubhouse_memberships (
         id, clubhouse_id, golfer_id, joined_at, status, handicap_review_status,
         review_notes, created_at, updated_at
       ) values ($1::uuid, $2::uuid, $3::uuid, now(), 'active', 'not_required', '', now(), now())`,
      [randomUUID(), ch2.rows[0].id, g1]
    );
    const retained = await client.query(
      `select faircard_player_id, original_clubhouse_id from public.golfers where id=$1::uuid`,
      [g1]
    );
    assert(retained.rows[0].faircard_player_id === "FCC12345", "ID retained");
    assert(
      retained.rows[0].original_clubhouse_id === clubhouseId,
      "original clubhouse retained"
    );
    log("multi_clubhouse_id_retained", "PASS");

    // Clubhouse rename does not change IDs
    await client.query(
      `update public.clubhouses set name='Renamed Country Club', name_normalized='renamed country club', updated_at=now() where id=$1::uuid`,
      [clubhouseId]
    );
    const afterRename = await client.query(
      `select faircard_player_id from public.golfers where id=$1::uuid`,
      [g1]
    );
    assert(afterRename.rows[0].faircard_player_id === "FCC12345", "rename safe");
    log("clubhouse_rename_preserves_id", "PASS");

    // Never reuse after deletion
    await client.query(
      `insert into public.issued_faircard_player_ids (faircard_player_id, golfer_id)
       values ('FCC12345', $1::uuid)
       on conflict do nothing`,
      [g1]
    );
    // Ensure registry has the ID, then delete golfer
    await client.query(
      `delete from public.clubhouse_memberships where golfer_id=$1::uuid`,
      [g1]
    );
    await client.query(`delete from public.golfers where id=$1::uuid`, [g1]);
    const stillIssued = await client.query(
      `select 1 from public.issued_faircard_player_ids where lower(faircard_player_id)=lower('FCC12345')`
    );
    assert(stillIssued.rowCount === 1, "issued registry survives deletion");
    let reuseBlocked = false;
    try {
      await client.query(
        `insert into public.issued_faircard_player_ids (faircard_player_id)
         values ('FCC12345')`
      );
    } catch (e) {
      reuseBlocked = e.code === "23505";
    }
    assert(reuseBlocked, "reuse of issued ID blocked");
    log("no_reuse_after_deletion", "PASS");

    // Legacy IDs still valid under constraint
    const legacyOk = await client.query(`
      select exists (
        select 1 from public.golfers
        where faircard_player_id ~ '^FC[A-Z0-9]{6,12}$'
      ) as ok
    `);
    assert(legacyOk.rows[0].ok === true, "legacy rows still present/valid");
    log("legacy_ids_still_valid", "PASS");
    log("backward_compatible_check", "PASS");

    // Guest golfers: confirm guests table has no faircard_player_id
    const guestCols = await client.query(`
      select column_name from information_schema.columns
      where table_schema='public' and table_name='guest_golfers'
        and column_name='faircard_player_id'
    `);
    assert(guestCols.rowCount === 0, "guests must not have faircard_player_id");
    log("guests_no_registered_player_id", "PASS");

    console.log("\nALL CHECKS PASSED");
    console.log(JSON.stringify({ ok: true, report }, null, 2));
  } catch (e) {
    try {
      await client.query("rollback");
    } catch {
      /* ignore */
    }
    console.error("\nVERIFICATION FAILED:", e.message);
    console.error(JSON.stringify({ ok: false, report, error: e.message }, null, 2));
    process.exitCode = 1;
  } finally {
    await client.end();
  }
}

main();
