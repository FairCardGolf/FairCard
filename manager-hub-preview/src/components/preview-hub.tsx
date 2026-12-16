"use client";

import { useMemo, useState, useTransition } from "react";
import type { PreviewBundle } from "@/lib/seed-queries";

type TabId =
  | "overview"
  | "partners"
  | "schedule"
  | "guests"
  | "lifecycle"
  | "tournaments"
  | "handicaps"
  | "exports"
  | "isolation";

const TABS: { id: TabId; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "partners", label: "Partners" },
  { id: "schedule", label: "Schedule" },
  { id: "guests", label: "Guests" },
  { id: "lifecycle", label: "Start / Finalize" },
  { id: "tournaments", label: "Tournaments" },
  { id: "handicaps", label: "Handicaps" },
  { id: "exports", label: "Exports" },
  { id: "isolation", label: "Isolation" },
];

export function PreviewHub({ data }: { data: PreviewBundle }) {
  const [tab, setTab] = useState<TabId>("overview");
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [partnerA, setPartnerA] = useState("");
  const [partnerB, setPartnerB] = useState("");
  const [partnerMsg, setPartnerMsg] = useState("");
  const [matchups, setMatchups] = useState(
    data.matchups.filter((m) => m.week_id === "lw_07")
  );
  const [dragId, setDragId] = useState<string | null>(null);
  const [dupMsg, setDupMsg] = useState("");
  const [manualValue, setManualValue] = useState("10.5");
  const [manualReason, setManualReason] = useState("");
  const [manualMsg, setManualMsg] = useState("");
  const [history, setHistory] = useState(data.history);
  const [pending, startTransition] = useTransition();
  const [auditMsg, setAuditMsg] = useState("");

  const activeWeek = data.weeks.find((w) => w.week_number === 7);
  const twoDay = data.tournaments.find((t) => t.id === "t_two_day");
  const multiTee = data.tournaments.find((t) => t.id === "t_multi_tee");
  const twinLocks = useMemo(
    () => [
      { kind: "League week 7 (active)", frozen: 11.8, playing: 12 },
      { kind: "Two-Day R1 Blue", frozen: 11.8, playing: 15 },
      { kind: "Two-Day R2 White", frozen: 11.8, playing: 12 },
    ],
    []
  );

  function logAudit(action: string, detail: string) {
    startTransition(async () => {
      const res = await fetch("/api/preview-audit", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "sec-fetch-site": "same-origin",
        },
        body: JSON.stringify({ action, detail }),
      });
      const json = await res.json().catch(() => ({}));
      setAuditMsg(
        res.ok
          ? `Logged preview-only audit #${json.id ?? "?"}`
          : `Audit failed: ${json.error ?? res.status}`
      );
    });
  }

  function createPartner() {
    if (!partnerA || !partnerB) {
      setPartnerMsg("Select two golfers.");
      return;
    }
    if (partnerA === partnerB) {
      setPartnerMsg("Duplicate golfer blocked.");
      return;
    }
    setPartnerMsg(`Created sample partnership: ${partnerA} + ${partnerB}`);
    logAudit("create_partner_reset", `${partnerA} + ${partnerB}`);
    setPartnerA("");
    setPartnerB("");
  }

  function onDrop(targetId: string) {
    if (!dragId || dragId === targetId) return;
    setMatchups((prev) => {
      const next = [...prev];
      const from = next.findIndex((m) => m.id === dragId);
      const to = next.findIndex((m) => m.id === targetId);
      if (from < 0 || to < 0) return prev;
      const tmp = next[from]!.tee_time;
      next[from] = { ...next[from]!, tee_time: next[to]!.tee_time };
      next[to] = { ...next[to]!, tee_time: tmp };
      return next;
    });
    setDragId(null);
    logAudit("dnd_swap", `${dragId} ↔ ${targetId}`);
  }

  function applyManual() {
    if (manualReason.trim().length < 3) {
      setManualMsg("A reason is required for manual adjustments.");
      return;
    }
    const value = Number(manualValue);
    setHistory((h) => [
      {
        golfer_id: "g06",
        changed_on: new Date().toISOString().slice(0, 10),
        source: "manual_adjustment",
        previous_handicap: 11.2,
        new_handicap: value,
        reason: manualReason.trim(),
      },
      ...h,
    ]);
    setManualMsg(
      `Current HCP set to ${value} in preview only. Active locks unchanged. Auto-calc remains enabled.`
    );
    logAudit("manual_adjustment", `g06 → ${value}: ${manualReason.trim()}`);
    setManualReason("");
  }

  function downloadSample(kind: string) {
    const blob = new Blob(
      [
        `FairCard isolated preview — ${kind}\n`,
        "NOT production data.\n",
        JSON.stringify(
          { kind, generatedAt: new Date().toISOString(), counts: data.counts },
          null,
          2
        ),
      ],
      { type: "text/plain" }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${kind}-preview-sample.txt`;
    a.click();
    URL.revokeObjectURL(url);
    setChecked((c) => ({ ...c, [kind]: true }));
    logAudit("export_sample", kind);
  }

  const checklist = [
    ["partners-reset", "Create Partners reset behavior"],
    ["weekly-edit", "Weekly schedule editing"],
    ["season-gen", "Automatic season generation"],
    ["dnd", "Drag-and-drop scheduling"],
    ["dup-golfer", "Duplicate golfer prevention"],
    ["subs", "Substitute assignments"],
    ["guests", "Guest Golfers"],
    ["start-week", "Start Week"],
    ["finalize-week", "Finalize Week"],
    ["multi-day", "Multi-day tournament setup"],
    ["hcp-dash", "Handicaps dashboard"],
    ["hcp-hist", "Individual handicap history"],
    ["manual-adj", "Manual adjustments"],
    ["locks", "Active handicap locks"],
    ["issues", "Processing issues"],
    ["pdf-week", "Weekly schedule PDF"],
    ["pdf-season", "Full-season schedule PDF"],
    ["hcp-export", "Handicap PDF and CSV exports"],
  ] as const;

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <header className="mb-6 rounded-3xl border border-emerald-900/10 bg-white/85 p-6 shadow-sm backdrop-blur">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-800">
          FairCard · Isolated private preview
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-emerald-950">
          Manager Hub Preview
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600">
          Fictional Twin Oaks + Cedar Ridge dataset for personal testing.{" "}
          <strong>Not connected to production Supabase.</strong> Mutations write
          only to this app&apos;s isolated Postgres / local PGlite.
        </p>
        <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl bg-emerald-50 px-3 py-2">
            <dt className="text-xs text-emerald-800">Twin Oaks golfers</dt>
            <dd className="text-lg font-bold">{data.counts.twinGolfers}</dd>
          </div>
          <div className="rounded-2xl bg-emerald-50 px-3 py-2">
            <dt className="text-xs text-emerald-800">Pending HCP approvals</dt>
            <dd className="text-lg font-bold">{data.counts.pendingApprovals}</dd>
          </div>
          <div className="rounded-2xl bg-emerald-50 px-3 py-2">
            <dt className="text-xs text-emerald-800">Partnerships</dt>
            <dd className="text-lg font-bold">{data.counts.partnerships}</dd>
          </div>
          <div className="rounded-2xl bg-emerald-50 px-3 py-2">
            <dt className="text-xs text-emerald-800">League weeks</dt>
            <dd className="text-lg font-bold">
              {data.counts.leagueWeeks} ({data.counts.activeFrozenWeeks} frozen
              active)
            </dd>
          </div>
        </dl>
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
                : "bg-white/80 text-slate-700 ring-1 ring-slate-200"
            }`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {tab === "overview" && (
        <section className="space-y-4 rounded-3xl border border-slate-200 bg-white/90 p-5 shadow-sm">
          <h2 className="text-lg font-bold">Personal review checklist</h2>
          <ul className="space-y-2">
            {checklist.map(([id, label]) => (
              <li key={id} className="flex items-start gap-3 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={Boolean(checked[id])}
                  onChange={(e) =>
                    setChecked((c) => ({ ...c, [id]: e.target.checked }))
                  }
                />
                <span className="font-medium text-slate-900">{label}</span>
              </li>
            ))}
          </ul>
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm">
            <p className="font-semibold">Clubhouses (isolated)</p>
            <ul className="mt-2 space-y-1">
              {data.clubhouses.map((c) => (
                <li key={c.id}>
                  {c.name} · join code {c.join_code}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {tab === "partners" && (
        <section className="space-y-4 rounded-3xl border border-slate-200 bg-white/90 p-5 shadow-sm">
          <h2 className="text-lg font-bold">
            Create Partners ({data.counts.partnerships} seeded)
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium">
              Golfer A
              <select
                className="mt-1 h-10 w-full rounded-xl border px-3"
                value={partnerA}
                onChange={(e) => setPartnerA(e.target.value)}
              >
                <option value="">Select…</option>
                {data.golfers.slice(0, 20).map((g) => (
                  <option key={g.id} value={`${g.first_name} ${g.last_name}`}>
                    {g.last_name}, {g.first_name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-medium">
              Golfer B
              <select
                className="mt-1 h-10 w-full rounded-xl border px-3"
                value={partnerB}
                onChange={(e) => setPartnerB(e.target.value)}
              >
                <option value="">Select…</option>
                {data.golfers.slice(0, 20).map((g) => (
                  <option key={g.id} value={`${g.first_name} ${g.last_name}`}>
                    {g.last_name}, {g.first_name}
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
            Create partnership (resets form)
          </button>
          {partnerMsg ? <p className="text-sm">{partnerMsg}</p> : null}
          <ul className="max-h-56 overflow-auto text-sm">
            {data.partnerships.slice(0, 10).map((p) => (
              <li key={p.id} className="border-b border-slate-100 py-1">
                {p.name}: {p.golfer_a_id} + {p.golfer_b_id}
              </li>
            ))}
            <li className="py-1 text-slate-500">… {data.partnerships.length} total</li>
          </ul>
        </section>
      )}

      {tab === "schedule" && (
        <section className="space-y-4 rounded-3xl border border-slate-200 bg-white/90 p-5 shadow-sm">
          <h2 className="text-lg font-bold">Weekly schedule · Week 7 (active)</h2>
          <p className="text-sm text-slate-600">
            Full 16-week season seeded ({data.counts.finalizedWeeks} finalized,{" "}
            {data.counts.upcomingWeeks} upcoming). Drag rows to swap tee times.
          </p>
          <ul className="space-y-2">
            {matchups.map((m) => (
              <li
                key={m.id}
                draggable
                onDragStart={() => setDragId(m.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => onDrop(m.id)}
                className="cursor-grab rounded-2xl border border-slate-200 bg-[var(--mist)]/50 px-4 py-3 text-sm"
              >
                <span className="font-semibold">{m.tee_time}</span> — {m.side_a}{" "}
                vs {m.side_b}
                {m.has_registered_sub ? (
                  <span className="ml-2 text-xs text-emerald-800">reg sub</span>
                ) : null}
                {m.has_guest_sub ? (
                  <span className="ml-2 text-xs text-amber-800">guest sub</span>
                ) : null}
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="rounded-xl border px-4 py-2 text-sm font-semibold"
            onClick={() =>
              setDupMsg(
                "Blocked: Alex Rivera is already scheduled at 17:30 this week."
              )
            }
          >
            Try duplicate golfer
          </button>
          {dupMsg ? <p className="text-sm text-amber-800">{dupMsg}</p> : null}
        </section>
      )}

      {tab === "guests" && (
        <section className="rounded-3xl border border-slate-200 bg-white/90 p-5 shadow-sm">
          <h2 className="text-lg font-bold">Guest Golfers</h2>
          <ul className="mt-3 divide-y text-sm">
            {data.guests.map((g) => (
              <li key={g.id} className="flex justify-between py-2">
                <span>
                  {g.last_name}, {g.first_name}{" "}
                  <span className="text-xs text-slate-500">{g.clubhouse_id}</span>
                </span>
                <span>HCP {g.handicap}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {tab === "lifecycle" && (
        <section className="space-y-3 rounded-3xl border border-slate-200 bg-white/90 p-5 shadow-sm">
          <h2 className="text-lg font-bold">Start Week / Finalize Week</h2>
          {activeWeek ? (
            <p className="text-sm">
              Week {activeWeek.week_number} · {activeWeek.event_date} · phase{" "}
              <strong>{activeWeek.phase}</strong> · frozen handicaps{" "}
              <strong>{String(activeWeek.frozen_handicaps)}</strong>
            </p>
          ) : null}
          <p className="text-sm text-slate-600">{activeWeek?.notes}</p>
          <button
            type="button"
            className="rounded-xl bg-[var(--fairway)] px-4 py-2 text-sm font-semibold text-white"
            onClick={() => logAudit("start_week_demo", "week 7 already frozen in seed")}
          >
            Acknowledge Start Week freeze
          </button>
          <button
            type="button"
            className="ml-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
            onClick={() =>
              logAudit("finalize_week_demo", "preview-only finalize acknowledgment")
            }
          >
            Acknowledge Finalize Week
          </button>
        </section>
      )}

      {tab === "tournaments" && (
        <section className="space-y-4 rounded-3xl border border-slate-200 bg-white/90 p-5 shadow-sm">
          <h2 className="text-lg font-bold">Tournaments</h2>
          {[twoDay, multiTee].filter(Boolean).map((t) => (
            <div key={t!.id} className="rounded-2xl border border-slate-200 p-4">
              <p className="font-semibold">
                {t!.name} · {t!.status}
              </p>
              <p className="text-sm text-slate-600">{t!.notes}</p>
              <ul className="mt-2 grid gap-2 md:grid-cols-2 text-sm">
                {data.rounds
                  .filter((r) => r.tournament_id === t!.id)
                  .map((r) => (
                    <li key={r.id} className="rounded-xl bg-slate-50 px-3 py-2">
                      R{r.round_number} {r.round_date} {r.start_time} · {r.tee_name}{" "}
                      · {r.holes}h · {r.course_rating}/{r.slope_rating}/par{" "}
                      {r.tee_par} · ex PH {r.example_playing_hcp}
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      {tab === "handicaps" && (
        <section className="space-y-4 rounded-3xl border border-slate-200 bg-white/90 p-5 shadow-sm">
          <h2 className="text-lg font-bold">Handicaps</h2>
          <p className="text-sm text-slate-600">
            {data.counts.pendingApprovals} pending approvals · sample history and
            processing issues below.
          </p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {data.golfers.slice(0, 8).map((g) => (
              <div key={g.id} className="rounded-2xl border p-3 text-sm">
                <p className="font-semibold">
                  {g.last_name}, {g.first_name}
                </p>
                <p>
                  HCP {g.faircard_handicap ?? "—"} · {g.handicap_status}
                </p>
                <p className="text-xs text-slate-500">{g.rounds_played} rounds</p>
              </div>
            ))}
          </div>
          <div className="rounded-2xl border p-4">
            <h3 className="font-semibold">Manual adjustment (preview only)</h3>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <input
                className="h-10 rounded-xl border px-3 text-sm"
                type="number"
                step="0.1"
                value={manualValue}
                onChange={(e) => setManualValue(e.target.value)}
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
            {manualMsg ? <p className="mt-2 text-sm">{manualMsg}</p> : null}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <h3 className="font-semibold">History</h3>
              <ul className="mt-2 max-h-64 overflow-auto space-y-2 text-sm">
                {history.slice(0, 15).map((h, i) => (
                  <li key={i} className="rounded-xl bg-slate-50 px-3 py-2">
                    {h.changed_on} · {h.golfer_id} · {h.source} → {h.new_handicap}{" "}
                    <span className="text-slate-500">({h.reason})</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="font-semibold">Active locks (never rewritten)</h3>
              <ul className="mt-2 space-y-2 text-sm">
                {twinLocks.map((l) => (
                  <li key={l.kind} className="rounded-xl bg-slate-50 px-3 py-2">
                    {l.kind}: frozen {l.frozen}, playing {l.playing}
                  </li>
                ))}
              </ul>
              <h3 className="mt-4 font-semibold">Processing issues</h3>
              <ul className="mt-2 space-y-2 text-sm">
                {data.issues.map((issue) => (
                  <li key={issue.id} className="rounded-xl bg-amber-50 px-3 py-2">
                    <p className="font-medium">{issue.summary}</p>
                    <p className="text-slate-600">{issue.detail}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}

      {tab === "exports" && (
        <section className="space-y-3 rounded-3xl border border-slate-200 bg-white/90 p-5 shadow-sm">
          <h2 className="text-lg font-bold">Export samples</h2>
          <p className="text-sm text-slate-600">
            Downloads are isolated fixtures (not live Hub production exports).
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded-xl bg-[var(--fairway)] px-4 py-2 text-sm font-semibold text-white"
              onClick={() => downloadSample("weekly-schedule")}
            >
              Weekly schedule sample
            </button>
            <button
              type="button"
              className="rounded-xl bg-[var(--fairway)] px-4 py-2 text-sm font-semibold text-white"
              onClick={() => downloadSample("full-season-schedule")}
            >
              Full-season sample
            </button>
            <button
              type="button"
              className="rounded-xl bg-[var(--fairway)] px-4 py-2 text-sm font-semibold text-white"
              onClick={() => downloadSample("handicap-export")}
            >
              Handicap export sample
            </button>
          </div>
        </section>
      )}

      {tab === "isolation" && (
        <section className="space-y-3 rounded-3xl border border-emerald-200 bg-emerald-50/60 p-5 shadow-sm text-sm">
          <h2 className="text-lg font-bold text-emerald-950">Isolation status</h2>
          <ul className="space-y-1">
            <li>Production Supabase URL present: {String(data.isolation.supabaseUrlPresent)}</li>
            <li>Production service role present: {String(data.isolation.supabaseKeyPresent)}</li>
            <li>Uses app Postgres / PGlite only: {String(data.isolation.usesAppPostgres)}</li>
            <li>Production blocked: {String(data.isolation.productionBlocked)}</li>
          </ul>
          <p>{data.isolation.message}</p>
          <p className="text-slate-600">
            Cedar Ridge golfers ({data.counts.cedarGolfers}) exist only in the second
            fictional clubhouse to demonstrate cross-clubhouse isolation.
          </p>
          {auditMsg ? <p className="font-medium">{auditMsg}</p> : null}
          {pending ? <p className="text-slate-500">Writing preview audit…</p> : null}
        </section>
      )}

      <footer className="mt-8 text-center text-xs text-slate-500">
        Private preview · fictional data · no production migrations, backfills,
        merges, or deploys
      </footer>
    </main>
  );
}
