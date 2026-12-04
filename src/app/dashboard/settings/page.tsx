import { redirect } from "next/navigation";
import { ClubhouseSettings } from "@/components/manager-hub/clubhouse-settings";
import { getSession } from "@/lib/auth";
import { getManagerCourseCodePrefix } from "@/lib/leagues/store";

export const instant = false;

export const metadata = { title: "Settings | FairCard Manager Hub" };

export default async function SettingsPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  let prefix = "";
  try {
    prefix = await getManagerCourseCodePrefix(session);
  } catch {
    prefix = "";
  }

  return (
    <ClubhouseSettings
      courseName={session.course_name}
      initialPrefix={prefix}
    />
  );
}
