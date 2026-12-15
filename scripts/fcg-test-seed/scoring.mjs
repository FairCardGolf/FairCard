/**
 * Local stroke-play helpers aligned with Hub scoring:
 * - src/lib/scoring/handicaps.ts (course/playing handicap, strokes per hole)
 * - src/lib/scoring/stroke-play.ts
 * - src/lib/scoring/faircard-handicap.ts (differential)
 *
 * Seed scripts call these so totals match Hub math without inventing ratings.
 */

export function roundHandicapValue(value) {
  return Math.round(value);
}

export function computeCourseHandicap(faircardHandicap, tee) {
  if (faircardHandicap == null || !Number.isFinite(faircardHandicap)) {
    return { ok: false, code: "missing_handicap" };
  }
  if (
    !tee ||
    tee.course_rating == null ||
    tee.slope_rating == null ||
    tee.par == null
  ) {
    return { ok: false, code: "missing_course_ratings" };
  }
  const raw =
    faircardHandicap * (tee.slope_rating / 113) +
    (tee.course_rating - tee.par);
  return { ok: true, courseHandicap: roundHandicapValue(raw) };
}

export function computePlayingHandicap(courseHandicap, allowancePct = 100) {
  const pct = Math.min(100, Math.max(0, Number(allowancePct) || 0));
  return roundHandicapValue(courseHandicap * (pct / 100));
}

export function strokesReceivedOnHole(playingHandicap, strokeIndex) {
  if (playingHandicap == null || !Number.isFinite(playingHandicap)) return 0;
  if (playingHandicap === 0) return 0;
  const abs = Math.abs(playingHandicap);
  const full = Math.floor(abs / 18);
  const rem = abs % 18;
  let strokes = full;
  if (playingHandicap > 0) {
    if (strokeIndex <= rem) strokes += 1;
    return strokes;
  }
  // Plus handicap: give strokes back on hardest holes first (SI 1..)
  if (strokeIndex <= rem) strokes += 1;
  return -strokes;
}

export function scoreStrokePlayRound({
  holeSetup,
  scores,
  playingHandicap,
  netEnabled,
}) {
  const scoreByHole = new Map(scores.map((s) => [s.hole_number, s]));
  const ordered = [...holeSetup].sort((a, b) => a.hole_number - b.hole_number);
  const holes = [];
  let grossTotal = 0;
  let netTotal = 0;
  let holesCompleted = 0;
  let allRecorded = true;
  let parPlayed = 0;

  for (const setup of ordered) {
    const raw = scoreByHole.get(setup.hole_number);
    const recorded =
      raw != null &&
      raw.gross != null &&
      Number.isFinite(raw.gross) &&
      raw.gross > 0 &&
      !raw.picked_up;

    if (!recorded) {
      allRecorded = false;
      holes.push({
        hole_number: setup.hole_number,
        par: setup.par,
        stroke_index: setup.stroke_index,
        gross: null,
        net: null,
        strokes_received: 0,
        recorded: false,
      });
      continue;
    }

    const gross = Number(raw.gross);
    const recv = netEnabled
      ? strokesReceivedOnHole(playingHandicap, setup.stroke_index)
      : 0;
    const net = netEnabled ? gross - recv : null;
    holesCompleted += 1;
    grossTotal += gross;
    if (netEnabled) netTotal += net;
    parPlayed += setup.par;
    holes.push({
      hole_number: setup.hole_number,
      par: setup.par,
      stroke_index: setup.stroke_index,
      gross,
      net,
      strokes_received: recv,
      recorded: true,
    });
  }

  return {
    holes,
    grossTotal: holesCompleted > 0 ? grossTotal : null,
    netTotal: netEnabled && holesCompleted > 0 ? netTotal : null,
    holesCompleted,
    holesInRound: ordered.length,
    complete: allRecorded && ordered.length > 0,
    toParGross:
      holesCompleted > 0 ? grossTotal - parPlayed : null,
  };
}

export function computeFairCardDifferential({
  adjustedGross,
  courseRating,
  slopeRating,
  holes,
}) {
  if (
    courseRating == null ||
    slopeRating == null ||
    !Number.isFinite(courseRating) ||
    !Number.isFinite(slopeRating)
  ) {
    return { ok: false, code: "missing_ratings" };
  }
  if (slopeRating < 55 || slopeRating > 155) {
    return { ok: false, code: "invalid_input" };
  }
  const gross = holes === 9 ? adjustedGross * 2 : adjustedGross;
  const rating = holes === 9 ? courseRating * 2 : courseRating;
  const raw = ((gross - rating) * 113) / slopeRating;
  return { ok: true, differential: Math.round(raw * 10) / 10 };
}

/** Deterministic-ish gross around ability (handicap index). */
export function simulateGrossForAbility(handicap, holeSetup, rng) {
  const scores = [];
  for (const hole of holeSetup) {
    const expectedOver = handicap / 18;
    const noise = (rng() - 0.45) * 2.2;
    let gross = Math.round(hole.par + expectedOver + noise);
    if (gross < 1) gross = 1;
    if (gross > 12) gross = 12;
    scores.push({ hole_number: hole.hole_number, gross, picked_up: false });
  }
  return scores;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
