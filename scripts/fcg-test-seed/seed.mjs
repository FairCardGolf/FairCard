#!/usr/bin/env node
/**
 * Idempotent FCG Test seed — golfers, handicaps, league/tournament enrollment,
 * four weeks of league scores, and historical golf_rounds.
 *
 * Safety:
 * - Targets only the FCG Test clubhouse UUID/name
 * - Synthetic emails @seed.fcgtest.faircard.local
 * - No managers created in production mode (uses existing clubhouse manager)
 * - No emails, subscriptions, or real customer accounts
 * - Does not overwrite existing non-seed records
 *
 * Usage:
 *   DATABASE_URL=postgres://... \
 *   FCG_TEST_CLUBHOUSE_ID=ce70ca28-5ef8-43a4-ade3-6186daa26072 \
 *   CONFIRM_FCG_TEST_SEED=1 \
 *   node scripts/fcg-test-seed/seed.mjs
 *
 * Local harness sets LOCAL_SEED=1 and skips CONFIRM.
 */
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
  PENDING_COUNT,
  SEED_VERSION,
  TEE_NAME,
  TOURNAMENT_ENROLL_COUNT,
  TOURNAMENT_NAME,
  seedEmail,
} from "./constants.mjs";
import {
  allocateCompetitionCode,
  allocateUniquePlayerIdentifiers,
  registerJoinCode,
  withClient,
} from "./db.mjs";
import { SEED_GOLFER_NAMES } from "./names.mjs";
import {
  computeCourseHandicap,
  computeFairCardDifferential,
  computePlayingHandicap,
  mulberry32,
  scoreStrokePlayRound,
  simulateGrossForAbility,
} from "./scoring.mjs";

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function handicapForIndex(i) {
  // Spread 0..36 across 40 golfers (index 0..39)
  return Math.round((i * 36) / (GOLFER_COUNT - 1) * 10) / 10;
}

async function resolveClubhouse(client) {
  const id = (process.env.FCG_TEST_CLUBHOUSE_ID || FCG_TEST_CLUBHOUSE_ID).trim();
  const { rows } = await client.query(
    `select id, name, join_code from public.clubhouses where id = $1::uuid`,
    [id]
  );
  assert(rows.length === 1, `Clubhouse ${id} not found.`);
  assert(
    rows[0].name === FCG_TEST_CLUBHOUSE_NAME,
    `Refusing seed: clubhouse name is "${rows[0].name}", expected "${FCG_TEST_CLUBHOUSE_NAME}".`
  );
  return rows[0];
}

async function resolveManager(client, clubhouseId) {
  const { rows } = await client.query(
    `select m.id, m.username, m.course_name
     from public.clubhouse_managers cm
     join public.managers m on m.id = cm.manager_id
     where cm.clubhouse_id = $1::uuid
     order by case when cm.role = 'owner' then 0 else 1 end, cm.created_at
     limit 1`,
    [clubhouseId]
  );
  assert(rows.length === 1, "FCG Test has no manager association.");
  return rows[0];
}

async function ensureCourseLayout(client, clubhouseId) {
  let { rows } = await client.query(
    `select id, holes from public.course_layouts
     where clubhouse_id = $1::uuid and name = $2`,
    [clubhouseId, LAYOUT_NAME]
  );
  let layoutId;
  if (rows.length) {
    layoutId = rows[0].id;
  } else {
    const inserted = await client.query(
      `insert into public.course_layouts (clubhouse_id, name, holes, is_primary, notes)
       values ($1::uuid, $2, 18, true, $3)
       returning id`,
      [clubhouseId, LAYOUT_NAME, `${SEED_VERSION} synthetic layout for Hub scoring tests`]
    );
    layoutId = inserted.rows[0].id;
  }

  const holeCount = await client.query(
    `select count(*)::int as n from public.course_holes where layout_id = $1::uuid`,
    [layoutId]
  );
  if (holeCount.rows[0].n === 0) {
    // Classic-ish par-72 SI pattern
    const pars = [4, 5, 3, 4, 4, 3, 4, 5, 4, 4, 4, 3, 5, 4, 4, 3, 4, 5];
    const sis = [7, 1, 15, 5, 11, 17, 3, 9, 13, 8, 2, 16, 4, 10, 12, 18, 6, 14];
    for (let h = 1; h <= 18; h += 1) {
      await client.query(
        `insert into public.course_holes (layout_id, hole_number, name, par, stroke_index)
         values ($1::uuid, $2, $3, $4, $5)`,
        [layoutId, h, `Hole ${h}`, pars[h - 1], sis[h - 1]]
      );
    }
  }

  let tee = await client.query(
    `select id from public.course_tees where layout_id = $1::uuid and name = $2`,
    [layoutId, TEE_NAME]
  );
  let teeId;
  if (tee.rows.length) {
    teeId = tee.rows[0].id;
  } else {
    const ins = await client.query(
      `insert into public.course_tees (layout_id, name, color, sort_order, gender_category)
       values ($1::uuid, $2, '#e5e7eb', 1, 'all')
       returning id`,
      [layoutId, TEE_NAME]
    );
    teeId = ins.rows[0].id;
  }

  const rating = await client.query(
    `select id, course_rating, slope_rating from public.course_tee_ratings
     where tee_id = $1::uuid and rating_category = 'all'`,
    [teeId]
  );
  if (!rating.rows.length) {
    await client.query(
      `insert into public.course_tee_ratings
         (tee_id, rating_category, course_rating, slope_rating)
       values ($1::uuid, 'all', 71.2, 128)`,
      [teeId]
    );
  }

  const holes = await client.query(
    `select hole_number, par, stroke_index
     from public.course_holes where layout_id = $1::uuid
     order by hole_number`,
    [layoutId]
  );
  const teeMeta = await client.query(
    `select course_rating, slope_rating from public.course_tee_ratings
     where tee_id = $1::uuid and rating_category = 'all'`,
    [teeId]
  );

  const parTotal = holes.rows.reduce((s, h) => s + Number(h.par), 0);
  return {
    layoutId,
    teeId,
    holeSetup: holes.rows.map((h) => ({
      hole_number: Number(h.hole_number),
      par: Number(h.par),
      stroke_index: Number(h.stroke_index),
    })),
    teeRatings: {
      course_rating: Number(teeMeta.rows[0].course_rating),
      slope_rating: Number(teeMeta.rows[0].slope_rating),
      par: parTotal,
    },
  };
}

async function ensureLeague(client, { clubhouseId, managerId }) {
  let { rows } = await client.query(
    `select id, join_code, scoring_basis, handicap_allowance_pct, holes, status
     from public.leagues
     where clubhouse_id = $1::uuid and name = $2`,
    [clubhouseId, LEAGUE_NAME]
  );
  if (rows.length) return rows[0];

  const joinCode = await allocateCompetitionCode(client, "L");
  const start = new Date();
  start.setUTCDate(start.getUTCDate() - 28);
  const startDate = start.toISOString().slice(0, 10);
  const ins = await client.query(
    `insert into public.leagues (
       manager_id, course_name, name, description, season_year, status,
       start_date, scheduled_weeks, recurring_day, default_start_time,
       holes, course_side, tee_selection, competition_type, scoring_format,
       scoring_basis, handicap_allowance_pct, skins_enabled, start_style,
       pairing_mode, default_group_size, clubhouse_id, join_code
     ) values (
       $1::uuid, $2, $3, $4, 2026, 'active',
       $5::date, 8, 'wednesday', '17:30',
       18, 'full_course', 'white', 'individual', 'stroke_play',
       'net', 100, false, 'tee_times',
       'manual', 4, $6::uuid, $7
     ) returning id, join_code, scoring_basis, handicap_allowance_pct, holes, status`,
    [
      managerId,
      FCG_TEST_CLUBHOUSE_NAME,
      LEAGUE_NAME,
      `${SEED_VERSION} fictional league for Manager Hub testing. Do not treat as real competition.`,
      startDate,
      clubhouseId,
      joinCode,
    ]
  );
  await registerJoinCode(client, {
    code: joinCode,
    codeType: "league",
    ownerTable: "leagues",
    ownerId: ins.rows[0].id,
  });
  return ins.rows[0];
}

async function ensureTournament(client, { clubhouseId, managerId }) {
  let { rows } = await client.query(
    `select id, join_code, status from public.tournaments
     where clubhouse_id = $1::uuid and name = $2`,
    [clubhouseId, TOURNAMENT_NAME]
  );
  if (rows.length) return rows[0];

  // AAA#### satisfies both legacy and permanent join-code check constraints.
  let joinCode = null;
  for (let i = 0; i < 40; i += 1) {
    const code = `SED${String(1000 + i).padStart(4, "0")}`;
    const taken = await client.query(
      `select exists(select 1 from public.issued_join_codes where code = $1) as t`,
      [code]
    );
    if (!taken.rows[0].t) {
      joinCode = code;
      break;
    }
  }
  assert(joinCode, "Could not allocate tournament join code.");

  const start = new Date();
  start.setUTCDate(start.getUTCDate() + 7);
  const startDate = start.toISOString().slice(0, 10);
  const ins = await client.query(
    `insert into public.tournaments (
       manager_id, clubhouse_id, course_name, name, description, status,
       start_date, rounds_count, max_golfers, holes, course_side, tee_selection,
       competition_type, team_size, tournament_format, scoring_basis,
       handicap_allowance_pct, start_style, first_tee_time, tee_interval_minutes,
       default_group_size, starting_hole, pairing_mode, join_code
     ) values (
       $1::uuid, $2::uuid, $3, $4, $5, 'upcoming',
       $6::date, 1, 144, 18, 'full_course', 'white',
       'individual', 1, 'stroke_play', 'net',
       100, 'tee_times', '08:00', 8,
       4, 1, 'manual', $7
     ) returning id, join_code, status`,
    [
      managerId,
      clubhouseId,
      FCG_TEST_CLUBHOUSE_NAME,
      TOURNAMENT_NAME,
      `${SEED_VERSION} fictional tournament for Manager Hub testing.`,
      startDate,
      joinCode,
    ]
  );
  await registerJoinCode(client, {
    code: joinCode,
    codeType: "tournament",
    ownerTable: "tournaments",
    ownerId: ins.rows[0].id,
  });
  return ins.rows[0];
}

async function ensureGolfer(client, { index, name, approved }) {
  const email = seedEmail(index);
  const existing = await client.query(
    `select id, faircard_player_id, player_code, faircard_handicap, handicap_status
     from public.golfers where lower(email) = lower($1)`,
    [email]
  );
  const hcp = handicapForIndex(index - 1);
  const lastName = `${name.last}${GOLFER_LAST_NAME_SUFFIX}`;

  if (existing.rows.length) {
    // Refresh handicap posture for seed golfers only — never touch non-seed rows.
    if (approved) {
      await client.query(
        `update public.golfers
         set first_name = $2,
             last_name = $3,
             faircard_handicap = $4,
             handicap_status = 'manager_approved',
             self_reported_handicap = $4,
             updated_at = now()
         where id = $1::uuid`,
        [existing.rows[0].id, name.first, lastName, hcp]
      );
    } else {
      await client.query(
        `update public.golfers
         set first_name = $2,
             last_name = $3,
             faircard_handicap = null,
             handicap_status = 'pending_review',
             self_reported_handicap = $4,
             updated_at = now()
         where id = $1::uuid`,
        [existing.rows[0].id, name.first, lastName, hcp]
      );
    }
    return { ...existing.rows[0], email, handicap: hcp, approved, created: false };
  }

  const ids = await allocateUniquePlayerIdentifiers(client);
  const ins = await client.query(
    `insert into public.golfers (
       faircard_player_id, player_code, email, first_name, last_name,
       faircard_handicap, handicap_status, self_reported_handicap, rounds_played
     ) values ($1,$2,$3,$4,$5,$6,$7,$8,0)
     returning id, faircard_player_id, player_code`,
    [
      ids.faircardPlayerId,
      ids.playerCode,
      email,
      name.first,
      lastName,
      approved ? hcp : null,
      approved ? "manager_approved" : "pending_review",
      hcp,
    ]
  );
  await registerJoinCode(client, {
    code: ids.playerCode,
    codeType: "player",
    ownerTable: "golfers",
    ownerId: ins.rows[0].id,
  });
  return {
    id: ins.rows[0].id,
    faircard_player_id: ins.rows[0].faircard_player_id,
    player_code: ins.rows[0].player_code,
    email,
    handicap: hcp,
    approved,
    created: true,
  };
}

async function ensureMembership(client, { clubhouseId, golfer, managerId }) {
  const existing = await client.query(
    `select id from public.clubhouse_memberships
     where clubhouse_id = $1::uuid and golfer_id = $2::uuid`,
    [clubhouseId, golfer.id]
  );
  if (existing.rows.length) {
    await client.query(
      `update public.clubhouse_memberships
       set status = 'active',
           handicap_review_status = $2,
           self_reported_handicap = $3,
           provisional_handicap = $4,
           reviewed_by_manager_id = $5,
           reviewed_at = case when $6::boolean then now() else null end,
           updated_at = now()
       where id = $1::uuid`,
      [
        existing.rows[0].id,
        golfer.approved ? "manager_approved" : "pending_review",
        golfer.handicap,
        golfer.approved ? golfer.handicap : null,
        golfer.approved ? managerId : null,
        golfer.approved,
      ]
    );
    return;
  }
  await client.query(
    `insert into public.clubhouse_memberships (
       clubhouse_id, golfer_id, status, handicap_review_status,
       self_reported_handicap, provisional_handicap,
       reviewed_by_manager_id, reviewed_at, review_notes
     ) values (
       $1::uuid, $2::uuid, 'active', $3, $4, $5, $6,
       case when $7::boolean then now() else null end,
       $8
     )`,
    [
      clubhouseId,
      golfer.id,
      golfer.approved ? "manager_approved" : "pending_review",
      golfer.handicap,
      golfer.approved ? golfer.handicap : null,
      golfer.approved ? managerId : null,
      golfer.approved,
      `${SEED_VERSION} membership`,
    ]
  );
}

async function ensureLeagueMembership(client, { leagueId, golfer }) {
  const existing = await client.query(
    `select id from public.league_memberships
     where league_id = $1::uuid and player_id = $2::uuid`,
    [leagueId, golfer.id]
  );
  if (existing.rows.length) {
    await client.query(
      `update public.league_memberships
       set status = 'active', left_at = null, golfer_id = $2::uuid,
           eligibility_status = 'eligible'
       where id = $1::uuid`,
      [existing.rows[0].id, golfer.id]
    );
    return;
  }
  await client.query(
    `insert into public.league_memberships (
       league_id, player_id, golfer_id, eligibility_status, status
     ) values ($1::uuid, $2::uuid, $2::uuid, 'eligible', 'active')`,
    [leagueId, golfer.id]
  );
}

async function ensureTournamentRegistration(client, { tournamentId, golfer }) {
  const existing = await client.query(
    `select id from public.tournament_registrations
     where tournament_id = $1::uuid and golfer_id = $2::uuid`,
    [tournamentId, golfer.id]
  );
  if (existing.rows.length) {
    await client.query(
      `update public.tournament_registrations
       set status = 'registered',
           tournament_handicap = $2,
           updated_at = now()
       where id = $1::uuid`,
      [existing.rows[0].id, golfer.handicap]
    );
    return;
  }
  // Column set varies slightly by migration; use common fields.
  await client.query(
    `insert into public.tournament_registrations (
       tournament_id, golfer_id, status, tournament_handicap
     ) values ($1::uuid, $2::uuid, 'registered', $3)`,
    [tournamentId, golfer.id, golfer.handicap]
  );
}

async function ensureLeagueWeeksAndScores(client, {
  league,
  golfers,
  holeSetup,
  teeRatings,
}) {
  const events = [];
  for (let week = 1; week <= LEAGUE_WEEKS; week += 1) {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - (LEAGUE_WEEKS - week + 1) * 7);
    const eventDate = d.toISOString().slice(0, 10);
    let ev = await client.query(
      `select id, week_number, status from public.league_events
       where league_id = $1::uuid and week_number = $2`,
      [league.id, week]
    );
    if (!ev.rows.length) {
      ev = await client.query(
        `insert into public.league_events (
           league_id, week_number, event_date, start_time, holes, status, notes
         ) values ($1::uuid, $2, $3::date, '17:30', 18, 'completed', $4)
         returning id, week_number, status`,
        [league.id, week, eventDate, `${SEED_VERSION} week ${week}`]
      );
    } else {
      await client.query(
        `update public.league_events
         set status = 'completed', event_date = $2::date, notes = $3, updated_at = now()
         where id = $1::uuid`,
        [ev.rows[0].id, eventDate, `${SEED_VERSION} week ${week}`]
      );
    }
    events.push(ev.rows[0]);
  }

  const enrolled = golfers.slice(0, LEAGUE_ENROLL_COUNT);
  let scorecards = 0;
  let incomplete = 0;
  let missing = 0;

  for (const event of events) {
    for (let gi = 0; gi < enrolled.length; gi += 1) {
      const golfer = enrolled[gi];
      const rng = mulberry32(
        (event.week_number * 1000 + gi + 17) >>> 0
      );

      // Edge cases: a few missing weeks, a few incomplete cards
      const roll = rng();
      if (roll < 0.06) {
        missing += 1;
        continue;
      }

      const playing =
        golfer.approved && golfer.handicap != null
          ? (() => {
              const ch = computeCourseHandicap(golfer.handicap, teeRatings);
              if (!ch.ok) return null;
              return computePlayingHandicap(ch.courseHandicap, 100);
            })()
          : null;

      let holeScores = simulateGrossForAbility(
        golfer.handicap ?? 18,
        holeSetup,
        rng
      );
      let incompleteCard = false;
      if (roll > 0.9) {
        incompleteCard = true;
        // Drop last 3–6 holes
        const drop = 3 + Math.floor(rng() * 4);
        holeScores = holeScores.slice(0, 18 - drop);
        incomplete += 1;
      }

      const scored = scoreStrokePlayRound({
        holeSetup,
        scores: holeScores,
        playingHandicap: playing,
        netEnabled: playing != null,
      });

      let sc = await client.query(
        `select id from public.league_scorecards
         where league_event_id = $1::uuid and golfer_id = $2::uuid`,
        [event.id, golfer.id]
      );
      let scorecardId;
      if (sc.rows.length) {
        scorecardId = sc.rows[0].id;
        await client.query(
          `update public.league_scorecards
           set status = $2,
               gross_total = $3,
               net_total = $4,
               holes_completed = $5,
               playing_handicap = $6,
               submitted_at = case when $7::boolean then now() else null end,
               updated_at = now()
           where id = $1::uuid`,
          [
            scorecardId,
            incompleteCard ? "in_progress" : "submitted",
            scored.grossTotal,
            scored.netTotal,
            scored.holesCompleted,
            playing,
            !incompleteCard,
          ]
        );
        await client.query(
          `delete from public.league_hole_scores where scorecard_id = $1::uuid`,
          [scorecardId]
        );
      } else {
        const ins = await client.query(
          `insert into public.league_scorecards (
             league_id, league_event_id, golfer_id, status, scoring_mode,
             gross_total, net_total, holes_completed, playing_handicap, submitted_at
           ) values (
             $1::uuid, $2::uuid, $3::uuid, $4, 'individual',
             $5, $6, $7, $8, case when $9::boolean then now() else null end
           ) returning id`,
          [
            league.id,
            event.id,
            golfer.id,
            incompleteCard ? "in_progress" : "submitted",
            scored.grossTotal,
            scored.netTotal,
            scored.holesCompleted,
            playing,
            !incompleteCard,
          ]
        );
        scorecardId = ins.rows[0].id;
      }

      for (const hole of scored.holes) {
        if (!hole.recorded) continue;
        await client.query(
          `insert into public.league_hole_scores (
             scorecard_id, hole_number, gross, net, strokes_received, picked_up
           ) values ($1::uuid, $2, $3, $4, $5, false)`,
          [
            scorecardId,
            hole.hole_number,
            hole.gross,
            hole.net,
            hole.strokes_received,
          ]
        );
      }
      scorecards += 1;
    }
  }

  return { events: events.length, scorecards, incomplete, missing };
}

async function ensureHistoricalRounds(client, {
  clubhouseId,
  golfers,
  holeSetup,
  teeRatings,
}) {
  let inserted = 0;
  let skipped = 0;
  for (let gi = 0; gi < golfers.length; gi += 1) {
    const golfer = golfers[gi];
    const existing = await client.query(
      `select count(*)::int as n from public.golf_rounds
       where golfer_id = $1::uuid and clubhouse_id = $2::uuid
         and tournament_id is null and league_event_id is null`,
      [golfer.id, clubhouseId]
    );
    if (existing.rows[0].n >= 5) {
      skipped += 1;
      // Keep rounds_played in sync
      await client.query(
        `update public.golfers set rounds_played = (
           select count(*) from public.golf_rounds
           where golfer_id = $1::uuid and status = 'completed'
         ), updated_at = now() where id = $1::uuid`,
        [golfer.id]
      );
      continue;
    }

    const rng = mulberry32((gi + 1) * 9973);
    const roundCount = 5 + Math.floor(rng() * 16); // 5..20
    for (let r = 0; r < roundCount; r += 1) {
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - (r * 3 + 1 + Math.floor(rng() * 2)));
      const playedOn = d.toISOString().slice(0, 10);
      const holeScores = simulateGrossForAbility(
        golfer.handicap ?? 18,
        holeSetup,
        rng
      );
      const playing =
        golfer.approved && golfer.handicap != null
          ? (() => {
              const ch = computeCourseHandicap(golfer.handicap, teeRatings);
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
      // Mix of completed and a few void/in_progress edge cases
      let status = "completed";
      if (r === 0 && rng() < 0.15) status = "in_progress";
      if (r === 1 && rng() < 0.08) status = "void";

      await client.query(
        `insert into public.golf_rounds (
           golfer_id, clubhouse_id, played_on, status, holes,
           gross_score, net_score, score_differential, course_rating, slope_rating
         ) values (
           $1::uuid, $2::uuid, $3::date, $4, 18,
           $5, $6, $7, $8, $9
         )`,
        [
          golfer.id,
          clubhouseId,
          playedOn,
          status,
          status === "void" ? null : scored.grossTotal,
          status === "completed" && scored.netTotal != null
            ? scored.netTotal
            : null,
          status === "completed" && diff.ok ? diff.differential : null,
          teeRatings.course_rating,
          teeRatings.slope_rating,
        ]
      );
      inserted += 1;
    }
    await client.query(
      `update public.golfers set rounds_played = (
         select count(*) from public.golf_rounds
         where golfer_id = $1::uuid and status = 'completed'
       ), updated_at = now() where id = $1::uuid`,
      [golfer.id]
    );
  }
  return { inserted, skippedGolfersWithExisting: skipped };
}

async function main() {
  const local = process.env.LOCAL_SEED === "1";
  if (!local) {
    assert(
      process.env.CONFIRM_FCG_TEST_SEED === "1",
      "Refusing: set CONFIRM_FCG_TEST_SEED=1 to seed the FCG Test clubhouse."
    );
  }

  const summary = await withClient(async (client) => {
    await client.query("begin");
    try {
      const clubhouse = await resolveClubhouse(client);
      const manager = await resolveManager(client, clubhouse.id);
      const course = await ensureCourseLayout(client, clubhouse.id);
      const league = await ensureLeague(client, {
        clubhouseId: clubhouse.id,
        managerId: manager.id,
      });
      const tournament = await ensureTournament(client, {
        clubhouseId: clubhouse.id,
        managerId: manager.id,
      });

      const golfers = [];
      let created = 0;
      for (let i = 0; i < GOLFER_COUNT; i += 1) {
        const approved = i < APPROVED_COUNT;
        const g = await ensureGolfer(client, {
          index: i + 1,
          name: SEED_GOLFER_NAMES[i],
          approved,
        });
        if (g.created) created += 1;
        await ensureMembership(client, {
          clubhouseId: clubhouse.id,
          golfer: g,
          managerId: manager.id,
        });
        golfers.push(g);
      }

      assert(APPROVED_COUNT + PENDING_COUNT === GOLFER_COUNT, "hcp split");
      for (let i = 0; i < LEAGUE_ENROLL_COUNT; i += 1) {
        await ensureLeagueMembership(client, {
          leagueId: league.id,
          golfer: golfers[i],
        });
      }
      for (let i = 0; i < TOURNAMENT_ENROLL_COUNT; i += 1) {
        await ensureTournamentRegistration(client, {
          tournamentId: tournament.id,
          golfer: golfers[i],
        });
      }

      const leagueScores = await ensureLeagueWeeksAndScores(client, {
        league,
        golfers,
        holeSetup: course.holeSetup,
        teeRatings: course.teeRatings,
      });
      const history = await ensureHistoricalRounds(client, {
        clubhouseId: clubhouse.id,
        golfers,
        holeSetup: course.holeSetup,
        teeRatings: course.teeRatings,
      });

      await client.query("commit");
      return {
        clubhouse,
        manager: { id: manager.id, username: manager.username },
        league: { id: league.id, join_code: league.join_code, name: LEAGUE_NAME },
        tournament: {
          id: tournament.id,
          join_code: tournament.join_code,
          name: TOURNAMENT_NAME,
        },
        layout: LAYOUT_NAME,
        golfers: {
          total: golfers.length,
          created,
          approved: APPROVED_COUNT,
          pending: PENDING_COUNT,
          leagueEnrolled: LEAGUE_ENROLL_COUNT,
          tournamentEnrolled: TOURNAMENT_ENROLL_COUNT,
        },
        leagueScores,
        history,
        seedVersion: SEED_VERSION,
      };
    } catch (err) {
      await client.query("rollback");
      throw err;
    }
  });

  console.log(JSON.stringify({ ok: true, summary }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
