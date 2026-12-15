import { Suspense } from "react";
import { ManagerAuthShell } from "@/components/manager-auth-shell";
import { ResetPasswordForm } from "@/components/reset-password-form";

export const instant = false;

export const metadata = {
  title: "Reset Password | FairCard Manager Hub",
  description: "Choose a new FairCard Manager Hub password.",
};

function ResetPasswordInner({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  return (
    <ResetPasswordTokenLoader searchParams={searchParams} />
  );
}

async function ResetPasswordTokenLoader({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const params = await searchParams;
  const token = params.token?.trim() ?? "";
  return <ResetPasswordForm token={token} />;
}

export default function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  return (
    <ManagerAuthShell
      eyebrow="Course managers"
      title="Reset password"
      description="Choose a new password for your Manager Hub account. Reset links expire after 30 minutes."
    >
      <Suspense
        fallback={<p className="text-sm text-muted-foreground">Loading…</p>}
      >
        <ResetPasswordInner searchParams={searchParams} />
      </Suspense>
    </ManagerAuthShell>
  );
}
