import { PlayersPage } from "@/components/manager-hub/players-page";
import { SAMPLE_PLAYERS } from "@/lib/ui-fixtures/sample-players";

export const instant = false;

export default function PlayersFixturePage() {
  return <PlayersPage courseName="FCG Test" players={SAMPLE_PLAYERS} />;
}
