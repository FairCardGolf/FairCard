"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { PasswordField } from "@/components/password-field";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

type FieldErrors = Partial<Record<"password" | "confirm_password", string>>;

export function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [tokenOk, setTokenOk] = useState(false);
  const [username, setUsername] = useState<string | null>(null);
  const [tokenMessage, setTokenMessage] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "submitting" | "error">("idle");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function check() {
      if (!token) {
        setTokenMessage("This reset link is missing or incomplete.");
        setChecking(false);
        return;
      }
      try {
        const response = await fetch(
          `/api/auth/reset-password?token=${encodeURIComponent(token)}`
        );
        const result = (await response.json()) as {
          ok?: boolean;
          username?: string;
          message?: string;
        };
        if (cancelled) return;
        if (!response.ok || !result.ok) {
          setTokenOk(false);
          setTokenMessage(
            result.message ?? "This reset link is invalid or has expired."
          );
        } else {
          setTokenOk(true);
          setUsername(result.username ?? null);
        }
      } catch {
        if (!cancelled) {
          setTokenMessage("Could not verify this reset link. Please try again.");
        }
      } finally {
        if (!cancelled) setChecking(false);
      }
    }
    void check();
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("submitting");
    setFormError(null);
    setFieldErrors({});

    const data = new FormData(event.currentTarget);
    const password = String(data.get("password") ?? "");
    const confirm_password = String(data.get("confirm_password") ?? "");

    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password, confirm_password }),
      });
      const result = (await response.json()) as {
        ok?: boolean;
        message?: string;
        redirectTo?: string;
        fieldErrors?: FieldErrors;
      };

      if (!response.ok || !result.ok) {
        setFieldErrors(result.fieldErrors ?? {});
        setFormError(result.message ?? "Could not reset password.");
        setStatus("error");
        return;
      }

      router.replace(result.redirectTo ?? "/login?reset=1");
      router.refresh();
    } catch {
      setFormError("We couldn't reach the server. Please try again.");
      setStatus("error");
    }
  }

  if (checking) {
    return <p className="text-sm text-muted-foreground">Checking reset link…</p>;
  }

  if (!tokenOk) {
    return (
      <div className="space-y-4">
        <p
          className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
          role="alert"
        >
          {tokenMessage}
        </p>
        <p className="text-center text-sm">
          <Link
            href="/forgot-password"
            className="font-semibold text-fairway-dark underline-offset-2 hover:underline"
          >
            Request a new reset link
          </Link>
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {username ? (
        <p className="text-sm text-muted-foreground">
          Resetting password for <span className="font-semibold text-foreground">{username}</span>
        </p>
      ) : null}

      <div className="space-y-2">
        <Label htmlFor="password" className="text-sm font-medium">
          New password <span className="text-destructive">*</span>
        </Label>
        <PasswordField
          id="password"
          name="password"
          autoComplete="new-password"
          required
          aria-invalid={Boolean(fieldErrors.password)}
        />
        {fieldErrors.password ? (
          <p className="text-sm text-destructive" role="alert">
            {fieldErrors.password}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">At least 8 characters.</p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="confirm_password" className="text-sm font-medium">
          Confirm new password <span className="text-destructive">*</span>
        </Label>
        <PasswordField
          id="confirm_password"
          name="confirm_password"
          autoComplete="new-password"
          required
          aria-invalid={Boolean(fieldErrors.confirm_password)}
        />
        {fieldErrors.confirm_password ? (
          <p className="text-sm text-destructive" role="alert">
            {fieldErrors.confirm_password}
          </p>
        ) : null}
      </div>

      {formError ? (
        <p
          className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
          role="alert"
        >
          {formError}
        </p>
      ) : null}

      <Button
        type="submit"
        disabled={status === "submitting"}
        className="cta-pill h-12 w-full rounded-full border-0 text-base font-semibold text-white hover:brightness-105"
      >
        {status === "submitting" ? "Updating…" : "Update password"}
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        <Link
          href="/login"
          className="font-semibold text-fairway-dark underline-offset-2 hover:underline"
        >
          Back to login
        </Link>
      </p>
    </form>
  );
}
