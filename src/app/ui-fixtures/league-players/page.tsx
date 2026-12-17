import { Suspense } from "react";
import { LeaguePlayersFixtureClient } from "./client";

export const instant = false;

export default function LeaguePlayersFixturePage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <LeaguePlayersFixtureClient />
    </Suspense>
  );
}
