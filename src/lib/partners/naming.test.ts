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
