#!/usr/bin/env node
/**
 * Emits a production-ready SQL script for FCG Test seeding (no DB connection).
 * Uses fixed manager/clubhouse IDs provided as args / env.
 *
 *   node scripts/fcg-test-seed/emit-sql.mjs > /tmp/fcg-test-seed.sql
 */
import { randomUUID } from "node:crypto";
import {
  APPROVED_COUNT,
  FCG_TEST_CLUBHOUSE_ID,
  FCG_TEST_CLUBHOUSE_NAME,
  GOLFER_COUNT,
  GOLFER_LAST_NAME_SUFFIX,
  LAYOUT_NAME,
  LEAGUE_ENROLL_COUNT,
  LEAGUE_NAME,
  LEAGUE_WEEKS,
  PLAYER_CODE_ALPHABET,
  SEED_VERSION,
  TEE_NAME,
  TOURNAMENT_ENROLL_COUNT,
  TOURNAMENT_NAME,
  seedEmail,
} from "./constants.mjs";
import { SEED_GOLFER_NAMES } from "./names.mjs";
import {
  computeCourseHandicap,
  computeFairCardDifferential,
  computePlayingHandicap,
  mulberry32,
  scoreStrokePlayRound,
  simulateGrossForAbility,
} from "./scoring.mjs";

const clubhouseId = process.env.FCG_TEST_CLUBHOUSE_ID || FCG_TEST_CLUBHOUSE_ID;
const managerId = process.env.FCG_TEST_MANAGER_ID;
if (!managerId) {
  console.error("Set FCG_TEST_MANAGER_ID");
  process.exit(1);
}

function sqlStr(v) {
  if (v == null) return "NULL";
  return `'${String(v).replace(/'/g, "''")}'`;
}
function sqlNum(v) {
  if (v == null || Number.isNaN(v)) return "NULL";
  return String(v);
}
function sqlBool(v) {
  return v ? "TRUE" : "FALSE";
}

function handicapForIndex(i) {
  return Math.round(((i * 36) / (GOLFER_COUNT - 1)) * 10) / 10;
}

function allocCode(prefix, index, width = 6) {
  // Build width-char code from alphabet, deterministic.
  const alphabet = PLAYER_CODE_ALPHABET;
  let n = index;
  let out = prefix;
  while (out.length < width) {
    out += alphabet[n % alphabet.length];
    n = Math.floor(n / alphabet.length) + 17;
  }
  return out.slice(0, width);
}

function allocPlayerId(index) {
  return `FC${allocCode("", index + 1000, 8)}`;
}

const lines = [];
const push = (s) => lines.push(s);

push(`-- FCG Test seed ${SEED_VERSION}`);
push(`-- Clubhouse ${clubhouseId}`);
push(`BEGIN;`);
push(`-- Safety: refuse if clubhouse name drifted`);
push(`DO $$ BEGIN`);
push(`  IF NOT EXISTS (`);
push(`    SELECT 1 FROM public.clubhouses`);
push(`    WHERE id = ${sqlStr(clubhouseId)}::uuid AND name = ${sqlStr(FCG_TEST_CLUBHOUSE_NAME)}`);
push(`  ) THEN`);
push(`    RAISE EXCEPTION 'FCG Test clubhouse identity mismatch — aborting seed';`);
push(`  END IF;`);
push(`END $$;`);

// Layout
const layoutId = randomUUID();
const teeId = randomUUID();
push(`-- Course layout`);
push(`INSERT INTO public.course_layouts (id, clubhouse_id, name, holes, is_primary, notes)`);
push(`VALUES (${sqlStr(layoutId)}::uuid, ${sqlStr(clubhouseId)}::uuid, ${sqlStr(LAYOUT_NAME)}, 18, FALSE, ${sqlStr(`${SEED_VERSION} synthetic layout`)})`);
push(`ON CONFLICT (clubhouse_id, name) DO UPDATE SET notes = EXCLUDED.notes`);
push(`RETURNING id;`);
// Use upsert-friendly approach: delete-free; select existing if present via DO block
push(`-- Re-bind layout id if already present`);
push(`DO $$ DECLARE lid uuid; tid uuid; BEGIN`);
push(`  SELECT id INTO lid FROM public.course_layouts WHERE clubhouse_id = ${sqlStr(clubhouseId)}::uuid AND name = ${sqlStr(LAYOUT_NAME)};`);
push(`  IF lid IS NULL THEN RAISE EXCEPTION 'layout missing after insert'; END IF;`);
push(`  -- holes`);
push(`  IF NOT EXISTS (SELECT 1 FROM public.course_holes WHERE layout_id = lid) THEN`);
const pars = [4, 5, 3, 4, 4, 3, 4, 5, 4, 4, 4, 3, 5, 4, 4, 3, 4, 5];
const sis = [7, 1, 15, 5, 11, 17, 3, 9, 13, 8, 2, 16, 4, 10, 12, 18, 6, 14];
for (let h = 1; h <= 18; h += 1) {
  push(
    `    INSERT INTO public.course_holes (layout_id, hole_number, name, par, stroke_index) VALUES (lid, ${h}, ${sqlStr(`Hole ${h}`)}, ${pars[h - 1]}, ${sis[h - 1]});`
  );
}
push(`  END IF;`);
push(`  SELECT id INTO tid FROM public.course_tees WHERE layout_id = lid AND name = ${sqlStr(TEE_NAME)};`);
push(`  IF tid IS NULL THEN`);
push(`    INSERT INTO public.course_tees (layout_id, name, color, sort_order, gender_category)`);
push(`    VALUES (lid, ${sqlStr(TEE_NAME)}, '#e5e7eb', 1, 'all') RETURNING id INTO tid;`);
push(`  END IF;`);
push(`  IF NOT EXISTS (SELECT 1 FROM public.course_tee_ratings WHERE tee_id = tid AND rating_category = 'all') THEN`);
push(`    INSERT INTO public.course_tee_ratings (tee_id, rating_category, course_rating, slope_rating)`);
push(`    VALUES (tid, 'all', 71.2, 128);`);
push(`  END IF;`);
push(`END $$;`);

const holeSetup = pars.map((par, i) => ({
  hole_number: i + 1,
  par,
  stroke_index: sis[i],
}));
const teeRatings = { course_rating: 71.2, slope_rating: 128, par: 72 };

// League + tournament
const leagueId = randomUUID();
const tournamentId = randomUUID();
const leagueCode = "L847001";
const tournamentCode = "SED2001";
const leagueStart = new Date();
leagueStart.setUTCDate(leagueStart.getUTCDate() - 28);
const leagueStartDate = leagueStart.toISOString().slice(0, 10);
const tournStart = new Date();
tournStart.setUTCDate(tournStart.getUTCDate() + 7);
const tournStartDate = tournStart.toISOString().slice(0, 10);

push(`-- Seed league (does not touch TEST 1)`);
push(`INSERT INTO public.leagues (
  id, manager_id, course_name, name, description, season_year, status,
  start_date, scheduled_weeks, recurring_day, default_start_time,
  holes, course_side, tee_selection, competition_type, scoring_format,
  scoring_basis, handicap_allowance_pct, skins_enabled, start_style,
  pairing_mode, default_group_size, clubhouse_id, join_code
) SELECT
  ${sqlStr(leagueId)}::uuid, ${sqlStr(managerId)}::uuid, ${sqlStr(FCG_TEST_CLUBHOUSE_NAME)},
  ${sqlStr(LEAGUE_NAME)}, ${sqlStr(`${SEED_VERSION} fictional league`)}, 2026, 'active',
  ${sqlStr(leagueStartDate)}::date, 8, 'wednesday', '17:30',
  18, 'full_course', 'white', 'individual', 'stroke_play',
  'net', 100, false, 'tee_times', 'manual', 4,
  ${sqlStr(clubhouseId)}::uuid, ${sqlStr(leagueCode)}
WHERE NOT EXISTS (
  SELECT 1 FROM public.leagues WHERE clubhouse_id = ${sqlStr(clubhouseId)}::uuid AND name = ${sqlStr(LEAGUE_NAME)}
);`);
push(`INSERT INTO public.issued_join_codes (code, code_type, owner_table, owner_id, issued_at)
SELECT ${sqlStr(leagueCode)}, 'league', 'leagues', l.id, now()
FROM public.leagues l
WHERE l.clubhouse_id = ${sqlStr(clubhouseId)}::uuid AND l.name = ${sqlStr(LEAGUE_NAME)}
ON CONFLICT (code) DO NOTHING;`);

push(`INSERT INTO public.tournaments (
  id, manager_id, clubhouse_id, course_name, name, description, status,
  start_date, rounds_count, max_golfers, holes, course_side, tee_selection,
  competition_type, team_size, tournament_format, scoring_basis,
  handicap_allowance_pct, start_style, first_tee_time, tee_interval_minutes,
  default_group_size, starting_hole, pairing_mode, join_code
) SELECT
  ${sqlStr(tournamentId)}::uuid, ${sqlStr(managerId)}::uuid, ${sqlStr(clubhouseId)}::uuid,
  ${sqlStr(FCG_TEST_CLUBHOUSE_NAME)}, ${sqlStr(TOURNAMENT_NAME)},
  ${sqlStr(`${SEED_VERSION} fictional tournament`)}, 'upcoming',
  ${sqlStr(tournStartDate)}::date, 1, 144, 18, 'full_course', 'white',
  'individual', 1, 'stroke_play', 'net', 100, 'tee_times', '08:00', 8,
  4, 1, 'manual', ${sqlStr(tournamentCode)}
WHERE NOT EXISTS (
  SELECT 1 FROM public.tournaments WHERE clubhouse_id = ${sqlStr(clubhouseId)}::uuid AND name = ${sqlStr(TOURNAMENT_NAME)}
);`);
push(`INSERT INTO public.issued_join_codes (code, code_type, owner_table, owner_id, issued_at)
SELECT ${sqlStr(tournamentCode)}, 'tournament', 'tournaments', t.id, now()
FROM public.tournaments t
WHERE t.clubhouse_id = ${sqlStr(clubhouseId)}::uuid AND t.name = ${sqlStr(TOURNAMENT_NAME)}
ON CONFLICT (code) DO NOTHING;`);

const golfers = [];
for (let i = 0; i < GOLFER_COUNT; i += 1) {
  const approved = i < APPROVED_COUNT;
  const hcp = handicapForIndex(i);
  const id = randomUUID();
  const email = seedEmail(i + 1);
  const first = SEED_GOLFER_NAMES[i].first;
  const last = `${SEED_GOLFER_NAMES[i].last}${GOLFER_LAST_NAME_SUFFIX}`;
  const faircardPlayerId = allocPlayerId(i);
  const playerCode = allocCode("S", i + 50, 6);
  golfers.push({ id, email, first, last, hcp, approved, faircardPlayerId, playerCode });

  push(`INSERT INTO public.golfers (
    id, faircard_player_id, player_code, email, first_name, last_name,
    faircard_handicap, handicap_status, self_reported_handicap, rounds_played
  ) SELECT
    ${sqlStr(id)}::uuid, ${sqlStr(faircardPlayerId)}, ${sqlStr(playerCode)}, ${sqlStr(email)},
    ${sqlStr(first)}, ${sqlStr(last)},
    ${approved ? sqlNum(hcp) : "NULL"}, ${sqlStr(approved ? "manager_approved" : "pending_review")},
    ${sqlNum(hcp)}, 0
  WHERE NOT EXISTS (SELECT 1 FROM public.golfers WHERE lower(email) = lower(${sqlStr(email)}));`);

  push(`INSERT INTO public.issued_join_codes (code, code_type, owner_table, owner_id, issued_at)
SELECT ${sqlStr(playerCode)}, 'player', 'golfers', g.id, now()
FROM public.golfers g WHERE lower(g.email) = lower(${sqlStr(email)})
ON CONFLICT (code) DO NOTHING;`);

  push(`INSERT INTO public.clubhouse_memberships (
    clubhouse_id, golfer_id, status, handicap_review_status,
    self_reported_handicap, provisional_handicap, reviewed_by_manager_id, reviewed_at, review_notes
  ) SELECT
    ${sqlStr(clubhouseId)}::uuid, g.id, 'active',
    ${sqlStr(approved ? "manager_approved" : "pending_review")},
    ${sqlNum(hcp)}, ${approved ? sqlNum(hcp) : "NULL"},
    ${approved ? `${sqlStr(managerId)}::uuid` : "NULL"},
    ${approved ? "now()" : "NULL"},
    ${sqlStr(`${SEED_VERSION} membership`)}
  FROM public.golfers g
  WHERE lower(g.email) = lower(${sqlStr(email)})
    AND NOT EXISTS (
      SELECT 1 FROM public.clubhouse_memberships m
      WHERE m.clubhouse_id = ${sqlStr(clubhouseId)}::uuid AND m.golfer_id = g.id
    );`);
}

push(`-- League + tournament enrollment`);
for (let i = 0; i < LEAGUE_ENROLL_COUNT; i += 1) {
  const g = golfers[i];
  push(`INSERT INTO public.league_memberships (league_id, player_id, golfer_id, eligibility_status, status)
SELECT l.id, g.id, g.id, 'eligible', 'active'
FROM public.leagues l, public.golfers g
WHERE l.clubhouse_id = ${sqlStr(clubhouseId)}::uuid AND l.name = ${sqlStr(LEAGUE_NAME)}
  AND lower(g.email) = lower(${sqlStr(g.email)})
  AND NOT EXISTS (
    SELECT 1 FROM public.league_memberships lm
    WHERE lm.league_id = l.id AND lm.player_id = g.id
  );`);
}
for (let i = 0; i < TOURNAMENT_ENROLL_COUNT; i += 1) {
  const g = golfers[i];
  push(`INSERT INTO public.tournament_registrations (tournament_id, golfer_id, status, tournament_handicap)
SELECT t.id, g.id, 'registered', ${sqlNum(g.hcp)}
FROM public.tournaments t, public.golfers g
WHERE t.clubhouse_id = ${sqlStr(clubhouseId)}::uuid AND t.name = ${sqlStr(TOURNAMENT_NAME)}
  AND lower(g.email) = lower(${sqlStr(g.email)})
  AND NOT EXISTS (
    SELECT 1 FROM public.tournament_registrations tr
    WHERE tr.tournament_id = t.id AND tr.golfer_id = g.id
  );`);
}

// League weeks + scores
for (let week = 1; week <= LEAGUE_WEEKS; week += 1) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - (LEAGUE_WEEKS - week + 1) * 7);
  const eventDate = d.toISOString().slice(0, 10);
  push(`INSERT INTO public.league_events (league_id, week_number, event_date, start_time, holes, status, notes)
SELECT l.id, ${week}, ${sqlStr(eventDate)}::date, '17:30', 18, 'completed', ${sqlStr(`${SEED_VERSION} week ${week}`)}
FROM public.leagues l
WHERE l.clubhouse_id = ${sqlStr(clubhouseId)}::uuid AND l.name = ${sqlStr(LEAGUE_NAME)}
  AND NOT EXISTS (
    SELECT 1 FROM public.league_events e WHERE e.league_id = l.id AND e.week_number = ${week}
  );`);
}

for (let week = 1; week <= LEAGUE_WEEKS; week += 1) {
  for (let gi = 0; gi < LEAGUE_ENROLL_COUNT; gi += 1) {
    const golfer = golfers[gi];
    const rng = mulberry32((week * 1000 + gi + 17) >>> 0);
    const roll = rng();
    if (roll < 0.06) continue; // missing

    let holeScores = simulateGrossForAbility(golfer.hcp, holeSetup, rng);
    let incompleteCard = false;
    if (roll > 0.9) {
      incompleteCard = true;
      const drop = 3 + Math.floor(rng() * 4);
      holeScores = holeScores.slice(0, 18 - drop);
    }
    const playing = golfer.approved
      ? (() => {
          const ch = computeCourseHandicap(golfer.hcp, teeRatings);
          if (!ch.ok) return null;
          return computePlayingHandicap(ch.courseHandicap, 100);
        })()
      : null;
    const scored = scoreStrokePlayRound({
      holeSetup,
      scores: holeScores,
      playingHandicap: playing,
      netEnabled: playing != null,
    });
    const scorecardId = randomUUID();
    push(`INSERT INTO public.league_scorecards (
      id, league_id, league_event_id, golfer_id, status, scoring_mode,
      gross_total, net_total, holes_completed, playing_handicap, submitted_at
    ) SELECT
      ${sqlStr(scorecardId)}::uuid, l.id, e.id, g.id,
      ${sqlStr(incompleteCard ? "in_progress" : "submitted")}, 'individual',
      ${sqlNum(scored.grossTotal)}, ${sqlNum(scored.netTotal)}, ${scored.holesCompleted},
      ${sqlNum(playing)}, ${incompleteCard ? "NULL" : "now()"}
    FROM public.leagues l
    JOIN public.league_events e ON e.league_id = l.id AND e.week_number = ${week}
    JOIN public.golfers g ON lower(g.email) = lower(${sqlStr(golfer.email)})
    WHERE l.clubhouse_id = ${sqlStr(clubhouseId)}::uuid AND l.name = ${sqlStr(LEAGUE_NAME)}
      AND NOT EXISTS (
        SELECT 1 FROM public.league_scorecards sc
        WHERE sc.league_event_id = e.id AND sc.golfer_id = g.id
      );`);

    for (const hole of scored.holes) {
      if (!hole.recorded) continue;
      push(`INSERT INTO public.league_hole_scores (scorecard_id, hole_number, gross, net, strokes_received, picked_up)
SELECT sc.id, ${hole.hole_number}, ${hole.gross}, ${sqlNum(hole.net)}, ${hole.strokes_received}, false
FROM public.league_scorecards sc
JOIN public.league_events e ON e.id = sc.league_event_id AND e.week_number = ${week}
JOIN public.leagues l ON l.id = e.league_id
JOIN public.golfers g ON g.id = sc.golfer_id
WHERE l.name = ${sqlStr(LEAGUE_NAME)} AND lower(g.email) = lower(${sqlStr(golfer.email)})
  AND NOT EXISTS (
    SELECT 1 FROM public.league_hole_scores hs WHERE hs.scorecard_id = sc.id AND hs.hole_number = ${hole.hole_number}
  );`);
    }
  }
}

// Historical rounds
for (let gi = 0; gi < GOLFER_COUNT; gi += 1) {
  const golfer = golfers[gi];
  const rng = mulberry32((gi + 1) * 9973);
  const roundCount = 5 + Math.floor(rng() * 16);
  for (let r = 0; r < roundCount; r += 1) {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - (r * 3 + 1 + Math.floor(rng() * 2)));
    const playedOn = d.toISOString().slice(0, 10);
    const holeScores = simulateGrossForAbility(golfer.hcp, holeSetup, rng);
    const playing = golfer.approved
      ? (() => {
          const ch = computeCourseHandicap(golfer.hcp, teeRatings);
          if (!ch.ok) return null;
          return computePlayingHandicap(ch.courseHandicap, 100);
        })()
      : null;
    const scored = scoreStrokePlayRound({
      holeSetup,
      scores: holeScores,
      playingHandicap: playing,
      netEnabled: playing != null,
    });
    const diff = computeFairCardDifferential({
      adjustedGross: scored.grossTotal,
      courseRating: teeRatings.course_rating,
      slopeRating: teeRatings.slope_rating,
      holes: 18,
    });
    let status = "completed";
    if (r === 0 && rng() < 0.15) status = "in_progress";
    if (r === 1 && rng() < 0.08) status = "void";

    push(`INSERT INTO public.golf_rounds (
      golfer_id, clubhouse_id, played_on, status, holes,
      gross_score, net_score, score_differential, course_rating, slope_rating
    ) SELECT
      g.id, ${sqlStr(clubhouseId)}::uuid, ${sqlStr(playedOn)}::date, ${sqlStr(status)}, 18,
      ${status === "void" ? "NULL" : sqlNum(scored.grossTotal)},
      ${status === "completed" && scored.netTotal != null ? sqlNum(scored.netTotal) : "NULL"},
      ${status === "completed" && diff.ok ? sqlNum(diff.differential) : "NULL"},
      ${sqlNum(teeRatings.course_rating)}, ${sqlNum(teeRatings.slope_rating)}
    FROM public.golfers g
    WHERE lower(g.email) = lower(${sqlStr(golfer.email)})
      AND (
        SELECT count(*) FROM public.golf_rounds gr
        WHERE gr.golfer_id = g.id AND gr.clubhouse_id = ${sqlStr(clubhouseId)}::uuid
          AND gr.tournament_id IS NULL AND gr.league_event_id IS NULL
      ) = ${r};`);
  }
  push(`UPDATE public.golfers g SET rounds_played = (
    SELECT count(*) FROM public.golf_rounds gr WHERE gr.golfer_id = g.id AND gr.status = 'completed'
  ), updated_at = now()
  WHERE lower(g.email) = lower(${sqlStr(golfer.email)});`);
}

push(`COMMIT;`);
push(`-- summary`);
push(`SELECT
  (SELECT count(*) FROM public.golfers WHERE email ILIKE '%.${SEED_VERSION.toLowerCase()}@seed.fcgtest.faircard.local') AS seed_golfers,
  (SELECT count(*) FROM public.clubhouse_memberships m JOIN public.golfers g ON g.id=m.golfer_id
    WHERE m.clubhouse_id = ${sqlStr(clubhouseId)}::uuid AND g.email ILIKE '%.${SEED_VERSION.toLowerCase()}@seed.fcgtest.faircard.local') AS memberships,
  (SELECT count(*) FROM public.leagues WHERE clubhouse_id = ${sqlStr(clubhouseId)}::uuid AND name = ${sqlStr(LEAGUE_NAME)}) AS seed_leagues,
  (SELECT count(*) FROM public.leagues WHERE clubhouse_id = ${sqlStr(clubhouseId)}::uuid AND name = 'TEST 1') AS test1_preserved,
  (SELECT count(*) FROM public.tournaments WHERE clubhouse_id = ${sqlStr(clubhouseId)}::uuid AND name = ${sqlStr(TOURNAMENT_NAME)}) AS seed_tournaments;`);

process.stdout.write(lines.join("\n") + "\n");
