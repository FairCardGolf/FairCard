#!/usr/bin/env node
/**
 * Removes only FCG Test seed data created by seed.mjs.
 *
 * Deletes (in order):
 * - league hole scores / scorecards for the seed league
 * - seed league events + memberships + league row
 * - tournament registrations + seed tournament
 * - golf_rounds for seed golfers at FCG Test
 * - clubhouse memberships for seed golfers
 * - seed golfers
 * - seed course layout (holes/tees cascade)
 * - issued_join_codes for seed player/competition codes (requires DB role that can DELETE)
 *
 * Does NOT:
 * - touch non-seed golfers, the existing "TEST 1" league, managers, or subscriptions
 * - send emails or change ADMIN_DATA_MODE
 *
 * Usage:
 *   DATABASE_URL=... FCG_TEST_CLUBHOUSE_ID=... CONFIRM_FCG_TEST_CLEANUP=1 \
 *     node scripts/fcg-test-seed/cleanup.mjs
 */
import {
  EMAIL_DOMAIN,
  FCG_TEST_CLUBHOUSE_ID,
  FCG_TEST_CLUBHOUSE_NAME,
  LAYOUT_NAME,
  LEAGUE_NAME,
  SEED_VERSION,
  TOURNAMENT_NAME,
  isSeedEmail,
} from "./constants.mjs";
import { withClient } from "./db.mjs";

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function main() {
  const local = process.env.LOCAL_SEED === "1";
  if (!local) {
    assert(
      process.env.CONFIRM_FCG_TEST_CLEANUP === "1",
      "Refusing: set CONFIRM_FCG_TEST_CLEANUP=1 to remove seed data."
    );
  }

  const report = await withClient(async (client) => {
    await client.query("begin");
    try {
      const clubhouseId = (
        process.env.FCG_TEST_CLUBHOUSE_ID || FCG_TEST_CLUBHOUSE_ID
      ).trim();
      const ch = await client.query(
        `select id, name from public.clubhouses where id = $1::uuid`,
        [clubhouseId]
      );
      assert(ch.rows.length === 1, "Clubhouse not found.");
      assert(
        ch.rows[0].name === FCG_TEST_CLUBHOUSE_NAME,
        `Refusing cleanup: expected ${FCG_TEST_CLUBHOUSE_NAME}.`
      );

      const golfers = await client.query(
        `select id, email, player_code, faircard_player_id
         from public.golfers
         where email ilike $1`,
        [`%.${SEED_VERSION.toLowerCase()}@${EMAIL_DOMAIN}`]
      );
      for (const g of golfers.rows) {
        assert(isSeedEmail(g.email), `Non-seed email matched: ${g.email}`);
      }
      const golferIds = golfers.rows.map((g) => g.id);

      const counts = {
        golfers: golferIds.length,
        scorecards: 0,
        holeScores: 0,
        leagueMemberships: 0,
        tournamentRegistrations: 0,
        golfRounds: 0,
        memberships: 0,
        issuedCodes: 0,
        leagues: 0,
        tournaments: 0,
        layouts: 0,
      };

      const league = await client.query(
        `select id, join_code from public.leagues
         where clubhouse_id = $1::uuid and name = $2`,
        [clubhouseId, LEAGUE_NAME]
      );
      if (league.rows.length) {
        const leagueId = league.rows[0].id;
        const sc = await client.query(
          `select id from public.league_scorecards where league_id = $1::uuid`,
          [leagueId]
        );
        counts.scorecards = sc.rows.length;
        if (sc.rows.length) {
          const hs = await client.query(
            `delete from public.league_hole_scores
             where scorecard_id = any($1::uuid[])`,
            [sc.rows.map((r) => r.id)]
          );
          counts.holeScores = hs.rowCount ?? 0;
          await client.query(
            `delete from public.league_scorecards where league_id = $1::uuid`,
            [leagueId]
          );
        }
        const lm = await client.query(
          `delete from public.league_memberships where league_id = $1::uuid`,
          [leagueId]
        );
        counts.leagueMemberships = lm.rowCount ?? 0;
        await client.query(
          `delete from public.league_events where league_id = $1::uuid`,
          [leagueId]
        );
        await client.query(`delete from public.leagues where id = $1::uuid`, [
          leagueId,
        ]);
        counts.leagues = 1;
        if (league.rows[0].join_code) {
          const del = await client.query(
            `delete from public.issued_join_codes where code = $1`,
            [league.rows[0].join_code]
          );
          counts.issuedCodes += del.rowCount ?? 0;
        }
      }

      const tournament = await client.query(
        `select id, join_code from public.tournaments
         where clubhouse_id = $1::uuid and name = $2`,
        [clubhouseId, TOURNAMENT_NAME]
      );
      if (tournament.rows.length) {
        const tid = tournament.rows[0].id;
        // Registrations restrict golfer delete — remove first
        const tr = await client.query(
          `delete from public.tournament_registrations where tournament_id = $1::uuid`,
          [tid]
        );
        counts.tournamentRegistrations = tr.rowCount ?? 0;
        await client.query(
          `delete from public.tournaments where id = $1::uuid`,
          [tid]
        );
        counts.tournaments = 1;
        if (tournament.rows[0].join_code) {
          const del = await client.query(
            `delete from public.issued_join_codes where code = $1`,
            [tournament.rows[0].join_code]
          );
          counts.issuedCodes += del.rowCount ?? 0;
        }
      }

      if (golferIds.length) {
        const gr = await client.query(
          `delete from public.golf_rounds
           where clubhouse_id = $1::uuid and golfer_id = any($2::uuid[])`,
          [clubhouseId, golferIds]
        );
        counts.golfRounds = gr.rowCount ?? 0;

        const mem = await client.query(
          `delete from public.clubhouse_memberships
           where clubhouse_id = $1::uuid and golfer_id = any($2::uuid[])`,
          [clubhouseId, golferIds]
        );
        counts.memberships = mem.rowCount ?? 0;

        // handicap_history is append-only via trigger; disable only for seed golfer cascade.
        await client.query(
          `alter table public.handicap_history disable trigger handicap_history_no_delete`
        );
        try {
          // Also clear any leftover league memberships by player_id
          await client.query(
            `delete from public.league_memberships where player_id = any($1::uuid[])`,
            [golferIds]
          );
          await client.query(
            `delete from public.tournament_registrations where golfer_id = any($1::uuid[])`,
            [golferIds]
          );
          await client.query(
            `delete from public.golfers where id = any($1::uuid[])`,
            [golferIds]
          );
        } finally {
          await client.query(
            `alter table public.handicap_history enable trigger handicap_history_no_delete`
          );
        }

        for (const g of golfers.rows) {
          if (g.player_code) {
            const del = await client.query(
              `delete from public.issued_join_codes where code = $1`,
              [g.player_code]
            );
            counts.issuedCodes += del.rowCount ?? 0;
          }
        }
      }

      const layout = await client.query(
        `select id from public.course_layouts
         where clubhouse_id = $1::uuid and name = $2`,
        [clubhouseId, LAYOUT_NAME]
      );
      if (layout.rows.length) {
        await client.query(
          `delete from public.course_layouts where id = $1::uuid`,
          [layout.rows[0].id]
        );
        counts.layouts = 1;
      }

      await client.query("commit");
      return { clubhouseId, seedVersion: SEED_VERSION, deleted: counts };
    } catch (err) {
      await client.query("rollback");
      throw err;
    }
  });

  console.log(JSON.stringify({ ok: true, report }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
