import { Suspense } from "react";
import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { ManagerAuthForm } from "@/components/manager-auth-form";
import { getSession } from "@/lib/auth";
import { isManagerEmailVerified } from "@/lib/auth/email-verification";
import { clearSessionCookie } from "@/lib/auth";
import { redirect } from "next/navigation";

export const instant = false;

export const metadata = {
  title: "Manager Login | FairCard",
  description: "Log in or create a FairCard manager account for your golf course.",
};

export default async function LoginPage() {
  const session = await getSession();
  if (session) {
    const verified = await isManagerEmailVerified(session.id);
    if (verified) {
      redirect("/dashboard");
    }
    await clearSessionCookie();
  }

  return (
    <div className="flex min-h-full flex-1 flex-col bg-mist">
      <header className="border-b border-border bg-white">
        <div className="mx-auto flex h-[4.25rem] max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" aria-label="FairCard home">
            <BrandLogo priority />
          </Link>
          <Link
            href="/"
            className="text-sm font-medium text-fairway-dark/70 transition hover:text-fairway-dark"
          >
            Back to site
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-center px-4 py-12 sm:px-6 sm:py-16">
        <div className="w-full max-w-md rounded-3xl border border-border bg-white p-6 shadow-sm shadow-fairway-dark/5 sm:p-8">
          <div className="mb-6 text-center sm:text-left">
            <p className="text-sm font-semibold uppercase tracking-wider text-fairway">
              Course managers
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-fairway-dark">
              Manager Login
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">
              Sign in with your email address, or create a free account for your
              course. New accounts activate after email verification.
            </p>
          </div>
          <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
            <ManagerAuthForm />
          </Suspense>
          <p className="mt-6 text-center text-xs leading-relaxed text-muted-foreground">
            By creating an account you will be asked to accept the{" "}
            <Link href="/terms" className="font-medium text-fairway-dark underline">
              Terms and Conditions
            </Link>{" "}
            after email verification. Read our{" "}
            <Link href="/privacy" className="font-medium text-fairway-dark underline">
              Privacy Policy
            </Link>
            .
          </p>
        </div>
      </main>
      <footer className="border-t border-border bg-white py-4 text-center text-xs text-muted-foreground">
        <Link href="/terms" className="hover:text-fairway-dark hover:underline">
          Terms
        </Link>
        <span className="mx-2">·</span>
        <Link href="/privacy" className="hover:text-fairway-dark hover:underline">
          Privacy
        </Link>
        <span className="mx-2">·</span>
        <a
          href="mailto:admin@faircardgolf.com"
          className="hover:text-fairway-dark hover:underline"
        >
          admin@faircardgolf.com
        </a>
      </footer>
    </div>
  );
}
