import { redirect } from "next/navigation";
import { HandicapsPage } from "@/components/manager-hub/handicaps/handicaps-page";
import { getSession } from "@/lib/auth";
import { listPendingHandicapReviews } from "@/lib/clubhouse/golfers";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { listGuestGolfersForManager } from "@/lib/guests/store";
import {
  getHandicapsSummary,
  listActiveHandicapLocks,
  listHandicapGolfers,
  listHandicapProcessingIssues,
} from "@/lib/handicaps/hub-store";
import { getSupabaseAdmin } from "@/lib/supabase";

export const instant = false;

export const metadata = {
  title: "Handicaps | FairCard Manager Hub",
};

export default async function HandicapsDashboardPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const clubhouse = await resolveClubhouseForManager(session);
  if (!clubhouse) redirect("/dashboard");

  const [summary, { rows: golfers }, pendingReviews, locks, issues, guests] =
    await Promise.all([
      getHandicapsSummary(session),
      listHandicapGolfers(session, { limit: 200 }),
      listPendingHandicapReviews(session),
      listActiveHandicapLocks(session),
      listHandicapProcessingIssues(session),
      listGuestGolfersForManager(session, { includeArchived: false }).catch(
        () => []
      ),
    ]);

  const supabase = getSupabaseAdmin();
  let history: Array<{
    id: string;
    changedAt: string;
    golferName: string;
    previous: number | null;
    next: number;
    source: string;
    reason: string;
    managerId: string | null;
  }> = [];

  if (supabase) {
    const { data } = await supabase
      .from("handicap_history")
      .select(
        "id, golfer_id, previous_handicap, new_handicap, changed_at, source, reason, manager_id"
      )
      .eq("clubhouse_id", clubhouse.id)
      .order("changed_at", { ascending: false })
      .limit(100);
    for (const row of data ?? []) {
      const { data: g } = await supabase
        .from("golfers")
        .select("first_name, last_name")
        .eq("id", row.golfer_id)
        .maybeSingle();
      history.push({
        id: String(row.id),
        changedAt: String(row.changed_at),
        golferName: g
          ? `${g.first_name} ${g.last_name}`
          : String(row.golfer_id),
        previous:
          row.previous_handicap == null
            ? null
            : Number(row.previous_handicap),
        next: Number(row.new_handicap),
        source: String(row.source),
        reason: String(row.reason ?? ""),
        managerId: row.manager_id ? String(row.manager_id) : null,
      });
    }
  }

  return (
    <div className="mx-auto max-w-7xl">
      <HandicapsPage
        summary={summary}
        golfers={golfers}
        pendingReviews={pendingReviews}
        locks={locks}
        issues={issues}
        history={history}
        guests={guests}
        clubhouseName={clubhouse.name}
      />
    </div>
  );
}
