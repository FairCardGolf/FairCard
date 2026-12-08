"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  registerClubhouseAction,
  type RegisterClubhouseResult,
} from "@/app/dashboard/register-clubhouse/actions";

export function RegisterClubhouseForm({
  defaultCourseName,
}: {
  defaultCourseName: string;
}) {
  const [state, formAction, pending] = useActionState<
    RegisterClubhouseResult | null,
    FormData
  >(registerClubhouseAction, null);

  return (
    <form action={formAction} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="course_name">Course name</Label>
        <Input
          id="course_name"
          name="course_name"
          required
          maxLength={200}
          defaultValue={defaultCourseName}
          className="h-11"
          autoComplete="organization"
        />
      </div>
      {state && !state.ok ? (
        <p
          className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
          role="alert"
        >
          {state.message}
        </p>
      ) : null}
      <Button
        type="submit"
        disabled={pending}
        className="cta-pill h-12 w-full rounded-full border-0 text-base font-semibold text-white"
      >
        {pending ? "Creating clubhouse…" : "Create clubhouse"}
      </Button>
    </form>
  );
}
