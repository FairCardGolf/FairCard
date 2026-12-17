import assert from "node:assert/strict";
import { describe, it } from "node:test";

/**
 * Identity rules for divisions / teams — pure documentation tests so renames
 * cannot be mistaken for keys in future helpers.
 */
describe("league division identity rules", () => {
  it("treats division and team ids as opaque UUIDs, not names", () => {
    const division = {
      id: "11111111-1111-1111-1111-111111111111",
      name: "1:00 PM League",
    };
    const renamed = { ...division, name: "Early Wave" };
    assert.equal(division.id, renamed.id);
    assert.notEqual(division.name, renamed.name);
  });

  it("scopes a league team by league + optional division + partnership", () => {
    const team = {
      id: "22222222-2222-2222-2222-222222222222",
      league_id: "33333333-3333-3333-3333-333333333333",
      division_id: "11111111-1111-1111-1111-111111111111",
      partnership_id: "44444444-4444-4444-4444-444444444444",
      team_number: 3,
      display_name: "Smith / Jones",
    };
    const afterRename = { ...team, display_name: "Smith / Guest" };
    assert.equal(team.id, afterRename.id);
    assert.equal(team.partnership_id, afterRename.partnership_id);
  });
});
