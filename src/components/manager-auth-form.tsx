"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type Mode = "login" | "signup";

type FieldErrors = Partial<
  Record<"username" | "password" | "email" | "course_name", string>
>;

export function ManagerAuthForm() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("login");
  const [status, setStatus] = useState<"idle" | "submitting" | "error">("idle");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});
    setStatus("submitting");

    const form = event.currentTarget;
    const data = new FormData(form);

    const payload = {
      username: String(data.get("username") ?? "").trim(),
      password: String(data.get("password") ?? ""),
      email: String(data.get("email") ?? "").trim(),
      course_name: String(data.get("course_name") ?? "").trim(),
    };

    try {
      const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/signup";
      const body =
        mode === "login"
          ? { username: payload.username, password: payload.password }
          : payload;

      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const result = (await response.json()) as {
        ok?: boolean;
        message?: string;
        fieldErrors?: FieldErrors;
      };

      if (!response.ok || !result.ok) {
        setFieldErrors(result.fieldErrors ?? {});
        setFormError(result.message ?? "Something went wrong. Please try again.");
        setStatus("error");
        return;
      }

      router.replace("/dashboard");
      router.refresh();
    } catch {
      setFormError("We couldn't reach the server. Please try again.");
      setStatus("error");
    }
  }

  return (
    <div className="w-full max-w-md">
      <div className="mb-6 flex rounded-full border border-border bg-cream p-1">
        <button
          type="button"
          className={cn(
            "flex-1 rounded-full px-4 py-2 text-sm font-semibold transition",
            mode === "login"
              ? "bg-white text-fairway-dark shadow-sm"
              : "text-muted-foreground hover:text-fairway-dark"
          )}
          onClick={() => {
            setMode("login");
            setFormError(null);
            setFieldErrors({});
            setStatus("idle");
          }}
        >
          Log in
        </button>
        <button
          type="button"
          className={cn(
            "flex-1 rounded-full px-4 py-2 text-sm font-semibold transition",
            mode === "signup"
              ? "bg-white text-fairway-dark shadow-sm"
              : "text-muted-foreground hover:text-fairway-dark"
          )}
          onClick={() => {
            setMode("signup");
            setFormError(null);
            setFieldErrors({});
            setStatus("idle");
          }}
        >
          Create account
        </button>
      </div>

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field
          id="username"
          label="Username"
          required
          error={fieldErrors.username}
          hint={
            mode === "signup"
              ? "3–32 characters. Letters, numbers, and underscores."
              : undefined
          }
        >
          <Input
            id="username"
            name="username"
            autoComplete="username"
            required
            className="h-11"
            aria-invalid={Boolean(fieldErrors.username)}
          />
        </Field>

        <Field
          id="password"
          label="Password"
          required
          error={fieldErrors.password}
          hint={mode === "signup" ? "At least 8 characters." : undefined}
        >
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            required
            className="h-11"
            aria-invalid={Boolean(fieldErrors.password)}
          />
        </Field>

        {mode === "signup" ? (
          <>
            <Field
              id="email"
              label="Email"
              required
              error={fieldErrors.email}
              hint="Linked to your account — you can change it later."
            >
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                className="h-11"
                aria-invalid={Boolean(fieldErrors.email)}
              />
            </Field>

            <Field
              id="course_name"
              label="Course name"
              required
              error={fieldErrors.course_name}
            >
              <Input
                id="course_name"
                name="course_name"
                autoComplete="organization"
                required
                className="h-11"
                aria-invalid={Boolean(fieldErrors.course_name)}
              />
            </Field>
          </>
        ) : null}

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
          {status === "submitting"
            ? mode === "login"
              ? "Signing in…"
              : "Creating account…"
            : mode === "login"
              ? "Log in"
              : "Create account"}
        </Button>
      </form>
    </div>
  );
}

function Field({
  id,
  label,
  required,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id} className="text-sm font-medium text-foreground">
        {label}
        {required ? <span className="text-destructive"> *</span> : null}
      </Label>
      {children}
      {hint && !error ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
