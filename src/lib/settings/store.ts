import { createHash, randomBytes, randomUUID, timingSafeEqual } from "crypto";
import type { ManagerSession } from "@/lib/session";
import { getSupabaseAdmin, isSupabaseConfigured } from "@/lib/supabase";
import {
  assertManagerClubhouseAccess,
  resolveClubhouseForManager,
} from "@/lib/clubhouse/resolve";
import { recordClubhouseActivity } from "@/lib/clubhouse/activity";
import {
  allocateUniqueJoinCode,
  buildClubhouseJoinCodeCandidate,
  isValidCourseCodePrefix,
  normalizeJoinCodePrefix,
  suggestCourseCodePrefix,
} from "@/lib/join-codes";
import {
  computeCourseTotals,
  defaultHoles,
  validateCourseCard,
} from "@/lib/settings/course-math";
import { sanitizePublicImageUrl } from "@/lib/security/public-url";
import type {
  ClubhouseProfile,
  ClubhouseProfileInput,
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
import { hashPassword, verifyPassword } from "@/lib/auth/passwords";
import {
  OFFICIAL_APP_ORIGIN,
  resolveAppOrigin,
  sendManagerPasswordChangedEmail,
} from "@/lib/auth/password-reset";
import {
  buildEmailChangeConfirmUrl,
  sendManagerEmailChangeEmail,
} from "@/lib/auth/email-verification";
import { validateManagerPassword } from "@/lib/auth/password-policy";

function requireSupabase() {
  if (!isSupabaseConfigured()) {
    throw new Error("Database is not configured.");
  }
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Database is not configured.");
  return supabase;
}

function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function hashesEqual(a: string, b: string) {
  try {
    const left = Buffer.from(a, "utf8");
    const right = Buffer.from(b, "utf8");
    return left.length === right.length && timingSafeEqual(left, right);
  } catch {
    return false;
  }
}

export async function getClubhouseSettingsBundle(session: ManagerSession) {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) throw new Error("Clubhouse not found.");

  const supabase = requireSupabase();
  const { data: row, error } = await supabase
    .from("clubhouses")
    .select("*")
    .eq("id", clubhouse.id)
    .maybeSingle();
  if (error || !row) throw new Error("Could not load clubhouse settings.");

  const { count } = await supabase
    .from("clubhouse_memberships")
    .select("id", { count: "exact", head: true })
    .eq("clubhouse_id", clubhouse.id)
    .eq("status", "active");

  const profile: ClubhouseProfile = {
    id: String(row.id),
    name: String(row.name),
    logo_url: row.logo_url ? String(row.logo_url) : null,
    street_address: String(row.street_address ?? ""),
    city: String(row.city ?? ""),
    state: String(row.state ?? ""),
    postal_code: String(row.postal_code ?? ""),
    phone: String(row.phone ?? ""),
    email: String(row.email ?? ""),
    website: String(row.website ?? ""),
    timezone: String(row.timezone ?? "America/Chicago"),
    join_code: row.join_code ? String(row.join_code) : null,
    join_code_prefix: row.join_code_prefix
      ? String(row.join_code_prefix)
      : null,
    join_code_issued_at: row.join_code_issued_at
      ? String(row.join_code_issued_at)
      : null,
    member_count: count ?? 0,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };

  const suggestedPrefix =
    profile.join_code_prefix ||
    suggestCourseCodePrefix(profile.name || session.course_name);

  return { profile, suggestedPrefix };
}

export async function updateClubhouseProfile(
  session: ManagerSession,
  input: ClubhouseProfileInput
): Promise<ClubhouseProfile> {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) throw new Error("Clubhouse not found.");
  await assertManagerClubhouseAccess(session, clubhouse.id);

  const name = input.name.trim();
  if (!name) throw new Error("Clubhouse name is required.");

  const supabase = requireSupabase();
  const now = new Date().toISOString();
  const { error } = await supabase
    .from("clubhouses")
    .update({
      name,
      name_normalized: name.toLowerCase(),
      logo_url: sanitizePublicImageUrl(input.logo_url?.trim() || null),
      street_address: input.street_address.trim(),
      city: input.city.trim(),
      state: input.state.trim().toUpperCase().slice(0, 2),
      postal_code: input.postal_code.trim(),
      phone: input.phone.trim(),
      email: input.email.trim(),
      website: input.website.trim(),
      timezone: input.timezone.trim() || "America/Chicago",
      updated_at: now,
    })
    .eq("id", clubhouse.id);
  if (error) {
    console.error("updateClubhouseProfile:", error);
    throw new Error("Could not save clubhouse information.");
  }

  // Keep manager course_name display in sync, never change join_code
  await supabase
    .from("managers")
    .update({ course_name: name, updated_at: now })
    .eq("id", session.id);

  await recordClubhouseActivity(clubhouse.id, {
    activityType: "clubhouse_updated",
    title: "Clubhouse information updated",
    summary: `${session.username} updated clubhouse profile details.`,
    managerId: session.id,
    href: "/dashboard/settings",
  });

  const bundle = await getClubhouseSettingsBundle({
    ...session,
    course_name: name,
  });
  return bundle.profile;
}

/**
 * Issue the permanent clubhouse join code once.
 * Prefix may be customized only before issuance. Never regenerates.
 */
export async function issueClubhouseJoinCode(
  session: ManagerSession,
  prefixInput: string
): Promise<string> {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) throw new Error("Clubhouse not found.");
  await assertManagerClubhouseAccess(session, clubhouse.id);

  const supabase = requireSupabase();
  const { data: row } = await supabase
    .from("clubhouses")
    .select("join_code, join_code_prefix")
    .eq("id", clubhouse.id)
    .maybeSingle();

  if (row?.join_code) {
    throw new Error(
      "This clubhouse already has a permanent join code. It cannot be changed."
    );
  }

  const prefix = normalizeJoinCodePrefix(prefixInput);
  if (!isValidCourseCodePrefix(prefix)) {
    throw new Error("Prefix must be exactly three letters.");
  }

  const code = await allocateUniqueJoinCode({
    codeType: "clubhouse",
    ownerTable: "clubhouses",
    ownerId: clubhouse.id,
    buildCandidate: () => buildClubhouseJoinCodeCandidate(prefix),
  });

  const now = new Date().toISOString();
  const { error } = await supabase
    .from("clubhouses")
    .update({
      join_code: code,
      join_code_prefix: prefix,
      join_code_issued_at: now,
      updated_at: now,
    })
    .eq("id", clubhouse.id)
    .is("join_code", null);

  if (error) {
    console.error("issueClubhouseJoinCode:", error);
    throw new Error("Could not issue the clubhouse join code.");
  }

  await recordClubhouseActivity(clubhouse.id, {
    activityType: "clubhouse_updated",
    title: "Clubhouse join code issued",
    summary: `Permanent clubhouse join code ${code} issued.`,
    managerId: session.id,
    href: "/dashboard/settings",
  });

  return code;
}

export async function getPrimaryCourseLayout(
  session: ManagerSession
): Promise<CourseLayoutBundle | null> {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) return null;
  const supabase = requireSupabase();

  const { data: layout } = await supabase
    .from("course_layouts")
    .select("*")
    .eq("clubhouse_id", clubhouse.id)
    .order("is_primary", { ascending: false })
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!layout) return null;

  const [{ data: holes }, { data: tees }] = await Promise.all([
    supabase
      .from("course_holes")
      .select("*")
      .eq("layout_id", layout.id)
      .order("hole_number", { ascending: true }),
    supabase
      .from("course_tees")
      .select("*")
      .eq("layout_id", layout.id)
      .order("sort_order", { ascending: true }),
  ]);

  const teeIds = (tees ?? []).map((t) => String(t.id));
  const holeIds = (holes ?? []).map((h) => String(h.id));

  const [{ data: yardages }, { data: ratings }] = await Promise.all([
    teeIds.length && holeIds.length
      ? supabase
          .from("course_tee_yardages")
          .select("*")
          .in("tee_id", teeIds)
          .in("hole_id", holeIds)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    teeIds.length
      ? supabase
          .from("course_tee_ratings")
          .select("*")
          .in("tee_id", teeIds)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
  ]);

  const yardageMap = new Map<string, number>();
  for (const y of yardages ?? []) {
    yardageMap.set(`${y.tee_id}:${y.hole_id}`, Number(y.yardage));
  }

  const ratingByTee = new Map<string, Record<string, unknown>>();
  for (const r of ratings ?? []) {
    if (String(r.rating_category) === "all") {
      ratingByTee.set(String(r.tee_id), r as Record<string, unknown>);
    }
  }

  const teeInputs: CourseTeeInput[] = (tees ?? []).map((t) => {
    const rating = ratingByTee.get(String(t.id));
    return {
      id: String(t.id),
      name: String(t.name),
      color: String(t.color ?? "#64748b"),
      sort_order: Number(t.sort_order ?? 0),
      gender_category: (t.gender_category ?? "all") as CourseTeeInput["gender_category"],
      course_rating:
        rating?.course_rating == null ? null : Number(rating.course_rating),
      slope_rating:
        rating?.slope_rating == null ? null : Number(rating.slope_rating),
      front_course_rating:
        rating?.front_course_rating == null
          ? null
          : Number(rating.front_course_rating),
      front_slope_rating:
        rating?.front_slope_rating == null
          ? null
          : Number(rating.front_slope_rating),
      back_course_rating:
        rating?.back_course_rating == null
          ? null
          : Number(rating.back_course_rating),
      back_slope_rating:
        rating?.back_slope_rating == null
          ? null
          : Number(rating.back_slope_rating),
    };
  });

  const holeRows: CourseHoleRow[] = (holes ?? []).map((h) => {
    const yardagesForHole: Record<string, number | null> = {};
    for (const tee of teeInputs) {
      const key = tee.id!;
      const value = yardageMap.get(`${key}:${h.id}`);
      yardagesForHole[key] = value ?? null;
    }
    return {
      hole_number: Number(h.hole_number),
      name: String(h.name ?? ""),
      par: Number(h.par),
      stroke_index: Number(h.stroke_index),
      yardages: yardagesForHole,
    };
  });

  return {
    layout: {
      id: String(layout.id),
      name: String(layout.name),
      holes: Number(layout.holes) as 9 | 18,
      is_primary: Boolean(layout.is_primary),
      notes: String(layout.notes ?? ""),
    },
    tees: teeInputs,
    holes: holeRows,
    totals: computeCourseTotals(holeRows, teeInputs),
  };
}

export async function saveCourseConfiguration(
  session: ManagerSession,
  input: {
    layoutName: string;
    holesCount: 9 | 18;
    notes?: string;
    tees: CourseTeeInput[];
    holes: CourseHoleRow[];
  }
): Promise<CourseLayoutBundle> {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) throw new Error("Clubhouse not found.");
  await assertManagerClubhouseAccess(session, clubhouse.id);

  const validationError = validateCourseCard({
    holesCount: input.holesCount,
    holes: input.holes,
    tees: input.tees,
  });
  if (validationError) throw new Error(validationError);

  const supabase = requireSupabase();
  const now = new Date().toISOString();

  let layoutId: string | null = null;
  const { data: existing } = await supabase
    .from("course_layouts")
    .select("id")
    .eq("clubhouse_id", clubhouse.id)
    .eq("is_primary", true)
    .maybeSingle();

  if (existing?.id) {
    layoutId = String(existing.id);
    const { error } = await supabase
      .from("course_layouts")
      .update({
        name: input.layoutName.trim() || "Main Course",
        holes: input.holesCount,
        notes: input.notes?.trim() ?? "",
        updated_at: now,
      })
      .eq("id", layoutId);
    if (error) throw new Error("Could not update course layout.");
  } else {
    layoutId = randomUUID();
    const { error } = await supabase.from("course_layouts").insert({
      id: layoutId,
      clubhouse_id: clubhouse.id,
      name: input.layoutName.trim() || "Main Course",
      holes: input.holesCount,
      is_primary: true,
      notes: input.notes?.trim() ?? "",
    });
    if (error) {
      console.error("saveCourseConfiguration layout:", error);
      throw new Error("Could not create course layout.");
    }
  }

  // Replace holes / tees for this layout (snapshot taken first)
  const current = await getPrimaryCourseLayout(session);
  if (current) {
    await supabase.from("course_config_snapshots").insert({
      clubhouse_id: clubhouse.id,
      layout_id: layoutId,
      source: "pre_save",
      snapshot_json: current,
      created_by_manager_id: session.id,
    });
  }

  await supabase.from("course_holes").delete().eq("layout_id", layoutId);
  await supabase.from("course_tees").delete().eq("layout_id", layoutId);

  const holeIdByNumber = new Map<number, string>();
  const holeInserts = input.holes.map((h) => {
    const id = randomUUID();
    holeIdByNumber.set(h.hole_number, id);
    return {
      id,
      layout_id: layoutId,
      hole_number: h.hole_number,
      name: h.name.trim(),
      par: h.par,
      stroke_index: h.stroke_index,
    };
  });
  const { error: holesError } = await supabase
    .from("course_holes")
    .insert(holeInserts);
  if (holesError) {
    console.error("saveCourseConfiguration holes:", holesError);
    throw new Error("Could not save hole setup.");
  }

  const teeIdByKey = new Map<string, string>();
  const teeInserts = input.tees.map((t, idx) => {
    const id = randomUUID();
    const key = t.id ?? t.name;
    teeIdByKey.set(key, id);
    return {
      id,
      layout_id: layoutId,
      name: t.name.trim(),
      color: t.color || "#64748b",
      sort_order: t.sort_order ?? idx,
      gender_category: t.gender_category || "all",
    };
  });
  const { error: teesError } = await supabase
    .from("course_tees")
    .insert(teeInserts);
  if (teesError) {
    console.error("saveCourseConfiguration tees:", teesError);
    throw new Error("Could not save tee boxes.");
  }

  const yardageRows: Array<{
    id: string;
    tee_id: string;
    hole_id: string;
    yardage: number;
  }> = [];
  const ratingRows: Array<Record<string, unknown>> = [];

  for (const tee of input.tees) {
    const key = tee.id ?? tee.name;
    const teeId = teeIdByKey.get(key)!;
    for (const hole of input.holes) {
      const holeId = holeIdByNumber.get(hole.hole_number)!;
      const yardage = hole.yardages[key];
      if (yardage == null) continue;
      yardageRows.push({
        id: randomUUID(),
        tee_id: teeId,
        hole_id: holeId,
        yardage,
      });
    }
    ratingRows.push({
      id: randomUUID(),
      tee_id: teeId,
      rating_category: "all",
      course_rating: tee.course_rating,
      slope_rating: tee.slope_rating,
      front_course_rating: tee.front_course_rating,
      front_slope_rating: tee.front_slope_rating,
      back_course_rating: tee.back_course_rating,
      back_slope_rating: tee.back_slope_rating,
    });
  }

  if (yardageRows.length) {
    const { error } = await supabase
      .from("course_tee_yardages")
      .insert(yardageRows);
    if (error) throw new Error("Could not save tee yardages.");
  }
  if (ratingRows.length) {
    const { error } = await supabase
      .from("course_tee_ratings")
      .insert(ratingRows);
    if (error) throw new Error("Could not save course ratings.");
  }

  const saved = await getPrimaryCourseLayout(session);
  if (!saved) throw new Error("Course saved but could not be reloaded.");

  await supabase.from("course_config_snapshots").insert({
    clubhouse_id: clubhouse.id,
    layout_id: layoutId,
    source: "manual_save",
    snapshot_json: saved,
    created_by_manager_id: session.id,
  });

  await recordClubhouseActivity(clubhouse.id, {
    activityType: "course_updated",
    title: "Course configuration saved",
    summary: `${saved.layout.holes}-hole layout with ${saved.tees.length} tee box(es).`,
    managerId: session.id,
    href: "/dashboard/settings?tab=course",
  });

  return saved;
}

export async function listConfiguredTees(session: ManagerSession): Promise<
  Array<{ id: string; name: string; color: string; slope: number | null; rating: number | null }>
> {
  const layout = await getPrimaryCourseLayout(session);
  if (!layout) return [];
  return layout.tees.map((t) => ({
    id: t.id ?? t.name,
    name: t.name,
    color: t.color,
    slope: t.slope_rating,
    rating: t.course_rating,
  }));
}

export async function getCompetitionDefaults(
  session: ManagerSession
): Promise<CompetitionDefaults> {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) throw new Error("Clubhouse not found.");
  const supabase = requireSupabase();
  const { data } = await supabase
    .from("clubhouse_competition_defaults")
    .select("*")
    .eq("clubhouse_id", clubhouse.id)
    .maybeSingle();

  if (!data) {
    return {
      tee_interval_minutes: 7,
      default_group_size: 4,
      default_tee_id: null,
      default_start_time: "08:00",
      default_holes: 18,
      start_style: "tee_times",
      pairing_mode: "manual",
      scoring_basis: "net",
      handicap_allowance_pct: 95,
    };
  }

  return {
    tee_interval_minutes: Number(data.tee_interval_minutes),
    default_group_size: Number(data.default_group_size),
    default_tee_id: data.default_tee_id ? String(data.default_tee_id) : null,
    default_start_time: String(data.default_start_time ?? "08:00"),
    default_holes: Number(data.default_holes) as 9 | 18,
    start_style: data.start_style as CompetitionDefaults["start_style"],
    pairing_mode: data.pairing_mode as CompetitionDefaults["pairing_mode"],
    scoring_basis: data.scoring_basis as CompetitionDefaults["scoring_basis"],
    handicap_allowance_pct: Number(data.handicap_allowance_pct),
  };
}

export async function saveCompetitionDefaults(
  session: ManagerSession,
  input: CompetitionDefaults
): Promise<void> {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) throw new Error("Clubhouse not found.");
  await assertManagerClubhouseAccess(session, clubhouse.id);
  const supabase = requireSupabase();
  const { error } = await supabase.from("clubhouse_competition_defaults").upsert(
    {
      clubhouse_id: clubhouse.id,
      ...input,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "clubhouse_id" }
  );
  if (error) {
    console.error("saveCompetitionDefaults:", error);
    throw new Error("Could not save competition defaults.");
  }
}

export async function listStaff(
  session: ManagerSession
): Promise<{ members: StaffMember[]; invitations: StaffInvitation[]; myRole: string }> {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) throw new Error("Clubhouse not found.");
  const supabase = requireSupabase();

  const { data: links } = await supabase
    .from("clubhouse_managers")
    .select("id, manager_id, role, created_at")
    .eq("clubhouse_id", clubhouse.id)
    .order("created_at", { ascending: true });

  const managerIds = (links ?? []).map((l) => String(l.manager_id));
  const { data: managers } = managerIds.length
    ? await supabase
        .from("managers")
        .select("id, username, email, first_name, last_name")
        .in("id", managerIds)
    : { data: [] as Record<string, unknown>[] };

  const byId = new Map(
    (managers ?? []).map((m) => [String(m.id), m as Record<string, unknown>])
  );

  const members: StaffMember[] = (links ?? []).map((l) => {
    const m = byId.get(String(l.manager_id));
    return {
      id: String(l.id),
      managerId: String(l.manager_id),
      role: String(l.role) as StaffMember["role"],
      email: String(m?.email ?? ""),
      username: String(m?.username ?? ""),
      firstName: String(m?.first_name ?? ""),
      lastName: String(m?.last_name ?? ""),
      createdAt: String(l.created_at),
    };
  });

  const myRole =
    members.find((m) => m.managerId === session.id)?.role ?? "readonly";

  const { data: invites } = await supabase
    .from("clubhouse_staff_invitations")
    .select("id, email, role, status, created_at, expires_at")
    .eq("clubhouse_id", clubhouse.id)
    .eq("status", "pending")
    .order("created_at", { ascending: false });

  const invitations: StaffInvitation[] = (invites ?? []).map((i) => ({
    id: String(i.id),
    email: String(i.email),
    role: String(i.role) as StaffRole,
    status: String(i.status),
    createdAt: String(i.created_at),
    expiresAt: String(i.expires_at),
  }));

  return { members, invitations, myRole };
}

export async function inviteStaff(
  session: ManagerSession,
  _email: string,
  _role: StaffRole
): Promise<void> {
  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) throw new Error("Clubhouse not found.");
  const { myRole } = await listStaff(session);
  if (myRole !== "owner") {
    throw new Error("Only the clubhouse owner can invite staff.");
  }
  // Invitations stored a token_hash but never emailed an accept URL. Keep the
  // feature closed until a complete accept flow ships (avoids silent lockout).
  throw new Error(
    "Email staff invitations are not available yet. Ask the teammate to create a Manager Hub account, then grant them access from Active staff once they join this clubhouse."
  );
}

export async function updateStaffRole(
  session: ManagerSession,
  linkId: string,
  role: StaffRole
): Promise<void> {
  const { myRole, members } = await listStaff(session);
  if (myRole !== "owner") {
    throw new Error("Only the clubhouse owner can change staff permissions.");
  }
  const target = members.find((m) => m.id === linkId);
  if (!target) throw new Error("Staff member not found.");
  if (target.role === "owner" && role !== "owner") {
    const owners = members.filter((m) => m.role === "owner");
    if (owners.length <= 1) {
      throw new Error(
        "Cannot remove the final clubhouse owner without a secure ownership transfer."
      );
    }
  }
  if (role === "owner" && target.role !== "owner") {
    throw new Error(
      "Ownership transfer requires a dedicated secure transfer process."
    );
  }

  const clubhouse = await resolveClubhouseForManager(session);
  const supabase = requireSupabase();
  const { error } = await supabase
    .from("clubhouse_managers")
    .update({ role, updated_at: new Date().toISOString() })
    .eq("id", linkId)
    .eq("clubhouse_id", clubhouse!.id);
  if (error) throw new Error("Could not update staff role.");

  await recordClubhouseActivity(clubhouse!.id, {
    activityType: "staff_permission_changed",
    title: "Staff permission updated",
    summary: `${target.email} set to ${role}.`,
    managerId: session.id,
    href: "/dashboard/settings?tab=staff",
  });
}

export async function revokeStaff(
  session: ManagerSession,
  linkId: string
): Promise<void> {
  const { myRole, members } = await listStaff(session);
  if (myRole !== "owner") {
    throw new Error("Only the clubhouse owner can revoke staff access.");
  }
  const target = members.find((m) => m.id === linkId);
  if (!target) throw new Error("Staff member not found.");
  if (target.managerId === session.id) {
    throw new Error("You cannot revoke your own access.");
  }
  if (target.role === "owner") {
    const owners = members.filter((m) => m.role === "owner");
    if (owners.length <= 1) {
      throw new Error(
        "Cannot remove the final clubhouse owner without a secure ownership transfer."
      );
    }
  }

  const clubhouse = await resolveClubhouseForManager(session);
  const supabase = requireSupabase();
  const { error } = await supabase
    .from("clubhouse_managers")
    .delete()
    .eq("id", linkId)
    .eq("clubhouse_id", clubhouse!.id);
  if (error) throw new Error("Could not revoke staff access.");

  // Clear stale clubhouse pointer so resolveClubhouseForManager cannot
  // treat the revoked staff member as still belonging to this clubhouse.
  await supabase
    .from("managers")
    .update({
      clubhouse_id: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", target.managerId)
    .eq("clubhouse_id", clubhouse!.id);

  await recordClubhouseActivity(clubhouse!.id, {
    activityType: "staff_permission_changed",
    title: "Staff access revoked",
    summary: `Revoked access for ${target.email}.`,
    managerId: session.id,
    href: "/dashboard/settings?tab=staff",
  });
}

export async function getManagerAccount(
  session: ManagerSession
): Promise<ManagerAccount> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from("managers")
    .select(
      "id, username, email, first_name, last_name, profile_image_url, pending_email"
    )
    .eq("id", session.id)
    .maybeSingle();
  if (error || !data) throw new Error("Could not load account.");
  return {
    id: String(data.id),
    username: String(data.username),
    email: String(data.email),
    firstName: String(data.first_name ?? ""),
    lastName: String(data.last_name ?? ""),
    profileImageUrl: data.profile_image_url
      ? String(data.profile_image_url)
      : null,
    pendingEmail: data.pending_email ? String(data.pending_email) : null,
  };
}

export async function updateManagerProfile(
  session: ManagerSession,
  input: {
    firstName: string;
    lastName: string;
    profileImageUrl?: string | null;
  }
): Promise<ManagerAccount> {
  const supabase = requireSupabase();
  const { error } = await supabase
    .from("managers")
    .update({
      first_name: input.firstName.trim(),
      last_name: input.lastName.trim(),
      profile_image_url: sanitizePublicImageUrl(
        input.profileImageUrl?.trim() || null
      ),
      updated_at: new Date().toISOString(),
    })
    .eq("id", session.id);
  if (error) throw new Error("Could not update profile.");

  const clubhouse = await resolveClubhouseForManager(session);
  if (clubhouse) {
    await recordClubhouseActivity(clubhouse.id, {
      activityType: "account_security_changed",
      title: "Manager profile updated",
      summary: "Name or profile picture changed.",
      managerId: session.id,
      href: "/dashboard/settings?tab=account",
    });
  }
  return getManagerAccount(session);
}

export async function requestManagerEmailChange(
  session: ManagerSession,
  newEmail: string,
  currentPassword: string
): Promise<{ verificationSent: boolean }> {
  const supabase = requireSupabase();
  const { data } = await supabase
    .from("managers")
    .select("password_hash, email, first_name, last_name")
    .eq("id", session.id)
    .maybeSingle();
  if (!data || !(await verifyPassword(currentPassword, data.password_hash))) {
    throw new Error("Current password is incorrect.");
  }
  const email = newEmail.trim().toLowerCase();
  if (!email.includes("@")) throw new Error("Enter a valid email address.");
  if (email === String(data.email).toLowerCase()) {
    throw new Error("That is already your email address.");
  }

  const token = randomBytes(32).toString("hex");
  const { error } = await supabase
    .from("managers")
    .update({
      pending_email: email,
      pending_email_token_hash: sha256(token),
      pending_email_expires_at: new Date(
        Date.now() + 24 * 60 * 60 * 1000
      ).toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", session.id);
  if (error) {
    if (error.code === "23505") {
      throw new Error("That email is already registered.");
    }
    throw new Error("Could not start email change.");
  }

  const originRequest = new Request(
    process.env.APP_URL?.trim() ||
      process.env.NEXT_PUBLIC_APP_URL?.trim() ||
      OFFICIAL_APP_ORIGIN
  );
  // Touch resolveAppOrigin so APP_URL / production origin win over VERCEL_URL.
  void resolveAppOrigin(originRequest);
  const confirmUrl = buildEmailChangeConfirmUrl(originRequest, token);
  const emailResult = await sendManagerEmailChangeEmail({
    email,
    firstName: String(data.first_name ?? ""),
    lastName: String(data.last_name ?? ""),
    confirmUrl,
  });
  const verificationSent = emailResult.sent;

  const clubhouse = await resolveClubhouseForManager(session);
  if (clubhouse) {
    await recordClubhouseActivity(clubhouse.id, {
      activityType: "account_security_changed",
      title: "Email change requested",
      summary: verificationSent
        ? "Verification email sent to the new address."
        : "Pending email saved. Configure Resend to send verification messages.",
      managerId: session.id,
      href: "/dashboard/settings?tab=account",
    });
  }

  // Never log plaintext email-change tokens.
  if (!verificationSent) {
    console.info(
      "[email-change] pending email stored hashed; configure Resend to deliver verification mail"
    );
  }

  return { verificationSent };
}

export async function confirmManagerEmailChange(
  session: ManagerSession,
  token: string
): Promise<ManagerSession> {
  const supabase = requireSupabase();
  const { data } = await supabase
    .from("managers")
    .select(
      "id, username, email, course_name, first_name, last_name, session_version, pending_email, pending_email_token_hash, pending_email_expires_at"
    )
    .eq("id", session.id)
    .maybeSingle();
  if (!data?.pending_email || !data.pending_email_token_hash) {
    throw new Error("No pending email change.");
  }
  if (
    data.pending_email_expires_at &&
    new Date(String(data.pending_email_expires_at)).getTime() < Date.now()
  ) {
    throw new Error("Verification link expired. Request a new email change.");
  }
  if (!hashesEqual(sha256(token), String(data.pending_email_token_hash))) {
    throw new Error("Invalid verification token.");
  }

  const newEmail = String(data.pending_email);
  const nextVersion = Number(data.session_version ?? 1) + 1;
  const { error } = await supabase
    .from("managers")
    .update({
      email: newEmail,
      pending_email: null,
      pending_email_token_hash: null,
      pending_email_expires_at: null,
      session_version: nextVersion,
      updated_at: new Date().toISOString(),
    })
    .eq("id", session.id);
  if (error) {
    if (error.code === "23505") {
      throw new Error("That email is already registered.");
    }
    throw new Error("Could not confirm email change.");
  }

  return {
    id: String(data.id),
    username: String(data.username),
    email: newEmail,
    course_name: String(data.course_name),
    first_name: String(data.first_name ?? ""),
    last_name: String(data.last_name ?? ""),
    session_version: nextVersion,
  };
}

/** Confirm pending email change from the emailed one-click link (token only). */
export async function confirmManagerEmailChangeByToken(token: string) {
  const supabase = requireSupabase();
  const tokenHash = sha256(token);
  const { data } = await supabase
    .from("managers")
    .select(
      "id, username, email, course_name, first_name, last_name, session_version, pending_email, pending_email_token_hash, pending_email_expires_at"
    )
    .eq("pending_email_token_hash", tokenHash)
    .maybeSingle();
  if (!data?.pending_email || !data.pending_email_token_hash) {
    throw new Error("This email-change link is invalid or has already been used.");
  }
  if (
    data.pending_email_expires_at &&
    new Date(String(data.pending_email_expires_at)).getTime() < Date.now()
  ) {
    throw new Error("Verification link expired. Request a new email change.");
  }
  if (!hashesEqual(tokenHash, String(data.pending_email_token_hash))) {
    throw new Error("This email-change link is invalid or has already been used.");
  }

  const newEmail = String(data.pending_email);
  const nextVersion = Number(data.session_version ?? 1) + 1;
  const { error } = await supabase
    .from("managers")
    .update({
      email: newEmail,
      pending_email: null,
      pending_email_token_hash: null,
      pending_email_expires_at: null,
      session_version: nextVersion,
      updated_at: new Date().toISOString(),
    })
    .eq("id", data.id)
    .eq("pending_email_token_hash", tokenHash);
  if (error) {
    if (error.code === "23505") {
      throw new Error("That email is already registered.");
    }
    throw new Error("Could not confirm email change.");
  }

  return {
    id: String(data.id),
    username: String(data.username),
    email: newEmail,
    course_name: String(data.course_name),
    first_name: String(data.first_name ?? ""),
    last_name: String(data.last_name ?? ""),
    session_version: nextVersion,
  };
}

export async function changeManagerPassword(
  session: ManagerSession,
  currentPassword: string,
  newPassword: string,
  confirmPassword: string
): Promise<ManagerSession> {
  const policyError = validateManagerPassword(newPassword);
  if (policyError) throw new Error(policyError);
  if (newPassword !== confirmPassword) {
    throw new Error("New password and confirmation do not match.");
  }
  const supabase = requireSupabase();
  const { data } = await supabase
    .from("managers")
    .select(
      "password_hash, session_version, email, username, first_name, last_name, course_name"
    )
    .eq("id", session.id)
    .maybeSingle();
  if (!data || !(await verifyPassword(currentPassword, data.password_hash))) {
    throw new Error("Current password is incorrect.");
  }
  const password_hash = await hashPassword(newPassword);
  const now = new Date().toISOString();
  const nextVersion = Number(data.session_version ?? 1) + 1;
  const { error } = await supabase
    .from("managers")
    .update({
      password_hash,
      session_version: nextVersion,
      password_changed_at: now,
      updated_at: now,
    })
    .eq("id", session.id);
  if (error) throw new Error("Could not update password.");

  await supabase
    .from("manager_password_reset_tokens")
    .update({ used_at: now })
    .eq("manager_id", session.id)
    .is("used_at", null);

  await sendManagerPasswordChangedEmail({
    email: String(data.email ?? session.email),
    username: String(data.username ?? session.username),
    firstName: String(data.first_name ?? session.first_name ?? ""),
    lastName: String(data.last_name ?? session.last_name ?? ""),
  });

  const clubhouse = await resolveClubhouseForManager(session);
  if (clubhouse) {
    await recordClubhouseActivity(clubhouse.id, {
      activityType: "account_security_changed",
      title: "Password changed",
      summary: "Manager password was updated.",
      managerId: session.id,
      href: "/dashboard/settings?tab=security",
    });
  }

  return {
    ...session,
    username: String(data.username ?? session.username),
    email: String(data.email ?? session.email),
    course_name: String(data.course_name ?? session.course_name),
    first_name: String(data.first_name ?? session.first_name ?? ""),
    last_name: String(data.last_name ?? session.last_name ?? ""),
    session_version: nextVersion,
  };
}

export async function getNotificationPreferences(
  session: ManagerSession
): Promise<NotificationPreferences> {
  const supabase = requireSupabase();
  const { data } = await supabase
    .from("manager_notification_preferences")
    .select("*")
    .eq("manager_id", session.id)
    .maybeSingle();

  if (!data) {
    return {
      dashboard_enabled: true,
      email_enabled: false,
      new_clubhouse_members: true,
      handicap_approvals: true,
      league_registrations: true,
      tournament_registrations: true,
      submitted_scorecards: true,
      upcoming_league_nights: true,
      upcoming_tournaments: true,
      scoring_discrepancies: true,
      staff_invitations: true,
    };
  }

  return {
    dashboard_enabled: Boolean(data.dashboard_enabled),
    email_enabled: Boolean(data.email_enabled),
    new_clubhouse_members: Boolean(data.new_clubhouse_members),
    handicap_approvals: Boolean(data.handicap_approvals),
    league_registrations: Boolean(data.league_registrations),
    tournament_registrations: Boolean(data.tournament_registrations),
    submitted_scorecards: Boolean(data.submitted_scorecards),
    upcoming_league_nights: Boolean(data.upcoming_league_nights),
    upcoming_tournaments: Boolean(data.upcoming_tournaments),
    scoring_discrepancies: Boolean(data.scoring_discrepancies),
    staff_invitations: Boolean(data.staff_invitations),
  };
}

export async function saveNotificationPreferences(
  session: ManagerSession,
  input: NotificationPreferences
): Promise<void> {
  const supabase = requireSupabase();
  // Email channel stays off until Resend delivery is wired end-to-end.
  const emailReady = Boolean(process.env.RESEND_API_KEY);
  const { error } = await supabase
    .from("manager_notification_preferences")
    .upsert(
      {
        manager_id: session.id,
        ...input,
        email_enabled: emailReady ? input.email_enabled : false,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "manager_id" }
    );
  if (error) throw new Error("Could not save notification preferences.");
}

export { defaultHoles };
