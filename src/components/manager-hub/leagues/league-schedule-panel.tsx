"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  Download,
  GripVertical,
  Lock,
  Printer,
  RefreshCw,
  Trash2,
  UsersRound,
} from "lucide-react";
import { TeeTimeLocksDialog } from "@/components/manager-hub/leagues/tee-time-locks-dialog";
import { EnrollmentResolutionDialog } from "@/components/manager-hub/leagues/enrollment-resolution-dialog";
import type { LeagueEnrollmentIssue } from "@/lib/schedule/enrollment-types";
import { publishPairingsAction } from "@/app/dashboard/(hub)/leagues/actions";
import {
  addTeeTimeSlotAction,
  applyWeekSettingsAction,
  assignIndividualGolferAction,
  assignPartnershipSideAction,
  assignSubstituteAction,
  clearMatchupSideAction,
  generateSeasonScheduleAction,
  generateWeekScheduleAction,
  listAssignableTeamsAction,
  listLeagueEnrollmentIssuesAction,
  listTeeTimeLocksAction,
  loadFullSeasonAction,
  loadWeekScheduleAction,
  previewSeasonScheduleAction,
  previewWeekSettingsAction,
  removeSubstituteAction,
  removeTeeTimeSlotAction,
  saveScheduleNotesAction,
  saveWeekTeeTimesAction,
  skipTeeTimeLockForWeekAction,
} from "@/app/dashboard/(hub)/leagues/schedule-actions";
import type {
  TeeLockConflict,
  TeeTimeLock,
} from "@/lib/schedule/tee-time-locks";
import {
  formatDisplayDate,
  formatDisplayTime,
} from "@/lib/leagues/schedule";
import { courseSideLabel } from "@/lib/leagues/course-sides";
import type { LeagueDivision } from "@/lib/leagues/divisions";
import { addMinutesToTime } from "@/lib/leagues/tee-times";
import type { LeaguePlayerRow } from "@/lib/leagues/players";
import type { CourseSide, League } from "@/lib/leagues/types";
import { formatGolferInitialLastName } from "@/lib/schedule/display-names";
import { computeUnassignedGolferIds } from "@/lib/schedule/unassigned";
import { cascadeTeeTimesAfterChange } from "@/lib/schedule/tee-time-adjust";
import { describeWeekProtection } from "@/lib/schedule/week-protection";
import type {
  FullSeasonScheduleView,
  LeagueTeamNumber,
  ScheduleMatchup,
  WeekScheduleView,
  WeekSettingsApplyScope,
} from "@/lib/schedule/types";

type Mode = "weekly" | "season";

function formatClock(hhmm: string | null): string {
  if (!hhmm) return "—";
  return formatDisplayTime(hhmm);
}

function sideLabel(m: ScheduleMatchup, side: "a" | "b"): string {
  const parts = m.participants.filter((p) => p.side === side);
  if (parts.length === 0) {
    if (side === "b" && (m.is_bye || !m.partnership_b_id)) return "BYE";
    return "Unassigned";
  }
  return parts
    .map((p) =>
      formatGolferInitialLastName(p, { isSubstitute: p.is_substitute })
    )
    .join(" / ");
}

export function LeagueSchedulePanel({
  league,
  clubhouseGolfers,
  guestGolfers,
  leaguePlayers = [],
  divisions = [],
}: {
  league: League;
  clubhouseGolfers: Array<{
    id: string;
    first_name: string;
    last_name: string;
  }>;
  guestGolfers: Array<{
    id: string;
    first_name: string;
    last_name: string;
    handicap: number | null;
  }>;
  leaguePlayers?: LeaguePlayerRow[];
  divisions?: LeagueDivision[];
}) {
  const router = useRouter();
  const events = useMemo(
    () =>
      [...(league.events ?? [])].sort((a, b) => a.week_number - b.week_number),
    [league.events]
  );
  const [mode, setMode] = useState<Mode>("weekly");
  const [selectedEventId, setSelectedEventId] = useState(events[0]?.id ?? "");
  const [week, setWeek] = useState<WeekScheduleView | null>(null);
  const [season, setSeason] = useState<FullSeasonScheduleView | null>(null);
  const [teams, setTeams] = useState<LeagueTeamNumber[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [enrollmentIssue, setEnrollmentIssue] =
    useState<LeagueEnrollmentIssue | null>(null);
  const [existingEnrollmentIssue, setExistingEnrollmentIssue] =
    useState<LeagueEnrollmentIssue | null>(null);
  const [enrollmentContinue, setEnrollmentContinue] = useState<
    (() => void) | null
  >(null);
  const [revisionConflict, setRevisionConflict] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [notes, setNotes] = useState(league.schedule_notes ?? "");
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [baselineWeek, setBaselineWeek] = useState<WeekScheduleView | null>(
    null
  );
  const [removedStack, setRemovedStack] = useState<
    Array<{ matchup: ScheduleMatchup; mode: "keep" | "shift" }>
  >([]);
  const [pendingRemovals, setPendingRemovals] = useState<
    Array<{ matchupId: string; mode: "keep" | "shift" }>
  >([]);
  const [dragMatchupId, setDragMatchupId] = useState<string | null>(null);
  const [assignTab, setAssignTab] = useState<"partnerships" | "golfers">(
    "partnerships"
  );
  const [exportOpen, setExportOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [unassignedOpen, setUnassignedOpen] = useState(false);
  const [divisionPickerOpen, setDivisionPickerOpen] = useState(true);
  const [weekSettingsOpen, setWeekSettingsOpen] = useState(false);
  const [assignTarget, setAssignTarget] = useState<{
    matchupId: string;
    side: "a" | "b";
  } | null>(null);
  const [assignQuery, setAssignQuery] = useState("");
  const [removeTarget, setRemoveTarget] = useState<ScheduleMatchup | null>(
    null
  );
  const [subTarget, setSubTarget] = useState<{
    participantId: string;
    label: string;
  } | null>(null);
  const [subGolferId, setSubGolferId] = useState("");
  const [subGuestId, setSubGuestId] = useState("");
  const [confirmHistorical, setConfirmHistorical] = useState(false);
  const [correctionReason, setCorrectionReason] = useState("");
  const [weekDate, setWeekDate] = useState("");
  const [weekStart, setWeekStart] = useState("");
  const [weekInterval, setWeekInterval] = useState(7);
  const [weekHoles, setWeekHoles] = useState<9 | 18>(18);
  const [weekCourseSide, setWeekCourseSide] =
    useState<CourseSide>("full_course");
  const [autoGenerateOpen, setAutoGenerateOpen] = useState(false);
  const [teeLocksOpen, setTeeLocksOpen] = useState(false);
  const [teeLocks, setTeeLocks] = useState<TeeTimeLock[]>([]);
  const [lockMovePrompt, setLockMovePrompt] = useState<{
    aId: string;
    bId: string;
    labels: string[];
  } | null>(null);
  const [teeLockConflictPrompt, setTeeLockConflictPrompt] = useState<{
    scope: "week" | "season";
    conflict: TeeLockConflict;
  } | null>(null);
  const [selectedDivisionId, setSelectedDivisionId] = useState<string>("");
  const [applyScope, setApplyScope] =
    useState<WeekSettingsApplyScope>("this");
  const [settingsPreview, setSettingsPreview] = useState<string | null>(null);
  const activeDivisions = useMemo(
    () => divisions.filter((d) => !d.archived_at),
    [divisions]
  );
  const showDivisionSelector =
    league.divisions_enabled && activeDivisions.length > 0;
  const showDivisionLanding =
    showDivisionSelector && (!selectedDivisionId || divisionPickerOpen);

  const selectedDivision = useMemo(
    () => activeDivisions.find((d) => d.id === selectedDivisionId) ?? null,
    [activeDivisions, selectedDivisionId]
  );

  const divisionPlayers = useMemo(() => {
    if (!showDivisionSelector || !selectedDivisionId) return leaguePlayers;
    return leaguePlayers.filter((p) => p.divisionId === selectedDivisionId);
  }, [leaguePlayers, showDivisionSelector, selectedDivisionId]);

  const enrolledIds = useMemo(
    () => divisionPlayers.map((p) => p.golferId),
    [divisionPlayers]
  );

  const divisionTeams = useMemo(() => {
    if (!showDivisionSelector || !selectedDivisionId) return teams;
    return teams.filter((t) => t.division_id === selectedDivisionId);
  }, [teams, showDivisionSelector, selectedDivisionId]);

  const seasonGridTeeTimes = useMemo(() => {
    if (!season) return [] as string[];
    if (!showDivisionSelector || !selectedDivisionId) return season.tee_times;
    return [
      ...new Set(
        season.weeks.flatMap((w) =>
          w.cells
            .filter(
              (c) => !c.division_id || c.division_id === selectedDivisionId
            )
            .map((c) => c.tee_time)
        )
      ),
    ].sort();
  }, [season, showDivisionSelector, selectedDivisionId]);

  const scopedMatchups = useMemo(() => {
    if (!week) return [];
    if (!showDivisionSelector || !selectedDivisionId) return week.matchups;
    return week.matchups.filter(
      (m) => !m.division_id || m.division_id === selectedDivisionId
    );
  }, [week, showDivisionSelector, selectedDivisionId]);

  const unassignedIds = useMemo(() => {
    if (!week) return enrolledIds;
    const scopedWeek = { ...week, matchups: scopedMatchups };
    return computeUnassignedGolferIds(scopedWeek, enrolledIds);
  }, [week, enrolledIds, scopedMatchups]);

  const unassignedPlayers = useMemo(
    () => divisionPlayers.filter((p) => unassignedIds.includes(p.golferId)),
    [divisionPlayers, unassignedIds]
  );

  const assignedPartnershipIds = useMemo(() => {
    const ids = new Set<string>();
    for (const m of week?.matchups ?? []) {
      if (m.partnership_a_id) ids.add(m.partnership_a_id);
      if (m.partnership_b_id) ids.add(m.partnership_b_id);
    }
    return ids;
  }, [week]);

  const refreshWeek = useCallback(
    (eventId: string, keepMessage?: string) => {
      startTransition(async () => {
        const result = await loadWeekScheduleAction(league.id, eventId);
        if (!result.ok) {
          setMessage(result.message);
          setWeek(null);
          return;
        }
        setWeek(result.week);
        setBaselineWeek(result.week);
        setDirty(false);
        setRemovedStack([]);
        setMessage(keepMessage ?? null);
      });
    },
    [league.id]
  );

  function refreshSeason() {
    startTransition(async () => {
      const result = await loadFullSeasonAction(league.id);
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setSeason(result.view);
      setNotes(result.view.schedule_notes);
    });
  }

  useEffect(() => {
    if (selectedEventId) refreshWeek(selectedEventId);
    const ev = events.find((e) => e.id === selectedEventId);
    if (ev) {
      setWeekDate(ev.event_date);
      setWeekStart(
        (ev.first_tee_time || ev.start_time || "").slice(0, 5)
      );
      setWeekInterval(
        ev.tee_interval_minutes ?? league.tee_interval_minutes ?? 7
      );
      setWeekHoles((ev.holes === 9 ? 9 : 18) as 9 | 18);
      setWeekCourseSide(
        (ev.course_side as CourseSide) ||
          league.course_side ||
          (ev.holes === 9 ? "front_nine" : "full_course")
      );
      setSettingsPreview(null);
      setAutoGenerateOpen(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedEventId, league.id]);

  useEffect(() => {
    if (!week) return;
    setWeekCourseSide(week.course_side);
    setWeekHoles((week.holes === 9 ? 9 : 18) as 9 | 18);
  }, [week]);

  useEffect(() => {
    if (mode === "season") refreshSeason();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, league.id]);

  useEffect(() => {
    startTransition(async () => {
      const result = await listAssignableTeamsAction(league.id);
      if (result.ok) setTeams(result.teams);
    });
  }, [league.id]);

  useEffect(() => {
    startTransition(async () => {
      const result = await listLeagueEnrollmentIssuesAction(league.id);
      if (result.ok) setExistingEnrollmentIssue(result.issue);
    });
  }, [league.id]);

  useEffect(() => {
    if (!editing || !dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [editing, dirty]);

  function confirmLeaveEdit(): boolean {
    if (!editing || !dirty) return true;
    return window.confirm(
      "You have unsaved schedule changes. Leave and discard them?"
    );
  }

  function selectWeek(eventId: string) {
    if (eventId === selectedEventId) return;
    if (!confirmLeaveEdit()) return;
    setEditing(false);
    setSelectedEventId(eventId);
  }

  function setModeSafe(next: Mode) {
    if (next === mode) return;
    if (!confirmLeaveEdit()) return;
    setEditing(false);
    setMode(next);
  }

  function beginEdit() {
    if (!week) return;
    const protection = describeWeekProtection({
      event: week,
      scorecardCount: week.scorecard_count,
    });
    if (!protection.editable) {
      setMessage(protection.reason);
      return;
    }
    setBaselineWeek(week);
    setRemovedStack([]);
    setPendingRemovals([]);
    setEditing(true);
    setDirty(false);
    setAutoGenerateOpen(false);
  }

  function cancelEdit() {
    if (dirty && !window.confirm("Discard unsaved schedule changes?")) return;
    if (baselineWeek) setWeek(baselineWeek);
    setEditing(false);
    setDirty(false);
    setRemovedStack([]);
    setPendingRemovals([]);
    setAssignTarget(null);
    setRemoveTarget(null);
  }

  function markDirty(next: WeekScheduleView) {
    setWeek(next);
    setDirty(true);
  }

  function onCascadeTeeTime(matchupId: string, newTime: string) {
    if (!week) return;
    const slots = week.matchups.map((m) => ({
      id: m.id,
      teeTime: m.tee_time ?? "00:00",
      sessionIndex: m.session_index,
    }));
    const cascade = window.confirm(
      "Adjust subsequent tee times in this session by the week interval?\n\nOK = shift following times\nCancel = change only this tee time"
    );
    let nextMatchups = week.matchups;
    if (cascade) {
      const { slots: next } = cascadeTeeTimesAfterChange({
        slots,
        changedSlotId: matchupId,
        newTeeTime: newTime,
        intervalMinutes: weekInterval,
      });
      const byId = new Map(next.map((s) => [s.id, s.teeTime]));
      nextMatchups = week.matchups.map((m) => ({
        ...m,
        tee_time: byId.get(m.id) ?? m.tee_time,
      }));
    } else {
      nextMatchups = week.matchups.map((m) =>
        m.id === matchupId ? { ...m, tee_time: newTime } : m
      );
    }
    markDirty({ ...week, matchups: nextMatchups });
  }

  const lockedPartnershipIds = useMemo(() => {
    const weekNumber =
      events.find((e) => e.id === selectedEventId)?.week_number ?? null;
    const ids = new Set<string>();
    for (const lock of teeLocks) {
      if (!lock.active) continue;
      if (weekNumber == null) continue;
      if (lock.apply_scope === "selected_week" && lock.week_number !== weekNumber) {
        continue;
      }
      if (lock.apply_scope === "remaining" && weekNumber < (lock.week_number ?? 1)) {
        continue;
      }
      if (lock.partnership_id) ids.add(lock.partnership_id);
    }
    return ids;
  }, [teeLocks, events, selectedEventId]);

  function matchupHasLock(m: ScheduleMatchup): boolean {
    return Boolean(
      (m.partnership_a_id && lockedPartnershipIds.has(m.partnership_a_id)) ||
        (m.partnership_b_id && lockedPartnershipIds.has(m.partnership_b_id))
    );
  }

  function applySwapMatchups(aId: string, bId: string) {
    if (!week || aId === bId) return;
    const copy = week.matchups.map((m) => ({ ...m }));
    const ai = copy.findIndex((m) => m.id === aId);
    const bi = copy.findIndex((m) => m.id === bId);
    if (ai < 0 || bi < 0) return;
    const aTime = copy[ai].tee_time;
    const aSlot = copy[ai].slot_index;
    const aSession = copy[ai].session_index;
    copy[ai] = {
      ...copy[ai],
      tee_time: copy[bi].tee_time,
      slot_index: copy[bi].slot_index,
      session_index: copy[bi].session_index,
    };
    copy[bi] = {
      ...copy[bi],
      tee_time: aTime,
      slot_index: aSlot,
      session_index: aSession,
    };
    markDirty({
      ...week,
      matchups: copy.sort((a, b) => a.slot_index - b.slot_index),
    });
  }

  function swapMatchups(aId: string, bId: string) {
    if (!week || aId === bId) return;
    const a = week.matchups.find((m) => m.id === aId);
    const b = week.matchups.find((m) => m.id === bId);
    if (!a || !b) return;
    const lockedLabels: string[] = [];
    if (matchupHasLock(a)) lockedLabels.push(sideLabel(a, "a"));
    if (matchupHasLock(b)) lockedLabels.push(sideLabel(b, "a"));
    if (lockedLabels.length > 0) {
      setLockMovePrompt({ aId, bId, labels: lockedLabels });
      return;
    }
    applySwapMatchups(aId, bId);
  }

  function refreshTeeLocks() {
    startTransition(async () => {
      const result = await listTeeTimeLocksAction(
        league.id,
        selectedDivisionId || null
      );
      if (result.ok) setTeeLocks(result.locks);
    });
  }

  useEffect(() => {
    refreshTeeLocks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [league.id, selectedDivisionId]);

  function confirmPublishedResync(): boolean {
    return window.confirm(
      "Published Pairings exist for this week. Saving the Schedule will update those groups and return them to draft so you can review and republish before scoring.\n\nContinue?"
    );
  }

  function saveEdit() {
    if (!week) return;
    startTransition(async () => {
      let confirmPub = false;
      for (const removal of pendingRemovals) {
        let result = await removeTeeTimeSlotAction({
          leagueId: league.id,
          eventId: week.event_id,
          matchupId: removal.matchupId,
          mode: removal.mode,
          intervalMinutes: weekInterval,
          confirmPublishedResync: confirmPub,
        });
        if (
          !result.ok &&
          /published pairings/i.test(result.message) &&
          confirmPublishedResync()
        ) {
          confirmPub = true;
          result = await removeTeeTimeSlotAction({
            leagueId: league.id,
            eventId: week.event_id,
            matchupId: removal.matchupId,
            mode: removal.mode,
            intervalMinutes: weekInterval,
            confirmPublishedResync: true,
          });
        }
        if (!result.ok) {
          setMessage(result.message);
          return;
        }
      }
      const remaining = week.matchups.filter(
        (m) => !pendingRemovals.some((r) => r.matchupId === m.id)
      );
      let result = await saveWeekTeeTimesAction({
        leagueId: league.id,
        eventId: week.event_id,
        matchups: remaining.map((m) => ({
          id: m.id,
          tee_time: m.tee_time ?? "",
          slot_index: m.slot_index,
          session_index: m.session_index,
        })),
        confirmPublishedResync: confirmPub,
      });
      if (
        !result.ok &&
        "requiresPublishedConfirm" in result &&
        result.requiresPublishedConfirm &&
        confirmPublishedResync()
      ) {
        result = await saveWeekTeeTimesAction({
          leagueId: league.id,
          eventId: week.event_id,
          matchups: remaining.map((m) => ({
            id: m.id,
            tee_time: m.tee_time ?? "",
            slot_index: m.slot_index,
            session_index: m.session_index,
          })),
          confirmPublishedResync: true,
        });
      }
      if (!result.ok) {
        setMessage(result.message);
        if (
          ("revisionConflict" in result && result.revisionConflict) ||
          /reload the week/i.test(result.message ?? "")
        ) {
          setRevisionConflict(true);
        }
        return;
      }
      setRevisionConflict(false);
      setMessage(
        "syncMessage" in result && result.syncMessage
          ? result.syncMessage
          : "Schedule saved. Pairings draft groups synchronized."
      );
      setEditing(false);
      setDirty(false);
      setRemovedStack([]);
      setPendingRemovals([]);
      refreshWeek(week.event_id);
      router.refresh();
    });
  }

  function applyWeekSettings() {
    if (!week) return;
    if (
      week.status === "completed" &&
      !window.confirm(
        "This week is completed. Editing may affect historical results. Continue?"
      )
    ) {
      return;
    }
    startTransition(async () => {
      const patch = {
        event_date: weekDate,
        start_time: weekStart,
        tee_interval_minutes: weekInterval,
        holes: weekHoles,
        course_side: weekCourseSide,
        first_tee_time: weekStart || null,
      };
      let result = await applyWeekSettingsAction({
        leagueId: league.id,
        eventId: week.event_id,
        scope: applyScope,
        patch,
      });
      if (
        !result.ok &&
        "requiresScoreConfirm" in result &&
        result.requiresScoreConfirm
      ) {
        const ok = window.confirm(
          `${result.message}\n\nScores will not be deleted. Apply anyway?`
        );
        if (!ok) return;
        result = await applyWeekSettingsAction({
          leagueId: league.id,
          eventId: week.event_id,
          scope: applyScope,
          patch,
          confirmAffectsScores: true,
        });
      }
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setMessage(`Updated ${result.updated} week(s).`);
      setSettingsPreview(null);
      refreshWeek(week.event_id);
      router.refresh();
    });
  }

  function onGenerate(scope: "week" | "season") {
    if (!confirmLeaveEdit()) return;
    setMessage(null);
    setPreview(null);
    if (scope === "week" && !scheduleEditable) {
      setMessage(
        weekProtection.reason ??
          "This week is protected and cannot be regenerated."
      );
      return;
    }
    const divisionId = selectedDivisionId || null;
    startTransition(async () => {
      if (scope === "week") {
        if (!selectedEventId) return;
        if (
          !window.confirm(
            "Generate the schedule for this week only? Existing matchups for the week will be replaced. Weeks with scores stay protected unless you confirm separately."
          )
        ) {
          return;
        }
        let result = await generateWeekScheduleAction(
          league.id,
          selectedEventId,
          { divisionId }
        );
        if (
          !result.ok &&
          /already has scores/i.test(result.message) &&
          window.confirm(`${result.message}\n\nRegenerate anyway?`)
        ) {
          result = await generateWeekScheduleAction(league.id, selectedEventId, {
            confirmAffectsScores: true,
            divisionId,
          });
        }
        if (!result.ok) {
          const lockConflicts =
            "teeLockConflicts" in result ? result.teeLockConflicts : undefined;
          if (lockConflicts?.length) {
            setTeeLockConflictPrompt({
              scope: "week",
              conflict: lockConflicts[0],
            });
            setMessage(lockConflicts[0].message);
            return;
          }
          if ("enrollment" in result && result.enrollment) {
            setEnrollmentIssue(result.enrollment);
            setEnrollmentContinue(() => () => onGenerate("week"));
            return;
          }
          setMessage(result.message);
          return;
        }
        setMessage(`Generated ${result.matchupsWritten} tee time(s) for this week.`);
        refreshWeek(selectedEventId);
        router.refresh();
        return;
      }

      const pre = await previewSeasonScheduleAction(league.id, {
        divisionId,
        regenerateFutureOnly: true,
      });
      if (!pre.ok) {
        if ("enrollment" in pre && pre.enrollment) {
          setEnrollmentIssue(pre.enrollment);
          setEnrollmentContinue(() => () => onGenerate("season"));
          return;
        }
        setMessage(pre.message);
        if (pre.conflicts?.length) setPreview(pre.conflicts.join("\n"));
        return;
      }
      const previewLines = [
        `Eligible weeks: ${pre.eligibleWeeks}`,
        `Weeks to generate: ${pre.weeksToGenerate}`,
        `Teams: ${pre.teamCount}`,
        `Matchups: ${pre.matchupCount}`,
        pre.skippedProtectedWeeks > 0
          ? `Protected weeks skipped: ${pre.skippedProtectedWeeks}`
          : null,
        `Sample: ${pre.sampleLabels.join(", ")}`,
        pre.warnings.length ? `Warnings: ${pre.warnings.join("; ")}` : null,
      ].filter(Boolean);
      setPreview(previewLines.join("\n"));
      if (
        !window.confirm(
          `Season schedule preview\n\n${previewLines.join("\n")}\n\nSave this generated schedule? Protected historical weeks stay unchanged.`
        )
      ) {
        return;
      }
      const result = await generateSeasonScheduleAction(league.id, {
        regenerateFutureOnly: true,
        divisionId,
      });
      if (!result.ok) {
        const lockConflicts =
          "teeLockConflicts" in result ? result.teeLockConflicts : undefined;
        if (lockConflicts?.length) {
          setTeeLockConflictPrompt({
            scope: "season",
            conflict: lockConflicts[0],
          });
          setMessage(lockConflicts[0].message);
          return;
        }
        if ("enrollment" in result && result.enrollment) {
          setEnrollmentIssue(result.enrollment);
          setEnrollmentContinue(() => () => onGenerate("season"));
          return;
        }
        setMessage(result.message);
        return;
      }
      if (result.weeksWritten < pre.weeksToGenerate) {
        setMessage(
          `Season generation incomplete: saved ${result.weeksWritten} of ${pre.weeksToGenerate} weeks (${result.matchupsWritten} matchups).`
        );
      } else {
        setMessage(
          `Season schedule successfully generated.\n${result.weeksWritten} weeks scheduled.\n${result.matchupsWritten} matchups created.`
        );
      }
      refreshWeek(selectedEventId);
      refreshSeason();
      setMode("season");
      router.refresh();
    });
  }

  function resolveTeeLockConflict(
    action: "override_a" | "override_b" | "edit" | "cancel"
  ) {
    const prompt = teeLockConflictPrompt;
    if (!prompt) return;
    if (action === "cancel") {
      setTeeLockConflictPrompt(null);
      setMessage("Season generation cancelled. Recurring locks unchanged.");
      return;
    }
    if (action === "edit") {
      setTeeLockConflictPrompt(null);
      setTeeLocksOpen(true);
      return;
    }
    const parties = prompt.conflict.parties ?? [];
    const party = action === "override_a" ? parties[0] : parties[1];
    const weekNumber = prompt.conflict.weekNumber;
    if (!party || !weekNumber) {
      setMessage("Could not resolve lock conflict — missing lock details.");
      return;
    }
    startTransition(async () => {
      const skipped = await skipTeeTimeLockForWeekAction({
        leagueId: league.id,
        lockId: party.lockId,
        weekNumber,
      });
      if (!skipped.ok) {
        setMessage(skipped.message);
        return;
      }
      setTeeLockConflictPrompt(null);
      setMessage(
        `Overrode ${party.partnershipName} lock for week ${weekNumber} only. Recurring lock kept for other weeks. Retrying generation…`
      );
      refreshTeeLocks();
      const divisionId = selectedDivisionId || null;
      if (prompt.scope === "week") {
        if (!selectedEventId) return;
        const result = await generateWeekScheduleAction(
          league.id,
          selectedEventId,
          { divisionId }
        );
        if (!result.ok) {
          const lockConflicts =
            "teeLockConflicts" in result ? result.teeLockConflicts : undefined;
          if (lockConflicts?.length) {
            setTeeLockConflictPrompt({
              scope: "week",
              conflict: lockConflicts[0],
            });
            setMessage(lockConflicts[0].message);
            return;
          }
          setMessage(result.message);
          return;
        }
        setMessage(
          `Generated ${result.matchupsWritten} tee time(s) for this week after lock override.`
        );
        refreshWeek(selectedEventId);
        router.refresh();
        return;
      }
      const result = await generateSeasonScheduleAction(league.id, {
        regenerateFutureOnly: true,
        divisionId,
      });
      if (!result.ok) {
        const lockConflicts =
          "teeLockConflicts" in result ? result.teeLockConflicts : undefined;
        if (lockConflicts?.length) {
          setTeeLockConflictPrompt({
            scope: "season",
            conflict: lockConflicts[0],
          });
          setMessage(lockConflicts[0].message);
          return;
        }
        setMessage(result.message);
        return;
      }
      setMessage(
        `Season schedule successfully generated after lock override.\n${result.weeksWritten} weeks scheduled.\n${result.matchupsWritten} matchups created.`
      );
      refreshWeek(selectedEventId);
      refreshSeason();
      setMode("season");
      router.refresh();
    });
  }

  async function withPublishedConfirm<
    T extends {
      ok: boolean;
      message?: string;
      enrollment?: LeagueEnrollmentIssue;
    },
  >(run: (confirmPublishedResync: boolean) => Promise<T>): Promise<T> {
    let result = await run(false);
    if (
      !result.ok &&
      result.message &&
      /published pairings/i.test(result.message) &&
      confirmPublishedResync()
    ) {
      result = await run(true);
    }
    return result;
  }

  function addTeeTime(afterSlotIndex?: number) {
    if (!selectedEventId) {
      setMessage("Select a competition week before adding a tee time.");
      return;
    }
    if (!scheduleEditable) {
      setMessage(
        "This week is protected (started, scored, or finalized) and cannot add tee times."
      );
      return;
    }
    startTransition(async () => {
      if (dirty) {
        setMessage(
          "Save or cancel your current edits before adding a tee time."
        );
        return;
      }
      const result = await withPublishedConfirm((confirmPublishedResync) =>
        addTeeTimeSlotAction({
          leagueId: league.id,
          eventId: selectedEventId,
          afterSlotIndex: afterSlotIndex ?? null,
          teeTime: null,
          divisionId: selectedDivisionId || null,
          confirmPublishedResync,
        })
      );
      if (!result.ok) {
        setMessage(result.message || "Could not add tee time.");
        return;
      }
      setMessage("Tee time added. Pairings draft synchronized.");
      refreshWeek(selectedEventId);
    });
  }

  function confirmRemove(mode: "keep" | "shift") {
    if (!removeTarget || !week) return;
    // While editing, queue removal locally so Cancel/Undo can restore it.
    if (editing) {
      const target = removeTarget;
      let nextMatchups = week.matchups.filter((m) => m.id !== target.id);
      if (mode === "shift") {
        const sameSession = nextMatchups
          .filter((m) => m.session_index === target.session_index)
          .sort((a, b) => a.slot_index - b.slot_index);
        const others = nextMatchups.filter(
          (m) => m.session_index !== target.session_index
        );
        const anchor = (
          sameSession[0]?.tee_time ||
          weekStart ||
          "17:00"
        ).slice(0, 5);
        const shifted = sameSession.map((m, i) => ({
          ...m,
          tee_time: addMinutesToTime(anchor, i * weekInterval),
          slot_index: i + 1,
        }));
        nextMatchups = [...others, ...shifted].sort(
          (a, b) => a.slot_index - b.slot_index
        );
      } else {
        nextMatchups = nextMatchups
          .sort((a, b) => a.slot_index - b.slot_index)
          .map((m, i) => ({ ...m, slot_index: i + 1 }));
      }
      setRemovedStack((prev) => [...prev, { matchup: target, mode }]);
      setPendingRemovals((prev) => [
        ...prev,
        { matchupId: target.id, mode },
      ]);
      markDirty({ ...week, matchups: nextMatchups });
      setRemoveTarget(null);
      setMessage(
        mode === "shift"
          ? "Tee time queued for removal (times shifted). Save to confirm, or Undo."
          : "Tee time queued for removal. Save to confirm, or Undo."
      );
      return;
    }

    startTransition(async () => {
      const eventId = week?.event_id || selectedEventId;
      const result = await removeTeeTimeSlotAction({
        leagueId: league.id,
        eventId,
        matchupId: removeTarget.id,
        mode,
        intervalMinutes: weekInterval,
      });
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setRemoveTarget(null);
      setMessage(
        mode === "shift"
          ? "Tee time removed. Remaining times shifted earlier."
          : "Tee time removed. Remaining times kept."
      );
      refreshWeek(eventId);
    });
  }

  function undoLastRemove() {
    if (!week || removedStack.length === 0) return;
    const last = removedStack[removedStack.length - 1];
    setRemovedStack((prev) => prev.slice(0, -1));
    setPendingRemovals((prev) =>
      prev.filter((r) => r.matchupId !== last.matchup.id)
    );
    const restored = [...week.matchups, last.matchup].sort(
      (a, b) => a.slot_index - b.slot_index
    );
    markDirty({ ...week, matchups: restored });
    setMessage("Removal undone. Tee time restored locally — Save to keep.");
  }

  function assignPartnership(partnershipId: string | null) {
    if (!assignTarget || !selectedEventId) return;
    startTransition(async () => {
      const result = await withPublishedConfirm((confirmPublishedResync) =>
        partnershipId === null
          ? clearMatchupSideAction({
              leagueId: league.id,
              eventId: selectedEventId,
              matchupId: assignTarget.matchupId,
              side: assignTarget.side,
              confirmPublishedResync,
            })
          : assignPartnershipSideAction({
              leagueId: league.id,
              eventId: selectedEventId,
              matchupId: assignTarget.matchupId,
              side: assignTarget.side,
              partnershipId,
              confirmPublishedResync,
            })
      );
      if (!result.ok) {
        const enrollment =
          "enrollment" in result
            ? (result.enrollment as LeagueEnrollmentIssue | undefined)
            : undefined;
        if (enrollment) {
          setEnrollmentIssue(enrollment);
          setEnrollmentContinue(() => () => assignPartnership(partnershipId));
          return;
        }
        setMessage(result.message);
        return;
      }
      setAssignTarget(null);
      setAssignQuery("");
      setMessage("Assignment saved. Pairings draft synchronized.");
      refreshWeek(selectedEventId);
    });
  }

  function assignGolfer(player: LeaguePlayerRow) {
    if (!assignTarget || !selectedEventId) return;
    startTransition(async () => {
      const result = await withPublishedConfirm((confirmPublishedResync) =>
        assignIndividualGolferAction({
          leagueId: league.id,
          eventId: selectedEventId,
          matchupId: assignTarget.matchupId,
          side: assignTarget.side,
          golferId: player.golferId,
          firstName: player.firstName,
          lastName: player.lastName,
          confirmPublishedResync,
        })
      );
      if (!result.ok) {
        const enrollment =
          "enrollment" in result
            ? (result.enrollment as LeagueEnrollmentIssue | undefined)
            : undefined;
        if (enrollment) {
          setEnrollmentIssue(enrollment);
          setEnrollmentContinue(() => () => assignGolfer(player));
          return;
        }
        setMessage(result.message);
        return;
      }
      setAssignTarget(null);
      setAssignQuery("");
      setMessage("Golfer assigned. Pairings draft synchronized.");
      refreshWeek(selectedEventId);
    });
  }

  function guardExport(): boolean {
    if (editing && dirty) {
      setMessage("Save schedule changes before exporting or printing.");
      return false;
    }
    return true;
  }

  const filteredTeams = useMemo(() => {
    const q = assignQuery.trim().toLowerCase();
    return divisionTeams.filter((t) => {
      if (assignedPartnershipIds.has(t.partnership_id)) {
        // Allow keeping current assignment visible when editing same side
        const current = week?.matchups.find(
          (m) => m.id === assignTarget?.matchupId
        );
        const currentId =
          assignTarget?.side === "a"
            ? current?.partnership_a_id
            : current?.partnership_b_id;
        if (currentId !== t.partnership_id) return false;
      }
      if (!q) return true;
      const names = t.members
        .map((m) => `${m.first_name} ${m.last_name}`)
        .join(" ")
        .toLowerCase();
      const playerCodes = divisionPlayers
        .filter((p) => t.members.some((m) => m.id === p.golferId))
        .map((p) => p.playerCode.toLowerCase())
        .join(" ");
      return (
        t.partnership_name.toLowerCase().includes(q) ||
        names.includes(q) ||
        playerCodes.includes(q) ||
        String(t.team_number).includes(q)
      );
    });
  }, [
    divisionTeams,
    assignedPartnershipIds,
    assignQuery,
    week,
    assignTarget,
    divisionPlayers,
  ]);

  const filteredGolfers = useMemo(() => {
    const q = assignQuery.trim().toLowerCase();
    return unassignedPlayers.filter((p) => {
      if (!q) return true;
      const name = `${p.firstName} ${p.lastName}`.toLowerCase();
      return (
        name.includes(q) ||
        p.playerCode.toLowerCase().includes(q) ||
        p.lastName.toLowerCase().includes(q)
      );
    });
  }, [unassignedPlayers, assignQuery]);

  const isTeamLeague = league.competition_type === "team";
  const selectedEvent = events.find((e) => e.id === selectedEventId);
  const weekProtection = useMemo(() => {
    if (!week) {
      return describeWeekProtection({
        event: {
          status: selectedEvent?.status ?? "scheduled",
          competition_phase: selectedEvent?.competition_phase ?? null,
          started_at: selectedEvent?.started_at ?? null,
          finalized_at: selectedEvent?.finalized_at ?? null,
        },
      });
    }
    return describeWeekProtection({
      event: week,
      scorecardCount: week.scorecard_count,
    });
  }, [week, selectedEvent]);
  const scheduleEditable = weekProtection.editable;
  const visibleMatchups = scopedMatchups;

  if (showDivisionLanding) {
    return (
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-foreground">Schedule</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Select a division to manage its schedule.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {activeDivisions.map((d) => {
            const golferCount = leaguePlayers.filter(
              (p) => p.divisionId === d.id
            ).length;
            const teamCount = teams.filter((t) => t.division_id === d.id).length;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => {
                  setSelectedDivisionId(d.id);
                  setDivisionPickerOpen(false);
                  const start =
                    (d.default_start_time || league.default_start_time).slice(
                      0,
                      5
                    );
                  setWeekStart(start);
                  setWeekInterval(
                    d.tee_interval_minutes ?? league.tee_interval_minutes
                  );
                }}
                className="rounded-2xl border border-border bg-card p-5 text-left shadow-sm transition hover:border-fairway/50 hover:bg-fairway-soft/30"
              >
                <p className="text-base font-bold text-foreground">{d.name}</p>
                <p className="mt-2 text-sm text-muted-foreground">
                  {golferCount} golfers
                </p>
                <p className="text-sm text-muted-foreground">
                  {teamCount} teams
                </p>
                <p className="text-sm text-muted-foreground">
                  {league.scheduled_weeks} scheduled weeks
                </p>
                <p className="text-sm text-muted-foreground">
                  First tee:{" "}
                  {formatDisplayTime(
                    (d.default_start_time || league.default_start_time).slice(
                      0,
                      5
                    )
                  )}
                </p>
                <span className="mt-4 inline-flex h-9 items-center rounded-xl bg-fairway px-3 text-sm font-semibold text-white">
                  Manage Schedule
                </span>
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-4">
      {/* Top controls */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-wrap items-end gap-3">
          {showDivisionSelector && selectedDivision ? (
            <div className="mr-2">
              <button
                type="button"
                className="mb-1 text-xs font-semibold text-fairway hover:underline"
                onClick={() => {
                  setDivisionPickerOpen(true);
                  setSelectedDivisionId("");
                }}
              >
                ← Back to Divisions
              </button>
              <p className="text-base font-bold text-foreground">
                {selectedDivision.name}
              </p>
              <p className="text-xs text-muted-foreground">
                {divisionPlayers.length} golfers · {divisionTeams.length} teams
              </p>
            </div>
          ) : null}
          <label className="text-sm">
            <span className="mb-1 block font-medium text-muted-foreground">
              Week
            </span>
            <select
              className="h-10 min-w-[10rem] rounded-xl border border-border bg-background px-3"
              value={selectedEventId}
              onChange={(e) => selectWeek(e.target.value)}
              disabled={mode !== "weekly"}
            >
              {events.map((e) => (
                <option key={e.id} value={e.id}>
                  Week {e.week_number}
                  {e.course_side
                    ? ` · ${courseSideLabel(e.course_side)}`
                    : ""}
                </option>
              ))}
            </select>
          </label>
          {mode === "weekly" && selectedEvent ? (
            <div className="text-sm">
              <span className="mb-1 block font-medium text-muted-foreground">
                Selected week
              </span>
              <p className="h-10 content-center text-foreground">
                {formatDisplayDate(weekDate || selectedEvent.event_date)} ·{" "}
                {courseSideLabel(weekCourseSide)} ·{" "}
                {formatDisplayTime(weekStart || selectedEvent.start_time)}
              </p>
            </div>
          ) : null}
          {mode === "weekly" && scheduleEditable ? (
            <button
              type="button"
              disabled={pending}
              onClick={() => setWeekSettingsOpen(true)}
              className="h-10 rounded-xl border border-border px-3 text-sm font-semibold text-foreground hover:bg-muted disabled:opacity-50"
            >
              Edit Week Settings
            </button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-border p-0.5">
            <button
              type="button"
              onClick={() => setModeSafe("weekly")}
              className={
                mode === "weekly"
                  ? "rounded-[10px] bg-fairway px-3 py-2 text-sm font-semibold text-white"
                  : "rounded-[10px] px-3 py-2 text-sm font-semibold text-muted-foreground"
              }
            >
              Weekly Schedule
            </button>
            <button
              type="button"
              onClick={() => setModeSafe("season")}
              className={
                mode === "season"
                  ? "rounded-[10px] bg-fairway px-3 py-2 text-sm font-semibold text-white"
                  : "rounded-[10px] px-3 py-2 text-sm font-semibold text-muted-foreground"
              }
            >
              Full Season Schedule
            </button>
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setExportOpen((o) => !o)}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border px-3 text-sm font-semibold text-foreground hover:bg-muted"
            >
              Print / Export
              <ChevronDown className="h-4 w-4" />
            </button>
            {exportOpen ? (
              <div className="absolute right-0 z-20 mt-1 w-52 rounded-xl border border-border bg-card p-1 shadow-lg">
                {mode === "weekly" && selectedEventId ? (
                  <>
                    <a
                      href={`/api/leagues/${league.id}/schedule/weekly-pdf?eventId=${selectedEventId}`}
                      className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-muted"
                      onClick={(e) => {
                        if (!guardExport()) e.preventDefault();
                        setExportOpen(false);
                      }}
                    >
                      <Download className="h-4 w-4" />
                      Download weekly PDF
                    </a>
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-muted"
                      onClick={() => {
                        if (!guardExport()) return;
                        window.open(
                          `/api/leagues/${league.id}/schedule/weekly-pdf?eventId=${selectedEventId}`,
                          "_blank"
                        );
                        setExportOpen(false);
                      }}
                    >
                      <Printer className="h-4 w-4" />
                      Print weekly
                    </button>
                  </>
                ) : (
                  <>
                    <a
                      href={`/api/leagues/${league.id}/schedule/season-pdf`}
                      className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-muted"
                      onClick={(e) => {
                        if (!guardExport()) e.preventDefault();
                        setExportOpen(false);
                      }}
                    >
                      <Download className="h-4 w-4" />
                      Download season PDF
                    </a>
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-muted"
                      onClick={() => {
                        if (!guardExport()) return;
                        window.open(
                          `/api/leagues/${league.id}/schedule/season-pdf`,
                          "_blank"
                        );
                        setExportOpen(false);
                      }}
                    >
                      <Printer className="h-4 w-4" />
                      Print season
                    </button>
                  </>
                )}
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {existingEnrollmentIssue ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-200">
          <p>{existingEnrollmentIssue.message}</p>
          <p className="mt-1">
            Existing matchups stay in place. Enroll the listed golfers to
            publish, start the week, or regenerate the schedule.
          </p>
          <button
            type="button"
            className="mt-2 rounded-md border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-950"
            onClick={() => {
              setEnrollmentIssue(existingEnrollmentIssue);
              setEnrollmentContinue(null);
            }}
          >
            Review golfers
          </button>
        </div>
      ) : null}

      {message ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-200">
          <p>{message}</p>
          {(revisionConflict || /reload the week/i.test(message)) &&
          selectedEventId ? (
            <button
              type="button"
              className="mt-2 rounded-md border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-950"
              onClick={() => {
                setRevisionConflict(false);
                setDirty(false);
                void refreshWeek(selectedEventId);
              }}
            >
              Reload week (keep you from overwriting others)
            </button>
          ) : null}
        </div>
      ) : null}
      {preview ? (
        <pre className="overflow-x-auto whitespace-pre-wrap rounded-xl border border-border bg-muted px-4 py-3 text-xs text-muted-foreground">
          {preview}
        </pre>
      ) : null}

      {mode === "weekly" ? (
        <div className="space-y-4">
          {!scheduleEditable && weekProtection.reason ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-200">
              <p className="font-semibold">Week protected</p>
              <p className="mt-1">{weekProtection.reason}</p>
              {weekProtection.allowAuditedCorrections ? (
                <p className="mt-1 text-xs">
                  Substitute and audited correction tools remain available where
                  authorized.
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="text-lg font-bold text-foreground">
                  Week {week?.week_number ?? selectedEvent?.week_number ?? "—"}{" "}
                  Schedule
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {weekDate
                    ? formatDisplayDate(weekDate)
                    : selectedEvent
                      ? formatDisplayDate(selectedEvent.event_date)
                      : "—"}
                  {week ? ` · ${week.status}` : ""}
                  {` · ${courseSideLabel(weekCourseSide)}`}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Assigned{" "}
                  <span className="font-semibold text-foreground">
                    {enrolledIds.length - unassignedIds.length}
                  </span>
                  {" · "}
                  Unassigned{" "}
                  <span className="font-semibold text-foreground">
                    {unassignedIds.length}
                  </span>
                </p>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {editing ? (
                <>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={saveEdit}
                    className="h-11 min-w-[9rem] rounded-xl bg-fairway px-5 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    Save Schedule
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={cancelEdit}
                    className="h-11 min-w-[7rem] rounded-xl border border-border px-5 text-sm font-semibold disabled:opacity-50"
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  {scheduleEditable ? (
                    <button
                      type="button"
                      disabled={pending || !week}
                      onClick={beginEdit}
                      className="h-11 min-w-[9rem] rounded-xl bg-fairway px-5 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      Edit Schedule
                    </button>
                  ) : null}
                  {scheduleEditable ? (
                    <button
                      type="button"
                      disabled={pending || !week}
                      onClick={() => setAutoGenerateOpen((o) => !o)}
                      className="inline-flex h-11 min-w-[9rem] items-center justify-center gap-1.5 rounded-xl border border-fairway/40 bg-fairway-soft/40 px-5 text-sm font-semibold text-foreground hover:bg-fairway-soft/70 disabled:opacity-50"
                    >
                      <RefreshCw className="h-4 w-4" />
                      Auto Generate
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => setTeeLocksOpen(true)}
                    className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-border px-4 text-sm font-semibold text-foreground hover:bg-muted disabled:opacity-50"
                  >
                    <Lock className="h-4 w-4" />
                    Tee Time Locks
                  </button>
                  {week ? (
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => {
                        startTransition(async () => {
                          const result = await publishPairingsAction(
                            league.id,
                            week.event_id,
                            true
                          );
                          if (!result.ok) {
                            if (result.enrollment) {
                              setEnrollmentIssue(result.enrollment);
                              return;
                            }
                            setMessage(result.message);
                            return;
                          }
                          setMessage(
                            "Schedule published. Scoring can use synchronized groups."
                          );
                          router.refresh();
                          refreshWeek(week.event_id);
                        });
                      }}
                      className="h-11 min-w-[9rem] rounded-xl border border-border px-5 text-sm font-semibold text-foreground hover:bg-muted disabled:opacity-50"
                    >
                      Publish Schedule
                    </button>
                  ) : null}
                </>
              )}
            </div>

            {autoGenerateOpen && scheduleEditable && !editing ? (
              <div className="mt-3 rounded-xl border border-border bg-muted/40 p-3">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      setAutoGenerateOpen(false);
                      onGenerate("week");
                    }}
                    className="h-10 rounded-xl border border-border bg-background px-4 text-sm font-semibold hover:bg-muted disabled:opacity-50"
                  >
                    Generate selected week
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      setAutoGenerateOpen(false);
                      onGenerate("season");
                    }}
                    className="h-10 rounded-xl border border-border bg-background px-4 text-sm font-semibold hover:bg-muted disabled:opacity-50"
                  >
                    Generate entire season
                  </button>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  Uses the existing round-robin engine. Started, scored, and
                  finalized weeks stay protected. Edit the result before saving
                  if needed.
                </p>
              </div>
            ) : null}

            <div className="mt-4 overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    {editing ? (
                      <th className="px-2 py-2 w-8" aria-label="Drag" />
                    ) : null}
                    <th className="px-3 py-2">Tee Time</th>
                    <th className="px-3 py-2">
                      {isTeamLeague ? "Team 1" : "Side 1"}
                    </th>
                    <th className="px-3 py-2 text-center">VS.</th>
                    <th className="px-3 py-2">
                      {isTeamLeague ? "Team 2" : "Side 2"}
                    </th>
                    <th className="px-3 py-2">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleMatchups.length === 0 ? (
                    <tr>
                      <td
                        colSpan={editing ? 6 : 5}
                        className="px-3 py-12 text-center text-muted-foreground"
                      >
                        No tee times yet. Use Edit Schedule to add tee times
                        manually, or Auto Generate above.
                      </td>
                    </tr>
                  ) : (
                    visibleMatchups.map((m) => (
                      <tr
                        key={m.id}
                        className="border-b border-border last:border-0"
                        draggable={editing}
                        onDragStart={() => editing && setDragMatchupId(m.id)}
                        onDragOver={(e) => editing && e.preventDefault()}
                        onDrop={() => {
                          if (editing && dragMatchupId) {
                            swapMatchups(dragMatchupId, m.id);
                          }
                          setDragMatchupId(null);
                        }}
                      >
                        {editing ? (
                          <td className="px-2 py-3 text-muted-foreground">
                            <GripVertical className="h-4 w-4 cursor-grab" />
                          </td>
                        ) : null}
                        <td className="px-3 py-3">
                          {editing ? (
                            <input
                              type="time"
                              className="h-9 rounded-lg border border-fairway/40 bg-background px-2 ring-1 ring-fairway/20"
                              value={m.tee_time ?? ""}
                              onChange={(e) =>
                                onCascadeTeeTime(m.id, e.target.value)
                              }
                            />
                          ) : (
                            <span className="font-semibold text-foreground">
                              {formatClock(m.tee_time)}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 font-medium text-foreground">
                          <span className="inline-flex items-center gap-1.5">
                            {m.partnership_a_id &&
                            lockedPartnershipIds.has(m.partnership_a_id) ? (
                              <Lock
                                className="h-3.5 w-3.5 shrink-0 text-fairway"
                                aria-label="Tee time locked"
                              />
                            ) : null}
                            {sideLabel(m, "a")}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-center font-semibold text-muted-foreground">
                          VS.
                        </td>
                        <td className="px-3 py-3 font-medium text-foreground">
                          <span className="inline-flex items-center gap-1.5">
                            {m.partnership_b_id &&
                            lockedPartnershipIds.has(m.partnership_b_id) ? (
                              <Lock
                                className="h-3.5 w-3.5 shrink-0 text-fairway"
                                aria-label="Tee time locked"
                              />
                            ) : null}
                            {sideLabel(m, "b")}
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex flex-wrap gap-1.5">
                            {editing ? (
                              <>
                                <button
                                  type="button"
                                  className="rounded-lg border border-border px-2 py-1 text-xs font-semibold hover:bg-muted"
                                  onClick={() => {
                                    setAssignTab(
                                      isTeamLeague ? "partnerships" : "golfers"
                                    );
                                    setAssignTarget({
                                      matchupId: m.id,
                                      side: "a",
                                    });
                                  }}
                                >
                                  {m.participants.some((p) => p.side === "a")
                                    ? isTeamLeague
                                      ? "Change Team 1"
                                      : "Change Golfers"
                                    : isTeamLeague
                                      ? "Select Partnership"
                                      : "Add Golfer"}
                                </button>
                                <button
                                  type="button"
                                  className="rounded-lg border border-border px-2 py-1 text-xs font-semibold hover:bg-muted"
                                  onClick={() => {
                                    setAssignTab(
                                      isTeamLeague ? "partnerships" : "golfers"
                                    );
                                    setAssignTarget({
                                      matchupId: m.id,
                                      side: "b",
                                    });
                                  }}
                                >
                                  {m.participants.some((p) => p.side === "b") ||
                                  m.is_bye
                                    ? isTeamLeague
                                      ? "Change Team 2"
                                      : "Change Golfers"
                                    : isTeamLeague
                                      ? "Select Partnership"
                                      : "Add Golfer"}
                                </button>
                                <button
                                  type="button"
                                  className="rounded-lg border border-border px-2 py-1 text-xs font-semibold hover:bg-muted"
                                  onClick={() => addTeeTime(m.slot_index)}
                                  disabled={pending || dirty}
                                  title={
                                    dirty
                                      ? "Save or cancel edits before inserting a tee time"
                                      : "Insert tee time after this group"
                                  }
                                >
                                  Insert after
                                </button>
                                <button
                                  type="button"
                                  className="inline-flex items-center rounded-lg border border-border px-2 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/30"
                                  onClick={() => setRemoveTarget(m)}
                                  aria-label="Remove tee time"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </>
                            ) : (
                              m.participants.map((p) => (
                                <button
                                  key={p.id}
                                  type="button"
                                  className="rounded-lg border border-border px-2 py-1 text-xs font-semibold text-muted-foreground hover:bg-fairway-soft/40"
                                  onClick={() =>
                                    setSubTarget({
                                      participantId: p.id,
                                      label: formatGolferInitialLastName(p, {
                                        isSubstitute: p.is_substitute,
                                      }),
                                    })
                                  }
                                >
                                  {p.is_substitute ? "Change SUB" : "Add SUB"}
                                </button>
                              ))
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {editing ? (
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => addTeeTime()}
                  className="h-10 rounded-xl border border-border px-4 text-sm font-semibold hover:bg-muted disabled:opacity-50"
                >
                  Add Tee Time
                </button>
                {removedStack.length > 0 ? (
                  <button
                    type="button"
                    onClick={undoLastRemove}
                    className="h-10 rounded-xl border border-border px-4 text-sm font-semibold hover:bg-muted"
                  >
                    Undo remove
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Unassigned */}
          <div className="rounded-2xl border border-border bg-card shadow-sm">
            <button
              type="button"
              className="flex w-full items-center justify-between px-4 py-3 text-left"
              onClick={() => setUnassignedOpen((o) => !o)}
            >
              <span className="text-sm font-semibold text-foreground">
                Unassigned Golfers ({unassignedPlayers.length})
              </span>
              <ChevronDown
                className={`h-4 w-4 text-muted-foreground transition ${
                  unassignedOpen ? "rotate-180" : ""
                }`}
              />
            </button>
            {unassignedOpen ? (
              <div className="border-t border-border px-4 py-3">
                {unassignedPlayers.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    All enrolled golfers are assigned this week.
                  </p>
                ) : (
                  <ul className="flex flex-wrap gap-2">
                    {unassignedPlayers.map((p) => (
                      <li
                        key={p.golferId}
                        className="rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground"
                      >
                        {formatGolferInitialLastName({
                          first_name: p.firstName,
                          last_name: p.lastName,
                        })}
                        <span className="ml-1 text-muted-foreground">
                          {p.playerCode}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-2 text-xs text-muted-foreground">
                  Removing a golfer from a tee time returns them here. League
                  enrollment is unchanged.
                </p>
              </div>
            ) : null}
          </div>

          {/* Advanced */}
          {scheduleEditable ? (
            <div className="rounded-2xl border border-border bg-card shadow-sm">
              <button
                type="button"
                className="flex w-full items-center justify-between px-4 py-3 text-left"
                onClick={() => setAdvancedOpen((o) => !o)}
              >
                <span className="text-sm font-semibold text-foreground">
                  Advanced Week Settings
                </span>
                <ChevronDown
                  className={`h-4 w-4 text-muted-foreground transition ${
                    advancedOpen ? "rotate-180" : ""
                  }`}
                />
              </button>
              {advancedOpen ? (
                <div className="space-y-3 border-t border-border px-4 py-4">
                  <p className="text-xs text-muted-foreground">
                    Default apply scope is this week only. A course-side change
                    for this week does not rewrite the season alternate pattern.
                    Substitutions are never copied to other weeks.
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <label className="text-sm">
                      Course side
                      <select
                        className="mt-1 block h-9 rounded-lg border border-border px-2"
                        value={weekCourseSide}
                        onChange={(e) => {
                          const side = e.target.value as CourseSide;
                          setWeekCourseSide(side);
                          setWeekHoles(side === "full_course" ? 18 : 9);
                        }}
                      >
                        <option value="front_nine">Front 9</option>
                        <option value="back_nine">Back 9</option>
                        <option value="full_course">18 Holes</option>
                      </select>
                    </label>
                    <label className="text-sm">
                      Apply scope
                      <select
                        className="mt-1 block h-9 rounded-lg border border-border px-2"
                        value={applyScope}
                        onChange={(e) =>
                          setApplyScope(
                            e.target.value as WeekSettingsApplyScope
                          )
                        }
                      >
                        <option value="this">This week only</option>
                        <option value="following">
                          This week and following weeks
                        </option>
                        <option value="all">All weeks</option>
                      </select>
                    </label>
                  </div>
                  {settingsPreview ? (
                    <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded-xl bg-muted p-3 text-xs text-muted-foreground">
                      {settingsPreview}
                    </pre>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={pending || !week}
                      className="rounded-xl border border-border px-3 py-2 text-sm font-semibold disabled:opacity-50"
                      onClick={() => {
                        if (!week) return;
                        startTransition(async () => {
                          const result = await previewWeekSettingsAction({
                            leagueId: league.id,
                            eventId: week.event_id,
                            scope: applyScope,
                            patch: {
                              event_date: weekDate,
                              start_time: weekStart,
                              tee_interval_minutes: weekInterval,
                              holes: weekHoles,
                              course_side: weekCourseSide,
                              first_tee_time: weekStart || null,
                            },
                          });
                          if (!result.ok) {
                            setMessage(result.message);
                            return;
                          }
                          setSettingsPreview(
                            result.affected
                              .map(
                                (a) =>
                                  `Week ${a.weekNumber}: ${a.fromDate} → ${a.toDate}${
                                    a.hasScores ? " [has scores]" : ""
                                  } (${a.status})`
                              )
                              .join("\n")
                          );
                        });
                      }}
                    >
                      Preview affected weeks
                    </button>
                    <button
                      type="button"
                      disabled={pending || !week}
                      onClick={applyWeekSettings}
                      className="rounded-xl bg-fairway px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      Apply settings
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-2xl border border-border bg-card p-4 shadow-sm">
            <h3 className="text-center text-base font-bold text-foreground">
              {season?.clubhouse_name}
            </h3>
            <p className="text-center text-sm font-semibold text-foreground">
              {season?.season_year} {season?.league_name}
            </p>
            <p className="mb-3 text-center text-xs text-muted-foreground">
              Season Schedule — click a cell to open that week
            </p>
            {!season || season.weeks.every((w) => w.cells.length === 0) ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No full-season matchups yet. Generate a schedule first.
              </p>
            ) : (
              <table className="min-w-full border-collapse text-center text-xs">
                <thead>
                  <tr>
                    <th className="border border-border px-2 py-1">Week</th>
                    <th className="border border-border px-2 py-1">Date</th>
                    {seasonGridTeeTimes.map((t) => (
                      <th key={t} className="border border-border px-2 py-1">
                        {formatClock(t)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {season.weeks.map((w) => {
                    const scopedCells = selectedDivisionId
                      ? w.cells.filter(
                          (c) =>
                            !c.division_id ||
                            c.division_id === selectedDivisionId
                        )
                      : w.cells;
                    const byTee = new Map(
                      scopedCells.map((c) => [c.tee_time, c])
                    );
                    return (
                      <tr key={w.event_id}>
                        <td className="border border-border px-2 py-1 font-medium">
                          {w.week_number}
                        </td>
                        <td className="border border-border px-2 py-1 font-medium">
                          <button
                            type="button"
                            className="text-fairway-dark hover:underline"
                            onClick={() => {
                              if (!confirmLeaveEdit()) return;
                              setSelectedEventId(w.event_id);
                              setMode("weekly");
                              setEditing(false);
                            }}
                          >
                            {formatDisplayDate(w.event_date)}
                          </button>
                        </td>
                        {seasonGridTeeTimes.map((t) => {
                          const cell = byTee.get(t);
                          return (
                            <td
                              key={`${w.event_id}-${t}`}
                              className="border border-border px-2 py-1"
                            >
                              {cell ? (
                                <button
                                  type="button"
                                  className="font-semibold text-fairway-dark hover:underline"
                                  onClick={() => {
                                    if (!confirmLeaveEdit()) return;
                                    setSelectedEventId(w.event_id);
                                    setMode("weekly");
                                    setEditing(false);
                                  }}
                                >
                                  {cell.label}
                                </button>
                              ) : (
                                ""
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            {season?.teams?.length ? (
              <div className="mt-4 grid gap-1 sm:grid-cols-2">
                {season.teams.map((t) => (
                  <p
                    key={t.partnership_id}
                    className="text-xs text-muted-foreground"
                  >
                    <span className="font-semibold">{t.team_number}.</span>{" "}
                    {t.members
                      .map((m) => formatGolferInitialLastName(m))
                      .join(" / ")}
                  </p>
                ))}
              </div>
            ) : null}
          </div>

          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <h3 className="text-sm font-semibold text-foreground">
              League notes and rules
            </h3>
            <textarea
              className="mt-2 min-h-28 w-full rounded-xl border border-border p-3 text-sm"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional notes for the printed season schedule…"
            />
            <button
              type="button"
              disabled={pending}
              className="mt-2 rounded-xl bg-fairway px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              onClick={() => {
                startTransition(async () => {
                  const result = await saveScheduleNotesAction(
                    league.id,
                    notes
                  );
                  if (!result.ok) setMessage(result.message);
                  else setMessage("Schedule notes saved.");
                });
              }}
            >
              Save notes
            </button>
          </div>
        </div>
      )}

      {/* Assign partnership / golfer dialog */}
      {assignTarget ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div className="w-full max-w-lg rounded-2xl bg-card p-5 shadow-xl">
            <h3 className="text-lg font-bold text-foreground">
              Assign {assignTarget.side === "a" ? "Team 1" : "Team 2"}
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Eligible golfers and partnerships appear immediately. Search by
              name or FairCard Player ID is optional. Individual selection does
              not create permanent partnerships.
            </p>
            <div className="mt-3 inline-flex rounded-xl border border-border p-0.5">
              <button
                type="button"
                onClick={() => setAssignTab("partnerships")}
                className={
                  assignTab === "partnerships"
                    ? "rounded-[10px] bg-fairway px-3 py-1.5 text-xs font-semibold text-white"
                    : "rounded-[10px] px-3 py-1.5 text-xs font-semibold text-muted-foreground"
                }
              >
                Partnerships
              </button>
              <button
                type="button"
                onClick={() => setAssignTab("golfers")}
                className={
                  assignTab === "golfers"
                    ? "rounded-[10px] bg-fairway px-3 py-1.5 text-xs font-semibold text-white"
                    : "rounded-[10px] px-3 py-1.5 text-xs font-semibold text-muted-foreground"
                }
              >
                Golfers
              </button>
            </div>
            <input
              className="mt-3 h-10 w-full rounded-xl border border-border px-3 text-sm"
              placeholder="Search name or Player ID…"
              value={assignQuery}
              onChange={(e) => setAssignQuery(e.target.value)}
              autoFocus
            />
            {assignTab === "partnerships" ? (
              <ul className="mt-3 max-h-64 space-y-1 overflow-y-auto">
                {filteredTeams.map((t) => (
                  <li key={t.partnership_id}>
                    <button
                      type="button"
                      className="flex w-full items-center justify-between rounded-xl border border-border px-3 py-2 text-left text-sm hover:bg-muted"
                      onClick={() => assignPartnership(t.partnership_id)}
                    >
                      <span className="font-semibold text-foreground">
                        #{t.team_number}{" "}
                        {t.members
                          .map((m) => formatGolferInitialLastName(m))
                          .join(" / ")}
                      </span>
                    </button>
                  </li>
                ))}
                {filteredTeams.length === 0 ? (
                  <li className="px-1 py-4 text-sm text-muted-foreground">
                    No available partnerships match this search.
                  </li>
                ) : null}
              </ul>
            ) : (
              <ul className="mt-3 max-h-64 space-y-1 overflow-y-auto">
                {filteredGolfers.map((p) => (
                  <li key={p.golferId}>
                    <button
                      type="button"
                      className="flex w-full items-center justify-between rounded-xl border border-border px-3 py-2 text-left text-sm hover:bg-muted"
                      onClick={() => assignGolfer(p)}
                    >
                      <span className="font-semibold text-foreground">
                        {formatGolferInitialLastName({
                          first_name: p.firstName,
                          last_name: p.lastName,
                        })}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {p.playerCode}
                      </span>
                    </button>
                  </li>
                ))}
                {filteredGolfers.length === 0 ? (
                  <li className="px-1 py-4 text-sm text-muted-foreground">
                    No unassigned golfers available for this week.
                  </li>
                ) : null}
              </ul>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                className="rounded-xl border border-border px-4 py-2 text-sm font-semibold"
                onClick={() => assignPartnership(null)}
              >
                Clear assignment
              </button>
              <button
                type="button"
                className="rounded-xl border border-border px-4 py-2 text-sm font-semibold"
                onClick={() => {
                  setAssignTarget(null);
                  setAssignQuery("");
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Remove confirmation */}
      {removeTarget ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div className="w-full max-w-lg rounded-2xl bg-card p-5 shadow-xl">
            <h3 className="text-lg font-bold text-foreground">
              Remove {formatClock(removeTarget.tee_time)}
            </h3>
            <p className="mt-2 text-sm text-muted-foreground">
              {removeTarget.participants.length > 0
                ? "Assigned golfers will become unassigned for this week. They stay enrolled in the league."
                : "This empty tee time will be removed."}
            </p>
            <p className="mt-3 text-sm font-semibold text-foreground">
              How should remaining tee times be handled?
            </p>
            <div className="mt-3 space-y-2">
              <button
                type="button"
                disabled={pending}
                onClick={() => confirmRemove("keep")}
                className="w-full rounded-xl border border-border px-4 py-3 text-left text-sm hover:bg-muted disabled:opacity-50"
              >
                <span className="font-semibold text-foreground">
                  Keep remaining tee times
                </span>
                <span className="mt-1 block text-muted-foreground">
                  Later times stay where they are (default).
                </span>
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => confirmRemove("shift")}
                className="w-full rounded-xl border border-border px-4 py-3 text-left text-sm hover:bg-muted disabled:opacity-50"
              >
                <span className="font-semibold text-foreground">
                  Shift remaining tee times
                </span>
                <span className="mt-1 block text-muted-foreground">
                  Later groups move earlier by the week interval.
                </span>
              </button>
            </div>
            <button
              type="button"
              className="mt-4 rounded-xl border border-border px-4 py-2 text-sm font-semibold"
              onClick={() => setRemoveTarget(null)}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {/* Substitute dialog (view mode) */}
      {subTarget ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div className="w-full max-w-lg rounded-2xl bg-card p-5 shadow-xl">
            <div className="flex items-center gap-2">
              <UsersRound className="h-5 w-5 text-fairway" />
              <h3 className="text-lg font-bold text-foreground">
                Substitute for {subTarget.label}
              </h3>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              Applies to this league week only. Permanent partnership membership
              is unchanged.
            </p>
            <label className="mt-4 block text-sm">
              Registered clubhouse golfer
              <select
                className="mt-1 h-10 w-full rounded-xl border border-border px-3"
                value={subGolferId}
                onChange={(e) => {
                  setSubGolferId(e.target.value);
                  setSubGuestId("");
                }}
              >
                <option value="">Select golfer…</option>
                {clubhouseGolfers.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.last_name}, {g.first_name}
                  </option>
                ))}
              </select>
            </label>
            <label className="mt-3 block text-sm">
              Or guest golfer
              <select
                className="mt-1 h-10 w-full rounded-xl border border-border px-3"
                value={subGuestId}
                onChange={(e) => {
                  setSubGuestId(e.target.value);
                  setSubGolferId("");
                }}
              >
                <option value="">Select guest…</option>
                {guestGolfers.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.last_name}, {g.first_name}
                    {g.handicap != null ? ` (HCP ${g.handicap})` : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
              <input
                type="checkbox"
                checked={confirmHistorical}
                onChange={(e) => setConfirmHistorical(e.target.checked)}
              />
              Confirm if this week already has scores (retroactive correction)
            </label>
            {confirmHistorical ? (
              <label className="mt-3 block text-sm text-muted-foreground">
                Correction reason (required)
                <textarea
                  className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-sm"
                  rows={2}
                  value={correctionReason}
                  onChange={(e) => setCorrectionReason(e.target.value)}
                />
              </label>
            ) : null}
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                className="rounded-xl bg-fairway px-4 py-2 text-sm font-semibold text-white"
                onClick={() => {
                  startTransition(async () => {
                    const result = await assignSubstituteAction({
                      leagueId: league.id,
                      eventId: selectedEventId,
                      matchupParticipantId: subTarget.participantId,
                      replacementGolferId: subGolferId || null,
                      guestGolferId: subGuestId || null,
                      confirmHistorical,
                      correctionReason: correctionReason.trim() || undefined,
                    });
                    if (!result.ok) {
                      setMessage(result.message);
                      return;
                    }
                    setSubTarget(null);
                    setSubGolferId("");
                    setSubGuestId("");
                    setConfirmHistorical(false);
                    setCorrectionReason("");
                    refreshWeek(selectedEventId);
                  });
                }}
              >
                Assign substitute
              </button>
              <button
                type="button"
                className="rounded-xl border border-border px-4 py-2 text-sm font-semibold"
                onClick={() => {
                  startTransition(async () => {
                    const result = await removeSubstituteAction({
                      leagueId: league.id,
                      eventId: selectedEventId,
                      matchupParticipantId: subTarget.participantId,
                    });
                    if (!result.ok) {
                      setMessage(result.message);
                      return;
                    }
                    setSubTarget(null);
                    refreshWeek(selectedEventId);
                  });
                }}
              >
                Restore original
              </button>
              <button
                type="button"
                className="rounded-xl border border-border px-4 py-2 text-sm font-semibold"
                onClick={() => setSubTarget(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {weekSettingsOpen ? (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="week-settings-title"
            className="w-full max-w-lg rounded-2xl border border-border bg-card p-5 shadow-lg"
          >
            <h3
              id="week-settings-title"
              className="text-lg font-bold text-foreground"
            >
              Edit Week Settings
            </h3>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="text-sm">
                <span className="mb-1 block text-muted-foreground">Date</span>
                <input
                  type="date"
                  className="h-10 w-full rounded-xl border border-border px-3"
                  value={weekDate}
                  onChange={(e) => setWeekDate(e.target.value)}
                />
              </label>
              <label className="text-sm">
                <span className="mb-1 block text-muted-foreground">
                  Course side
                </span>
                <select
                  className="h-10 w-full rounded-xl border border-border bg-background px-3"
                  value={weekCourseSide}
                  onChange={(e) => {
                    const side = e.target.value as CourseSide;
                    setWeekCourseSide(side);
                    setWeekHoles(side === "full_course" ? 18 : 9);
                  }}
                >
                  <option value="front_nine">Front 9</option>
                  <option value="back_nine">Back 9</option>
                  <option value="full_course">18 Holes</option>
                </select>
              </label>
              <label className="text-sm">
                <span className="mb-1 block text-muted-foreground">
                  First tee time
                </span>
                <input
                  type="time"
                  className="h-10 w-full rounded-xl border border-border px-3"
                  value={weekStart}
                  onChange={(e) => setWeekStart(e.target.value)}
                />
              </label>
              <label className="text-sm">
                <span className="mb-1 block text-muted-foreground">
                  Interval (min)
                </span>
                <input
                  type="number"
                  min={1}
                  max={60}
                  className="h-10 w-full rounded-xl border border-border px-3"
                  value={weekInterval}
                  onChange={(e) =>
                    setWeekInterval(Number(e.target.value) || 7)
                  }
                />
              </label>
            </div>
            {settingsPreview ? (
              <pre className="mt-3 overflow-x-auto whitespace-pre-wrap rounded-xl border border-border bg-muted px-3 py-2 text-xs text-muted-foreground">
                {settingsPreview}
              </pre>
            ) : null}
            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={pending}
                className="h-10 rounded-xl bg-fairway px-4 text-sm font-semibold text-white disabled:opacity-50"
                onClick={() => {
                  applyWeekSettings();
                  setWeekSettingsOpen(false);
                }}
              >
                Apply week settings
              </button>
              <button
                type="button"
                className="h-10 rounded-xl border border-border px-4 text-sm font-semibold"
                onClick={() => setWeekSettingsOpen(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <TeeTimeLocksDialog
        open={teeLocksOpen}
        onClose={() => {
          setTeeLocksOpen(false);
          refreshTeeLocks();
        }}
        leagueId={league.id}
        divisionId={selectedDivisionId || null}
        teams={divisionTeams}
        currentWeekNumber={
          events.find((e) => e.id === selectedEventId)?.week_number ?? 1
        }
      />

      {teeLockConflictPrompt ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-5 shadow-lg">
            <h3 className="text-base font-bold text-foreground">
              Tee time lock conflict
            </h3>
            <p className="mt-2 text-sm text-muted-foreground">
              {teeLockConflictPrompt.conflict.message}
            </p>
            <dl className="mt-3 grid gap-1 text-sm text-foreground">
              {teeLockConflictPrompt.conflict.weekNumber ? (
                <div>
                  <span className="font-semibold">Week:</span>{" "}
                  {teeLockConflictPrompt.conflict.weekNumber}
                  {teeLockConflictPrompt.conflict.weekDate
                    ? ` (${teeLockConflictPrompt.conflict.weekDate})`
                    : ""}
                </div>
              ) : null}
              {teeLockConflictPrompt.conflict.divisionName ? (
                <div>
                  <span className="font-semibold">Division:</span>{" "}
                  {teeLockConflictPrompt.conflict.divisionName}
                </div>
              ) : null}
              {(teeLockConflictPrompt.conflict.parties ?? []).map((p) => (
                <div key={p.lockId}>
                  <span className="font-semibold">
                    {p.partnershipName}
                    {p.teamNumber != null ? ` (Team ${p.teamNumber})` : ""}:
                  </span>{" "}
                  locked to {p.positionLabel}
                </div>
              ))}
            </dl>
            <p className="mt-3 text-xs text-muted-foreground">
              A one-week override does not remove the recurring lock for other
              weeks. Opponent rotation stays unchanged.
            </p>
            <div className="mt-4 flex flex-col gap-2">
              {(teeLockConflictPrompt.conflict.parties ?? []).map((p, idx) => (
                <button
                  key={`override-${p.lockId}`}
                  type="button"
                  disabled={pending}
                  className="h-10 rounded-xl bg-fairway px-4 text-sm font-semibold text-white disabled:opacity-50"
                  onClick={() =>
                    resolveTeeLockConflict(
                      idx === 0 ? "override_a" : "override_b"
                    )
                  }
                >
                  Override {p.partnershipName} lock for this week only
                </button>
              ))}
              <button
                type="button"
                className="h-10 rounded-xl border border-border px-4 text-sm font-semibold hover:bg-muted"
                onClick={() => resolveTeeLockConflict("edit")}
              >
                Edit an existing recurring lock
              </button>
              <button
                type="button"
                className="h-10 rounded-xl border border-border px-4 text-sm font-semibold hover:bg-muted"
                onClick={() => resolveTeeLockConflict("cancel")}
              >
                Cancel generation
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {lockMovePrompt ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-lg">
            <h3 className="text-base font-bold text-foreground">
              Locked partnership
            </h3>
            <p className="mt-2 text-sm text-muted-foreground">
              {lockMovePrompt.labels.join(", ")}{" "}
              {lockMovePrompt.labels.length === 1 ? "has" : "have"} a recurring
              tee time lock. Choose how to proceed — the recurring lock is not
              removed automatically.
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                className="h-10 rounded-xl bg-fairway px-4 text-sm font-semibold text-white"
                onClick={() => {
                  applySwapMatchups(lockMovePrompt.aId, lockMovePrompt.bId);
                  setLockMovePrompt(null);
                  setMessage(
                    "Override applied for this week only. Recurring lock unchanged."
                  );
                }}
              >
                Override lock for this week only
              </button>
              <button
                type="button"
                className="h-10 rounded-xl border border-border px-4 text-sm font-semibold hover:bg-muted"
                onClick={() => {
                  setLockMovePrompt(null);
                  setTeeLocksOpen(true);
                }}
              >
                Edit the recurring lock
              </button>
              <button
                type="button"
                className="h-10 rounded-xl border border-border px-4 text-sm font-semibold hover:bg-muted"
                onClick={() => setLockMovePrompt(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {enrollmentIssue ? (
        <EnrollmentResolutionDialog
          leagueId={league.id}
          issue={enrollmentIssue}
          onCancel={() => {
            setEnrollmentIssue(null);
            setEnrollmentContinue(null);
          }}
          onEnrolled={async () => {
            const retry = enrollmentContinue;
            setEnrollmentIssue(null);
            setEnrollmentContinue(null);
            const issues = await listLeagueEnrollmentIssuesAction(league.id);
            if (issues.ok) setExistingEnrollmentIssue(issues.issue);
            if (retry) {
              setMessage("Golfers enrolled. Continuing the original action.");
              retry();
            } else if (selectedEventId) {
              refreshWeek(
                selectedEventId,
                "Golfers enrolled. Existing matchups were kept."
              );
            } else {
              setMessage("Golfers enrolled. Existing matchups were kept.");
            }
          }}
        />
      ) : null}
    </section>
  );
}
