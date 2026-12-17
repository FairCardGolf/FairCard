/**
 * Weekly team payouts by combined net score (decimal payout handicaps).
 * Separate from head-to-head match-play points.
 *
 * Attribution (fixed): original permanent Team ID / partnership owns the prize.
 * Actual participating golfers' scores and handicaps are used for ranking.
 * Substitutes never receive a share of the team prize.
 */
import type { ManagerSession } from "@/lib/session";
import { getLeagueForManager } from "@/lib/leagues/store";
import {
  calculateTeamPayouts,
  type TeamPayoutEntry,
} from "@/lib/leagues/team-payouts";
import {
  attributeTeamPrizeToOriginalPartnership,
  type TeamPrizeAttribution,
} from "@/lib/leagues/team-prize-attribution";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";

function requireSupabase() {
  if (!isSupabaseConfigured()) throw new Error("Database is not configured.");
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database unavailable.");
  return supabase;
}

export type WeeklyTeamPayoutLine = {
  leagueTeamId: string;
  amountDollars: number;
  position: number;
  attribution: TeamPrizeAttribution;
  divisionId: string | null;
  partnershipLabel: string;
  hadSubstitute: boolean;
};

export async function calculateWeeklyTeamPayouts(options: {
  session: ManagerSession;
  leagueId: string;
  eventId: string;
  placePrizes: number[];
  divisionId?: string | null;
  scope?: "division" | "league";
  finalize?: boolean;
}): Promise<
  | {
      ok: true;
      awardedDollars: number;
      unallocatedDollars: number;
      remainingPotDollars: number;
      teams: TeamPayoutEntry[];
      lines: WeeklyTeamPayoutLine[];
    }
  | { ok: false; message: string }
> {
  const league = await getLeagueForManager(options.session, options.leagueId);
  if (!league) return { ok: false, message: "League not found." };
  const event = league.events?.find((e) => e.id === options.eventId);
  if (!event) return { ok: false, message: "Week not found." };
  if (!event.finalized_at && event.competition_phase !== "finalized") {
    return {
      ok: false,
      message: "Finalize the week before team payouts.",
    };
  }

  const supabase = requireSupabase();
  const { data: pot } = await supabase
    .from("league_prize_pots")
    .select("*")
    .eq("league_id", options.leagueId)
    .eq("season_year", league.season_year)
    .maybeSingle();
  if (!pot) {
    return { ok: false, message: "Confirm a season prize pot before payouts." };
  }

  const scope =
    options.scope ??
    (pot.team_payout_scope === "league" ? "league" : "division");

  let matchupQuery = supabase
    .from("league_event_matchups")
    .select(
      "id, division_id, team_a_id, team_b_id, partnership_a_id, partnership_b_id, is_bye"
    )
    .eq("league_event_id", options.eventId);
  if (scope === "division" && options.divisionId) {
    matchupQuery = matchupQuery.eq("division_id", options.divisionId);
  }
  const { data: matchups } = await matchupQuery;

  const { data: participants } = await supabase
    .from("league_event_matchup_participants")
    .select(
      "matchup_id, side, actual_golfer_id, guest_golfer_id, original_golfer_id, replaced_golfer_id, partnership_id, is_substitute"
    )
    .eq("league_event_id", options.eventId);

  const { data: snaps } = await supabase
    .from("league_event_handicap_snapshots")
    .select(
      "golfer_id, guest_golfer_id, payout_playing_handicap, playing_handicap"
    )
    .eq("league_event_id", options.eventId);
  const hcpByGolfer = new Map<string, number>();
  const hcpByGuest = new Map<string, number>();
  for (const s of snaps ?? []) {
    const h =
      s.payout_playing_handicap != null
        ? Number(s.payout_playing_handicap)
        : s.playing_handicap != null
          ? Number(s.playing_handicap)
          : null;
    if (h == null) continue;
    if (s.golfer_id) hcpByGolfer.set(String(s.golfer_id), h);
    if (s.guest_golfer_id) hcpByGuest.set(String(s.guest_golfer_id), h);
  }

  const { data: cards } = await supabase
    .from("league_scorecards")
    .select("golfer_id, gross_total")
    .eq("league_event_id", options.eventId);
  const grossByGolfer = new Map<string, number>();
  const grossByGuest = new Map<string, number>();
  for (const c of cards ?? []) {
    if (c.gross_total == null) continue;
    if (c.golfer_id) grossByGolfer.set(String(c.golfer_id), Number(c.gross_total));
  }
  // Guest scores live on guest_golf_rounds (league_scorecards is registered-only).
  const { data: guestRounds } = await supabase
    .from("guest_golf_rounds")
    .select("guest_golfer_id, gross_total")
    .eq("league_event_id", options.eventId);
  for (const g of guestRounds ?? []) {
    if (g.guest_golfer_id && g.gross_total != null) {
      grossByGuest.set(String(g.guest_golfer_id), Number(g.gross_total));
    }
  }

  const teamIds = new Set<string>();
  const partnershipIds = new Set<string>();
  for (const m of matchups ?? []) {
    if (m.team_a_id) teamIds.add(String(m.team_a_id));
    if (m.team_b_id) teamIds.add(String(m.team_b_id));
    if (m.partnership_a_id) partnershipIds.add(String(m.partnership_a_id));
    if (m.partnership_b_id) partnershipIds.add(String(m.partnership_b_id));
  }

  const teamMeta = new Map<
    string,
    { partnershipId: string | null; label: string; teamNumber: number | null }
  >();
  if (teamIds.size) {
    const { data: teams } = await supabase
      .from("league_teams")
      .select("id, partnership_id, display_name, team_number")
      .in("id", [...teamIds]);
    for (const t of teams ?? []) {
      const pid = t.partnership_id ? String(t.partnership_id) : null;
      if (pid) partnershipIds.add(pid);
      teamMeta.set(String(t.id), {
        partnershipId: pid,
        label: String(t.display_name ?? `Team ${t.team_number ?? ""}`).trim(),
        teamNumber: t.team_number != null ? Number(t.team_number) : null,
      });
    }
  }

  // Original permanent partnership members (not week's actual players).
  const membersByPartnership = new Map<
    string,
    Array<{ golferId: string; displayName: string }>
  >();
  if (partnershipIds.size) {
    const { data: memberRows } = await supabase
      .from("clubhouse_partnership_members")
      .select("partnership_id, golfer_id")
      .in("partnership_id", [...partnershipIds]);
    const golferIds = [
      ...new Set(
        (memberRows ?? [])
          .map((r) => (r.golfer_id ? String(r.golfer_id) : ""))
          .filter(Boolean)
      ),
    ];
    const nameById = new Map<string, string>();
    if (golferIds.length) {
      const { data: golfers } = await supabase
        .from("golfers")
        .select("id, first_name, last_name")
        .in("id", golferIds);
      for (const g of golfers ?? []) {
        nameById.set(
          String(g.id),
          `${g.first_name ?? ""} ${g.last_name ?? ""}`.trim() || String(g.id)
        );
      }
    }
    for (const row of memberRows ?? []) {
      if (!row.partnership_id || !row.golfer_id) continue;
      const pid = String(row.partnership_id);
      const gid = String(row.golfer_id);
      const list = membersByPartnership.get(pid) ?? [];
      list.push({
        golferId: gid,
        displayName: nameById.get(gid) ?? gid.slice(0, 8),
      });
      membersByPartnership.set(pid, list);
    }
  }

  // Guest names for substitute notes
  const guestIds = [
    ...new Set(
      (participants ?? [])
        .map((p) => (p.guest_golfer_id ? String(p.guest_golfer_id) : ""))
        .filter(Boolean)
    ),
  ];
  const guestNameById = new Map<string, string>();
  if (guestIds.length) {
    const { data: guests } = await supabase
      .from("clubhouse_guest_golfers")
      .select("id, first_name, last_name")
      .in("id", guestIds);
    for (const g of guests ?? []) {
      guestNameById.set(
        String(g.id),
        `${g.first_name ?? ""} ${g.last_name ?? ""}`.trim() || "Guest"
      );
    }
  }
  const allActualGolferIds = [
    ...new Set(
      (participants ?? [])
        .flatMap((p) =>
          [p.actual_golfer_id, p.original_golfer_id, p.replaced_golfer_id]
            .filter(Boolean)
            .map((id) => String(id))
        )
    ),
  ];
  const golferNameById = new Map<string, string>();
  if (allActualGolferIds.length) {
    const { data: golfers } = await supabase
      .from("golfers")
      .select("id, first_name, last_name")
      .in("id", allActualGolferIds);
    for (const g of golfers ?? []) {
      golferNameById.set(
        String(g.id),
        `${g.first_name ?? ""} ${g.last_name ?? ""}`.trim() || String(g.id)
      );
    }
  }

  type SidePlayer = {
    actualGolferId: string | null;
    guestGolferId: string | null;
    isSubstitute: boolean;
    replacedGolferId: string | null;
  };
  const partsByMatchupSide = new Map<string, SidePlayer[]>();
  for (const p of participants ?? []) {
    if (!p.matchup_id || !p.side) continue;
    const key = `${p.matchup_id}:${p.side}`;
    const list = partsByMatchupSide.get(key) ?? [];
    list.push({
      actualGolferId: p.actual_golfer_id ? String(p.actual_golfer_id) : null,
      guestGolferId: p.guest_golfer_id ? String(p.guest_golfer_id) : null,
      isSubstitute: p.is_substitute === true,
      replacedGolferId: p.replaced_golfer_id
        ? String(p.replaced_golfer_id)
        : null,
    });
    partsByMatchupSide.set(key, list);
  }

  const teamAgg = new Map<
    string,
    {
      gross: number;
      hcp: number;
      label: string;
      partnershipId: string | null;
      substituteNotes: string[];
      divisionId: string | null;
    }
  >();

  for (const m of matchups ?? []) {
    if (m.is_bye) continue;
    const sides: Array<{
      teamId: string | null;
      partnershipId: string | null;
      side: "a" | "b";
    }> = [
      {
        teamId: m.team_a_id ? String(m.team_a_id) : null,
        partnershipId: m.partnership_a_id ? String(m.partnership_a_id) : null,
        side: "a",
      },
      {
        teamId: m.team_b_id ? String(m.team_b_id) : null,
        partnershipId: m.partnership_b_id ? String(m.partnership_b_id) : null,
        side: "b",
      },
    ];
    for (const { teamId, partnershipId, side } of sides) {
      if (!teamId) continue;
      const players = partsByMatchupSide.get(`${m.id}:${side}`) ?? [];
      let gross = 0;
      let hcp = 0;
      let counted = 0;
      const subNotes: string[] = [];
      for (const player of players) {
        let g: number | undefined;
        let h: number | undefined;
        if (player.actualGolferId) {
          g = grossByGolfer.get(player.actualGolferId);
          h = hcpByGolfer.get(player.actualGolferId);
        } else if (player.guestGolferId) {
          g = grossByGuest.get(player.guestGolferId);
          h = hcpByGuest.get(player.guestGolferId);
        }
        if (g == null || h == null) continue;
        gross += g;
        hcp += h;
        counted += 1;
        if (player.isSubstitute) {
          const subName = player.actualGolferId
            ? golferNameById.get(player.actualGolferId) ?? "Substitute"
            : guestNameById.get(player.guestGolferId ?? "") ?? "Guest";
          const replaced = player.replacedGolferId
            ? golferNameById.get(player.replacedGolferId) ?? "partner"
            : "partner";
          subNotes.push(`${subName} substituted for ${replaced}`);
        }
      }
      if (counted < 2) continue;
      const meta = teamMeta.get(teamId);
      const pid = partnershipId ?? meta?.partnershipId ?? null;
      const originalMembers = pid
        ? membersByPartnership.get(pid) ?? []
        : [];
      const partnershipLabel =
        originalMembers.length >= 2
          ? originalMembers.map((x) => x.displayName).join(" / ")
          : meta?.label ?? teamId.slice(0, 8);

      teamAgg.set(teamId, {
        gross,
        hcp,
        label: partnershipLabel,
        partnershipId: pid,
        substituteNotes: subNotes,
        divisionId: m.division_id ? String(m.division_id) : null,
      });
    }
  }

  const teams: TeamPayoutEntry[] = [...teamAgg.entries()].map(
    ([leagueTeamId, v]) => ({
      leagueTeamId,
      label: v.label,
      combinedGross: v.gross,
      combinedHandicap: v.hcp,
      combinedNet: v.gross - v.hcp,
    })
  );

  if (teams.length === 0) {
    return {
      ok: false,
      message:
        "No complete two-person team scorecards found for team payouts this week.",
    };
  }

  const weeklyBudget = Math.floor(Number(pot.team_allocation_cents ?? 0) / 100);
  const remaining = Math.floor(
    (Number(pot.total_pot_cents) - Number(pot.awarded_cents)) / 100
  );
  const spendBudget =
    weeklyBudget > 0
      ? weeklyBudget
      : Math.floor(Number(pot.weekly_budget_cents ?? 0) / 100);

  const calc = calculateTeamPayouts({
    teams,
    placePrizes: options.placePrizes,
    weeklyBudgetDollars: spendBudget,
    remainingPotDollars: remaining,
  });

  const lines: WeeklyTeamPayoutLine[] = calc.lines.map((line) => {
    const agg = teamAgg.get(line.leagueTeamId);
    const pid = agg?.partnershipId ?? null;
    const originalMembers = pid
      ? membersByPartnership.get(pid) ?? []
      : [];
    const attribution = attributeTeamPrizeToOriginalPartnership({
      leagueTeamId: line.leagueTeamId,
      partnershipId: pid,
      teamPrizeDollars: line.amountDollars,
      originalMembers,
      substituteLabels: agg?.substituteNotes,
    });
    return {
      leagueTeamId: line.leagueTeamId,
      amountDollars: line.amountDollars,
      position: line.position,
      attribution,
      divisionId: agg?.divisionId ?? options.divisionId ?? null,
      partnershipLabel: agg?.label ?? line.leagueTeamId.slice(0, 8),
      hadSubstitute: (agg?.substituteNotes.length ?? 0) > 0,
    };
  });

  if (options.finalize) {
    const { count: existingCount } = await supabase
      .from("league_payout_records")
      .select("id", { count: "exact", head: true })
      .eq("league_event_id", options.eventId)
      .eq("prize_pot_id", pot.id)
      .not("league_team_id", "is", null);
    const alreadyFinalized = (existingCount ?? 0) > 0;

    for (const line of lines) {
      const team = teams.find((t) => t.leagueTeamId === line.leagueTeamId);
      // Single ledger row per Team ID — member shares are display metadata only.
      const payoutKey = `team-payout:${options.eventId}:${line.leagueTeamId}`;
      const { error } = await supabase.from("league_payout_records").upsert(
        {
          league_id: options.leagueId,
          league_event_id: options.eventId,
          prize_pot_id: pot.id,
          league_team_id: line.leagueTeamId,
          division_id: line.divisionId,
          amount_cents: line.amountDollars * 100,
          status: "calculated",
          payout_key: payoutKey,
          notes: JSON.stringify({
            position: line.position,
            combinedGross: team?.combinedGross ?? null,
            combinedHandicap: team?.combinedHandicap ?? null,
            combinedNet: team?.combinedNet ?? null,
            partnershipLabel: line.partnershipLabel,
            hadSubstitute: line.hadSubstitute,
            attribution: line.attribution,
            // Explicit: do not create separate individual payout rows for these shares.
            memberSharesDisplayOnly: true,
          }),
        },
        { onConflict: "payout_key", ignoreDuplicates: true }
      );
      if (error) {
        console.error("team payout upsert:", error);
        return { ok: false, message: "Could not record team payouts." };
      }
    }

    if (!alreadyFinalized && calc.awardedDollars > 0) {
      const awardCents = calc.awardedDollars * 100;
      const retainCents = calc.unallocatedDollars * 100;
      const { data: updated, error: potErr } = await supabase
        .from("league_prize_pots")
        .update({
          awarded_cents: Number(pot.awarded_cents) + awardCents,
          retained_cents: Number(pot.retained_cents ?? 0) + retainCents,
          updated_at: new Date().toISOString(),
        })
        .eq("id", pot.id)
        .eq("awarded_cents", pot.awarded_cents)
        .select("id")
        .maybeSingle();
      if (potErr || !updated) {
        return {
          ok: false,
          message:
            "Prize pot was updated concurrently. Reload and retry team payout finalization.",
        };
      }
    }
  }

  return {
    ok: true,
    awardedDollars: calc.awardedDollars,
    unallocatedDollars: calc.unallocatedDollars,
    remainingPotDollars:
      Math.floor(Number(pot.total_pot_cents) / 100) -
      Math.floor(Number(pot.awarded_cents) / 100) -
      (options.finalize ? calc.awardedDollars : 0),
    teams,
    lines,
  };
}
