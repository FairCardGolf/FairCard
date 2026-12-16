import { redirect } from "next/navigation";
import { PartnersPage } from "@/components/manager-hub/partners/partners-page";
import { getSession } from "@/lib/auth";
import {
  getPartnershipStatsForManager,
  listPartnershipsForManager,
} from "@/lib/partners/store";

export const instant = false;

export const metadata = {
  title: "Partners | FairCard Manager Hub",
};

export default async function DashboardPartnersPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  let stats = { total: 0, active: 0, uniqueGolfers: 0 };
  let partnerships: Awaited<ReturnType<typeof listPartnershipsForManager>> =
    [];
  try {
    [stats, partnerships] = await Promise.all([
      getPartnershipStatsForManager(session),
      listPartnershipsForManager(session),
    ]);
  } catch (error) {
    console.error("partners page:", error);
  }

  return (
    <PartnersPage
      courseName={session.course_name}
      stats={stats}
      partnerships={partnerships}
    />
  );
}
