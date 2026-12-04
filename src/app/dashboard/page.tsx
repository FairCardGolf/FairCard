import Link from "next/link";
import { redirect } from "next/navigation";
import { BrandLogo } from "@/components/brand-logo";
import { LogoutButton } from "@/components/logout-button";
import { getSession } from "@/lib/auth";

export const instant = false;

export const metadata = {
  title: "Manager Dashboard | FairCard",
  description: "FairCard manager dashboard for your golf course.",
};

export default async function DashboardPage() {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }

  return (
    <div className="flex min-h-full flex-1 flex-col bg-mist">
      <header className="border-b border-border bg-white">
        <div className="mx-auto flex h-[4.25rem] max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" aria-label="FairCard home">
            <BrandLogo priority />
          </Link>
          <LogoutButton />
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-12 sm:px-6 sm:py-16">
        <div className="rounded-3xl border border-border bg-white p-8 shadow-sm shadow-fairway-dark/5 sm:p-10">
          <p className="text-sm font-semibold uppercase tracking-wider text-fairway">
            Manager dashboard
          </p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-fairway-dark sm:text-4xl">
            Welcome, {session.course_name}
          </h1>
          <p className="mt-3 max-w-xl text-base leading-relaxed text-muted-foreground">
            You&apos;re signed in as{" "}
            <span className="font-semibold text-fairway-dark">
              {session.username}
            </span>
            . League tools for your course will show up here next.
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <LogoutButton />
            <Link
              href="/"
              className="inline-flex h-11 items-center justify-center rounded-full border border-border px-6 text-sm font-semibold text-fairway-dark transition hover:bg-cream"
            >
              Back to marketing site
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
