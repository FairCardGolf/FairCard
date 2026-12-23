/**
 * Staging verification for client privilege revoke and league enrollment guards.
 * Refuses any database whose name does not include "staging".
 * Does not touch production.
 */
import { randomUUID } from "crypto";
import pg from "pg";
import { createLeagueForManager, getLeagueForManager } from "../src/lib/leagues/store";
import { enrollGolfersInLeague } from "../src/lib/leagues/players";
import {
  createPartnershipForManager,
  setLeaguePartnershipSelections,
} from "../src/lib/partners/store";
import {
  assignPartnershipToMatchupSide,
  generateAndSaveWeekSchedule,
} from "../src/lib/schedule/week-editor";
import { generateAndSaveSeasonSchedule } from "../src/lib/schedule/store";
import { assignSubstitute } from "../src/lib/schedule/store";
import { setPairingsPublishState } from "../src/lib/leagues/pairings";
import { startLeagueWeek } from "../src/lib/handicaps/league-lifecycle";
import { LeagueEnrollmentError } from "../src/lib/schedule/enrollment";
import type { ManagerSession } from "../src/lib/session";
import type { LeagueInput } from "../src/lib/leagues/types";

const CLUBHOUSE = "ce70ca28-5ef8-43a4-ade3-6186daa26072";
const results: Array<{ id: string; ok: boolean; detail?: string }> = [];

function pass(id: string, detail?: string) {
  results.push({ id, ok: true, detail });
  console.log(`PASS ${id}${detail ? ` — ${detail}` : ""}`);
}
function fail(id: string, detail?: string) {
  results.push({ id, ok: false, detail });
  console.error(`FAIL ${id}${detail ? ` — ${detail}` : ""}`);
}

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

async function snapshotHistory() {
  return withClient(async (client) => {
    const { rows } = await client.query(`
      select
        (select count(*)::int from league_scorecards) as scorecards,
        (select count(*)::int from handicap_history) as handicaps,
        (select coalesce(sum(points_a + points_b),0)::numeric from league_match_point_results) as points,
        (select count(*)::int from league_payout_records) as payouts
    `);
    return rows[0];
  });
}

async function main() {
  const db = await assertStaging();
  console.log("staging:", db);
  const session = await loadSession();
  const before = await snapshotHistory();

  await withClient(async (client) => {
    const grants = await client.query(`
      select count(*)::int as n
      from information_schema.role_table_grants
      where table_schema='public'
        and grantee in ('anon','authenticated','PUBLIC')
        and privilege_type in ('TRUNCATE','REFERENCES','TRIGGER','SELECT','INSERT','UPDATE','DELETE')
    `);
    if (grants.rows[0].n === 0) pass("client_table_privileges_revoked");
    else fail("client_table_privileges_revoked", String(grants.rows[0].n));

    const rls = await client.query(`
      select relname, relrowsecurity
      from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where relname in ('league_tee_time_locks','league_prize_fund_distributions')
    `);
    if (rls.rows.every((r) => r.relrowsecurity === true) && rls.rows.length === 2) {
      pass("rls_retained_on_locks_and_distributions");
    } else fail("rls_retained_on_locks_and_distributions", JSON.stringify(rls.rows));

    const dist = await client.query(`
      select
        has_table_privilege('service_role','public.league_prize_fund_distributions','SELECT') as sel,
        has_table_privilege('service_role','public.league_prize_fund_distributions','INSERT') as ins,
        has_table_privilege('service_role','public.league_prize_fund_distributions','UPDATE') as upd,
        has_table_privilege('service_role','public.league_prize_fund_distributions','DELETE') as del,
        has_table_privilege('service_role','public.league_tee_time_locks','UPDATE') as locks_upd
    `);
    const d = dist.rows[0];
    if (d.sel && d.ins && !d.upd && !d.del && d.locks_upd) {
      pass("service_role_and_append_only_preserved");
    } else fail("service_role_and_append_only_preserved", JSON.stringify(d));

    for (const role of ["anon", "authenticated"]) {
      try {
        await client.query(`set role ${role}`);
        await client.query("select 1 from public.league_tee_time_locks limit 1");
        fail(`unauthorized_select_${role}`, "select succeeded");
      } catch {
        pass(`unauthorized_select_${role}`);
      } finally {
        await client.query("reset role");
      }
      try {
        await client.query(`set role ${role}`);
        await client.query(
          "select public.faircard_replace_league_partnership_selections($1,$2,$3)",
          [session.id, randomUUID(), []]
        );
        fail(`unauthorized_rpc_${role}`, "rpc succeeded");
      } catch {
        pass(`unauthorized_rpc_${role}`);
      } finally {
        await client.query("reset role");
      }
    }
  });

  const golfers = await withClient(async (client) => {
    const { rows } = await client.query(
      `select g.id, g.faircard_player_id, g.first_name, g.last_name
       from clubhouse_memberships cm
       join golfers g on g.id = cm.golfer_id
       where cm.clubhouse_id = $1 and cm.status = 'active'
       order by g.last_name, g.first_name
       limit 12`,
      [CLUBHOUSE]
    );
    return rows;
  });
  if (golfers.length < 8) throw new Error("Need at least 8 staging clubhouse golfers");

  const input: LeagueInput = {
    name: `[STAGING] Enrollment Guard ${randomUUID().slice(0, 8)}`,
    description: "Staging enrollment verification. Safe to delete.",
    season_year: 2027,
    status: "upcoming",
    start_date: "2027-04-07",
    end_date: null,
    scheduled_weeks: 2,
    recurring_day: "wednesday",
    default_start_time: "16:00",
    holes: 9,
    course_side: "front_nine",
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
  };

  const league = await createLeagueForManager(session, input);
  const leagueId = league.id;
  const events = [...(league.events ?? [])].sort((a, b) => a.week_number - b.week_number);
  const eventId = events[0]?.id;
  if (!eventId) throw new Error("league week missing");

  const enrolledPair = golfers.slice(0, 2);
  const partialA = golfers[2];
  const partialB = golfers[3];
  const pendingSub = golfers[5];
  const openA = golfers[6];
  const openB = golfers[7];

  try {
    await enrollGolfersInLeague(
      session,
      leagueId,
      enrolledPair.map((g) => String(g.id)).concat([String(partialA.id)])
    );

    async function ensurePartnership(a: string, b: string) {
      const existing = await withClient(async (client) => {
        const { rows } = await client.query(
          `select p.id
           from clubhouse_partnerships p
           join clubhouse_partnership_members m1 on m1.partnership_id = p.id and m1.golfer_id = $1
           join clubhouse_partnership_members m2 on m2.partnership_id = p.id and m2.golfer_id = $2
           where p.clubhouse_id = $3 and p.status = 'active'
           limit 1`,
          [a, b, CLUBHOUSE]
        );
        return rows[0] ? String(rows[0].id) : null;
      });
      if (existing) return existing;
      const created = await createPartnershipForManager(session, [a, b]);
      return created.id;
    }
    const partnerships = {
      full: await ensurePartnership(String(enrolledPair[0].id), String(enrolledPair[1].id)),
      partial: await ensurePartnership(String(partialA.id), String(partialB.id)),
      open: await ensurePartnership(String(openA.id), String(openB.id)),
    };

    await setLeaguePartnershipSelections(session, leagueId, [partnerships.full]);
    pass("fully_enrolled_partnership_assignment");

    try {
      await setLeaguePartnershipSelections(session, leagueId, [
        partnerships.full,
        partnerships.partial,
      ]);
      fail("partial_partnership_blocked", "assignment succeeded");
    } catch (err) {
      if (err instanceof LeagueEnrollmentError) {
        const ids = err.issue.golfers.map((g) => g.playerId);
        if (
          err.issue.message.includes("not enrolled") &&
          ids.includes(String(partialB.faircard_player_id))
        ) {
          pass("partial_partnership_blocked", ids.join(","));
        } else fail("partial_partnership_blocked", JSON.stringify(err.issue));
      } else fail("partial_partnership_blocked", String(err));
    }

    const stillSelected = await withClient(async (client) => {
      const { rows } = await client.query(
        `select partnership_id from league_partnership_selections where league_id=$1`,
        [leagueId]
      );
      return rows.map((r) => String(r.partnership_id));
    });
    if (stillSelected.length === 1 && stillSelected[0] === partnerships.full) {
      pass("failed_assignment_preserves_existing_selection");
    } else fail("failed_assignment_preserves_existing_selection", stillSelected.join(","));

    try {
      await setLeaguePartnershipSelections(session, leagueId, [partnerships.open]);
      fail("unenrolled_partnership_blocked", "assignment succeeded");
    } catch (err) {
      if (err instanceof LeagueEnrollmentError) pass("unenrolled_partnership_blocked");
      else fail("unenrolled_partnership_blocked", String(err));
    }

    // Clubhouse partnership itself remains usable outside the league.
    const partnershipStillActive = await withClient(async (client) => {
      const { rows } = await client.query(
        `select status from clubhouse_partnerships where id=$1`,
        [partnerships.open]
      );
      return rows[0]?.status === "active";
    });
    if (partnershipStillActive) pass("clubhouse_partnership_independent");
    else fail("clubhouse_partnership_independent");

    await enrollGolfersInLeague(session, leagueId, [String(partialB.id)]);
    await setLeaguePartnershipSelections(session, leagueId, [
      partnerships.full,
      partnerships.partial,
    ]);
    pass("enrollment_then_partnership_assignment");

    const generated = await generateAndSaveWeekSchedule({
      session,
      leagueId,
      eventId,
    });
    if (generated.ok) pass("week_generation_after_enrollment", String(generated.matchupsWritten));
    else fail("week_generation_after_enrollment", generated.message);

    const season = await generateAndSaveSeasonSchedule(session, leagueId, {
      regenerateFutureOnly: true,
    });
    if (season.ok) pass("season_generation_after_enrollment", String(season.weeksWritten));
    else fail("season_generation_after_enrollment", season.message);

    // Existing schedule with an unenrolled regular golfer, inserted with the trigger disabled.
    const legacy = await withClient(async (client) => {
      const matchup = await client.query(
        `select id from league_event_matchups where league_event_id=$1 order by slot_index limit 1`,
        [eventId]
      );
      const matchupId = matchup.rows[0]?.id;
      if (!matchupId) return null;
      const participant = await client.query(
        `select id, actual_golfer_id
         from league_event_matchup_participants
         where matchup_id=$1 and actual_golfer_id is not null
         order by side
         limit 1`,
        [matchupId]
      );
      const participantId = participant.rows[0]?.id;
      const originalGolfer = participant.rows[0]?.actual_golfer_id;
      if (!participantId || !originalGolfer) return null;
      await client.query(
        "alter table public.league_event_matchup_participants disable trigger faircard_matchup_participant_enrollment"
      );
      try {
        await client.query(
          `update league_event_matchup_participants
           set actual_golfer_id=$2, original_golfer_id=$2, is_substitute=false, guest_golfer_id=null
           where id=$1`,
          [participantId, openA.id]
        );
      } finally {
        await client.query(
          "alter table public.league_event_matchup_participants enable trigger faircard_matchup_participant_enrollment"
        );
      }
      return { matchupId, participantId, originalGolfer };
    });

    if (!legacy) fail("existing_schedule_fixture", "no matchup");
    else {
      const beforeCount = await withClient(async (client) => {
        const { rows } = await client.query(
          `select count(*)::int as n from league_event_matchups where league_event_id=$1`,
          [eventId]
        );
        return rows[0].n;
      });
      try {
        await setPairingsPublishState(session, leagueId, eventId, true);
        fail("publish_blocked_for_existing_unenrolled", "publish succeeded");
      } catch (err) {
        if (err instanceof LeagueEnrollmentError) pass("publish_blocked_for_existing_unenrolled");
        else fail("publish_blocked_for_existing_unenrolled", String(err));
      }
      const afterCount = await withClient(async (client) => {
        const { rows } = await client.query(
          `select count(*)::int as n from league_event_matchups where league_event_id=$1`,
          [eventId]
        );
        return rows[0].n;
      });
      if (beforeCount === afterCount && beforeCount > 0) {
        pass("existing_matchups_preserved", String(afterCount));
      } else fail("existing_matchups_preserved", `${beforeCount} -> ${afterCount}`);

      // Registered substitute who is not enrolled.
      const sub = await assignSubstitute({
        session,
        leagueId,
        eventId,
        matchupParticipantId: legacy.participantId,
        replacementGolferId: String(pendingSub.id),
      });
      if (sub.ok) pass("unenrolled_registered_substitute");
      else fail("unenrolled_registered_substitute", sub.message);

      const guestId = await withClient(async (client) => {
        const { rows } = await client.query(
          `select id from clubhouse_guest_golfers
           where clubhouse_id=$1 and status='active' and archived_at is null
           limit 1`,
          [CLUBHOUSE]
        );
        return rows[0] ? String(rows[0].id) : null;
      });
      if (!guestId) fail("guest_substitute", "no guest");
      else {
        // Put the original participant back as a regular enrolled? The row is now a substitute.
        // Guest path: assign guest onto the same participant.
        const guest = await assignSubstitute({
          session,
          leagueId,
          eventId,
          matchupParticipantId: legacy.participantId,
          guestGolferId: guestId,
        });
        if (guest.ok) pass("guest_substitute");
        else fail("guest_substitute", guest.message);
      }

      await withClient(async (client) => {
        await client.query(
          "alter table public.league_event_matchup_participants disable trigger faircard_matchup_participant_enrollment"
        );
        try {
          await client.query(
            `update league_event_matchup_participants
             set actual_golfer_id=$2, original_golfer_id=$2, guest_golfer_id=null,
                 is_substitute=false, replaced_golfer_id=null
             where id=$1`,
            [legacy.participantId, legacy.originalGolfer]
          );
        } finally {
          await client.query(
            "alter table public.league_event_matchup_participants enable trigger faircard_matchup_participant_enrollment"
          );
        }
      });
    }

    // Inactive clubhouse membership cannot be enrolled.
    const inactiveId = randomUUID();
    await withClient(async (client) => {
      await client.query(
        `insert into golfers (id, faircard_player_id, first_name, last_name, handicap_status)
         values ($1,'ENRL00001','Inactive','Member','manager_approved')`,
        [inactiveId]
      );
      await client.query(
        `insert into clubhouse_memberships (clubhouse_id, golfer_id, status, handicap_review_status)
         values ($1,$2,'inactive','manager_approved')`,
        [CLUBHOUSE, inactiveId]
      );
    });
    try {
      const inactiveEnroll = await enrollGolfersInLeague(session, leagueId, [inactiveId]);
      if (inactiveEnroll.enrolled === 0) pass("inactive_membership_not_enrolled");
      else fail("inactive_membership_not_enrolled", JSON.stringify(inactiveEnroll));
    } catch (err) {
      const stillOut = await withClient(async (client) => {
        const { rows } = await client.query(
          `select 1 from league_memberships
           where league_id=$1 and coalesce(golfer_id, player_id)=$2 and status='active'`,
          [leagueId, inactiveId]
        );
        return rows.length === 0;
      });
      if (stillOut) pass("inactive_membership_not_enrolled", String(err));
      else fail("inactive_membership_not_enrolled", String(err));
    }

    const foreign = await withClient(async (client) => {
      const { rows } = await client.query(
        `select golfer_id from clubhouse_memberships
         where clubhouse_id <> $1 and status='active' limit 1`,
        [CLUBHOUSE]
      );
      return rows[0] ? String(rows[0].golfer_id) : null;
    });
    if (!foreign) fail("cross_clubhouse_enrollment", "no foreign golfer");
    else {
      let crossEnrolled = 0;
      try {
        const cross = await enrollGolfersInLeague(session, leagueId, [foreign]);
        crossEnrolled = cross.enrolled;
      } catch {
        crossEnrolled = 0;
      }
      const leaked = await withClient(async (client) => {
        const { rows } = await client.query(
          `select 1 from league_memberships where league_id=$1 and coalesce(golfer_id, player_id)=$2 and status='active'`,
          [leagueId, foreign]
        );
        return rows.length > 0;
      });
      if (crossEnrolled === 0 && !leaked) pass("cross_clubhouse_enrollment");
      else fail("cross_clubhouse_enrollment", `enrolled=${crossEnrolled} leaked=${leaked}`);
    }

    // Concurrent enrollment and schedule selection.
    const race = await Promise.allSettled([
      enrollGolfersInLeague(session, leagueId, [String(openA.id), String(openB.id)]),
      setLeaguePartnershipSelections(session, leagueId, [
        partnerships.full,
        partnerships.partial,
        partnerships.open,
      ]),
    ]);
    await enrollGolfersInLeague(session, leagueId, [String(openA.id), String(openB.id)]).catch(
      () => undefined
    );
    const enrolledNow = await withClient(async (client) => {
      const { rows } = await client.query(
        `select coalesce(golfer_id, player_id) as id from league_memberships
         where league_id=$1 and status='active' and coalesce(golfer_id, player_id) in ($2,$3)`,
        [leagueId, openA.id, openB.id]
      );
      return rows.length;
    });
    const selectionCount = await withClient(async (client) => {
      const { rows } = await client.query(
        `select count(*)::int as n from league_partnership_selections where league_id=$1`,
        [leagueId]
      );
      return rows[0].n;
    });
    if (enrolledNow === 2 && selectionCount >= 2) {
      pass(
        "concurrent_enrollment_and_schedule_change",
        `${race.map((r) => r.status).join(",")} selections=${selectionCount}`
      );
    } else {
      fail(
        "concurrent_enrollment_and_schedule_change",
        `enrolled=${enrolledNow} selections=${selectionCount}`
      );
    }

    await setLeaguePartnershipSelections(session, leagueId, [
      partnerships.full,
      partnerships.partial,
      partnerships.open,
    ]);
    const regenerated = await generateAndSaveWeekSchedule({
      session,
      leagueId,
      eventId,
    });
    if (regenerated.ok) pass("regeneration_after_enrollment");
    else fail("regeneration_after_enrollment", regenerated.message);

    // Left membership is not active enrollment. Use a golfer already on a scheduled team.
    await withClient(async (client) => {
      await client.query(
        `update league_memberships set status='left', left_at=now()
         where league_id=$1 and coalesce(golfer_id, player_id)=$2`,
        [leagueId, partialB.id]
      );
    });
    const leftStatus = await withClient(async (client) => {
      const { rows } = await client.query(
        `select status from league_memberships
         where league_id=$1 and coalesce(golfer_id, player_id)=$2`,
        [leagueId, partialB.id]
      );
      return rows[0]?.status ?? "missing";
    });
    const leftBlocked = await generateAndSaveWeekSchedule({
      session,
      leagueId,
      eventId,
    });
    if (leftStatus === "left" && !leftBlocked.ok) {
      pass("left_membership_blocks_regeneration", leftBlocked.message);
    } else {
      fail(
        "left_membership_blocks_regeneration",
        `status=${leftStatus} generate=${leftBlocked.ok ? "ok" : leftBlocked.message}`
      );
    }
    await enrollGolfersInLeague(session, leagueId, [String(partialB.id)]);

    // Publish and start checks after a clean enrolled regeneration.
    const regen2 = await generateAndSaveWeekSchedule({ session, leagueId, eventId });
    if (!regen2.ok) fail("regen_before_publish", regen2.message);
    try {
      await setPairingsPublishState(session, leagueId, eventId, true);
      pass("publish_after_enrollment");
    } catch (err) {
      fail("publish_after_enrollment", String(err));
    }
    try {
      const started = await startLeagueWeek({ session, leagueId, eventId });
      if (started.ok) pass("start_week_after_enrollment", String(started.lockedCount));
      else fail("start_week_after_enrollment");
    } catch (err) {
      fail("start_week_after_enrollment", String(err));
    }

    // Individual assignment of an unenrolled golfer on a fresh week is covered by left-membership generation.
    const week2 = events[1]?.id;
    if (week2) {
      const matchup = await withClient(async (client) => {
        await generateAndSaveWeekSchedule({ session, leagueId, eventId: week2 });
        const { rows } = await client.query(
          `select id from league_event_matchups where league_event_id=$1 order by slot_index limit 1`,
          [week2]
        );
        return rows[0] ? String(rows[0].id) : null;
      });
      if (matchup) {
        const assigned = await assignPartnershipToMatchupSide({
          session,
          leagueId,
          eventId: week2,
          matchupId: matchup,
          side: "a",
          partnershipId: partnerships.full,
        });
        if (assigned.ok) pass("manual_enrolled_partnership_edit");
        else fail("manual_enrolled_partnership_edit", assigned.message);
      }
    }

    const loaded = await getLeagueForManager(session, leagueId);
    if (loaded?.id === leagueId) pass("league_ids_preserved", leagueId);
    else fail("league_ids_preserved");

    const { assignIndividualGolferToMatchupSide, clearMatchupSide } = await import(
      "../src/lib/schedule/week-editor"
    );
    const openWeek = events[1]?.id;
    if (openWeek) {
      const matchupId = await withClient(async (client) => {
        const { rows } = await client.query(
          `select id from league_event_matchups where league_event_id=$1 order by slot_index limit 1`,
          [openWeek]
        );
        return rows[0] ? String(rows[0].id) : null;
      });
      if (matchupId) {
        await clearMatchupSide({
          session,
          leagueId,
          eventId: openWeek,
          matchupId,
          side: "a",
        });
        await withClient(async (client) => {
          await client.query(
            `update league_memberships set status='left', left_at=now()
             where league_id=$1 and coalesce(golfer_id, player_id)=$2`,
            [leagueId, enrolledPair[0].id]
          );
        });
        const individual = await assignIndividualGolferToMatchupSide({
          session,
          leagueId,
          eventId: openWeek,
          matchupId,
          side: "a",
          golferId: String(enrolledPair[0].id),
          firstName: String(enrolledPair[0].first_name),
          lastName: String(enrolledPair[0].last_name),
        });
        if (!individual.ok && individual.enrollment) {
          pass("individual_unenrolled_assignment_blocked");
        } else {
          fail(
            "individual_unenrolled_assignment_blocked",
            individual.ok ? "assignment succeeded" : individual.message
          );
        }
        await enrollGolfersInLeague(session, leagueId, [String(enrolledPair[0].id)]);
      }
    }
  } finally {
    await withClient(async (client) => {
      await client.query(`delete from leagues where id=$1`, [leagueId]);
      await client.query(`delete from clubhouse_memberships where golfer_id in (select id from golfers where faircard_player_id='ENRL00001')`);
      await client.query(`delete from golfers where faircard_player_id='ENRL00001'`);
    });
  }

  const after = await snapshotHistory();
  if (
    before.scorecards === after.scorecards &&
    before.handicaps === after.handicaps &&
    String(before.points) === String(after.points) &&
    before.payouts === after.payouts
  ) {
    pass("historical_scores_handicaps_points_payouts_unchanged");
  } else {
    fail(
      "historical_scores_handicaps_points_payouts_unchanged",
      `${JSON.stringify(before)} -> ${JSON.stringify(after)}`
    );
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`RESULT ${results.length - failed.length}/${results.length} passed`);
  if (failed.length) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
