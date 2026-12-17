/**
 * Shared Schedule editability checks for Hub UI and server actions.
 * Does not weaken historical protections — only surfaces them clearly.
 */
import type { LeagueEvent } from "@/lib/leagues/types";

export type WeekProtection = {
  editable: boolean;
  reason: string | null;
  /** Audited substitute / correction paths may still be offered. */
  allowAuditedCorrections: boolean;
};

export function describeWeekProtection(options: {
  event: {
    status: LeagueEvent["status"] | string;
    competition_phase?: string | null;
    started_at?: string | null;
    finalized_at?: string | null;
  };
  scorecardCount?: number;
  handicapSnapshotCount?: number;
}): WeekProtection {
  if (options.event.finalized_at || options.event.competition_phase === "finalized") {
    return {
      editable: false,
      reason:
        "This week is finalized. Schedule edits are blocked. Use audited correction workflows for historical changes.",
      allowAuditedCorrections: true,
    };
  }
  if (
    options.event.started_at ||
    options.event.competition_phase === "in_progress" ||
    options.event.competition_phase === "ready_to_finalize"
  ) {
    return {
      editable: false,
      reason:
        "This week has started and handicaps are locked. Tee sheet edits are blocked; use audited substitute workflows when needed.",
      allowAuditedCorrections: true,
    };
  }
  if ((options.scorecardCount ?? 0) > 0) {
    return {
      editable: false,
      reason:
        "This week already has scorecards. Removing tee times or regenerating the schedule is blocked to protect scoring history.",
      allowAuditedCorrections: true,
    };
  }
  if ((options.handicapSnapshotCount ?? 0) > 0) {
    return {
      editable: false,
      reason:
        "This week has handicap locks. Schedule structure edits are blocked.",
      allowAuditedCorrections: true,
    };
  }
  if (options.event.status === "completed") {
    return {
      editable: false,
      reason: "This week is marked completed and cannot be edited as a draft tee sheet.",
      allowAuditedCorrections: true,
    };
  }
  return { editable: true, reason: null, allowAuditedCorrections: false };
}
