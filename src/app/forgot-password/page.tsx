import { ForgotPasswordForm } from "@/components/forgot-password-form";
import { ManagerAuthShell } from "@/components/manager-auth-shell";

export const instant = false;

export const metadata = {
  title: "Forgot Password | FairCard Manager Hub",
  description: "Reset your FairCard Manager Hub password.",
};

export default function ForgotPasswordPage() {
  return (
    <ManagerAuthShell
      eyebrow="Course managers"
      title="Forgot password"
      description="Enter the email on your manager account. If it matches a FairCard Manager Hub account, we’ll send a reset link."
    >
      <ForgotPasswordForm />
    </ManagerAuthShell>
  );
}
