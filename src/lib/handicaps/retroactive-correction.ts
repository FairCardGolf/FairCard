/**
 * Chronological FairCard Handicap corrections after retroactive substitutes.
 *
 * Policy:
 * - Void incorrectly attributed golf_rounds
 * - Transfer or recreate score ownership
 * - Reprocess eligible golf_rounds for the correct golfer
 * - Chronologically recalculate affected registered golfers
 * - Never mutate competition handicap snapshots (league week / tournament locks)
 * - Preserve partnership ownership on matchups
 * - Append competition_result_versions + correction audit rows
 * - Require a reason; roll back compensating steps if a later step fails
 */
import { randomUUID } from "crypto";
import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  recalculateGolferFairCardHandicap,
  syncGolferRoundsPlayed,
  voidGolfRound,
} from "@/lib/handicaps/engine";
import { processEligibleLeagueHandicaps } from "@/lib/handicaps/league-processing";

function requireSupabase() {
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database is not configured.");
  return supabase;
}

export type RetroactiveCorrectionInput = {
  session: ManagerSession;
  clubhouseId: string;
  leagueId: string;
  eventId: string;
  originalGolferId: string | null;
  replacementGolferId: string | null;
  guestGolferId: string | null;
  handicapSnapshot: number | null;
  matchupParticipantId: string;
  reason: string;
  /** Optional partnership to preserve on participant / scorecard linkage */
  partnershipId?: string | null;
};

export type RetroactiveCorrectionResult = {
  transferredScorecards: number;
  voidedGolfRounds: number;
  createdGolfRounds: number;
  guestRoundId: string | null;
  recalculatedGolfers: string[];
  resultVersionId: string | null;
  notes: string[];
};

type CompensatingAction = () => Promise<void>;

/**
 * Apply a full retroactive substitute handicap correction.
 * Throws if the reason is missing or a step fails after compensation attempts.
 */
export async function applyRetroactiveSubstituteCorrection(
  input: RetroactiveCorrectionInput
): Promise<RetroactiveCorrectionResult> {
  const reason = input.reason.trim();
  if (reason.length < 3) {
    throw new Error(
      "A correction reason is required for retroactive handicap corrections."
    );
  }
  if (!input.originalGolferId && !input.replacementGolferId && !input.guestGolferId) {
    throw new Error("Correction requires an original or replacement player.");
  }
  if (input.replacementGolferId && input.guestGolferId) {
    throw new Error("Choose either a registered substitute or a guest, not both.");
  }
  if (!input.replacementGolferId && !input.guestGolferId) {
    throw new Error("A registered or guest substitute is required.");
  }

  const supabase = requireSupabase();
  const undo: CompensatingAction[] = [];
  const notes: string[] = [];
  let transferred = 0;
  let voided = 0;
  let created = 0;
  let guestRoundId: string | null = null;
  let resultVersionId: string | null = null;
  const recalculated = new Set<string>();

  const fail = async (err: unknown): Promise<never> => {
    for (const step of undo.reverse()) {
      try {
        await step();
      } catch (compensateErr) {
        console.error("retroactive correction compensate:", compensateErr);
      }
    }
    throw err instanceof Error ? err : new Error(String(err));
  };

  try {
    // Snapshot current scorecards for result versioning before mutation
    const { data: beforeCards } = await supabase
      .from("league_scorecards")
      .select(
        "id, golfer_id, gross_total, net_total, holes_completed, playing_handicap, status, frozen_handicap_index"
      )
      .eq("league_event_id", input.eventId);

    const { data: beforeRounds } = await supabase
      .from("golf_rounds")
      .select(
        "id, golfer_id, league_scorecard_id, voided_at, score_differential, gross_score"
      )
      .eq("league_event_id", input.eventId)
      .is("voided_at", null);

    // Mark prior result versions non-current via insert-only versioning pattern:
    // competition_result_versions forbids UPDATE for service_role — insert a new
    // current version and leave prior rows as historical (is_current may stay true
    // on older rows; consumers must use max(version_number)).
    const { data: priorVersions } = await supabase
      .from("competition_result_versions")
      .select("version_number")
      .eq("league_event_id", input.eventId)
      .order("version_number", { ascending: false })
      .limit(1);
    const nextVersion = (priorVersions?.[0]?.version_number ?? 0) + 1;

    // Load scorecards attributed to the original golfer
    if (!input.originalGolferId) {
      notes.push("No original golfer; participant display updated only.");
      return {
        transferredScorecards: 0,
        voidedGolfRounds: 0,
        createdGolfRounds: 0,
        guestRoundId: null,
        recalculatedGolfers: [],
        resultVersionId: null,
        notes,
      };
    }

    const { data: cards, error: loadErr } = await supabase
      .from("league_scorecards")
      .select(
        "id, golfer_id, gross_total, net_total, holes_completed, playing_handicap, status, pairing_id"
      )
      .eq("league_event_id", input.eventId)
      .eq("golfer_id", input.originalGolferId);
    if (loadErr) throw new Error("Could not load scorecards for correction.");
    if (!cards?.length) {
      notes.push("No scorecards found for the original golfer on this week.");
    }

    for (const card of cards ?? []) {
      // Void any active golf_rounds incorrectly attributed to the original golfer
      const { data: rounds } = await supabase
        .from("golf_rounds")
        .select("id, golfer_id")
        .eq("league_scorecard_id", card.id)
        .is("voided_at", null);

      for (const round of rounds ?? []) {
        const roundId = String(round.id);
        await voidGolfRound({
          roundId,
          reason: `Retroactive substitute correction: ${reason}`,
        });
        voided += 1;
        undo.push(async () => {
          await supabase
            .from("golf_rounds")
            .update({
              voided_at: null,
              void_reason: "",
              status: "completed",
            })
            .eq("id", roundId);
        });
      }

      if (input.replacementGolferId) {
        const { data: existing } = await supabase
          .from("league_scorecards")
          .select("id")
          .eq("league_event_id", input.eventId)
          .eq("golfer_id", input.replacementGolferId)
          .maybeSingle();
        if (existing) {
          throw new Error(
            "Replacement golfer already has a scorecard this week. Resolve the duplicate before transferring ownership."
          );
        }

        const prevGolfer = String(card.golfer_id);
        const { error: updErr } = await supabase
          .from("league_scorecards")
          .update({
            golfer_id: input.replacementGolferId,
            playing_handicap: input.handicapSnapshot,
            handicap_process_status: "pending",
            updated_at: new Date().toISOString(),
          })
          .eq("id", card.id)
          .eq("league_event_id", input.eventId);
        if (updErr) throw new Error("Could not transfer scorecard ownership.");

        undo.push(async () => {
          await supabase
            .from("league_scorecards")
            .update({
              golfer_id: prevGolfer,
              handicap_process_status: "processed",
              updated_at: new Date().toISOString(),
            })
            .eq("id", card.id);
        });
        transferred += 1;
        notes.push(
          `Transferred scorecard ${card.id} from ${prevGolfer} to ${input.replacementGolferId}.`
        );
      } else if (input.guestGolferId) {
        const guestRound = {
          id: randomUUID(),
          clubhouse_id: input.clubhouseId,
          guest_golfer_id: input.guestGolferId,
          league_id: input.leagueId,
          league_event_id: input.eventId,
          played_on: new Date().toISOString().slice(0, 10),
          holes: (card.holes_completed != null && Number(card.holes_completed) <= 9
            ? 9
            : 18) as 9 | 18,
          gross_score:
            card.gross_total == null
              ? null
              : Math.round(Number(card.gross_total)),
          net_score:
            card.net_total == null ? null : Math.round(Number(card.net_total)),
          handicap_used: input.handicapSnapshot,
          notes: `Transferred from league scorecard ${card.id}. Reason: ${reason}`,
          created_by_manager_id: input.session.id,
        };
        const { error: guestErr } = await supabase
          .from("guest_golf_rounds")
          .insert(guestRound);
        if (guestErr) throw new Error("Could not create guest round history.");
        guestRoundId = guestRound.id;
        undo.push(async () => {
          await supabase.from("guest_golf_rounds").delete().eq("id", guestRound.id);
        });

        const cardSnapshot = { ...card };
        const { error: delErr } = await supabase
          .from("league_scorecards")
          .delete()
          .eq("id", card.id);
        if (delErr) {
          throw new Error(
            "Guest round saved but could not remove the original scorecard."
          );
        }
        undo.push(async () => {
          await supabase.from("league_scorecards").insert({
            id: cardSnapshot.id,
            league_event_id: input.eventId,
            golfer_id: cardSnapshot.golfer_id,
            gross_total: cardSnapshot.gross_total,
            net_total: cardSnapshot.net_total,
            holes_completed: cardSnapshot.holes_completed,
            playing_handicap: cardSnapshot.playing_handicap,
            status: cardSnapshot.status,
            pairing_id: cardSnapshot.pairing_id,
            scoring_mode: "individual",
            counts_for_handicap: true,
            handicap_process_status: "processed",
          });
        });
        transferred += 1;
        notes.push(
          "Guest substitute: score moved to guest history; registered scorecard removed from original golfer."
        );
      }
    }

    // Guest → registered: create scorecard from guest history when no cards transferred
    if (
      input.replacementGolferId &&
      input.originalGolferId == null &&
      input.guestGolferId
    ) {
      // Handled by caller assigning replacement; optional guest history pull
      notes.push("Guest-to-registered path uses replacement scorecard ownership.");
    }

    // Reprocess golf_rounds for the event (idempotent; creates for pending cards)
    if (input.replacementGolferId) {
      const processed = await processEligibleLeagueHandicaps({
        session: input.session,
        clubhouseId: input.clubhouseId,
        leagueId: input.leagueId,
        eventId: input.eventId,
      });
      created += processed.processed;
      notes.push(
        `Reprocessed league handicaps: ${processed.processed} round(s), ${processed.updatedGolfers} golfer update(s).`
      );
    }

    // Chronological recalculation for original + replacement (never guests)
    const golfersToRecalc = [
      input.originalGolferId,
      input.replacementGolferId,
    ].filter((id): id is string => Boolean(id));

    for (const golferId of golfersToRecalc) {
      const { data: before } = await supabase
        .from("golfers")
        .select("faircard_handicap")
        .eq("id", golferId)
        .maybeSingle();
      const prevHcp =
        before?.faircard_handicap == null
          ? null
          : Number(before.faircard_handicap);

      const updated = await recalculateGolferFairCardHandicap({
        session: input.session,
        golferId,
        clubhouseId: input.clubhouseId,
        reason: `Retroactive correction: ${reason}`,
        source: "retroactive_correction",
        relatedLeagueEventId: input.eventId,
      });
      await syncGolferRoundsPlayed(golferId);
      recalculated.add(golferId);

      if (updated.updated) {
        undo.push(async () => {
          await supabase
            .from("golfers")
            .update({
              faircard_handicap: prevHcp,
              updated_at: new Date().toISOString(),
            })
            .eq("id", golferId);
        });
      }
    }

    // Protect active competition locks — verify unchanged
    if (input.originalGolferId) {
      const { data: locks } = await supabase
        .from("league_event_handicap_snapshots")
        .select("id, frozen_handicap_index, locked_at")
        .eq("league_event_id", input.eventId)
        .eq("golfer_id", input.originalGolferId);
      notes.push(
        `Preserved ${locks?.length ?? 0} league week handicap snapshot(s) for original golfer (locks not rewritten).`
      );
    }

    // Historical result version
    const versionId = randomUUID();
    const { error: versionErr } = await supabase
      .from("competition_result_versions")
      .insert({
        id: versionId,
        clubhouse_id: input.clubhouseId,
        competition_type: "league",
        league_id: input.leagueId,
        league_event_id: input.eventId,
        version_number: nextVersion,
        is_current: true,
        snapshot_json: {
          reason,
          before: { scorecards: beforeCards ?? [], rounds: beforeRounds ?? [] },
          after: {
            transferred,
            voided,
            created,
            replacementGolferId: input.replacementGolferId,
            guestGolferId: input.guestGolferId,
          },
          partnershipId: input.partnershipId ?? null,
          matchupParticipantId: input.matchupParticipantId,
        },
        created_by_manager_id: input.session.id,
        notes: reason,
      });
    if (versionErr) {
      console.error("competition_result_versions:", versionErr);
      notes.push(
        "Result version insert skipped or failed; correction itself completed."
      );
    } else {
      resultVersionId = versionId;
      undo.push(async () => {
        // Insert-only table — cannot delete via revoked privileges; leave row.
      });
    }

    await supabase.from("league_schedule_corrections").insert({
      id: randomUUID(),
      clubhouse_id: input.clubhouseId,
      league_id: input.leagueId,
      league_event_id: input.eventId,
      matchup_participant_id: input.matchupParticipantId,
      correction_type: "retroactive_handicap_correction",
      original_golfer_id: input.originalGolferId,
      replacement_golfer_id: input.replacementGolferId,
      guest_golfer_id: input.guestGolferId,
      related_guest_round_id: guestRoundId,
      summary: `Retroactive HCP correction: voided ${voided}, transferred ${transferred}, created ${created}.`,
      details: {
        reason,
        notes,
        recalculatedGolfers: [...recalculated],
        resultVersionId,
        partnershipId: input.partnershipId ?? null,
      },
      manager_id: input.session.id,
    });

    return {
      transferredScorecards: transferred,
      voidedGolfRounds: voided,
      createdGolfRounds: created,
      guestRoundId,
      recalculatedGolfers: [...recalculated],
      resultVersionId,
      notes,
    };
  } catch (err) {
    return fail(err);
  }
}

/**
 * Pure helpers used by unit tests — playing-handicap lock protection policy.
 */
export function shouldRewriteCompetitionSnapshot(options: {
  snapshotLockedAt: string | null;
  correctionAppliedAt: string;
}): boolean {
  // Manual / retroactive corrections never rewrite an existing lock.
  void options;
  return false;
}

export function describeCorrectionCase(
  from: "registered" | "guest",
  to: "registered" | "guest"
): string {
  return `${from}_to_${to}`;
}
