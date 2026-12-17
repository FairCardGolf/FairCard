import { Suspense } from "react";
import { CourseFixtureClient } from "./client";

export const instant = false;

export default function CourseFixturePage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <CourseFixtureClient />
    </Suspense>
  );
}
