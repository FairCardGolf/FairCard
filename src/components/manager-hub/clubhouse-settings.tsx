"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Printer } from "lucide-react";
import { JoinCodeBadge } from "@/components/manager-hub/leagues/join-code-badge";
import {
  changePasswordAction,
  confirmEmailChangeAction,
  inviteStaffAction,
  issueClubhouseJoinCodeAction,
  requestEmailChangeAction,
  revokeStaffAction,
  saveCompetitionDefaultsAction,
  saveCourseConfigurationAction,
  saveNotificationPreferencesAction,
  updateClubhouseProfileAction,
  updateManagerProfileAction,
  updateStaffRoleAction,
} from "@/app/dashboard/settings/actions";
import {
  clubhouseJoinDeepLink,
  clubhouseJoinQrUrl,
} from "@/lib/join-codes";
import { computeCourseTotals, defaultHoles } from "@/lib/settings/course-math";
import type {
  ClubhouseProfile,
  CompetitionDefaults,
  CourseHoleRow,
  CourseLayoutBundle,
  CourseTeeInput,
  ManagerAccount,
  NotificationPreferences,
  StaffInvitation,
  StaffMember,
  StaffRole,
} from "@/lib/settings/types";
import {
  STAFF_ROLE_LABELS,
  US_TIMEZONES,
} from "@/lib/settings/types";
import type { ClubhouseActivityItem } from "@/lib/clubhouse/types";
import type { ManagerLegalStatusView } from "@/lib/legal/types";
import { AppearanceSettingsPanel } from "@/components/manager-hub/theme/appearance-toggle";

const TABS = [
  { id: "clubhouse", label: "Clubhouse" },
  { id: "join-code", label: "Join Code" },
  { id: "course", label: "Course" },
  { id: "defaults", label: "Defaults" },
  { id: "staff", label: "Staff" },
  { id: "account", label: "My Account" },
  { id: "appearance", label: "Appearance" },
  { id: "notifications", label: "Notifications" },
  { id: "security", label: "Security" },
  { id: "legal", label: "Legal" },
] as const;

type TabId = (typeof TABS)[number]["id"];

const DEFAULT_TEES: CourseTeeInput[] = [
  {
    name: "Blue",
    color: "#1d4ed8",
    sort_order: 0,
    gender_category: "all",
    course_rating: null,
    slope_rating: null,
    front_course_rating: null,
    front_slope_rating: null,
    back_course_rating: null,
    back_slope_rating: null,
  },
  {
    name: "White",
    color: "#e2e8f0",
    sort_order: 1,
    gender_category: "all",
    course_rating: null,
    slope_rating: null,
    front_course_rating: null,
    front_slope_rating: null,
    back_course_rating: null,
    back_slope_rating: null,
  },
  {
    name: "Red",
    color: "#dc2626",
    sort_order: 2,
    gender_category: "all",
    course_rating: null,
    slope_rating: null,
    front_course_rating: null,
    front_slope_rating: null,
    back_course_rating: null,
    back_slope_rating: null,
  },
];

export function ClubhouseSettings({
  profile,
  suggestedPrefix,
  course,
  defaults,
  staff,
  invitations,
  myRole,
  account,
  notifications,
  activity,
  emailDeliveryReady,
  legalStatus,
}: {
  profile: ClubhouseProfile;
  suggestedPrefix: string;
  course: CourseLayoutBundle | null;
  defaults: CompetitionDefaults;
  staff: StaffMember[];
  invitations: StaffInvitation[];
  myRole: string;
  account: ManagerAccount;
  notifications: NotificationPreferences;
  activity: ClubhouseActivityItem[];
  emailDeliveryReady: boolean;
  legalStatus: ManagerLegalStatusView;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab");
  // Tee Boxes was removed as a standalone Settings tab — keep config under Course.
  const initialTab = (
    rawTab === "tees" ? "course" : rawTab || "clubhouse"
  ) as TabId;
  const [tab, setTab] = useState<TabId>(
    TABS.some((t) => t.id === initialTab) ? initialTab : "clubhouse"
  );
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function selectTab(next: TabId) {
    setTab(next);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    router.replace(`${url.pathname}?${url.searchParams.toString()}`, {
      scroll: false,
    });
  }

  function run(action: () => Promise<{ ok: boolean; message?: string }>) {
    setMessage(null);
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        setError(result.message ?? "Something went wrong.");
        return;
      }
      setMessage(result.message ?? "Saved.");
      router.refresh();
    });
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">
          Settings
        </h1>
        <p className="mt-1 text-muted-foreground">
          Clubhouse management for {profile.name}. Manager Hub access stays free
          for authorized staff.
        </p>
      </div>

      <div className="overflow-x-auto border-b border-border">
        <nav className="flex min-w-max gap-1" aria-label="Settings sections">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => selectTab(item.id)}
              className={
                tab === item.id
                  ? "border-b-2 border-fairway px-4 py-3 text-sm font-semibold text-fairway-dark"
                  : "border-b-2 border-transparent px-4 py-3 text-sm font-medium text-muted-foreground hover:text-foreground"
              }
            >
              {item.label}
            </button>
          ))}
        </nav>
      </div>

      {message ? (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-800/50 dark:bg-emerald-950/40 dark:text-emerald-300">
          {message}
        </p>
      ) : null}
      {error ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-800/50 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </p>
      ) : null}

      {tab === "clubhouse" ? (
        <ClubhouseInfoSection
          profile={profile}
          pending={pending}
          onSave={(input) =>
            run(() => updateClubhouseProfileAction(input))
          }
        />
      ) : null}

      {tab === "join-code" ? (
        <JoinCodeSection
          profile={profile}
          suggestedPrefix={suggestedPrefix}
          pending={pending}
          onIssue={(prefix) =>
            run(async () => {
              const result = await issueClubhouseJoinCodeAction(prefix);
              return result;
            })
          }
        />
      ) : null}

      {tab === "course" ? (
        <CourseConfigSection
          initial={course}
          pending={pending}
          onSave={(payload) =>
            run(() => saveCourseConfigurationAction(payload))
          }
        />
      ) : null}

      {tab === "defaults" ? (
        <DefaultsSection
          initial={defaults}
          tees={course?.tees ?? []}
          pending={pending}
          onSave={(input) => run(() => saveCompetitionDefaultsAction(input))}
        />
      ) : null}

      {tab === "staff" ? (
        <StaffSection
          staff={staff}
          invitations={invitations}
          myRole={myRole}
          pending={pending}
          onInvite={(email, role) =>
            run(() => inviteStaffAction(email, role))
          }
          onUpdateRole={(id, role) =>
            run(() => updateStaffRoleAction(id, role))
          }
          onRevoke={(id) => run(() => revokeStaffAction(id))}
        />
      ) : null}

      {tab === "account" ? (
        <AccountSection
          account={account}
          pending={pending}
          onSaveProfile={(input) =>
            run(() => updateManagerProfileAction(input))
          }
          onRequestEmail={(email, password) =>
            run(() => requestEmailChangeAction(email, password))
          }
          onConfirmEmail={(token) =>
            run(() => confirmEmailChangeAction(token))
          }
          onChangePassword={(current, next, confirm) =>
            run(() => changePasswordAction(current, next, confirm))
          }
        />
      ) : null}

      {tab === "appearance" ? <AppearanceSettingsPanel /> : null}

      {tab === "notifications" ? (
        <NotificationsSection
          initial={notifications}
          emailDeliveryReady={emailDeliveryReady}
          pending={pending}
          onSave={(input) =>
            run(() => saveNotificationPreferencesAction(input))
          }
        />
      ) : null}

      {tab === "security" ? (
        <SecuritySection activity={activity} />
      ) : null}

      {tab === "legal" ? <LegalSection status={legalStatus} /> : null}
    </div>
  );
}

function Card({
  title,
  body,
  action,
  children,
}: {
  title: string;
  body?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-foreground">{title}</h2>
          {body ? (
            <p className="mt-1 text-sm text-muted-foreground">{body}</p>
          ) : null}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function ClubhouseInfoSection({
  profile,
  pending,
  onSave,
}: {
  profile: ClubhouseProfile;
  pending: boolean;
  onSave: (input: {
    name: string;
    logo_url: string | null;
    street_address: string;
    city: string;
    state: string;
    postal_code: string;
    phone: string;
    email: string;
    website: string;
    timezone: string;
  }) => void;
}) {
  const [form, setForm] = useState({
    name: profile.name,
    logo_url: profile.logo_url ?? "",
    street_address: profile.street_address,
    city: profile.city,
    state: profile.state,
    postal_code: profile.postal_code,
    phone: profile.phone,
    email: profile.email,
    website: profile.website,
    timezone: profile.timezone || "America/Chicago",
  });

  return (
    <Card
      title="Clubhouse information"
      body="Editing these details never changes the clubhouse database ID or permanent join code."
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {(
          [
            ["name", "Clubhouse name"],
            ["logo_url", "Logo URL"],
            ["street_address", "Street address"],
            ["city", "City"],
            ["state", "State"],
            ["postal_code", "ZIP code"],
            ["phone", "Phone"],
            ["email", "Clubhouse email"],
            ["website", "Website"],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="text-sm font-semibold text-foreground">
            {label}
            <input
              className="mt-1.5 h-11 w-full rounded-xl border border-border px-3 font-medium"
              value={form[key]}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, [key]: e.target.value }))
              }
            />
          </label>
        ))}
        <label className="text-sm font-semibold text-foreground">
          Time zone
          <select
            className="mt-1.5 h-11 w-full rounded-xl border border-border px-3"
            value={form.timezone}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, timezone: e.target.value }))
            }
          >
            {US_TIMEZONES.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Permanent join code:{" "}
        <span className="font-mono font-semibold">
          {profile.join_code ?? "Not issued yet"}
        </span>
      </p>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          onSave({
            ...form,
            logo_url: form.logo_url.trim() || null,
          })
        }
        className="mt-4 inline-flex h-11 items-center rounded-xl bg-fairway px-4 text-sm font-semibold text-white disabled:opacity-50"
      >
        Save clubhouse information
      </button>
    </Card>
  );
}

function JoinCodeSection({
  profile,
  suggestedPrefix,
  pending,
  onIssue,
}: {
  profile: ClubhouseProfile;
  suggestedPrefix: string;
  pending: boolean;
  onIssue: (prefix: string) => void;
}) {
  const [prefix, setPrefix] = useState(
    profile.join_code_prefix || suggestedPrefix
  );

  if (profile.join_code) {
    const deepLink = clubhouseJoinDeepLink(profile.join_code);
    const qr = clubhouseJoinQrUrl(profile.join_code);
    return (
      <div className="space-y-5">
        <Card
          title="Permanent clubhouse join code"
          body="This code never changes when you rename the clubhouse, update staff, or transfer ownership. It cannot be regenerated."
        >
          <JoinCodeBadge
            code={profile.join_code}
            size="lg"
            label="Clubhouse join code"
          />
          <p className="mt-3 text-sm text-muted-foreground">
            {profile.member_count} golfer
            {profile.member_count === 1 ? "" : "s"} have joined this clubhouse.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Issued{" "}
            {profile.join_code_issued_at
              ? new Date(profile.join_code_issued_at).toLocaleString()
              : "—"}
            . App deep link prepared: {deepLink}
          </p>
        </Card>
        <Card title="Printable join sheet">
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={qr}
              alt={`QR code for ${profile.join_code}`}
              className="h-40 w-40 rounded-xl border border-border bg-card p-2"
            />
            <div>
              <p className="font-mono text-3xl font-bold tracking-widest text-foreground">
                {profile.join_code}
              </p>
              <p className="mt-2 text-sm text-muted-foreground">{profile.name}</p>
              <button
                type="button"
                onClick={() => window.print()}
                className="mt-4 inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-card px-3 text-sm font-semibold text-foreground"
              >
                <Printer className="h-4 w-4" />
                Print join sheet
              </button>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <Card
      title="Issue permanent clubhouse join code"
      body="Choose a three-letter prefix (suggested from your clubhouse name). FairCard appends four random digits and locks the code forever."
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="text-sm font-semibold text-foreground">
          Three-letter prefix
          <input
            maxLength={3}
            className="mt-1.5 h-11 w-full rounded-xl border border-border px-3 font-mono text-lg tracking-widest"
            value={prefix}
            onChange={(e) =>
              setPrefix(
                e.target.value.replace(/[^A-Za-z]/g, "").toUpperCase()
              )
            }
          />
        </label>
        <button
          type="button"
          className="h-11 rounded-xl border border-border px-4 text-sm font-semibold"
          onClick={() => setPrefix(suggestedPrefix)}
        >
          Use suggestion ({suggestedPrefix})
        </button>
        <button
          type="button"
          disabled={pending || prefix.length !== 3}
          onClick={() => onIssue(prefix)}
          className="h-11 rounded-xl bg-fairway px-4 text-sm font-semibold text-white disabled:opacity-50"
        >
          Issue permanent code
        </button>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Example format: ACC4827. Duplicate codes automatically retry.
      </p>
    </Card>
  );
}

function CourseConfigSection({
  initial,
  pending,
  onSave,
}: {
  initial: CourseLayoutBundle | null;
  pending: boolean;
  onSave: (payload: {
    layoutName: string;
    holesCount: 9 | 18;
    notes?: string;
    tees: CourseTeeInput[];
    holes: CourseHoleRow[];
  }) => void;
}) {
  const [holesCount, setHolesCount] = useState<9 | 18>(
    initial?.layout.holes ?? 18
  );
  const [layoutName, setLayoutName] = useState(
    initial?.layout.name ?? "Main Course"
  );
  const [tees, setTees] = useState<CourseTeeInput[]>(
    initial?.tees?.length ? initial.tees : DEFAULT_TEES
  );
  const [holes, setHoles] = useState<CourseHoleRow[]>(() => {
    if (initial?.holes?.length) return initial.holes;
    const base = defaultHoles(holesCount);
    return base.map((h) => ({
      ...h,
      yardages: Object.fromEntries(
        (initial?.tees?.length ? initial.tees : DEFAULT_TEES).map((t) => [
          t.id ?? t.name,
          350,
        ])
      ),
    }));
  });
  const [editing, setEditing] = useState(false);
  const [draftHoles, setDraftHoles] = useState<CourseHoleRow[]>(holes);
  const [draftTees, setDraftTees] = useState<CourseTeeInput[]>(tees);
  const [draftLayoutName, setDraftLayoutName] = useState(layoutName);
  const [draftHolesCount, setDraftHolesCount] = useState<9 | 18>(holesCount);
  const [validationError, setValidationError] = useState<string | null>(null);

  const displayHoles = editing ? draftHoles : holes;
  const displayTees = editing ? draftTees : tees;
  const displayHolesCount = editing ? draftHolesCount : holesCount;
  const displayLayoutName = editing ? draftLayoutName : layoutName;

  const totals = useMemo(
    () => computeCourseTotals(displayHoles, displayTees),
    [displayHoles, displayTees]
  );

  function cloneHoles(rows: CourseHoleRow[]) {
    return rows.map((h) => ({ ...h, yardages: { ...h.yardages } }));
  }

  function cloneTees(rows: CourseTeeInput[]) {
    return rows.map((t) => ({ ...t }));
  }

  function beginEdit() {
    setDraftHoles(cloneHoles(holes));
    setDraftTees(cloneTees(tees));
    setDraftLayoutName(layoutName);
    setDraftHolesCount(holesCount);
    setValidationError(null);
    setEditing(true);
  }

  function cancelEdit() {
    setDraftHoles(cloneHoles(holes));
    setDraftTees(cloneTees(tees));
    setDraftLayoutName(layoutName);
    setDraftHolesCount(holesCount);
    setValidationError(null);
    setEditing(false);
  }

  function syncHoleCount(next: 9 | 18) {
    setDraftHolesCount(next);
    setDraftHoles((prev) => {
      const base = defaultHoles(next);
      const teeKeys = draftTees.map((t) => t.id ?? t.name);
      return base.map((h) => {
        const existing = prev.find((p) => p.hole_number === h.hole_number);
        return {
          ...h,
          name: existing?.name ?? "",
          par: existing?.par ?? h.par,
          stroke_index: existing?.stroke_index ?? h.stroke_index,
          yardages: Object.fromEntries(
            teeKeys.map((key) => [
              key,
              existing?.yardages[key] ??
                holes.find((p) => p.hole_number === h.hole_number)?.yardages[
                  key
                ] ??
                350,
            ])
          ),
        };
      });
    });
  }

  function addTee() {
    const name = `Custom ${draftTees.length + 1}`;
    setDraftTees((prev) => [
      ...prev,
      {
        name,
        color: "#64748b",
        sort_order: prev.length,
        gender_category: "all",
        course_rating: null,
        slope_rating: null,
        front_course_rating: null,
        front_slope_rating: null,
        back_course_rating: null,
        back_slope_rating: null,
      },
    ]);
    // Preserve underlying yardage slots for validation/save without showing
    // tee yardage columns in the hole table.
    setDraftHoles((prev) =>
      prev.map((h) => ({
        ...h,
        yardages: { ...h.yardages, [name]: h.yardages[name] ?? 350 },
      }))
    );
  }

  function handleSave() {
    // Hole SI duplicates are validated on save only so managers can rearrange
    // indexes within one editing session.
    if (draftHoles.length !== draftHolesCount) {
      setValidationError(`Exactly ${draftHolesCount} holes are required.`);
      return;
    }
    const numbers = draftHoles.map((h) => h.hole_number).sort((a, b) => a - b);
    for (let i = 0; i < draftHolesCount; i += 1) {
      if (numbers[i] !== i + 1) {
        setValidationError("Hole numbers must be sequential starting at 1.");
        return;
      }
    }
    const indexes = draftHoles.map((h) => h.stroke_index).sort((a, b) => a - b);
    for (let i = 0; i < draftHolesCount; i += 1) {
      if (indexes[i] !== i + 1) {
        setValidationError(
          `Stroke indexes must be unique from 1 to ${draftHolesCount}.`
        );
        return;
      }
    }
    for (const hole of draftHoles) {
      if (hole.par < 3 || hole.par > 6) {
        setValidationError(
          `Hole ${hole.hole_number} par must be between 3 and 6.`
        );
        return;
      }
    }
    if (draftTees.length === 0) {
      setValidationError("Add at least one tee box.");
      return;
    }
    for (const tee of draftTees) {
      if (!tee.name.trim()) {
        setValidationError("Each tee box needs a name.");
        return;
      }
      if (
        tee.slope_rating != null &&
        (tee.slope_rating < 55 || tee.slope_rating > 155)
      ) {
        setValidationError(
          `Slope rating for ${tee.name} must be between 55 and 155.`
        );
        return;
      }
      const hasAnyRating =
        tee.course_rating != null ||
        tee.slope_rating != null ||
        tee.front_course_rating != null ||
        tee.front_slope_rating != null ||
        tee.back_course_rating != null ||
        tee.back_slope_rating != null;
      const hasFull18 =
        tee.course_rating != null && tee.slope_rating != null;
      if (hasAnyRating && !hasFull18) {
        const hasFrontPair =
          tee.front_course_rating != null && tee.front_slope_rating != null;
        const hasBackPair =
          tee.back_course_rating != null && tee.back_slope_rating != null;
        if (!hasFrontPair && !hasBackPair && !hasFull18) {
          setValidationError(
            `Provide Course Rating and Slope together for ${tee.name}, or leave ratings blank. FairCard never invents zeros.`
          );
          return;
        }
      }
    }

    // Ensure every tee still has yardage slots so saveCourseConfiguration
    // validation succeeds without showing yardage columns in the UI.
    const holesWithYardages = draftHoles.map((h) => {
      const yardages = { ...h.yardages };
      for (const tee of draftTees) {
        const key = tee.id ?? tee.name;
        if (yardages[key] == null) yardages[key] = 350;
      }
      return { ...h, yardages };
    });

    setValidationError(null);
    setHoles(holesWithYardages);
    setTees(cloneTees(draftTees));
    setLayoutName(draftLayoutName);
    setHolesCount(draftHolesCount);
    setEditing(false);
    onSave({
      layoutName: draftLayoutName,
      holesCount: draftHolesCount,
      tees: draftTees,
      holes: holesWithYardages,
    });
  }

  function EditControls({ placement }: { placement: "top" | "bottom" }) {
    if (editing) {
      return (
        <div
          className={
            placement === "top"
              ? "flex flex-wrap items-center justify-end gap-2"
              : "flex flex-wrap gap-2"
          }
        >
          <button
            type="button"
            disabled={pending}
            onClick={handleSave}
            className="inline-flex h-11 items-center rounded-xl bg-fairway px-4 text-sm font-semibold text-white disabled:opacity-50"
          >
            Save Changes
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={cancelEdit}
            className="inline-flex h-11 items-center rounded-xl border border-border px-4 text-sm font-semibold text-foreground hover:bg-muted disabled:opacity-50"
          >
            Cancel
          </button>
        </div>
      );
    }
    if (placement === "top") {
      return (
        <div className="flex justify-end">
          <button
            type="button"
            disabled={pending}
            onClick={beginEdit}
            className="inline-flex h-11 items-center rounded-xl bg-fairway px-4 text-sm font-semibold text-white disabled:opacity-50"
          >
            Edit Course
          </button>
        </div>
      );
    }
    return null;
  }

  return (
    <div className="space-y-5">
      <Card
        title="Golf course configuration"
        body="Hole names, pars, and stroke indexes for this clubhouse. Tee yardages stay stored for competitions and are edited outside this table."
        action={<EditControls placement="top" />}
      >
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-sm font-semibold text-foreground">
            Layout name
            <input
              className={`mt-1.5 h-11 w-full rounded-xl border px-3 disabled:opacity-70 ${
                editing
                  ? "border-fairway/40 bg-background ring-1 ring-fairway/20"
                  : "border-border bg-muted/40"
              }`}
              value={displayLayoutName}
              disabled={!editing || pending}
              onChange={(e) => setDraftLayoutName(e.target.value)}
            />
          </label>
          <label className="text-sm font-semibold text-foreground">
            Holes
            <select
              className={`mt-1.5 h-11 w-full rounded-xl border px-3 disabled:opacity-70 ${
                editing
                  ? "border-fairway/40 bg-background ring-1 ring-fairway/20"
                  : "border-border bg-muted/40"
              }`}
              value={displayHolesCount}
              disabled={!editing || pending}
              onChange={(e) =>
                syncHoleCount(Number(e.target.value) as 9 | 18)
              }
            >
              <option value={9}>9 holes</option>
              <option value={18}>18 holes</option>
            </select>
          </label>
          <div className="rounded-xl border border-border bg-muted px-3 py-2 text-sm text-muted-foreground">
            <p>Front par {totals.frontPar}</p>
            <p>Back par {totals.backPar}</p>
            <p className="font-semibold text-foreground">
              Total par {totals.totalPar}
            </p>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-2 py-2">Hole</th>
                <th className="px-2 py-2">Name</th>
                <th className="px-2 py-2">Par</th>
                <th className="px-2 py-2">Stroke Index</th>
              </tr>
            </thead>
            <tbody>
              {displayHoles.map((hole, idx) => (
                <tr key={hole.hole_number} className="border-b border-border">
                  <td className="px-2 py-2 font-semibold text-foreground">
                    {hole.hole_number}
                  </td>
                  <td className="px-2 py-2">
                    {editing ? (
                      <input
                        className="h-9 w-full min-w-[7rem] rounded-lg border border-fairway/40 bg-background px-2 ring-1 ring-fairway/20"
                        value={hole.name}
                        disabled={pending}
                        onChange={(e) =>
                          setDraftHoles((prev) =>
                            prev.map((h, i) =>
                              i === idx ? { ...h, name: e.target.value } : h
                            )
                          )
                        }
                      />
                    ) : (
                      <span className="text-foreground">
                        {hole.name || "—"}
                      </span>
                    )}
                  </td>
                  <td className="px-2 py-2">
                    {editing ? (
                      <input
                        type="number"
                        min={3}
                        max={6}
                        className="h-9 w-16 rounded-lg border border-fairway/40 bg-background px-2 ring-1 ring-fairway/20"
                        value={hole.par}
                        disabled={pending}
                        onChange={(e) =>
                          setDraftHoles((prev) =>
                            prev.map((h, i) =>
                              i === idx
                                ? { ...h, par: Number(e.target.value) }
                                : h
                            )
                          )
                        }
                      />
                    ) : (
                      <span className="text-foreground">{hole.par}</span>
                    )}
                  </td>
                  <td className="px-2 py-2">
                    {editing ? (
                      <input
                        type="number"
                        min={1}
                        max={displayHolesCount}
                        className="h-9 w-16 rounded-lg border border-fairway/40 bg-background px-2 ring-1 ring-fairway/20"
                        value={hole.stroke_index}
                        disabled={pending}
                        onChange={(e) =>
                          setDraftHoles((prev) =>
                            prev.map((h, i) =>
                              i === idx
                                ? {
                                    ...h,
                                    stroke_index: Number(e.target.value),
                                  }
                                : h
                            )
                          )
                        }
                      />
                    ) : (
                      <span className="text-foreground">
                        {hole.stroke_index}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              <tr className="bg-muted font-semibold">
                <td className="px-2 py-2 text-foreground" colSpan={2}>
                  Totals
                </td>
                <td className="px-2 py-2 text-foreground">{totals.totalPar}</td>
                <td className="px-2 py-2 text-muted-foreground">—</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      <Card
        title="Tee boxes and course ratings"
        body="Provide Course Rating and Slope together — FairCard never invents missing values. Net scoring stays blocked until ratings exist."
      >
        <div className="space-y-4">
          {displayTees.map((tee, idx) => {
            const key = tee.id ?? tee.name;
            return (
              <div key={key} className="rounded-xl border border-border p-4">
                <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  <label className="text-xs font-semibold uppercase text-muted-foreground">
                    Tee name
                    <input
                      className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-2 text-sm disabled:opacity-70"
                      value={tee.name}
                      disabled={!editing || pending}
                      onChange={(e) => {
                        const nextName = e.target.value;
                        const prevKey = tee.id ?? tee.name;
                        setDraftTees((prev) =>
                          prev.map((t, i) =>
                            i === idx ? { ...t, name: nextName } : t
                          )
                        );
                        if (!tee.id && prevKey !== nextName) {
                          setDraftHoles((prev) =>
                            prev.map((h) => {
                              const yardages = { ...h.yardages };
                              if (yardages[prevKey] != null) {
                                yardages[nextName] = yardages[prevKey];
                                delete yardages[prevKey];
                              }
                              return { ...h, yardages };
                            })
                          );
                        }
                      }}
                    />
                  </label>
                  <label className="text-xs font-semibold uppercase text-muted-foreground">
                    Color
                    <input
                      type="color"
                      className="mt-1 h-10 w-full rounded-lg border border-border bg-background disabled:opacity-70"
                      value={tee.color}
                      disabled={!editing || pending}
                      onChange={(e) =>
                        setDraftTees((prev) =>
                          prev.map((t, i) =>
                            i === idx ? { ...t, color: e.target.value } : t
                          )
                        )
                      }
                    />
                  </label>
                  {(
                    [
                      ["course_rating", "Course Rating"],
                      ["slope_rating", "Slope"],
                      ["front_course_rating", "Front CR"],
                      ["front_slope_rating", "Front Slope"],
                      ["back_course_rating", "Back CR"],
                      ["back_slope_rating", "Back Slope"],
                    ] as const
                  ).map(([field, label]) => (
                    <label
                      key={field}
                      className="text-xs font-semibold uppercase text-muted-foreground"
                    >
                      {label}
                      <input
                        type="number"
                        step={field.includes("slope") ? 1 : 0.1}
                        className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-2 text-sm disabled:opacity-70"
                        value={tee[field] ?? ""}
                        disabled={!editing || pending}
                        onChange={(e) =>
                          setDraftTees((prev) =>
                            prev.map((t, i) =>
                              i === idx
                                ? {
                                    ...t,
                                    [field]: e.target.value
                                      ? Number(e.target.value)
                                      : null,
                                  }
                                : t
                            )
                          )
                        }
                      />
                    </label>
                  ))}
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  Stored yardage total: {totals.teeYardages[key]?.total ?? 0}
                  {" · "}
                  Yardages are preserved and not edited in the hole table.
                </p>
              </div>
            );
          })}
          {editing ? (
            <button
              type="button"
              disabled={pending}
              onClick={addTee}
              className="inline-flex h-10 items-center rounded-xl border border-border px-3 text-sm font-semibold disabled:opacity-50"
            >
              Add tee box
            </button>
          ) : null}
        </div>
      </Card>

      {validationError ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800 dark:border-rose-800/50 dark:bg-rose-950/40 dark:text-rose-300">
          {validationError}
        </p>
      ) : null}

      <EditControls placement="bottom" />
    </div>
  );
}

function DefaultsSection({
  initial,
  tees,
  pending,
  onSave,
}: {
  initial: CompetitionDefaults;
  tees: CourseTeeInput[];
  pending: boolean;
  onSave: (input: CompetitionDefaults) => void;
}) {
  const [form, setForm] = useState(initial);
  return (
    <Card
      title="League and tournament defaults"
      body="These defaults apply only to newly created competitions. Existing leagues and tournaments are not changed."
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm font-semibold text-foreground">
          Tee interval (minutes)
          <input
            type="number"
            min={1}
            max={30}
            className="mt-1.5 h-11 w-full rounded-xl border border-border px-3"
            value={form.tee_interval_minutes}
            onChange={(e) =>
              setForm((p) => ({
                ...p,
                tee_interval_minutes: Number(e.target.value),
              }))
            }
          />
        </label>
        <label className="text-sm font-semibold text-foreground">
          Group size
          <input
            type="number"
            min={1}
            max={5}
            className="mt-1.5 h-11 w-full rounded-xl border border-border px-3"
            value={form.default_group_size}
            onChange={(e) =>
              setForm((p) => ({
                ...p,
                default_group_size: Number(e.target.value),
              }))
            }
          />
        </label>
        <label className="text-sm font-semibold text-foreground">
          Default start time
          <input
            type="time"
            className="mt-1.5 h-11 w-full rounded-xl border border-border px-3"
            value={form.default_start_time}
            onChange={(e) =>
              setForm((p) => ({ ...p, default_start_time: e.target.value }))
            }
          />
        </label>
        <label className="text-sm font-semibold text-foreground">
          Default holes
          <select
            className="mt-1.5 h-11 w-full rounded-xl border border-border px-3"
            value={form.default_holes}
            onChange={(e) =>
              setForm((p) => ({
                ...p,
                default_holes: Number(e.target.value) as 9 | 18,
              }))
            }
          >
            <option value={9}>9</option>
            <option value={18}>18</option>
          </select>
        </label>
        <label className="text-sm font-semibold text-foreground">
          Start style
          <select
            className="mt-1.5 h-11 w-full rounded-xl border border-border px-3"
            value={form.start_style}
            onChange={(e) =>
              setForm((p) => ({
                ...p,
                start_style: e.target.value as CompetitionDefaults["start_style"],
              }))
            }
          >
            <option value="tee_times">Standard tee times</option>
            <option value="shotgun">Shotgun</option>
          </select>
        </label>
        <label className="text-sm font-semibold text-foreground">
          Pairings
          <select
            className="mt-1.5 h-11 w-full rounded-xl border border-border px-3"
            value={form.pairing_mode}
            onChange={(e) =>
              setForm((p) => ({
                ...p,
                pairing_mode: e.target
                  .value as CompetitionDefaults["pairing_mode"],
              }))
            }
          >
            <option value="manual">Manual</option>
            <option value="automatic">Automatic</option>
          </select>
        </label>
        <label className="text-sm font-semibold text-foreground">
          Scoring basis
          <select
            className="mt-1.5 h-11 w-full rounded-xl border border-border px-3"
            value={form.scoring_basis}
            onChange={(e) =>
              setForm((p) => ({
                ...p,
                scoring_basis: e.target
                  .value as CompetitionDefaults["scoring_basis"],
              }))
            }
          >
            <option value="gross">Gross</option>
            <option value="net">Net</option>
            <option value="combined">Combined</option>
          </select>
        </label>
        <label className="text-sm font-semibold text-foreground">
          Handicap allowance %
          <input
            type="number"
            min={0}
            max={100}
            className="mt-1.5 h-11 w-full rounded-xl border border-border px-3"
            value={form.handicap_allowance_pct}
            onChange={(e) =>
              setForm((p) => ({
                ...p,
                handicap_allowance_pct: Number(e.target.value),
              }))
            }
          />
        </label>
        <label className="text-sm font-semibold text-foreground">
          Default tee box
          <select
            className="mt-1.5 h-11 w-full rounded-xl border border-border px-3"
            value={form.default_tee_id ?? ""}
            onChange={(e) =>
              setForm((p) => ({
                ...p,
                default_tee_id: e.target.value || null,
              }))
            }
          >
            <option value="">Not set</option>
            {tees.map((t) => (
              <option key={t.id ?? t.name} value={t.id ?? ""}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <button
        type="button"
        disabled={pending}
        onClick={() => onSave(form)}
        className="mt-4 inline-flex h-11 items-center rounded-xl bg-fairway px-4 text-sm font-semibold text-white disabled:opacity-50"
      >
        Save defaults
      </button>
    </Card>
  );
}

function StaffSection({
  staff,
  invitations,
  myRole,
  pending,
  onInvite,
  onUpdateRole,
  onRevoke,
}: {
  staff: StaffMember[];
  invitations: StaffInvitation[];
  myRole: string;
  pending: boolean;
  onInvite: (email: string, role: StaffRole) => void;
  onUpdateRole: (id: string, role: StaffRole) => void;
  onRevoke: (id: string) => void;
}) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<StaffRole>("scorekeeper");
  const canManage = myRole === "owner";

  return (
    <div className="space-y-5">
      <Card
        title="Staff management"
        body="All authorized clubhouse staff receive free Manager Hub access. Backend permission checks prevent privilege escalation. Email invitations are paused until the accept flow ships — teammates should create their own Manager Hub account first."
      >
        {!canManage ? (
          <p className="text-sm text-muted-foreground">
            Only the clubhouse owner can invite or change staff permissions.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm font-semibold text-foreground sm:col-span-1">
              Email
              <input
                className="mt-1.5 h-11 w-full rounded-xl border border-border px-3"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label className="text-sm font-semibold text-foreground">
              Role
              <select
                className="mt-1.5 h-11 w-full rounded-xl border border-border px-3"
                value={role}
                onChange={(e) => setRole(e.target.value as StaffRole)}
              >
                {(
                  Object.keys(STAFF_ROLE_LABELS) as StaffRole[]
                )
                  .filter((r) => r !== "owner")
                  .map((r) => (
                    <option key={r} value={r}>
                      {STAFF_ROLE_LABELS[r]}
                    </option>
                  ))}
              </select>
            </label>
            <div className="flex items-end">
              <button
                type="button"
                disabled={pending || !email.trim()}
                onClick={() => onInvite(email, role)}
                className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-fairway px-4 text-sm font-semibold text-white disabled:opacity-50"
              >
                Invite staff
              </button>
            </div>
          </div>
        )}
      </Card>

      <Card title="Active staff">
        <ul className="divide-y divide-border">
          {staff.map((m) => (
            <li
              key={m.id}
              className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <p className="font-semibold text-foreground">
                  {m.firstName || m.lastName
                    ? `${m.firstName} ${m.lastName}`.trim()
                    : m.email}
                </p>
                <p className="text-sm text-muted-foreground">{m.email}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {canManage && m.role !== "owner" ? (
                  <>
                    <select
                      className="h-10 rounded-lg border border-border px-2 text-sm"
                      value={m.role === "manager" ? "course_manager" : m.role}
                      onChange={(e) =>
                        onUpdateRole(m.id, e.target.value as StaffRole)
                      }
                    >
                      {(Object.keys(STAFF_ROLE_LABELS) as StaffRole[])
                        .filter((r) => r !== "owner")
                        .map((r) => (
                          <option key={r} value={r}>
                            {STAFF_ROLE_LABELS[r]}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => onRevoke(m.id)}
                      className="h-10 rounded-lg border border-rose-200 px-3 text-sm font-semibold text-rose-700"
                    >
                      Revoke
                    </button>
                  </>
                ) : (
                  <span className="text-sm font-medium text-muted-foreground">
                    {m.role === "owner"
                      ? "Clubhouse Owner"
                      : STAFF_ROLE_LABELS[
                          (m.role === "manager"
                            ? "course_manager"
                            : m.role) as StaffRole
                        ] ?? m.role}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <Card title="Pending invitations">
        {invitations.length === 0 ? (
          <p className="text-sm text-muted-foreground">No pending invitations.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {invitations.map((i) => (
              <li key={i.id} className="rounded-lg border border-border px-3 py-2">
                {i.email} · {STAFF_ROLE_LABELS[i.role]} · expires{" "}
                {new Date(i.expiresAt).toLocaleDateString()}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function AccountSection({
  account,
  pending,
  onSaveProfile,
  onRequestEmail,
  onConfirmEmail,
  onChangePassword,
}: {
  account: ManagerAccount;
  pending: boolean;
  onSaveProfile: (input: {
    firstName: string;
    lastName: string;
    profileImageUrl?: string | null;
  }) => void;
  onRequestEmail: (email: string, password: string) => void;
  onConfirmEmail: (token: string) => void;
  onChangePassword: (
    current: string,
    next: string,
    confirm: string
  ) => void;
}) {
  const [firstName, setFirstName] = useState(account.firstName);
  const [lastName, setLastName] = useState(account.lastName);
  const [photo, setPhoto] = useState(account.profileImageUrl ?? "");
  const [newEmail, setNewEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [verifyToken, setVerifyToken] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [nextPassword, setNextPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  return (
    <div className="space-y-5">
      <Card
        title="My account"
        body="Your permanent manager ID stays linked to this clubhouse when you change email or password."
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-semibold text-foreground">
            First name
            <input
              className="mt-1.5 h-11 w-full rounded-xl border border-border px-3"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
            />
          </label>
          <label className="text-sm font-semibold text-foreground">
            Last name
            <input
              className="mt-1.5 h-11 w-full rounded-xl border border-border px-3"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
            />
          </label>
          <label className="text-sm font-semibold text-foreground sm:col-span-2">
            Profile picture URL
            <input
              className="mt-1.5 h-11 w-full rounded-xl border border-border px-3"
              value={photo}
              onChange={(e) => setPhoto(e.target.value)}
            />
          </label>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Current email {account.email}
          {account.pendingEmail
            ? ` · Pending verification: ${account.pendingEmail}`
            : ""}
        </p>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            onSaveProfile({
              firstName,
              lastName,
              profileImageUrl: photo.trim() || null,
            })
          }
          className="mt-4 inline-flex h-11 items-center rounded-xl bg-fairway px-4 text-sm font-semibold text-white disabled:opacity-50"
        >
          Save profile
        </button>
      </Card>

      <Card title="Change email">
        <div className="grid gap-3 sm:grid-cols-2">
          <input
            className="h-11 rounded-xl border border-border px-3"
            placeholder="New email"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
          />
          <input
            type="password"
            className="h-11 rounded-xl border border-border px-3"
            placeholder="Current password"
            value={emailPassword}
            onChange={(e) => setEmailPassword(e.target.value)}
          />
        </div>
        <button
          type="button"
          disabled={pending}
          onClick={() => onRequestEmail(newEmail, emailPassword)}
          className="mt-3 inline-flex h-10 items-center rounded-xl border border-border px-3 text-sm font-semibold"
        >
          Request email change
        </button>
        <p className="mt-3 text-xs text-muted-foreground">
          We email a one-click confirmation link to the new address. You can also
          paste the token from that email below if needed.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]">
          <input
            className="h-11 rounded-xl border border-border px-3"
            placeholder="Verification token from email"
            value={verifyToken}
            onChange={(e) => setVerifyToken(e.target.value)}
          />
          <button
            type="button"
            disabled={pending || !verifyToken}
            onClick={() => onConfirmEmail(verifyToken)}
            className="h-11 rounded-xl bg-foreground px-4 text-sm font-semibold text-background disabled:opacity-50"
          >
            Confirm email
          </button>
        </div>
      </Card>

      <Card
        title="Change password"
        body="Enter your current password, then choose a new one (at least 8 characters)."
      >
        <div className="grid gap-3">
          <input
            type="password"
            autoComplete="current-password"
            className="h-11 rounded-xl border border-border px-3"
            placeholder="Current password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
          <input
            type="password"
            autoComplete="new-password"
            className="h-11 rounded-xl border border-border px-3"
            placeholder="New password"
            value={nextPassword}
            onChange={(e) => setNextPassword(e.target.value)}
          />
          <input
            type="password"
            autoComplete="new-password"
            className="h-11 rounded-xl border border-border px-3"
            placeholder="Confirm new password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />
        </div>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            onChangePassword(currentPassword, nextPassword, confirmPassword)
          }
          className="mt-3 inline-flex h-10 items-center rounded-xl bg-foreground px-3 text-sm font-semibold text-background disabled:opacity-50"
        >
          Update password
        </button>
      </Card>
    </div>
  );
}

function NotificationsSection({
  initial,
  emailDeliveryReady,
  pending,
  onSave,
}: {
  initial: NotificationPreferences;
  emailDeliveryReady: boolean;
  pending: boolean;
  onSave: (input: NotificationPreferences) => void;
}) {
  const [form, setForm] = useState(initial);
  const toggles: Array<[keyof NotificationPreferences, string]> = [
    ["dashboard_enabled", "In-dashboard notifications"],
    ["email_enabled", "Email notifications"],
    ["new_clubhouse_members", "New golfers joining the clubhouse"],
    ["handicap_approvals", "Handicap approval requests"],
    ["league_registrations", "League registrations"],
    ["tournament_registrations", "Tournament registrations"],
    ["submitted_scorecards", "Submitted scorecards"],
    ["upcoming_league_nights", "Upcoming league nights"],
    ["upcoming_tournaments", "Upcoming tournaments"],
    ["scoring_discrepancies", "Scoring discrepancies"],
    ["staff_invitations", "Staff invitations"],
  ];

  return (
    <Card
      title="Notification preferences"
      body={
        emailDeliveryReady
          ? "Dashboard notifications are active. Email delivery is available when Resend is configured."
          : "Dashboard notifications are active. Email delivery is not enabled until Resend is configured — the email toggle stays off."
      }
    >
      <ul className="space-y-3">
        {toggles.map(([key, label]) => {
          const disabled = key === "email_enabled" && !emailDeliveryReady;
          return (
            <li key={key} className="flex items-center justify-between gap-3">
              <span className="text-sm text-foreground">{label}</span>
              <input
                type="checkbox"
                checked={Boolean(form[key])}
                disabled={disabled}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, [key]: e.target.checked }))
                }
              />
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        disabled={pending}
        onClick={() => onSave(form)}
        className="mt-4 inline-flex h-11 items-center rounded-xl bg-fairway px-4 text-sm font-semibold text-white disabled:opacity-50"
      >
        Save preferences
      </button>
    </Card>
  );
}

function SecuritySection({ activity }: { activity: ClubhouseActivityItem[] }) {
  return (
    <Card
      title="Security and activity"
      body="Important clubhouse actions are recorded with the authorized user and timestamp. Passwords and secrets are never shown."
    >
      {activity.length === 0 ? (
        <p className="text-sm text-muted-foreground">No activity recorded yet.</p>
      ) : (
        <ul className="divide-y divide-border">
          {activity.map((item) => (
            <li key={item.id} className="py-3">
              <p className="font-semibold text-foreground">{item.title}</p>
              <p className="text-sm text-muted-foreground">{item.summary}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {new Date(item.createdAt).toLocaleString()} · {item.activityType}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function LegalSection({ status }: { status: ManagerLegalStatusView }) {
  const termsVersion =
    status.activeTermsVersion ?? status.draftTermsVersion ?? "1.0";
  const privacyVersion =
    status.activePrivacyVersion ?? status.draftPrivacyVersion ?? "1.0";

  return (
    <div className="space-y-4">
      <Card
        title="Legal documents"
        body="Public drafts are available for review. Manager Hub acceptance is required only after FairCard activates Terms."
      >
        <ul className="space-y-3 text-sm">
          <li className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border px-4 py-3">
            <div>
              <p className="font-semibold text-foreground">
                Terms and Conditions
              </p>
              <p className="text-muted-foreground">
                Version {termsVersion}
                {status.termsStatus === "draft"
                  ? " · draft (not binding)"
                  : status.termsStatus === "active"
                    ? " · active"
                    : ""}
              </p>
            </div>
            <a
              href="/terms"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-fairway-dark underline-offset-2 hover:underline"
            >
              View Terms
            </a>
          </li>
          <li className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border px-4 py-3">
            <div>
              <p className="font-semibold text-foreground">Privacy Policy</p>
              <p className="text-muted-foreground">
                Version {privacyVersion}
                {status.privacyStatus === "draft"
                  ? " · draft (not binding)"
                  : status.privacyStatus === "active"
                    ? " · active"
                    : ""}
              </p>
            </div>
            <a
              href="/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-fairway-dark underline-offset-2 hover:underline"
            >
              View Privacy Policy
            </a>
          </li>
        </ul>
      </Card>

      <Card
        title="Your acceptance record"
        body="Acceptance is stored server-side with version and content hash. Historical records are never overwritten."
      >
        {status.activeTermsVersion ? (
          status.termsAccepted ? (
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="font-semibold text-foreground">
                  Accepted Terms version
                </dt>
                <dd className="text-muted-foreground">{status.activeTermsVersion}</dd>
              </div>
              <div>
                <dt className="font-semibold text-foreground">Accepted at (UTC)</dt>
                <dd className="text-muted-foreground">
                  {status.termsAcceptedAt
                    ? new Date(status.termsAcceptedAt).toISOString()
                    : "Recorded"}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="text-sm text-amber-900">
              Active Terms version {status.activeTermsVersion} requires
              acceptance. Complete the acceptance screen before using Manager
              Hub.
            </p>
          )
        ) : (
          <p className="text-sm text-muted-foreground">
            No active Terms version yet. Drafts are for owner review and do not
            block Hub access until activated.
          </p>
        )}
      </Card>

      <Card
        title="Contact and privacy requests"
        body="Questions about Terms, Privacy, data access, correction, or account deletion."
      >
        <p className="text-sm text-muted-foreground">
          Email{" "}
          <a
            href="mailto:admin@faircardgolf.com"
            className="font-semibold text-fairway-dark underline-offset-2 hover:underline"
          >
            admin@faircardgolf.com
          </a>
          . Acceptance of Terms is not marketing consent.
        </p>
      </Card>
    </div>
  );
}
