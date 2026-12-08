import { redirect } from "next/navigation";
import { clearSessionCookie, getSession } from "@/lib/auth";
import { isManagerEmailVerified } from "@/lib/auth/email-verification";

export const instant = false;

/**
 * Auth + email verification for all /dashboard routes.
 * Terms acceptance is enforced in the (hub) route group only so
 * /dashboard/legal/accept remains reachable.
 */
export default async function DashboardRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }

  const verified = await isManagerEmailVerified(session.id);
  if (!verified) {
    await clearSessionCookie();
    redirect(
      "/login?verified=0&message=" +
        encodeURIComponent(
          "Verify your email before accessing Manager Hub."
        )
    );
  }

  return children;
}
