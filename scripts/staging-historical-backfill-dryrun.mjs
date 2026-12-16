#!/usr/bin/env node
/**
 * STAGING-ONLY dry-run of historical league → golf_rounds backfill + HCP recompute.
 *
 * Mirrors production inventory shape (eligible submitted individual cards not yet
 * linked by league_scorecard_id) using protected FCG Test seed data.
 *
 * SAFETY:
 * - Refuses any Supabase / production project host.
 * - Default mode is plan + compute deltas inside a transaction that ROLLS BACK.
 * - Set STAGING_DRY_RUN_COMMIT=1 only on an isolated staging DB to keep inserts
 *   for further inspection (still never production).
 *
 *   DATABASE_URL=postgresql:///faircard_staging_preprod?host=/var/run/postgresql \
 *     node scripts/staging-historical-backfill-dryrun.mjs
 */
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { computeFairCardDifferential } from "./fcg-test-seed/scoring.mjs";

const require = createRequire(import.meta.url);
const { Client } = require("pg");
const artifactsDir = "/opt/cursor/artifacts";

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function computeFairCardHandicapFromDifferentials(differentials, windowSize = 8) {
  const recent = differentials
    .filter((d) => Number.isFinite(d))
    .slice(0, windowSize);
  if (recent.length === 0) return null;
  const avg = recent.reduce((sum, d) => sum + d, 0) / recent.length;
  return Math.round(avg * 10) / 10;
}

function clampFairCardHandicap(value) {
  return Math.min(54, Math.max(-10, Math.round(value * 10) / 10));
}

function refuseProduction(url) {
  assert(url, "DATABASE_URL required");
  assert(
    !/supabase\.co|sbvhjfjrthnopnlagrkf|aws\.com|neon\.tech/i.test(url),
    "Refusing production / remote hosts — staging local DB only"
  );
}

async function main() {
  const url = process.env.DATABASE_URL;
  refuseProduction(url);
  const commit = process.env.STAGING_DRY_RUN_COMMIT === "1";

  const client = new Client({ connectionString: url });
  await client.connect();

  const report = {
    mode: commit ? "staging_commit" : "transaction_rollback",
    ranAt: new Date().toISOString(),
    inventory: {},
    proposedInserts: 0,
    proposedGolferRecalcs: 0,
    golferDeltas: [],
    risks: [],
    ok: false,
  };

  try {
    const inv = await client.query(`
      select
        count(*)::int as league_scorecard_count,
        count(*) filter (where status = 'submitted')::int as submitted_count,
        count(*) filter (where status = 'in_progress')::int as in_progress_count,
        count(*) filter (
          where scoring_mode = 'individual'
            and status in ('submitted','approved','locked','reviewed')
            and golfer_id is not null
            and gross_total is not null
        )::int as potentially_eligible,
        count(distinct golfer_id) filter (
          where scoring_mode = 'individual'
            and status in ('submitted','approved','locked','reviewed')
            and golfer_id is not null
            and gross_total is not null
            and not exists (
              select 1 from public.golf_rounds gr
              where gr.league_scorecard_id = league_scorecards.id
                and gr.voided_at is null
            )
        )::int as affected_golfers_missing_link
      from public.league_scorecards
    `);
    report.inventory.before = inv.rows[0];

    const missing = await client.query(`
      select
        ls.id as scorecard_id,
        ls.golfer_id,
        ls.league_id,
        ls.league_event_id,
        ls.gross_total,
        ls.net_total,
        ls.playing_handicap,
        ls.frozen_handicap_index,
        le.event_date,
        le.week_number,
        le.holes as event_holes,
        l.clubhouse_id,
        g.faircard_handicap as current_hcp,
        g.first_name,
        g.last_name
      from public.league_scorecards ls
      join public.league_events le on le.id = ls.league_event_id
      join public.leagues l on l.id = ls.league_id
      join public.golfers g on g.id = ls.golfer_id
      where ls.scoring_mode = 'individual'
        and ls.status in ('submitted','approved','locked','reviewed')
        and ls.golfer_id is not null
        and ls.gross_total is not null
        and not exists (
          select 1 from public.golf_rounds gr
          where gr.league_scorecard_id = ls.id
            and gr.voided_at is null
        )
      order by ls.golfer_id, le.event_date, ls.id
    `);

    report.inventory.eligibleMissingLink = missing.rows.length;
    report.inventory.affectedGolfers = new Set(
      missing.rows.map((r) => r.golfer_id)
    ).size;

    const tee = await client.query(`
      select ctr.course_rating, ctr.slope_rating
      from public.course_tee_ratings ctr
      join public.course_tees ct on ct.id = ctr.tee_id
      join public.course_layouts cl on cl.id = ct.layout_id
      where cl.name like '[TEST-SEED]%'
      limit 1
    `);
    assert(tee.rows.length > 0, "No [TEST-SEED] course tee ratings for differentials");
    const courseRating = Number(tee.rows[0].course_rating);
    const slopeRating = Number(tee.rows[0].slope_rating);
    assert(
      Number.isFinite(courseRating) && Number.isFinite(slopeRating),
      "Invalid tee ratings"
    );
    report.ratingsUsed = { courseRating, slopeRating };

    await client.query("begin");

    for (const row of missing.rows) {
      const frozen =
        row.frozen_handicap_index != null
          ? Number(row.frozen_handicap_index)
          : row.current_hcp != null
            ? Number(row.current_hcp)
            : 18;
      await client.query(
        `insert into public.league_event_handicap_snapshots (
           id, league_id, league_event_id, clubhouse_id, golfer_id,
           frozen_handicap_index, playing_handicap,
           course_rating, slope_rating, holes, is_substitute
         )
         select $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid,
                $6, $7, $8, $9, $10, false
         where not exists (
           select 1 from public.league_event_handicap_snapshots s
           where s.league_event_id = $3::uuid and s.golfer_id = $5::uuid
         )`,
        [
          randomUUID(),
          row.league_id,
          row.league_event_id,
          row.clubhouse_id,
          row.golfer_id,
          frozen,
          row.playing_handicap,
          courseRating,
          slopeRating,
          row.event_holes === 9 ? 9 : 18,
        ]
      );
    }

    const golferIds = [...new Set(missing.rows.map((r) => r.golfer_id))];
    const beforeHcp = new Map();
    if (golferIds.length) {
      const gq = await client.query(
        `select id, faircard_handicap, handicap_status, first_name, last_name
         from public.golfers where id = any($1::uuid[])`,
        [golferIds]
      );
      for (const g of gq.rows) {
        beforeHcp.set(g.id, {
          hcp:
            g.faircard_handicap == null ? null : Number(g.faircard_handicap),
          status: g.handicap_status,
          name: `${g.first_name} ${g.last_name}`,
        });
      }
    }

    let inserts = 0;
    for (const row of missing.rows) {
      const holes = row.event_holes === 9 ? 9 : 18;
      const diff = computeFairCardDifferential({
        adjustedGross: Number(row.gross_total),
        courseRating,
        slopeRating,
        holes,
      });
      const differential = diff.ok ? diff.differential : null;
      const frozen =
        row.frozen_handicap_index != null
          ? Number(row.frozen_handicap_index)
          : row.current_hcp != null
            ? Number(row.current_hcp)
            : null;

      const ins = await client.query(
        `insert into public.golf_rounds (
           id, golfer_id, clubhouse_id, league_event_id, league_scorecard_id,
           played_on, status, holes, gross_score, net_score, score_differential,
           course_rating, slope_rating, frozen_handicap_index, playing_handicap,
           counts_for_handicap, ineligibility_reason
         )
         select
           $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid,
           $6::date, 'completed', $7, $8, $9, $10,
           $11, $12, $13, $14,
           $15, $16
         where not exists (
           select 1 from public.golf_rounds gr
           where gr.league_scorecard_id = $5::uuid and gr.voided_at is null
         )
         returning id`,
        [
          randomUUID(),
          row.golfer_id,
          row.clubhouse_id,
          row.league_event_id,
          row.scorecard_id,
          row.event_date,
          holes,
          Number(row.gross_total),
          row.net_total == null ? null : Number(row.net_total),
          differential,
          courseRating,
          slopeRating,
          frozen,
          row.playing_handicap,
          differential != null,
          differential == null
            ? "Missing ratings or differential could not be computed"
            : "",
        ]
      );

      if (ins.rowCount > 0) {
        await client.query(
          `update public.league_scorecards
           set handicap_process_status = 'processed',
               handicap_processed_at = now(),
               updated_at = now()
           where id = $1::uuid`,
          [row.scorecard_id]
        );
        inserts += 1;
      }
    }
    report.proposedInserts = inserts;

    const deltas = [];
    for (const golferId of golferIds) {
      const before = beforeHcp.get(golferId);
      if (!before) continue;
      if (before.status === "official") {
        deltas.push({
          golferId,
          name: before.name,
          previous: before.hcp,
          next: null,
          delta: null,
          changed: false,
          skipped: "official",
        });
        continue;
      }

      const rounds = await client.query(
        `select score_differential
         from public.golf_rounds
         where golfer_id = $1::uuid
           and status = 'completed'
           and voided_at is null
           and counts_for_handicap = true
           and score_differential is not null
         order by played_on desc, created_at desc
         limit 20`,
        [golferId]
      );
      const diffs = rounds.rows.map((r) => Number(r.score_differential));
      const nextRaw = computeFairCardHandicapFromDifferentials(diffs, 8);
      const next = nextRaw == null ? null : clampFairCardHandicap(nextRaw);
      const changed = next != null && before.hcp !== next;

      if (changed) {
        await client.query(
          `insert into public.handicap_history (
             id, golfer_id, clubhouse_id, previous_handicap, new_handicap,
             source, reason
           ) values ($1::uuid, $2::uuid, $3::uuid, $4, $5,
                     'historical_recalculation', $6)`,
          [
            randomUUID(),
            golferId,
            missing.rows.find((r) => r.golfer_id === golferId)?.clubhouse_id,
            before.hcp,
            next,
            "Staging dry-run historical league backfill recompute",
          ]
        );

        await client.query(
          `update public.golfers
           set faircard_handicap = $2, updated_at = now()
           where id = $1::uuid`,
          [golferId, next]
        );
      }

      deltas.push({
        golferId,
        name: before.name,
        previous: before.hcp,
        next,
        delta:
          next == null || before.hcp == null
            ? null
            : Math.round((next - before.hcp) * 10) / 10,
        changed,
        differentialCount: diffs.length,
      });
    }

    report.golferDeltas = deltas.sort(
      (a, b) => Math.abs(b.delta ?? 0) - Math.abs(a.delta ?? 0)
    );
    report.proposedGolferRecalcs = deltas.filter((d) => d.changed).length;
    const changedOnly = deltas.filter((d) => d.changed);
    report.summary = {
      eligibleCardsProcessed: inserts,
      golfersTouched: golferIds.length,
      golfersChanged: report.proposedGolferRecalcs,
      golfersUnchanged: deltas.filter((d) => !d.changed).length,
      maxAbsDelta: Math.max(0, ...deltas.map((d) => Math.abs(d.delta ?? 0))),
      avgAbsDelta:
        changedOnly.length === 0
          ? 0
          : Math.round(
              (changedOnly.reduce((s, d) => s + Math.abs(d.delta ?? 0), 0) /
                changedOnly.length) *
                100
            ) / 100,
    };

    report.risks = [
      "Production must apply additive migrations before any backfill.",
      "Eligibility must include status=submitted (production uses submitted).",
      "Do not rewrite historical competition nets or locked snapshots.",
      "Official handicap_status golfers are skipped by the engine.",
      "Idempotent unique index on active league_scorecard_id prevents double inserts.",
      "Rollback: void newly inserted rounds; restore HCP from handicap_history / PITR.",
    ];

    // Post-state probe inside the open transaction
    const after = await client.query(`
      select
        count(*) filter (where league_scorecard_id is not null and voided_at is null)::int
          as league_linked_rounds,
        count(distinct golfer_id) filter (
          where league_scorecard_id is not null and voided_at is null
        )::int as golfers_with_league_rounds
      from public.golf_rounds
    `);
    report.inventory.afterInTxn = after.rows[0];

    if (commit) {
      await client.query("commit");
      report.transaction = "committed_on_staging_only";
    } else {
      await client.query("rollback");
      report.transaction = "rolled_back";
    }
    report.ok = true;
  } catch (err) {
    await client.query("rollback").catch(() => {});
    report.ok = false;
    report.error = err instanceof Error ? err.message : String(err);
    mkdirSync(artifactsDir, { recursive: true });
    writeFileSync(
      join(artifactsDir, "staging-historical-backfill-dryrun.json"),
      JSON.stringify(report, null, 2)
    );
    throw err;
  } finally {
    await client.end();
  }

  mkdirSync(artifactsDir, { recursive: true });
  const outPath = join(artifactsDir, "staging-historical-backfill-dryrun.json");
  writeFileSync(outPath, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  console.log(`Wrote ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
