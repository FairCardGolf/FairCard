import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { requireVerifiedManager } from "@/lib/auth/require-manager";
import { resolveClubhouseForManager } from "@/lib/clubhouse/resolve";
import { RegisterClubhouseForm } from "@/components/manager-hub/register-clubhouse-form";

export const instant = false;

export const metadata = {
  title: "Register Clubhouse | FairCard Manager Hub",
  robots: { index: false, follow: false },
};

/**
 * Explicit clubhouse registration for verified managers with no membership.
 * Revoked staff land here instead of automatically receiving a clubhouse.
 */
export default async function RegisterClubhousePage() {
  const session = await getSession();
  if (!session) redirect("/login");

  try {
    await requireVerifiedManager({ skipTermsGate: true });
  } catch {
    redirect("/login");
  }

  const existing = await resolveClubhouseForManager(session);
  if (existing) redirect("/dashboard");

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center bg-background px-4 py-16">
      <p className="text-xs font-semibold tracking-[0.2em] text-[#C41236]">
        MANAGER HUB
      </p>
      <h1 className="mt-3 font-[family-name:var(--font-serif)] text-3xl text-[#181818]">
        Register your clubhouse
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-[#181818]/75">
        Your account is not linked to a clubhouse. Create a new dedicated
        clubhouse to continue. This never joins an existing course by name.
      </p>
      <div className="mt-8">
        <RegisterClubhouseForm defaultCourseName={session.course_name} />
      </div>
    </main>
  );
}
