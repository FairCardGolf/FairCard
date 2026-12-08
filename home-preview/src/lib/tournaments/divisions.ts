import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getTournamentForManager } from "@/lib/tournaments/store";

function requireSupabase() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database is not configured.");
  return supabase;
}

export type TournamentDivisionRow = {
  id: string;
  name: string;
  teeSelection: string | null;
  sortOrder: number;
  handicapMin: number | null;
  handicapMax: number | null;
  description: string;
  memberCount: number;
};

export async function listTournamentDivisions(
  session: ManagerSession,
  tournamentId: string
): Promise<TournamentDivisionRow[]> {
  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) throw new Error("Tournament not found.");
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from("tournament_divisions")
    .select(
      "id, name, tee_selection, sort_order, handicap_min, handicap_max, description"
    )
    .eq("tournament_id", tournamentId)
    .order("sort_order", { ascending: true });
  if (error) {
    if (error.code === "42P01") return [];
    throw new Error("Could not load divisions.");
  }

  const { data: regs } = await supabase
    .from("tournament_registrations")
    .select("division_id")
    .eq("tournament_id", tournamentId)
    .eq("status", "registered");

  const counts = new Map<string, number>();
  for (const r of regs ?? []) {
    if (!r.division_id) continue;
    const id = String(r.division_id);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }

  return (data ?? []).map((d) => ({
    id: String(d.id),
    name: String(d.name),
    teeSelection: d.tee_selection ? String(d.tee_selection) : null,
    sortOrder: Number(d.sort_order ?? 0),
    handicapMin: d.handicap_min == null ? null : Number(d.handicap_min),
    handicapMax: d.handicap_max == null ? null : Number(d.handicap_max),
    description: String(d.description ?? ""),
    memberCount: counts.get(String(d.id)) ?? 0,
  }));
}

export async function createTournamentDivision(
  session: ManagerSession,
  tournamentId: string,
  input: {
    name: string;
    teeSelection?: string | null;
    handicapMin?: number | null;
    handicapMax?: number | null;
    description?: string;
  }
): Promise<TournamentDivisionRow> {
  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) throw new Error("Tournament not found.");
  if (!tournament.flights_enabled) {
    throw new Error(
      "Enable Flights or divisions in tournament settings before creating flights."
    );
  }
  if (tournament.finalized_at || tournament.started_at) {
    throw new Error("Flights are locked after the tournament starts.");
  }
  const name = input.name.trim();
  if (!name) throw new Error("Flight name is required.");

  const supabase = requireSupabase();
  const { count } = await supabase
    .from("tournament_divisions")
    .select("id", { count: "exact", head: true })
    .eq("tournament_id", tournamentId);

  const { data, error } = await supabase
    .from("tournament_divisions")
    .insert({
      tournament_id: tournamentId,
      name,
      tee_selection: input.teeSelection ?? tournament.tee_selection,
      sort_order: (count ?? 0) + 1,
      handicap_min: input.handicapMin ?? null,
      handicap_max: input.handicapMax ?? null,
      description: (input.description ?? "").trim(),
    })
    .select(
      "id, name, tee_selection, sort_order, handicap_min, handicap_max, description"
    )
    .single();
  if (error || !data) {
    if (error?.code === "23505") {
      throw new Error("A flight with that name already exists.");
    }
    console.error("createTournamentDivision:", error);
    throw new Error("Could not create flight.");
  }

  return {
    id: String(data.id),
    name: String(data.name),
    teeSelection: data.tee_selection ? String(data.tee_selection) : null,
    sortOrder: Number(data.sort_order ?? 0),
    handicapMin: data.handicap_min == null ? null : Number(data.handicap_min),
    handicapMax: data.handicap_max == null ? null : Number(data.handicap_max),
    description: String(data.description ?? ""),
    memberCount: 0,
  };
}

export async function updateTournamentDivision(
  session: ManagerSession,
  tournamentId: string,
  divisionId: string,
  input: {
    name: string;
    teeSelection?: string | null;
    handicapMin?: number | null;
    handicapMax?: number | null;
    description?: string;
    sortOrder?: number;
  }
): Promise<TournamentDivisionRow> {
  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) throw new Error("Tournament not found.");
  if (tournament.finalized_at || tournament.started_at) {
    throw new Error("Flights are locked after the tournament starts.");
  }
  const name = input.name.trim();
  if (!name) throw new Error("Flight name is required.");

  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from("tournament_divisions")
    .update({
      name,
      tee_selection: input.teeSelection ?? tournament.tee_selection,
      handicap_min: input.handicapMin ?? null,
      handicap_max: input.handicapMax ?? null,
      description: (input.description ?? "").trim(),
      sort_order: input.sortOrder ?? 0,
    })
    .eq("id", divisionId)
    .eq("tournament_id", tournamentId)
    .select(
      "id, name, tee_selection, sort_order, handicap_min, handicap_max, description"
    )
    .single();
  if (error || !data) {
    if (error?.code === "23505") {
      throw new Error("A flight with that name already exists.");
    }
    throw new Error("Could not update flight.");
  }

  const rows = await listTournamentDivisions(session, tournamentId);
  const updated = rows.find((r) => r.id === divisionId);
  if (!updated) throw new Error("Flight updated but could not be reloaded.");
  return updated;
}

export async function assignGolferToDivision(
  session: ManagerSession,
  tournamentId: string,
  golferId: string,
  divisionId: string | null
): Promise<void> {
  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) throw new Error("Tournament not found.");
  if (tournament.finalized_at) {
    throw new Error("Cannot change flight assignments after finalization.");
  }
  const supabase = requireSupabase();
  const { error } = await supabase
    .from("tournament_registrations")
    .update({
      division_id: divisionId,
      updated_at: new Date().toISOString(),
    })
    .eq("tournament_id", tournamentId)
    .eq("golfer_id", golferId)
    .eq("status", "registered");
  if (error) throw new Error("Could not assign flight.");
}

export async function deleteTournamentDivision(
  session: ManagerSession,
  tournamentId: string,
  divisionId: string
): Promise<void> {
  const tournament = await getTournamentForManager(session, tournamentId);
  if (!tournament) throw new Error("Tournament not found.");
  if (tournament.finalized_at || tournament.started_at) {
    throw new Error("Flights are locked after the tournament starts.");
  }
  const supabase = requireSupabase();
  await supabase
    .from("tournament_registrations")
    .update({ division_id: null, updated_at: new Date().toISOString() })
    .eq("tournament_id", tournamentId)
    .eq("division_id", divisionId);
  const { error } = await supabase
    .from("tournament_divisions")
    .delete()
    .eq("id", divisionId)
    .eq("tournament_id", tournamentId);
  if (error) throw new Error("Could not delete flight.");
}
