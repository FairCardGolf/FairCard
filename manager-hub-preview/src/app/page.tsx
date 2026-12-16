"use client";

import { useMemo, useState } from "react";
import {
  CHECKLIST,
  SAMPLE_GOLFERS,
  SAMPLE_GUESTS,
  SAMPLE_HISTORY,
  SAMPLE_LOCKS,
  SAMPLE_MATCHUPS,
  SAMPLE_TOURNAMENT,
} from "@/lib/demo-data";

type TabId =
  | "overview"
  | "partners"
  | "schedule"
  | "guests"
  | "lifecycle"
  | "tournaments"
  | "handicaps"
  | "exports";

const TABS: { id: TabId; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "partners", label: "Partners" },
  { id: "schedule", label: "Schedule" },
  { id: "guests", label: "Guests" },
  { id: "lifecycle", label: "Start / Finalize" },
  { id: "tournaments", label: "Tournaments" },
  { id: "handicaps", label: "Handicaps" },
  { id: "exports", label: "Exports" },
];

export default function PreviewPage() {
  const [tab, setTab] = useState<TabId>("overview");
  const [partnerA, setPartnerA] = useState("");
  const [partnerB, setPartnerB] = useState("");
  const [partnerMsg, setPartnerMsg] = useState("");
  const [matchups, setMatchups] = useState(SAMPLE_MATCHUPS);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dupMsg, setDupMsg] = useState("");
  const [weekPhase, setWeekPhase] = useState<
    "upcoming" | "in_progress" | "finalized"
  >("upcoming");
  const [manualValue, setManualValue] = useState("10.5");
  const [manualReason, setManualReason] = useState("");
  const [manualMsg, setManualMsg] = useState("");
  const [history, setHistory] = useState(SAMPLE_HISTORY);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [subTarget, setSubTarget] = useState("g1");
  const [subWith, setSubWith] = useState("guest1");
  const [subLog, setSubLog] = useState<string[]>([]);

  const locksUnchanged = useMemo(
    () => SAMPLE_LOCKS.every((l) => l.frozen === 11.8),
    []
  );

  function resetPartners() {
    setPartnerA("");
    setPartnerB("");
    setPartnerMsg("Form reset after create — ready for the next partnership.");
  }

  function createPartner() {
    if (!partnerA || !partnerB) {
      setPartnerMsg("Select two golfers.");
      return;
    }
    if (partnerA === partnerB) {
      setPartnerMsg("Duplicate golfer blocked: partners must be different.");
      return;
    }
    setPartnerMsg(`Created partnership: ${partnerA} + ${partnerB}`);
    resetPartners();
  }

  function onDrop(targetId: string) {
    if (!dragId || dragId === targetId) return;
    setMatchups((prev) => {
      const next = [...prev];
      const from = next.findIndex((m) => m.id === dragId);
      const to = next.findIndex((m) => m.id === targetId);
      if (from < 0 || to < 0) return prev;
      const tmp = next[from]!.tee;
      next[from] = { ...next[from]!, tee: next[to]!.tee };
      next[to] = { ...next[to]!, tee: tmp };
      return next;
    });
    setDragId(null);
  }

  function tryDuplicateSchedule() {
    setDupMsg(
      "Blocked: Alex Rivera is already scheduled at 08:00 this week."
    );
  }

  function applyManual() {
    if (manualReason.trim().length < 3) {
      setManualMsg("A reason is required for manual adjustments.");
      return;
    }
    const value = Number(manualValue);
    setHistory((h) => [
      ...h,
      {
        at: new Date().toISOString().slice(0, 10),
        source: "manual_adjustment",
        value,
        reason: manualReason.trim(),
      },
    ]);
    setManualMsg(
      `Current HCP set to ${value}. Active locks unchanged (${locksUnchanged ? "verified" : "check"}). Auto-calc remains enabled for future rounds.`
    );
    setManualReason("");
  }

  function assignSub() {
    setSubLog((log) => [
      `Substituted ${subTarget} → ${subWith}. Partnership ownership preserved. Reason required for scored weeks.`,
      ...log,
    ]);
  }

  function downloadSample(kind: string) {
    const blob = new Blob(
      [
        `FairCard isolated preview sample — ${kind}\n`,
        "Not production data.\n",
        JSON.stringify({ generatedAt: new Date().toISOString(), kind }, null, 2),
      ],
      { type: "text/plain" }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${kind}-sample.txt`;
    a.click();
    URL.revokeObjectURL(url);
    setChecked((c) => ({ ...c, [kind]: true }));
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <header className="mb-6 rounded-3xl border border-emerald-900/10 bg-white/80 p-6 shadow-sm backdrop-blur">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-800">
          FairCard · Isolated preview
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-emerald-950">
          Manager Hub Preview
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600">
          Sample-data walkthrough for scheduling, substitutes, guests,
          multi-day tournaments, and handicaps.{" "}
          <strong>Not connected to production.</strong> Mutations stay in this
          browser (and the preview app database when present). Confirm removing
          production Supabase secrets from the main Hub publish if prompted.
        </p>
      </header>

      <nav className="mb-6 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
              tab === t.id
                ? "bg-[var(--fairway)] text-white"
                : "bg-white/80 text-slate-700 ring-1 ring-slate-200 hover:bg-white"
            }`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {tab === "overview" && (
        <section className="rounded-3xl border border-slate-200 bg-white/90 p-5 shadow-sm">
          <h2 className="text-lg font-bold">Review checklist</h2>
          <p className="mt-1 text-sm text-slate-600">
            Mark items as you personally verify them in the tabs above.
          </p>
          <ul className="mt-4 space-y-2">
            {CHECKLIST.map((item) => (
              <li key={item.id} className="flex items-start gap-3 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={Boolean(checked[item.id])}
                  onChange={(e) =>
                    setChecked((c) => ({ ...c, [item.id]: e.target.checked }))
                  }
                />
                <span>
                  <span className="font-semibold text-slate-900">
                    {item.label}
                  </span>
                  <span className="ml-2 text-xs text-slate-500">
                    {item.section}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {tab === "partners" && (
        <section className="space-y-4 rounded-3xl border border-slate-200 bg-white/90 p-5 shadow-sm">
          <h2 className="text-lg font-bold">Create Partners (reset demo)</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium">
              Golfer A
              <select
                className="mt-1 h-10 w-full rounded-xl border border-slate-200 px-3"
                value={partnerA}
                onChange={(e) => setPartnerA(e.target.value)}
              >
                <option value="">Select…</option>
                {SAMPLE_GOLFERS.map((g) => (
                  <option key={g.id} value={g.name}>
                    {g.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-medium">
              Golfer B
              <select
                className="mt-1 h-10 w-full rounded-xl border border-slate-200 px-3"
                value={partnerB}
                onChange={(e) => setPartnerB(e.target.value)}
              >
                <option value="">Select…</option>
                {SAMPLE_GOLFERS.map((g) => (
                  <option key={g.id} value={g.name}>
                    {g.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button
            type="button"
            onClick={createPartner}
            className="rounded-xl bg-[var(--fairway)] px-4 py-2 text-sm font-semibold text-white"
          >
            Create partnership
          </button>
          {partnerMsg ? (
            <p className="text-sm text-slate-700">{partnerMsg}</p>
          ) : null}
        </section>
      )}

      {tab === "schedule" && (
        <section className="space-y-4 rounded-3xl border border-slate-200 bg-white/90 p-5 shadow-sm">
          <h2 className="text-lg font-bold">Weekly schedule + DnD</h2>
          <p className="text-sm text-slate-600">
            Drag a row onto another to swap tee times. Generate season uses the
            same round-robin rules as Hub (sample only here).
          </p>
          <ul className="space-y-2">
            {matchups.map((m) => (
              <li
                key={m.id}
                draggable
                onDragStart={() => setDragId(m.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => onDrop(m.id)}
                className="cursor-grab rounded-2xl border border-slate-200 bg-[var(--mist)]/40 px-4 py-3 text-sm active:cursor-grabbing"
              >
                <span className="font-semibold">{m.tee}</span> — {m.a} vs {m.b}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded-xl bg-[var(--fairway)] px-4 py-2 text-sm font-semibold text-white"
              onClick={() =>
                setMatchups((m) =>
                  [...m].sort((a, b) => a.tee.localeCompare(b.tee))
                )
              }
            >
              Auto-generate season (sample)
            </button>
            <button
              type="button"
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold"
              onClick={tryDuplicateSchedule}
            >
              Try duplicate golfer
            </button>
          </div>
          {dupMsg ? <p className="text-sm text-amber-800">{dupMsg}</p> : null}

          <div className="rounded-2xl border border-slate-200 p-4">
            <h3 className="font-semibold">Substitute assignment</h3>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <select
                className="h-10 rounded-xl border px-3 text-sm"
                value={subTarget}
                onChange={(e) => setSubTarget(e.target.value)}
              >
                {SAMPLE_GOLFERS.map((g) => (
                  <option key={g.id} value={g.id}>
                    Replace {g.name}
                  </option>
                ))}
              </select>
              <select
                className="h-10 rounded-xl border px-3 text-sm"
                value={subWith}
                onChange={(e) => setSubWith(e.target.value)}
              >
                {SAMPLE_GOLFERS.map((g) => (
                  <option key={g.id} value={g.id}>
                    With {g.name}
                  </option>
                ))}
                {SAMPLE_GUESTS.map((g) => (
                  <option key={g.id} value={g.id}>
                    Guest {g.name}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={assignSub}
              className="mt-3 rounded-xl bg-[var(--fairway)] px-4 py-2 text-sm font-semibold text-white"
            >
              Assign substitute
            </button>
            <ul className="mt-2 space-y-1 text-xs text-slate-600">
              {subLog.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {tab === "guests" && (
        <section className="rounded-3xl border border-slate-200 bg-white/90 p-5 shadow-sm">
          <h2 className="text-lg font-bold">Guest Golfers</h2>
          <p className="mt-1 text-sm text-slate-600">
            Clubhouse-scoped sample guests. Guests never enter FairCard
            Handicap / golf_rounds.
          </p>
          <ul className="mt-4 divide-y divide-slate-100">
            {SAMPLE_GUESTS.map((g) => (
              <li key={g.id} className="flex justify-between py-3 text-sm">
                <span className="font-medium">{g.name}</span>
                <span className="text-slate-500">HCP {g.hcp}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {tab === "lifecycle" && (
        <section className="space-y-4 rounded-3xl border border-slate-200 bg-white/90 p-5 shadow-sm">
          <h2 className="text-lg font-bold">Start Week / Finalize Week</h2>
          <p className="text-sm text-slate-600">
            Phase: <strong>{weekPhase}</strong>
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={weekPhase !== "upcoming"}
              onClick={() => setWeekPhase("in_progress")}
              className="rounded-xl bg-[var(--fairway)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
            >
              Start Week (freeze HCP)
            </button>
            <button
              type="button"
              disabled={weekPhase !== "in_progress"}
              onClick={() => setWeekPhase("finalized")}
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
            >
              Finalize Week
            </button>
            <button
              type="button"
              onClick={() => setWeekPhase("upcoming")}
              className="rounded-xl border px-4 py-2 text-sm font-semibold"
            >
              Reset demo phase
            </button>
          </div>
          <p className="text-sm text-slate-600">
            Start freezes competition snapshots. Finalize writes eligible
            golf_rounds once (idempotent). Retry does not duplicate.
          </p>
        </section>
      )}

      {tab === "tournaments" && (
        <section className="space-y-4 rounded-3xl border border-slate-200 bg-white/90 p-5 shadow-sm">
          <h2 className="text-lg font-bold">{SAMPLE_TOURNAMENT.name}</h2>
          <p className="text-sm text-slate-600">
            Frozen FairCard index for the event:{" "}
            <strong>{SAMPLE_TOURNAMENT.frozenIndex}</strong>. Playing handicaps
            differ by tee; golf_rounds wait until full finalize.
          </p>
          <div className="grid gap-3 md:grid-cols-2">
            {SAMPLE_TOURNAMENT.rounds.map((r) => (
              <div
                key={r.round}
                className="rounded-2xl border border-slate-200 bg-[var(--sand)]/50 p-4 text-sm"
              >
                <p className="font-semibold">
                  Round {r.round} — {r.date} {r.time}
                </p>
                <p>
                  {r.tee} tees · {r.holes} holes · {r.rating}/{r.slope}/par{" "}
                  {r.par}
                </p>
                <p className="mt-2">
                  Example playing HCP from frozen index:{" "}
                  <strong>{r.playingHcpExample}</strong>
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {tab === "handicaps" && (
        <section className="space-y-4 rounded-3xl border border-slate-200 bg-white/90 p-5 shadow-sm">
          <h2 className="text-lg font-bold">Handicaps dashboard (sample)</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {SAMPLE_GOLFERS.map((g) => (
              <div
                key={g.id}
                className="rounded-2xl border border-slate-200 p-3 text-sm"
              >
                <p className="font-semibold">{g.name}</p>
                <p className="text-slate-600">FairCard HCP {g.hcp}</p>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-200 p-4">
            <h3 className="font-semibold">Manual adjustment</h3>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <input
                className="h-10 rounded-xl border px-3 text-sm"
                value={manualValue}
                onChange={(e) => setManualValue(e.target.value)}
                type="number"
                step="0.1"
              />
              <input
                className="h-10 rounded-xl border px-3 text-sm"
                placeholder="Reason (required)"
                value={manualReason}
                onChange={(e) => setManualReason(e.target.value)}
              />
            </div>
            <button
              type="button"
              onClick={applyManual}
              className="mt-3 rounded-xl bg-[var(--fairway)] px-4 py-2 text-sm font-semibold text-white"
            >
              Apply audited adjustment
            </button>
            {manualMsg ? (
              <p className="mt-2 text-sm text-slate-700">{manualMsg}</p>
            ) : null}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <h3 className="font-semibold">Individual history</h3>
              <ul className="mt-2 space-y-2 text-sm">
                {history.map((h, i) => (
                  <li key={i} className="rounded-xl bg-slate-50 px-3 py-2">
                    {h.at} · {h.source} → {h.value}{" "}
                    <span className="text-slate-500">({h.reason})</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="font-semibold">Active locks (never rewritten)</h3>
              <ul className="mt-2 space-y-2 text-sm">
                {SAMPLE_LOCKS.map((l) => (
                  <li key={l.kind} className="rounded-xl bg-slate-50 px-3 py-2">
                    {l.kind}: frozen {l.frozen}, playing {l.playing}
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-sm text-amber-900">
                Processing issue sample: 2 scorecards awaiting course
                rating/slope before differential.
              </p>
            </div>
          </div>
        </section>
      )}

      {tab === "exports" && (
        <section className="space-y-3 rounded-3xl border border-slate-200 bg-white/90 p-5 shadow-sm">
          <h2 className="text-lg font-bold">PDF / CSV samples</h2>
          <p className="text-sm text-slate-600">
            Downloads are isolated fixtures (not live Hub exports). Real Hub
            routes require manager session + handicaps.approve.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded-xl bg-[var(--fairway)] px-4 py-2 text-sm font-semibold text-white"
              onClick={() => downloadSample("weekly-schedule")}
            >
              Weekly schedule PDF sample
            </button>
            <button
              type="button"
              className="rounded-xl bg-[var(--fairway)] px-4 py-2 text-sm font-semibold text-white"
              onClick={() => downloadSample("full-season-schedule")}
            >
              Full-season schedule PDF sample
            </button>
            <button
              type="button"
              className="rounded-xl bg-[var(--fairway)] px-4 py-2 text-sm font-semibold text-white"
              onClick={() => downloadSample("handicap-export")}
            >
              Handicap PDF/CSV sample
            </button>
          </div>
        </section>
      )}

      <footer className="mt-8 text-center text-xs text-slate-500">
        Isolated preview · sample data only · no production migrations,
        backfills, merges, or deploys from this surface
      </footer>
    </main>
  );
}
