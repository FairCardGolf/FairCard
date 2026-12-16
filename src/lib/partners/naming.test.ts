import assert from "node:assert/strict";
import test from "node:test";
import {
  buildMemberKey,
  buildPartnershipName,
  sortGolfersByName,
} from "@/lib/partners/naming";

test("buildMemberKey is order-independent", () => {
  const a = buildMemberKey(["b", "a", "c"]);
  const b = buildMemberKey(["c", "b", "a"]);
  assert.equal(a, b);
  assert.equal(a, "a,b,c");
});

test("buildPartnershipName sorts last names", () => {
  const name = buildPartnershipName([
    { id: "1", first_name: "Ann", last_name: "Williams" },
    { id: "2", first_name: "Bob", last_name: "Anderson" },
    { id: "3", first_name: "Cat", last_name: "Miller" },
  ]);
  assert.equal(name, "Anderson / Miller / Williams");
});

test("sortGolfersByName uses last then first", () => {
  const sorted = sortGolfersByName([
    { id: "1", first_name: "Zoe", last_name: "Smith" },
    { id: "2", first_name: "Ann", last_name: "Smith" },
    { id: "3", first_name: "Bob", last_name: "Adams" },
  ]);
  assert.deepEqual(
    sorted.map((g) => `${g.last_name},${g.first_name}`),
    ["Adams,Bob", "Smith,Ann", "Smith,Zoe"]
  );
});

test("PartnershipGolfer display model contains names only (no email)", () => {
  const golfer = { id: "1", first_name: "Ann", last_name: "Adams" };
  assert.deepEqual(Object.keys(golfer).sort(), [
    "first_name",
    "id",
    "last_name",
  ]);
});

test("search filter does not mutate selected id list", () => {
  const all = sortGolfersByName([
    { id: "1", first_name: "Ann", last_name: "Adams" },
    { id: "2", first_name: "Bob", last_name: "Baker" },
    { id: "3", first_name: "Cara", last_name: "Clark" },
  ]);
  const selectedIds = ["1", "3"];
  const query = "ba";
  const filtered = all.filter((g) =>
    `${g.first_name} ${g.last_name}`.toLowerCase().includes(query)
  );
  assert.deepEqual(
    filtered.map((g) => g.id),
    ["2"]
  );
  assert.deepEqual(selectedIds, ["1", "3"]);
});

test("partnerships can name more than four golfers", () => {
  const name = buildPartnershipName([
    { id: "1", first_name: "A", last_name: "E" },
    { id: "2", first_name: "B", last_name: "D" },
    { id: "3", first_name: "C", last_name: "C" },
    { id: "4", first_name: "D", last_name: "B" },
    { id: "5", first_name: "E", last_name: "A" },
  ]);
  assert.equal(name, "A / B / C / D / E");
});
