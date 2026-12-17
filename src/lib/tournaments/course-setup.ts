import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";
import { defaultHoleSetup, validateHoleSetup } from "@/lib/scoring/hole-setup";
import type { HoleSetup } from "@/lib/scoring/types";
import { getPrimaryCourseLayout } from "@/lib/settings/store";
import {
  holeSetupFromLayout,
  inferRoundCourseSide,
} from "@/lib/tournaments/clubhouse-course";
import { getTournamentForManager } from "@/lib/tournaments/store";

function requireSupabase() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database is not configured.");
  return supabase;
}

export type CourseSetupInput = {
  course_rating: number | null;
  slope_rating: number | null;
  tee_par: number | null;
  holes: HoleSetup[];
};

/**
 * Load tournament course setup. Prefer persisted tournament_holes (historical /
 * locked snapshots). When empty, use the clubhouse Settings → Course layout —
 * never invent a generic template when valid clubhouse holes exist.
 */
export async function getTournamentCourseSetup(
  session: ManagerSession,
  tournamentId: string
): Promise<{
  course_rating: number | null;
  slope_rating: number | null;
  tee_par: number | null;
  holes: HoleSetup[];
  netReady: boolean;
  holesSource: "tournament" | "clubhouse" | "template";
}> {
  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) throw new Error("Tournament not found.");
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from("tournament_holes")
    .select("hole_number, par, stroke_index")
    .eq("tournament_id", tournamentId)
    .order("hole_number", { ascending: true });

  let holes: HoleSetup[] = [];
  let holesSource: "tournament" | "clubhouse" | "template" = "tournament";
  if (!error && data && data.length > 0) {
    holes = data.map((h) => ({
      hole_number: Number(h.hole_number),
      par: Number(h.par),
      stroke_index: Number(h.stroke_index),
    }));
    holesSource = "tournament";
  } else {
    const layout = await getPrimaryCourseLayout(session).catch(() => null);
    if (layout && layout.holes.length > 0) {
      const side = inferRoundCourseSide({
        holes: tournament.holes,
        starting_hole: tournament.starting_hole,
        tournamentSide: tournament.course_side,
      });
      holes = holeSetupFromLayout(layout.holes, side);
      if (holes.length === 0) {
        holes = holeSetupFromLayout(
          layout.holes,
          tournament.holes === 9 ? "front_nine" : "full_course"
        );
      }
      holesSource = "clubhouse";
    } else {
      holes = defaultHoleSetup(tournament.holes);
      holesSource = "template";
    }
  }

  const course_rating = tournament.course_rating ?? null;
  const slope_rating = tournament.slope_rating ?? null;
  const tee_par = tournament.tee_par ?? null;

  return {
    course_rating,
    slope_rating,
    tee_par,
    holes,
    netReady:
      course_rating != null && slope_rating != null && tee_par != null,
    holesSource,
  };
}

export async function saveTournamentCourseSetup(
  session: ManagerSession,
  tournamentId: string,
  input: CourseSetupInput
): Promise<void> {
  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) throw new Error("Tournament not found.");
  if (tournament.finalized_at) {
    throw new Error("Cannot change course setup after finalization.");
  }

  const expectedHoles = tournament.holes;
  const holeError = validateHoleSetup(input.holes, expectedHoles);
  if (holeError) throw new Error(holeError);

  if (
    input.slope_rating != null &&
    (input.slope_rating < 55 || input.slope_rating > 155)
  ) {
    throw new Error("Slope rating must be between 55 and 155.");
  }
  if (
    input.course_rating != null &&
    (input.course_rating < 50 || input.course_rating > 90)
  ) {
    throw new Error("Course rating looks invalid.");
  }
  if (input.tee_par != null && (input.tee_par < 27 || input.tee_par > 80)) {
    throw new Error("Tee par must be between 27 and 80.");
  }

  // Partial ratings are not allowed — all three or none (never invent zeros)
  const anyRating =
    input.course_rating != null ||
    input.slope_rating != null ||
    input.tee_par != null;
  const allRating =
    input.course_rating != null &&
    input.slope_rating != null &&
    input.tee_par != null;
  if (anyRating && !allRating) {
    throw new Error(
      "Provide course rating, slope rating, and par together — or clear all three. FairCard never substitutes zero."
    );
  }

  const supabase = requireSupabase();
  const { error: updError } = await supabase
    .from("tournaments")
    .update({
      course_rating: input.course_rating,
      slope_rating: input.slope_rating,
      tee_par: input.tee_par,
      updated_at: new Date().toISOString(),
    })
    .eq("id", tournamentId);
  if (updError) {
    console.error("saveTournamentCourseSetup:", updError);
    throw new Error("Could not save course ratings.");
  }

  await supabase
    .from("tournament_holes")
    .delete()
    .eq("tournament_id", tournamentId);

  const { error: holesError } = await supabase.from("tournament_holes").insert(
    input.holes.map((h) => ({
      tournament_id: tournamentId,
      hole_number: h.hole_number,
      par: h.par,
      stroke_index: h.stroke_index,
    }))
  );
  if (holesError) {
    console.error("saveTournamentCourseSetup holes:", holesError);
    throw new Error("Could not save hole setup.");
  }
}
