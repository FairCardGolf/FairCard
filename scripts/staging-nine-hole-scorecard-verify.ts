/**
 * Isolated staging check for nine-hole league scorecards.
 * Refuses any database whose name does not include "staging".
 * Restores the seed course ratings after the check.
 * Does not touch production.
 */
import { writeFileSync } from "fs";
import pg from "pg";
import { createLeagueForManager, getLeagueForManager } from "../src/lib/leagues/store";
import { enrollGolfersInLeague } from "../src/lib/leagues/players";
import {
  createPartnershipForManager,
  setLeaguePartnershipSelections,
} from "../src/lib/partners/store";
import { generateAndSaveSeasonSchedule } from "../src/lib/schedule/store";
import { setPairingsPublishState } from "../src/lib/leagues/pairings";
import {
  finalizeLeagueWeek,
  startLeagueWeek,
} from "../src/lib/handicaps/league-lifecycle";
import {
  loadLeagueScorecard,
  saveLeagueHoleScores,
} from "../src/lib/live-scoring/league-scoring";
import { setScorecardReviewStatus } from "../src/lib/live-scoring/corrections";
import { confirmLeaguePrizePot } from "../src/lib/leagues/prize-pot";
import { calculateWeeklyIndividualPayouts } from "../src/lib/leagues/weekly-payouts";
import { calculateWeeklyTeamPayouts } from "../src/lib/leagues/weekly-team-payouts";
import { loadDivisionStandings } from "../src/lib/leagues/standings";
import { buildWeeklyCombinedResultsPdf } from "../src/lib/leagues/pdf-payouts";
import {
  getPrimaryCourseLayout,
  saveCourseConfiguration,
} from "../src/lib/settings/store";
import {
  findOrCreateGolfer,
  ensureClubhouseMembership,
} from "../src/lib/clubhouse/golfers";
import { approveMembershipHandicap } from "../src/lib/clubhouse/handicaps";
import type { ManagerSession } from "../src/lib/session";
import type { LeagueInput } from "../src/lib/leagues/types";

const CLUBHOUSE = "ce70ca28-5ef8-43a4-ade3-6186daa26072";
const LAYOUT = "7f18f545-2a97-4bcb-817f-7b987ba27dd5";
const TEE = "1d78e1c5-d5de-407c-8832-267e98cfe2ff";

const FRONT_PARS = [4, 5, 3, 4, 4, 3, 4, 5, 4];
const BACK_PARS = [4, 4, 3, 5, 4, 4, 3, 4, 5];
const FRONT_SI = [7, 1, 15, 5, 11, 17, 3, 9, 13];
const BACK_SI = [8, 2, 16, 4, 10, 12, 18, 6, 14];

type GolferPlan = {
  first: string;
  last: string;
  email: string;
  index: number;
  week1: number[];
  week2: number[];
};

const GOLFERS: GolferPlan[] = [
  {
    first: "Avery",
    last: "Holt",
    email: "avery.holt.ninehole@staging.faircard.local",
    index: 8.2,
    week1: [4, 5, 4, 4, 5, 3, 4, 6, 4],
    week2: [4, 5, 3, 5, 4, 4, 4, 4, 5],
  },
  {
    first: "Blake",
    last: "Renner",
    email: "blake.renner.ninehole@staging.faircard.local",
    index: 12.0,
    week1: [5, 6, 3, 5, 4, 4, 5, 5, 5],
    week2: [5, 4, 4, 6, 5, 4, 3, 5, 6],
  },
  {
    first: "Casey",
    last: "Quinn",
    email: "casey.quinn.ninehole@staging.faircard.local",
    index: 15.4,
    week1: [5, 6, 4, 5, 5, 4, 5, 6, 5],
    week2: [5, 5, 4, 6, 5, 5, 4, 5, 6],
  },
  {
    first: "Drew",
    last: "Pell",
    email: "drew.pell.ninehole@staging.faircard.local",
    index: 18.1,
    week1: [6, 6, 4, 5, 5, 4, 6, 6, 5],
    week2: [5, 6, 4, 7, 5, 5, 4, 6, 6],
  },
  {
    first: "Ellis",
    last: "Ward",
    email: "ellis.ward.ninehole@staging.faircard.local",
    index: 6.7,
    week1: [4, 5, 3, 4, 4, 4, 4, 5, 4],
    week2: [4, 4, 3, 5, 4, 5, 3, 4, 5],
  },
  {
    first: "Finley",
    last: "Cho",
    email: "finley.cho.ninehole@staging.faircard.local",
    index: 21.3,
    week1: [6, 7, 5, 6, 5, 4, 6, 7, 5],
    week2: [6, 6, 4, 7, 6, 5, 4, 6, 7],
  },
  {
    first: "Gray",
    last: "Sutton",
    email: "gray.sutton.ninehole@staging.faircard.local",
    index: 10.8,
    week1: [5, 5, 4, 4, 5, 3, 5, 6, 4],
    week2: [4, 5, 4, 6, 4, 5, 3, 5, 5],
  },
  {
    first: "Harper",
    last: "Voss",
    email: "harper.voss.ninehole@staging.faircard.local",
    index: 16.5,
    week1: [5, 6, 4, 5, 5, 4, 5, 6, 6],
    week2: [5, 5, 4, 6, 5, 5, 4, 5, 7],
  },
];

const results: Array<{ id: string; ok: boolean; detail?: string }> = [];

function pass(id: string, detail?: string) {
  results.push({ id, ok: true, detail });
  console.log(`PASS ${id}${detail ? ` — ${detail}` : ""}`);
}
function fail(id: string, detail?: string) {
  results.push({ id, ok: false, detail });
  console.error(`FAIL ${id}${detail ? ` — ${detail}` : ""}`);
}
function check(id: string, ok: boolean, detail?: string) {
  if (ok) pass(id, detail);
  else fail(id, detail);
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
  if (process.env.SUPABASE_URL?.includes("sbvhjfjrthnopnlagrkf")) {
    throw new Error("Refusing production Supabase URL");
  }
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

function remapStrokeIndexes(courseIndexes: number[]): number[] {
  const ranked = courseIndexes
    .map((strokeIndex, offset) => ({ strokeIndex, offset }))
    .sort((a, b) => a.strokeIndex - b.strokeIndex);
  const remapped = Array(courseIndexes.length).fill(0);
  ranked.forEach((row, index) => {
    remapped[row.offset] = index + 1;
  });
  return remapped;
}

function unroundedCourseHandicap(
  index: number,
  slope: number,
  rating: number,
  par: number
) {
  return index * (slope / 113) + (rating - par);
}

function payoutHandicap(courseHandicap: number) {
  return Math.round(courseHandicap * 0.95 * 100) / 100;
}

function matchHandicap(payout: number) {
  return Math.round(payout);
}

function strokesOnHole(playingHandicap: number, strokeIndex: number) {
  const full = Math.floor(playingHandicap / 9);
  const rem = playingHandicap % 9;
  return full + (strokeIndex <= rem ? 1 : 0);
}

function scorecardNet(grosses: number[], playingHandicap: number, side: "front" | "back") {
  const indexes = remapStrokeIndexes(side === "front" ? FRONT_SI : BACK_SI);
  return grosses.reduce(
    (sum, gross, offset) => sum + gross - strokesOnHole(playingHandicap, indexes[offset]!),
    0
  );
}

function differential(gross: number, rating: number, slope: number) {
  const raw = ((gross * 2 - rating * 2) * 113) / slope;
  return Math.round(raw * 10) / 10;
}

function allocateMatchStrokes(diff: number, strokeIndexes: number[]) {
  const holes = strokeIndexes.map((strokeIndex, offset) => ({
    strokeIndex,
    holeNumber: offset + 1,
  }));
  const byHardest = [...holes].sort(
    (a, b) => a.strokeIndex - b.strokeIndex || a.holeNumber - b.holeNumber
  );
  const map = new Map<number, number>();
  for (const hole of holes) map.set(hole.holeNumber, 0);
  for (let i = 0; i < diff; i += 1) {
    const hole = byHardest[i % byHardest.length]!;
    map.set(hole.holeNumber, (map.get(hole.holeNumber) ?? 0) + 1);
  }
  return map;
}

function matchPoints(
  teamA: [number[], number[]],
  teamB: [number[], number[]],
  phA: [number, number],
  phB: [number, number],
  side: "front" | "back"
) {
  const indexes = remapStrokeIndexes(side === "front" ? FRONT_SI : BACK_SI);
  const combinedA = phA[0] + phA[1];
  const combinedB = phB[0] + phB[1];
  const diff = Math.abs(combinedA - combinedB);
  const higher = combinedA === combinedB ? "tie" : combinedA > combinedB ? "a" : "b";
  const strokes = allocateMatchStrokes(diff, indexes);
  let pointsA = 0;
  let pointsB = 0;
  let netA = 0;
  let netB = 0;
  for (let hole = 1; hole <= 9; hole += 1) {
    const aGross = teamA[0][hole - 1]! + teamA[1][hole - 1]!;
    const bGross = teamB[0][hole - 1]! + teamB[1][hole - 1]!;
    const alloc = strokes.get(hole) ?? 0;
    const aAdj = aGross - (higher === "a" ? alloc : 0);
    const bAdj = bGross - (higher === "b" ? alloc : 0);
    netA += aAdj;
    netB += bAdj;
    if (aAdj < bAdj) pointsA += 1;
    else if (bAdj < aAdj) pointsB += 1;
    else {
      pointsA += 0.5;
      pointsB += 0.5;
    }
  }
  if (netA < netB) pointsA += 1;
  else if (netB < netA) pointsB += 1;
  else {
    pointsA += 0.5;
    pointsB += 0.5;
  }
  return { pointsA, pointsB, netA, netB };
}

async function historyOutside(leagueId: string | null) {
  return withClient(async (client) => {
    const { rows } = await client.query(
      `
      select
        (select count(*)::int from league_scorecards where status = 'locked' and ($1::uuid is null or league_id <> $1)) as locked_cards,
        (select md5(coalesce(string_agg(id::text || ':' || coalesce(gross_total::text,'') || ':' || coalesce(net_total::text,''), ',' order by id), '')) from league_scorecards where status = 'locked' and ($1::uuid is null or league_id <> $1)) as locked_hash,
        (select count(*)::int from league_events where finalized_at is not null and ($1::uuid is null or league_id <> $1)) as finalized_weeks,
        (select md5(coalesce(string_agg(id::text || ':' || coalesce(frozen_handicap_index::text,'') || ':' || coalesce(playing_handicap::text,'') || ':' || coalesce(course_rating::text,'') || ':' || coalesce(slope_rating::text,''), ',' order by id), '')) from league_event_handicap_snapshots where ($1::uuid is null or league_event_id not in (select id from league_events where league_id = $1))) as snapshot_hash
      `,
      [leagueId]
    );
    return rows[0];
  });
}

async function saveRatings(
  session: ManagerSession,
  frontSlope: number,
  backSlope: number
) {
  const current = await getPrimaryCourseLayout(session);
  if (!current || current.layout.id !== LAYOUT) {
    throw new Error("Seed layout was not loaded.");
  }
  await saveCourseConfiguration(session, {
    layoutId: LAYOUT,
    layoutName: current.layout.name,
    holesCount: 18,
    tees: current.tees.map((tee) =>
      tee.id === TEE
        ? {
            ...tee,
            course_rating: 71.2,
            slope_rating: 128,
            front_course_rating: 35.4,
            front_slope_rating: frontSlope,
            back_course_rating: 35.8,
            back_slope_rating: backSlope,
          }
        : tee
    ),
    holes: current.holes,
  });
}

async function main() {
  const db = await assertStaging();
  console.log("staging:", db);
  const session = await loadSession();
  const existingLeagueId = await withClient(async (client) => {
    const { rows } = await client.query(
      `select id from leagues where name = $1 and clubhouse_id = $2 limit 1`,
      ["[STAGING] Nine-Hole Scorecard", CLUBHOUSE]
    );
    return rows[0]?.id ? String(rows[0].id) : null;
  });
  const before = await historyOutside(existingLeagueId);
  let leagueId: string | null = null;
  const report: Record<string, unknown> = { database: db };

  try {
    await saveRatings(session, 126, 130);
    const layout = await getPrimaryCourseLayout(session);
    const tee = layout?.tees.find((row) => row.id === TEE);
    check(
      "course_ratings_saved",
      tee?.course_rating === 71.2 &&
        tee.slope_rating === 128 &&
        tee.front_course_rating === 35.4 &&
        tee.front_slope_rating === 126 &&
        tee.back_course_rating === 35.8 &&
        tee.back_slope_rating === 130,
      JSON.stringify(tee)
    );

    const created: Array<GolferPlan & { id: string }> = [];
    for (const golfer of GOLFERS) {
      const row = await findOrCreateGolfer({
        email: golfer.email,
        firstName: golfer.first,
        lastName: golfer.last,
        selfReportedHandicap: golfer.index,
        clubhouseId: CLUBHOUSE,
      });
      const membership = await ensureClubhouseMembership({
        clubhouseId: CLUBHOUSE,
        golferId: row.id,
        selfReportedHandicap: golfer.index,
      });
      const review = await withClient(async (client) => {
        const { rows } = await client.query(
          `select handicap_review_status from clubhouse_memberships where id = $1`,
          [membership.membershipId]
        );
        return String(rows[0]?.handicap_review_status ?? "");
      });
      if (review === "pending_review") {
        await approveMembershipHandicap(session, {
          membershipId: membership.membershipId,
          startingHandicapRaw: String(golfer.index),
          notes: "Staging nine-hole scorecard starting handicap",
        });
      }
      created.push({ ...golfer, id: row.id });
    }

    const input: LeagueInput = {
      name: "[STAGING] Nine-Hole Scorecard",
      description:
        "Isolated staging league for nine-hole scorecard, handicap, points, and payout verification.",
      season_year: 2027,
      status: "upcoming",
      start_date: "2027-06-02",
      end_date: null,
      scheduled_weeks: 2,
      recurring_day: "wednesday",
      default_start_time: "16:00",
      holes: 9,
      course_side: "front_nine",
      course_side_mode: "alternate",
      alternate_start_side: "front_nine",
      tee_selection: "white",
      competition_type: "team",
      scoring_format: "match_play",
      scoring_basis: "net",
      handicap_allowance_pct: 95,
      skins_enabled: false,
      start_style: "tee_times",
      pairing_mode: "manual",
      default_group_size: 4,
      tee_interval_minutes: 8,
      players_per_team: 2,
      groups_count_override: null,
      starting_hole: 1,
    };

    const existing = await withClient(async (client) => {
      const { rows } = await client.query(
        `select id from leagues where name = $1 and clubhouse_id = $2 limit 1`,
        [input.name, CLUBHOUSE]
      );
      return rows[0]?.id ? String(rows[0].id) : null;
    });
    const league = existing
      ? await getLeagueForManager(session, existing)
      : await createLeagueForManager(session, input);
    if (!league) throw new Error("Could not load the staging league.");
    if (existing) {
      const week2 = (league.events ?? []).find((event) => event.week_number === 2);
      if (week2?.finalized_at) {
        console.log("Both staging weeks are already finalized; verifying stored results only.");
      }
    }
    leagueId = league.id;
    const events = [...(league.events ?? [])].sort(
      (a, b) => a.week_number - b.week_number
    );
    check(
      "alternating_sides",
      events[0]?.course_side === "front_nine" &&
        events[0]?.holes === 9 &&
        events[1]?.course_side === "back_nine" &&
        events[1]?.holes === 9,
      events.map((event) => `${event.week_number}:${event.course_side}`).join(",")
    );

    const alreadyScheduled = await withClient(async (client) => {
      const { rows } = await client.query(
        `select count(*)::int as n from league_event_matchups where league_event_id = $1`,
        [events[0]!.id]
      );
      return Number(rows[0]?.n ?? 0) > 0;
    });
    if (!alreadyScheduled) {
      await enrollGolfersInLeague(
        session,
        league.id,
        created.map((golfer) => golfer.id)
      );
      const partnershipIds: string[] = [];
      for (let i = 0; i < created.length; i += 2) {
        const partnership = await createPartnershipForManager(session, [
          created[i]!.id,
          created[i + 1]!.id,
        ]);
        partnershipIds.push(partnership.id);
      }
      await setLeaguePartnershipSelections(session, league.id, partnershipIds);
      const season = await generateAndSaveSeasonSchedule(session, league.id);
      if (!season.ok) throw new Error(season.message);
    }

    await confirmLeaguePrizePot(session, league.id, {
      total_pot_dollars: 400,
      team_allocation_dollars: 200,
      individual_allocation_dollars: 200,
      weekly_budget_dollars: 200,
      payout_week_count: 2,
      individual_flight_count: 1,
      individual_place_prizes: [40, 30, 20],
      team_place_prizes: [60, 40],
      team_payout_scope: "league",
      notes: "Staging nine-hole payout check",
    });

    const weekReports: unknown[] = [];
    const indexes = new Map(created.map((golfer) => [golfer.id, golfer.index]));

    for (const event of events) {
      for (const golfer of created) {
        const lockedIndex = await withClient(async (client) => {
          const { rows } = await client.query(
            `select score_differential
             from golf_rounds
             where golfer_id = $1
               and league_event_id in (
                 select id from league_events
                 where league_id = $2 and week_number < $3
               )
               and voided_at is null
               and score_differential is not null
             order by played_on, created_at`,
            [golfer.id, league.id, event.week_number]
          );
          if (!rows.length) return golfer.index;
          const diffs = rows.map((row) => Number(row.score_differential));
          const avg = diffs.reduce((sum, value) => sum + value, 0) / diffs.length;
          return Math.round(avg * 10) / 10;
        });
        indexes.set(golfer.id, lockedIndex);
      }
      const alreadyFinalized = Boolean(
        (await getLeagueForManager(session, league.id))?.events?.find(
          (row) => row.id === event.id
        )?.finalized_at
      );
      if (!alreadyFinalized) {
        await setPairingsPublishState(session, league.id, event.id, true);
      }
      const side = event.course_side === "back_nine" ? "back" : "front";
      const rating = side === "front" ? 35.4 : 35.8;
      const slope = side === "front" ? 126 : 130;
      const holeNumbers =
        side === "front" ? [1, 2, 3, 4, 5, 6, 7, 8, 9] : [10, 11, 12, 13, 14, 15, 16, 17, 18];

      const previewCard = await loadLeagueScorecard(session, {
        leagueId: league.id,
        eventId: event.id,
        golferId: created[0]!.id,
      });
      check(
        `week${event.week_number}_scorecard_holes`,
        previewCard.holes.length === 9 &&
          previewCard.holes.every(
            (hole, index) => hole.hole_number === holeNumbers[index]
          ),
        previewCard.holes.map((hole) => hole.hole_number).join(",")
      );

      if (!alreadyFinalized) {
        const started = await startLeagueWeek({
          session,
          leagueId: league.id,
          eventId: event.id,
        });
        check(
          `week${event.week_number}_start`,
          started.ok && (started.alreadyStarted || started.lockedCount >= 8),
          `locked ${started.lockedCount}`
        );
      } else {
        pass(`week${event.week_number}_start`, "already started and finalized");
      }

      const snapshots = await withClient(async (client) => {
        const { rows } = await client.query(
          `select golfer_id, frozen_handicap_index, course_handicap, playing_handicap,
                  payout_playing_handicap, allowance_pct, holes, course_rating,
                  slope_rating, tee_par, course_side
           from league_event_handicap_snapshots
           where league_event_id = $1`,
          [event.id]
        );
        return rows;
      });

      const expectedByGolfer: Record<string, Record<string, number>> = {};
      for (const golfer of created) {
        const index = indexes.get(golfer.id)!;
        const course = unroundedCourseHandicap(index, slope, rating, 36);
        const payout = payoutHandicap(course);
        const match = matchHandicap(payout);
        const snap = snapshots.find((row) => String(row.golfer_id) === golfer.id);
        const grosses = side === "front" ? golfer.week1 : golfer.week2;
        const gross = grosses.reduce((sum, value) => sum + value, 0);
        const net = scorecardNet(grosses, match, side);
        expectedByGolfer[golfer.id] = {
          index,
          course,
          payout,
          match,
          gross,
          net,
          payoutNet: gross - payout,
          differential: differential(gross, rating, slope),
        };
        check(
          `week${event.week_number}_snapshot_${golfer.last}`,
          snap != null &&
            Number(snap.holes) === 9 &&
            (event.week_number === 1 ||
              String(snap.course_side) === event.course_side) &&
            Number(snap.course_rating) === rating &&
            Number(snap.slope_rating) === slope &&
            Number(snap.tee_par) === 36 &&
            Number(snap.allowance_pct) === 95 &&
            Number(snap.frozen_handicap_index) === index &&
            Number(snap.playing_handicap) === match &&
            Number(snap.payout_playing_handicap) === payout &&
            Number(snap.playing_handicap) !== Number(snap.payout_playing_handicap),
          snap
            ? `index ${snap.frozen_handicap_index} match ${snap.playing_handicap} payout ${snap.payout_playing_handicap} expected ${match}/${payout} rating ${snap.course_rating}/${snap.slope_rating}`
            : "missing snapshot"
        );
      }

      for (const golfer of created) {
        const grosses = side === "front" ? golfer.week1 : golfer.week2;
        if (!alreadyFinalized) {
          const saved = await saveLeagueHoleScores(session, {
            leagueId: league.id,
            eventId: event.id,
            golferId: golfer.id,
            scores: holeNumbers.map((holeNumber, offset) => ({
              hole_number: holeNumber,
              gross: grosses[offset]!,
            })),
            submit: true,
          });
          await setScorecardReviewStatus(session, {
            competitionType: "league",
            competitionId: league.id,
            scorecardId: saved.scorecardId,
            roundOrEventId: event.id,
            status: "approved",
          });
        }
        const loaded = await loadLeagueScorecard(session, {
          leagueId: league.id,
          eventId: event.id,
          golferId: golfer.id,
        });
        const expected = expectedByGolfer[golfer.id]!;
        check(
          `week${event.week_number}_score_${golfer.last}`,
          loaded.holes.length === 9 &&
            loaded.grossTotal === expected.gross &&
            loaded.netTotal === expected.net &&
            loaded.holesCompleted === 9 &&
            loaded.scores.length === 9 &&
            loaded.scores.every((score, index) => score.hole_number === holeNumbers[index]),
          `gross ${loaded.grossTotal}/${expected.gross} net ${loaded.netTotal}/${expected.net}`
        );
      }

      if (!alreadyFinalized) {
        const finalized = await finalizeLeagueWeek({
          session,
          leagueId: league.id,
          eventId: event.id,
          confirm: true,
        });
        check(
          `week${event.week_number}_finalize`,
          finalized.ok === true,
          finalized.ok ? `processed ${finalized.processed}` : finalized.message
        );
      } else {
        pass(`week${event.week_number}_finalize`, "already finalized");
      }

      const rounds = await withClient(async (client) => {
        const { rows } = await client.query(
          `select golfer_id, holes, gross_score, net_score, score_differential,
                  course_rating, slope_rating, playing_handicap
           from golf_rounds
           where league_event_id = $1 and voided_at is null`,
          [event.id]
        );
        return rows;
      });
      for (const golfer of created) {
        const expected = expectedByGolfer[golfer.id]!;
        const round = rounds.find((row) => String(row.golfer_id) === golfer.id);
        check(
          `week${event.week_number}_history_${golfer.last}`,
          round != null &&
            Number(round.holes) === 9 &&
            Number(round.gross_score) === expected.gross &&
            Number(round.net_score) === expected.net &&
            Number(round.score_differential) === expected.differential &&
            Number(round.course_rating) === rating &&
            Number(round.slope_rating) === slope,
          round
            ? `diff ${round.score_differential}/${expected.differential} gross ${round.gross_score}`
            : "missing round"
        );
        const nextIndex = await withClient(async (client) => {
          const { rows } = await client.query(
            `select score_differential
             from golf_rounds
             where golfer_id = $1
               and league_event_id in (
                 select id from league_events where league_id = $2
               )
               and voided_at is null
               and score_differential is not null
             order by played_on, created_at`,
            [golfer.id, league.id]
          );
          const diffs = rows.map((row) => Number(row.score_differential));
          const avg = diffs.reduce((sum, value) => sum + value, 0) / diffs.length;
          return Math.round(avg * 10) / 10;
        });
        indexes.set(golfer.id, nextIndex);
      }

      const points = await withClient(async (client) => {
        const { rows } = await client.query(
          `select r.points_a, r.points_b, ma.partnership_a_id, ma.partnership_b_id,
                  pa.member_key as a_key, pb.member_key as b_key
           from league_match_point_results r
           join league_event_matchups ma on ma.id = r.matchup_id
           left join clubhouse_partnerships pa on pa.id = ma.partnership_a_id
           left join clubhouse_partnerships pb on pb.id = ma.partnership_b_id
           where r.league_event_id = $1`,
          [event.id]
        );
        return rows;
      });
      check(
        `week${event.week_number}_points_written`,
        points.length > 0 &&
          points.every(
            (row) => Number(row.points_a) + Number(row.points_b) === 10
          ),
        points
          .map((row) => `${row.points_a}-${row.points_b}`)
          .join(", ")
      );

      const existingPayouts = await withClient(async (client) => {
        const { rows } = await client.query(
          `select count(*)::int as n from league_payout_records where league_event_id = $1`,
          [event.id]
        );
        return Number(rows[0]?.n ?? 0);
      });
      const individual =
        existingPayouts > 0
          ? await withClient(async (client) => {
              const { rows } = await client.query(
                `select golfer_id, amount_cents, flight_index
                 from league_payout_records
                 where league_event_id = $1 and golfer_id is not null
                 order by amount_cents desc`,
                [event.id]
              );
              return {
                ok: true as const,
                awardedDollars: rows.reduce(
                  (sum, row) => sum + Math.floor(Number(row.amount_cents) / 100),
                  0
                ),
                unallocatedDollars: 0,
                remainingPotDollars: 0,
                lines: rows.map((row) => ({
                  golferId: String(row.golfer_id),
                  amountDollars: Math.floor(Number(row.amount_cents) / 100),
                  flightIndex: Number(row.flight_index ?? 0),
                })),
              };
            })
          : await calculateWeeklyIndividualPayouts({
              session,
              leagueId: league.id,
              eventId: event.id,
              flightCount: 1,
              placePrizes: [40, 30, 20],
              finalize: true,
            });
      const team =
        existingPayouts > 0
          ? await withClient(async (client) => {
              const { rows } = await client.query(
                `select amount_cents, notes
                 from league_payout_records
                 where league_event_id = $1 and league_team_id is not null
                 order by amount_cents desc`,
                [event.id]
              );
              return {
                ok: true as const,
                awardedDollars: rows.reduce(
                  (sum, row) => sum + Math.floor(Number(row.amount_cents) / 100),
                  0
                ),
                lines: rows.map((row, index) => {
                  let label = "Partnership";
                  let position = index + 1;
                  try {
                    const meta = row.notes ? JSON.parse(String(row.notes)) : {};
                    label = String(meta.partnershipLabel ?? label);
                    position = Number(meta.position ?? position);
                  } catch {
                    /* keep defaults */
                  }
                  return {
                    partnershipLabel: label,
                    amountDollars: Math.floor(Number(row.amount_cents) / 100),
                    position,
                  };
                }),
              };
            })
          : await calculateWeeklyTeamPayouts({
              session,
              leagueId: league.id,
              eventId: event.id,
              placePrizes: [60, 40],
              scope: "league",
              finalize: true,
            });
      check(
        `week${event.week_number}_individual_payouts`,
        individual.ok === true && individual.lines.length > 0,
        individual.ok
          ? individual.lines
              .map((line) => `${line.golferId.slice(0, 8)}:$${line.amountDollars}`)
              .join(" ")
          : individual.message
      );
      check(
        `week${event.week_number}_team_payouts`,
        team.ok === true && team.lines.length > 0,
        team.ok
          ? team.lines
              .map((line) => `${line.partnershipLabel}:$${line.amountDollars}`)
              .join(" ")
          : team.message
      );

      if (individual.ok) {
        const ranked = [...created].sort(
          (a, b) =>
            expectedByGolfer[a.id]!.payoutNet - expectedByGolfer[b.id]!.payoutNet
        );
        const winner = individual.lines.find((line) => line.amountDollars === 40);
        check(
          `week${event.week_number}_payout_uses_decimal_net`,
          winner?.golferId === ranked[0]?.id,
          `expected winner ${ranked[0]?.last} payout net ${expectedByGolfer[ranked[0]!.id]!.payoutNet}`
        );
      }

      const pdf = await buildWeeklyCombinedResultsPdf({
        clubhouseName: "FCG Test",
        leagueName: league.name,
        seasonYear: 2027,
        weekNumber: event.week_number,
        eventDate: event.event_date,
        startingFund: 400,
        weeklyBudget: 200,
        individualAwarded: individual.ok ? individual.awardedDollars : 0,
        teamAwarded: team.ok ? team.awardedDollars : 0,
        weeklyUnallocated: Math.max(
          0,
          200 -
            (individual.ok ? individual.awardedDollars : 0) -
            (team.ok ? team.awardedDollars : 0)
        ),
        remainingSeasonFund: Math.max(
          0,
          400 -
            event.week_number *
              ((individual.ok ? individual.awardedDollars : 0) +
                (team.ok ? team.awardedDollars : 0))
        ),
        individualRows: individual.ok
          ? individual.lines.map((line, index) => {
              const golfer = created.find((row) => row.id === line.golferId);
              const expected = expectedByGolfer[line.golferId]!;
              return {
                flightNumber: 1,
                handicapRange: "",
                position: index + 1,
                golferName: golfer ? `${golfer.first} ${golfer.last}` : line.golferId,
                gross: expected.gross,
                handicap: expected.match,
                net: expected.gross - expected.match,
                prizeDollars: line.amountDollars,
              };
            })
          : [],
        teamRows: team.ok
          ? team.lines.map((line) => ({
              divisionName: "League",
              position: line.position,
              partnershipLabel: line.partnershipLabel,
              substituteNote: null,
              combinedGross: null,
              combinedHandicap: null,
              combinedNet: null,
              teamPrizeDollars: line.amountDollars,
              memberShareLabels: [],
            }))
          : [],
      });
      const pdfPath = `/tmp/nine-hole-week-${event.week_number}.pdf`;
      writeFileSync(pdfPath, pdf);
      check(
        `week${event.week_number}_pdf`,
        pdf.byteLength > 500,
        `${pdf.byteLength} bytes ${pdfPath}`
      );

      weekReports.push({
        week: event.week_number,
        side: event.course_side,
        rating,
        slope,
        golfers: created.map((golfer) => ({
          name: `${golfer.first} ${golfer.last}`,
          id: golfer.id,
          expected: expectedByGolfer[golfer.id],
          handicapAfter: indexes.get(golfer.id),
        })),
        points,
        individual: individual.ok ? individual.lines : individual,
        team: team.ok ? team.lines : team,
      });
    }

    const standings = await loadDivisionStandings(session, league.id);
    const standingPoints = standings.reduce(
      (sum, row) => sum + Number(row.totalPoints ?? 0),
      0
    );
    check(
      "cumulative_standings",
      standings.length >= 4 && standingPoints === 40,
      standings
        .map((row) => `${row.teamName}:${row.totalPoints}`)
        .join(", ")
    );

    const after = await historyOutside(league.id);
    check(
      "other_locked_history_unchanged",
      before.locked_hash === after.locked_hash &&
        before.snapshot_hash === after.snapshot_hash &&
        Number(before.finalized_weeks) === Number(after.finalized_weeks),
      JSON.stringify({ before, after })
    );

    const refreshed = await getLeagueForManager(session, league.id);
    report.leagueId = league.id;
    report.joinCode = refreshed?.join_code ?? null;
    report.events = events.map((event) => ({
      id: event.id,
      week: event.week_number,
      side: event.course_side,
    }));
    report.weeks = weekReports;
    report.standings = standings;
    report.golfers = created.map((golfer) => ({
      id: golfer.id,
      name: `${golfer.first} ${golfer.last}`,
      startIndex: golfer.index,
      finalIndex: indexes.get(golfer.id),
    }));
  } finally {
    await saveRatings(session, 122, 126);
    const restored = await getPrimaryCourseLayout(session);
    const tee = restored?.tees.find((row) => row.id === TEE);
    check(
      "course_ratings_restored",
      tee?.front_slope_rating === 122 && tee.back_slope_rating === 126,
      `${tee?.front_slope_rating}/${tee?.back_slope_rating}`
    );
  }

  report.results = results;
  writeFileSync("/tmp/nine-hole-e2e.json", JSON.stringify(report, null, 2));
  const failed = results.filter((row) => !row.ok);
  console.log(`checks ${results.length - failed.length}/${results.length}`);
  if (failed.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
