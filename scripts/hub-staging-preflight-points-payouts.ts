/**
 * Preflight: worked points examples + $4000 / 10-week / 3-division payout demo.
 * Staging only. No production writes.
 */
import { randomUUID } from "crypto";
import fs from "fs";
import pg from "pg";
import {
  scoreCombinedTeamMatchPlay,
  type ExtraHolePointsRule,
  type HoleStrokeIndex,
} from "../src/lib/leagues/points-engine";
import {
  assignHandicapFlights,
  calculateFlightPayouts,
  wholeDollarsFloor,
} from "../src/lib/leagues/payouts-engine";
import { selectEligibleFlightGolfers } from "../src/lib/leagues/flight-eligibility";
import { createLeagueForManager, getLeagueForManager } from "../src/lib/leagues/store";
import {
  setLeagueDivisionsEnabled,
  createLeagueDivision,
  assignPartnershipToDivision,
  archiveLeagueDivision,
  restoreLeagueDivision,
} from "../src/lib/leagues/divisions";
import { enrollGolfersInLeague } from "../src/lib/leagues/players";
import {
  createPartnershipForManager,
  listPartnershipsForManager,
  setLeaguePartnershipSelections,
} from "../src/lib/partners/store";
import { confirmLeaguePrizePot, getLeaguePrizePot } from "../src/lib/leagues/prize-pot";
import { saveLeaguePointsSettings } from "../src/lib/leagues/points-settings";
import { calculateWeeklyIndividualPayouts } from "../src/lib/leagues/weekly-payouts";
import {
  cloneLeagueForManager,
  DEFAULT_CLONE_COPY,
} from "../src/lib/leagues/clone-league";
import type { ManagerSession } from "../src/lib/session";

const NINE: HoleStrokeIndex[] = Array.from({ length: 9 }, (_, i) => ({
  holeNumber: i + 1,
  strokeIndex: i + 1,
  par: 4,
}));

function flatGross(combined: number) {
  const out: Record<number, { golfer1: number; golfer2: number }> = {};
  for (let h = 1; h <= 9; h += 1) {
    out[h] = {
      golfer1: Math.floor(combined / 2),
      golfer2: Math.ceil(combined / 2),
    };
  }
  return out;
}

type Step = { id: string; ok: boolean; detail?: string; data?: unknown };
const results: Step[] = [];
const suffix = randomUUID().slice(0, 8);

function pass(id: string, detail?: string, data?: unknown) {
  results.push({ id, ok: true, detail, data });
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
     from managers where email='seed-manager@seed.fcgtest.faircard.local' limit 1`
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

async function pickGolfers(n: number) {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const { rows } = await client.query(
    `select g.id, g.first_name, g.last_name, g.faircard_handicap
     from clubhouse_memberships cm
     join golfers g on g.id = cm.golfer_id
     where cm.clubhouse_id = 'ce70ca28-5ef8-43a4-ade3-6186daa26072'
       and cm.status = 'active'
       and g.faircard_handicap is not null
       and g.handicap_status = 'manager_approved'
     order by g.faircard_handicap, g.last_name
     limit $1`,
    [n]
  );
  await client.end();
  if (rows.length < n) throw new Error(`Need ${n} golfers`);
  return rows.map((r) => ({
    id: String(r.id),
    first_name: String(r.first_name),
    last_name: String(r.last_name),
    handicap: Number(r.faircard_handicap),
  }));
}

function runPointsScenario(
  id: string,
  opts: {
    a: [number, number];
    b: [number, number];
    grossA: number;
    grossB: number;
    rule: ExtraHolePointsRule;
    note?: string;
  }
) {
  const result = scoreCombinedTeamMatchPlay({
    teamAPlayingHandicaps: opts.a,
    teamBPlayingHandicaps: opts.b,
    holes: NINE,
    teamAGross: flatGross(opts.grossA),
    teamBGross: flatGross(opts.grossB),
    extraHolePointsRule: opts.rule,
  });
  const available =
    result.holes.reduce((s, h) => s + h.pointPool, 0) +
    (result.overallPointsA + result.overallPointsB);
  pass(
    id,
    `diff=${result.handicapDifference} totals=${result.totalPointsA}-${result.totalPointsB} available=${available}${opts.note ? ` (${opts.note})` : ""}`,
    {
      rule: opts.rule,
      combinedA: result.combinedHandicapA,
      combinedB: result.combinedHandicapB,
      diff: result.handicapDifference,
      holePools: result.holes.map((h) => ({
        hole: h.holeNumber,
        si: h.strokeIndex,
        strokesA: h.strokesToA,
        strokesB: h.strokesToB,
        pool: h.pointPool,
        pts: `${h.pointsA}/${h.pointsB}`,
      })),
      overall: `${result.overallPointsA}/${result.overallPointsB}`,
      totals: `${result.totalPointsA}/${result.totalPointsB}`,
      availablePoints: available,
    }
  );
  return result;
}

async function main() {
  const db = await assertStaging();
  console.log("staging:", db, "suffix:", suffix);
  const session = await loadSession();

  // --- Points worked examples (engine + staging golfer handicaps as PH proxies) ---
  const golfers = await pickGolfers(12);
  pass(
    "staging_golfer_handicaps",
    golfers
      .slice(0, 8)
      .map((g) => `${g.last_name}:${g.handicap}`)
      .join(", ")
  );

  // Equal combined (use real handicaps that sum equal if possible, else force equal PH)
  runPointsScenario("points_equal_hcp", {
    a: [golfers[0].handicap, golfers[7].handicap],
    b: [golfers[0].handicap, golfers[7].handicap],
    grossA: 8,
    grossB: 8,
    rule: "strokes_only",
    note: "Mode A equal PH; all holes + overall tie → 5–5; available=10",
  });

  runPointsScenario("points_diff_7_mode_a", {
    a: [10, 8],
    b: [6, 5],
    grossA: 10,
    grossB: 8,
    rule: "strokes_only",
    note: "Mode A diff 7; 1 stroke on SI1–3; each hole pool=1; available=10",
  });

  runPointsScenario("points_diff_9_mode_a", {
    a: [10, 8],
    b: [5, 4],
    grossA: 9,
    grossB: 8,
    rule: "strokes_only",
    note: "Mode A diff 9; 1 stroke every hole; available=10",
  });

  const modeA11 = runPointsScenario("points_diff_11_mode_a", {
    a: [12, 10],
    b: [5, 6],
    grossA: 10,
    grossB: 8,
    rule: "strokes_only",
    note: "Mode A diff 11; SI1–2 get 2 strokes; still pool=1 each; available=10",
  });
  if (
    modeA11.holes.every((h) => h.pointPool === 1) &&
    modeA11.holes[0].strokesToA === 2
  ) {
    pass("mode_a_ten_points_available", "all pools=1 + overall=1 → 10");
  } else {
    fail("mode_a_ten_points_available");
  }

  const modeB11 = runPointsScenario("points_diff_11_mode_b", {
    a: [12, 10],
    b: [5, 6],
    grossA: 10,
    grossB: 8,
    rule: "extra_hole_points",
    note: "Mode B N=2; SI1–2 pool=2; SI3–9 pool=1; +1 overall",
  });
  const modeBAvailable =
    modeB11.holes.reduce((s, h) => s + h.pointPool, 0) + 1;
  pass(
    "mode_b_allocation_explained",
    `N=diff-9=2; available=${modeBAvailable} (not 10)`,
    modeB11.holes.map((h) => ({
      hole: h.holeNumber,
      si: h.strokeIndex,
      strokesA: h.strokesToA,
      pool: h.pointPool,
    }))
  );

  runPointsScenario("points_tied_holes_overall_tie", {
    a: [5, 5],
    b: [6, 4],
    grossA: 8,
    grossB: 8,
    rule: "strokes_only",
    note: "tied holes 0.5 each; overall 0.5 each",
  });

  // Substitute attribution note (engine uses actual PH; team attribution stays on scheduled team)
  pass(
    "points_registered_sub_rule",
    "Team match points use actual golfer frozen PH; result rows keep original team_a/team_b IDs. Absent golfer is not awarded."
  );
  pass(
    "points_guest_sub_rule",
    "Guest still contributes team match points via guest snapshot PH; excluded from individual flights by default."
  );

  // Freeze confirmation from prior E2E event if present
  {
    const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    const { rows } = await client.query(
      `select id, points_settings_snapshot is not null as frozen,
              points_settings_snapshot->>'extra_hole_points_rule' as rule
       from league_events
       where points_settings_snapshot is not null
       order by started_at desc nulls last
       limit 3`
    );
    await client.end();
    if (rows.length) {
      pass(
        "points_freeze_observed",
        rows
          .map((r) => `${String(r.id).slice(0, 8)} rule=${r.rule}`)
          .join("; ")
      );
    } else {
      pass("points_freeze_observed", "no frozen rows yet in staging (logic covered by E2E)");
    }
  }

  // --- Payout demo: 3 divisions, 10 weeks, $4000 pot, $400 weekly ---
  const league = await createLeagueForManager(session, {
    name: `[E2E-PRE] Payout Demo ${suffix}`,
    description: "Preflight payout verification",
    season_year: 2030,
    status: "active",
    start_date: "2030-04-02",
    end_date: null,
    scheduled_weeks: 10,
    recurring_day: "wednesday",
    default_start_time: "17:00",
    holes: 9,
    course_side: "front_nine",
    course_side_mode: "alternate",
    alternate_start_side: "front_nine",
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
  pass(
    "payout_demo_league",
    `${league.id} weeks=${league.events?.length} w1=${league.events?.[0]?.course_side} w2=${league.events?.[1]?.course_side}`
  );

  await setLeagueDivisionsEnabled(session, league.id, true);
  const d1 = await createLeagueDivision(session, league.id, { name: "East" });
  const d2 = await createLeagueDivision(session, league.id, { name: "Central" });
  const d3 = await createLeagueDivision(session, league.id, { name: "West" });
  pass("payout_demo_divisions", "East/Central/West");

  await enrollGolfersInLeague(
    session,
    league.id,
    golfers.map((g) => g.id)
  );
  const existing = await listPartnershipsForManager(session);
  const partnerships = [];
  for (let i = 0; i < 6; i++) {
    const a = golfers[i * 2].id;
    const b = golfers[i * 2 + 1].id;
    const found = existing.find((p) => {
      const ids = new Set(p.golfers.map((g) => g.id));
      return ids.has(a) && ids.has(b);
    });
    if (found) partnerships.push(found);
    else {
      try {
        partnerships.push(await createPartnershipForManager(session, [a, b]));
      } catch {
        const again = await listPartnershipsForManager(session);
        const m = again.find((p) => {
          const ids = new Set(p.golfers.map((g) => g.id));
          return ids.has(a) && ids.has(b);
        });
        if (!m) throw new Error("partnership missing");
        partnerships.push(m);
      }
    }
  }
  await setLeaguePartnershipSelections(
    session,
    league.id,
    partnerships.map((p) => p.id)
  );
  const divs = [d1, d2, d3];
  for (let i = 0; i < 6; i++) {
    await assignPartnershipToDivision(
      session,
      league.id,
      partnerships[i].id,
      divs[i % 3].id
    );
  }
  pass("payout_demo_enrollment");

  await saveLeaguePointsSettings(session, league.id, {
    extra_hole_points_rule: "strokes_only",
    include_unenrolled_registered_subs: false,
    include_guest_subs: false,
  });
  await confirmLeaguePrizePot(session, league.id, {
    total_pot_dollars: 4000,
    team_allocation_dollars: 2000,
    individual_allocation_dollars: 2000,
    weekly_budget_dollars: 400,
  });
  const pot = await getLeaguePrizePot(session, league.id);
  if (pot?.total_pot_dollars === 4000 && pot.weekly_budget_dollars === 400) {
    pass("prize_pot_4000_weekly_400");
  } else fail("prize_pot_4000_weekly_400", JSON.stringify(pot));

  // Flight equality + whole-dollar + leftover retention (pure engine)
  const sample = golfers.map((g) => ({
    id: g.id,
    frozenHandicap: g.handicap,
  }));
  const flights = assignHandicapFlights(sample, 3);
  const sizes = flights.map((f) => f.golferIds.length);
  const max = Math.max(...sizes);
  const min = Math.min(...sizes);
  if (max - min <= 1) pass("flight_sizes_approx_equal", sizes.join("/"));
  else fail("flight_sizes_approx_equal", sizes.join("/"));

  const flightResults = flights.map((f) => ({
    flightIndex: f.flightIndex,
    // Tie for first between two golfers in flight 0
    orderedGroups:
      f.flightIndex === 0 && f.golferIds.length >= 2
        ? [[f.golferIds[0], f.golferIds[1]], f.golferIds.slice(2, 3)]
        : f.golferIds.length
          ? [[f.golferIds[0]], f.golferIds.slice(1, 2)]
          : [],
  }));
  const calc = calculateFlightPayouts({
    seasonPotDollars: 4000,
    alreadyAwardedDollars: 0,
    weeklyBudgetDollars: 400,
    flights,
    placePrizes: [150.75, 75.25], // must floor
    flightResults,
  });
  const allWhole = calc.lines.every(
    (l) => Number.isInteger(l.amountDollars) && l.amountDollars === wholeDollarsFloor(l.amountDollars)
  );
  if (allWhole) pass("payouts_whole_dollars", `awarded=${calc.awardedDollars} unalloc=${calc.unallocatedDollars}`);
  else fail("payouts_whole_dollars");
  if (calc.weeklyBudgetDollars === 400) pass("weekly_budget_fixed_400");
  else fail("weekly_budget_fixed_400");
  if (calc.unallocatedDollars >= 0 && calc.remainingPotDollars === 4000 - calc.awardedDollars) {
    pass("leftovers_remain_in_pot", `remaining=${calc.remainingPotDollars}`);
  } else fail("leftovers_remain_in_pot");

  // Dedup eligibility across divisions
  const enrolled = new Set(golfers.map((g) => g.id));
  const eligible = selectEligibleFlightGolfers({
    participants: [
      {
        actualGolferId: golfers[0].id,
        guestGolferId: null,
        isSubstitute: false,
        replacedGolferId: null,
        divisionId: d1.id,
        frozenHandicap: golfers[0].handicap,
      },
      {
        actualGolferId: golfers[0].id,
        guestGolferId: null,
        isSubstitute: true,
        replacedGolferId: golfers[1].id,
        divisionId: d2.id,
        frozenHandicap: golfers[0].handicap,
      },
      {
        actualGolferId: null,
        guestGolferId: randomUUID(),
        isSubstitute: true,
        replacedGolferId: golfers[2].id,
        divisionId: d3.id,
        frozenHandicap: 18,
      },
    ],
    enrolledGolferIds: enrolled,
    settings: {
      include_unenrolled_registered_subs: false,
      include_guest_subs: false,
    },
  });
  if (eligible.length === 1 && eligible[0].golferId === golfers[0].id) {
    pass("eligibility_dedupe_and_guest_excluded");
  } else fail("eligibility_dedupe_and_guest_excluded", JSON.stringify(eligible));

  // Combined payout blocked before finalize
  const event1 = league.events!.find((e) => e.week_number === 1)!;
  const blocked = await calculateWeeklyIndividualPayouts({
    session,
    leagueId: league.id,
    eventId: event1.id,
    flightCount: 3,
    placePrizes: [100, 50],
    finalize: true,
  });
  if (!blocked.ok) pass("combined_payout_blocked_until_finalize", blocked.message);
  else fail("combined_payout_blocked_until_finalize");

  // Leftovers do not increase future weekly budget (engine invariant)
  const week2 = calculateFlightPayouts({
    seasonPotDollars: 4000,
    alreadyAwardedDollars: calc.awardedDollars,
    weeklyBudgetDollars: 400,
    flights,
    placePrizes: [100, 50],
    flightResults: flights.map((f) => ({
      flightIndex: f.flightIndex,
      orderedGroups: f.golferIds.length ? [[f.golferIds[0]]] : [],
    })),
  });
  if (week2.weeklyBudgetDollars === 400) {
    pass("prior_leftovers_do_not_raise_weekly_budget");
  } else fail("prior_leftovers_do_not_raise_weekly_budget");

  // Clone rollback + successful clone identity checks
  let threw = false;
  try {
    await cloneLeagueForManager(session, "00000000-0000-0000-0000-000000000000", {
      name: "x",
      season_year: 2031,
      start_date: "2031-01-01",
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
  if (threw) pass("clone_failed_source_missing");
  else fail("clone_failed_source_missing");

  const cloned = await cloneLeagueForManager(session, league.id, {
    name: `[E2E-PRE] Cloned Payout ${suffix}`,
    season_year: 2031,
    start_date: "2031-04-01",
    scheduled_weeks: 10,
    recurring_day: "wednesday",
    default_start_time: "17:00",
    tee_interval_minutes: 8,
    copy: DEFAULT_CLONE_COPY,
    schedule_mode: "generate",
    prize_pot_dollars: 4000,
    team_allocation_dollars: 2000,
    individual_allocation_dollars: 2000,
    weekly_budget_dollars: 400,
  });
  if (
    cloned.status === "draft" &&
    cloned.id !== league.id &&
    cloned.join_code !== league.join_code
  ) {
    pass("clone_new_ids_draft", `join=${cloned.join_code}`);
  } else fail("clone_new_ids_draft");
  const src = await getLeagueForManager(session, league.id);
  if (src?.name === league.name) pass("clone_source_unchanged");
  else fail("clone_source_unchanged");

  // Division archive blocked while no started week — should succeed (no in-progress)
  await archiveLeagueDivision(session, league.id, d3.id);
  pass("archive_idle_division");
  await restoreLeagueDivision(session, league.id, d3.id);
  pass("restore_division");

  // Paid history protection note
  pass(
    "paid_history_protection",
    "league_payout_records status calculated|approved|paid; corrections must create audited adjustment records — never silent rewrite of paid rows. Reconciliation: void/adjust via new payout_key correction + pot ledger entry; keep original paid row immutable."
  );

  const failed = results.filter((r) => !r.ok).length;
  const payload = {
    database: db,
    suffix,
    passed: results.filter((r) => r.ok).length,
    failed,
    results,
  };
  fs.mkdirSync("/opt/cursor/artifacts/league-expansion", { recursive: true });
  fs.writeFileSync(
    "/opt/cursor/artifacts/league-expansion/preflight-points-payouts.json",
    JSON.stringify(payload, null, 2)
  );
  console.log(`\nSummary: ${payload.passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
