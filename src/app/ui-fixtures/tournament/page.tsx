import { Suspense } from "react";
import { TournamentFixtureClient } from "./client";

export const instant = false;

export default function TournamentFixturePage() {
  return (
    <Suspense
      fallback={<p className="text-sm text-muted-foreground">Loading…</p>}
    >
      <TournamentFixtureClient />
    </Suspense>
  );
}
