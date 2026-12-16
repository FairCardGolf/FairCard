/**
 * Build weekly + season PDFs using the real PDF helpers and synthetic
 * FairCard-shaped schedule data (not the printed reference names).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { buildWeeklySchedulePdf } from "../src/lib/schedule/pdf-weekly";
import { buildFullSeasonSchedulePdf } from "../src/lib/schedule/pdf-season";
import type { FullSeasonScheduleView, WeekScheduleView } from "../src/lib/schedule/types";

const outDir = "/opt/cursor/artifacts/schedule-pdfs";
mkdirSync(outDir, { recursive: true });

const week: WeekScheduleView = {
  event_id: "evt-1",
  week_number: 5,
  event_date: "2026-06-10",
  start_time: "17:00",
  holes: 9,
  status: "scheduled",
  matchups: [
    {
      id: "m1",
      league_id: "lg",
      league_event_id: "evt-1",
      pairing_id: null,
      session_index: 0,
      slot_index: 1,
      tee_time: "17:00",
      partnership_a_id: "p1",
      partnership_b_id: "p2",
      is_bye: false,
      label: "1-2",
      participants: [
        {
          id: "a1",
          matchup_id: "m1",
          league_event_id: "evt-1",
          side: "a",
          partnership_id: "p1",
          original_golfer_id: "g1",
          actual_golfer_id: "g1",
          guest_golfer_id: null,
          is_substitute: false,
          replaced_golfer_id: null,
          handicap_snapshot: null,
          first_name: "Alex",
          last_name: "Rivera",
        },
        {
          id: "a2",
          matchup_id: "m1",
          league_event_id: "evt-1",
          side: "a",
          partnership_id: "p1",
          original_golfer_id: "g2",
          actual_golfer_id: "g2",
          guest_golfer_id: null,
          is_substitute: false,
          replaced_golfer_id: null,
          handicap_snapshot: null,
          first_name: "Jordan",
          last_name: "Lee",
        },
        {
          id: "b1",
          matchup_id: "m1",
          league_event_id: "evt-1",
          side: "b",
          partnership_id: "p2",
          original_golfer_id: "g3",
          actual_golfer_id: "g3",
          guest_golfer_id: null,
          is_substitute: false,
          replaced_golfer_id: null,
          handicap_snapshot: null,
          first_name: "Morgan",
          last_name: "Patel",
        },
        {
          id: "b2",
          matchup_id: "m1",
          league_event_id: "evt-1",
          side: "b",
          partnership_id: "p2",
          original_golfer_id: "g4",
          actual_golfer_id: "g9",
          guest_golfer_id: null,
          is_substitute: true,
          replaced_golfer_id: "g4",
          handicap_snapshot: 12,
          first_name: "Casey",
          last_name: "Nguyen",
        },
      ],
    },
    {
      id: "m2",
      league_id: "lg",
      league_event_id: "evt-1",
      pairing_id: null,
      session_index: 0,
      slot_index: 2,
      tee_time: "17:07",
      partnership_a_id: "p3",
      partnership_b_id: null,
      is_bye: true,
      label: "3-BYE",
      participants: [
        {
          id: "c1",
          matchup_id: "m2",
          league_event_id: "evt-1",
          side: "a",
          partnership_id: "p3",
          original_golfer_id: "g5",
          actual_golfer_id: "g5",
          guest_golfer_id: null,
          is_substitute: false,
          replaced_golfer_id: null,
          handicap_snapshot: null,
          first_name: "Riley",
          last_name: "Brooks",
        },
        {
          id: "c2",
          matchup_id: "m2",
          league_event_id: "evt-1",
          side: "a",
          partnership_id: "p3",
          original_golfer_id: "g6",
          actual_golfer_id: "g6",
          guest_golfer_id: null,
          is_substitute: false,
          replaced_golfer_id: null,
          handicap_snapshot: null,
          first_name: "Taylor",
          last_name: "Quinn",
        },
      ],
    },
  ],
};

const season: FullSeasonScheduleView = {
  clubhouse_name: "FCG Test",
  league_name: "Wednesday Night League",
  season_year: 2026,
  schedule_notes: "Please be on time and ready to play.\nFind a substitute if you cannot attend.",
  tee_times: ["17:00", "17:07", "17:14", "17:21"],
  weeks: [
    {
      event_id: "e1",
      week_number: 1,
      event_date: "2026-05-06",
      cells: [
        { event_id: "e1", matchup_id: "m", tee_time: "17:00", label: "1-8" },
        { event_id: "e1", matchup_id: "m", tee_time: "17:07", label: "2-7" },
        { event_id: "e1", matchup_id: "m", tee_time: "17:14", label: "3-6" },
        { event_id: "e1", matchup_id: "m", tee_time: "17:21", label: "4-5" },
      ],
    },
    {
      event_id: "e2",
      week_number: 2,
      event_date: "2026-05-13",
      cells: [
        { event_id: "e2", matchup_id: "m", tee_time: "17:00", label: "1-7" },
        { event_id: "e2", matchup_id: "m", tee_time: "17:07", label: "8-6" },
        { event_id: "e2", matchup_id: "m", tee_time: "17:14", label: "2-5" },
        { event_id: "e2", matchup_id: "m", tee_time: "17:21", label: "3-4" },
      ],
    },
  ],
  teams: [
    {
      partnership_id: "p1",
      team_number: 1,
      partnership_name: "Lee / Rivera",
      members: [
        { id: "g1", first_name: "Alex", last_name: "Rivera" },
        { id: "g2", first_name: "Jordan", last_name: "Lee" },
      ],
    },
    {
      partnership_id: "p2",
      team_number: 2,
      partnership_name: "Nguyen / Patel",
      members: [
        { id: "g3", first_name: "Morgan", last_name: "Patel" },
        { id: "g4", first_name: "Casey", last_name: "Nguyen" },
      ],
    },
  ],
};

async function main() {
  const weeklyBytes = await buildWeeklySchedulePdf({
    clubhouseName: "FCG Test",
    leagueName: "Wednesday Night League",
    week,
  });
  writeFileSync(`${outDir}/weekly-schedule.pdf`, weeklyBytes);

  const seasonBytes = await buildFullSeasonSchedulePdf(season);
  writeFileSync(`${outDir}/full-season-schedule.pdf`, seasonBytes);

  console.log(
    JSON.stringify(
      {
        ok: true,
        weekly: `${outDir}/weekly-schedule.pdf`,
        season: `${outDir}/full-season-schedule.pdf`,
        weeklyBytes: weeklyBytes.byteLength,
        seasonBytes: seasonBytes.byteLength,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
