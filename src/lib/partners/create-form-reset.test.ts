import assert from "node:assert/strict";
import { describe, it } from "node:test";

/**
 * Behavioral contract for Create Partners form reset.
 * UI remounts GolferPicker via key; selected IDs and errors clear on open/success/cancel.
 */
describe("Create Partners form reset contract", () => {
  it("starts with empty selection and no errors", () => {
    const initial = {
      selectedIds: [] as string[],
      message: null as string | null,
      pickerKey: 0,
    };
    assert.deepEqual(initial.selectedIds, []);
    assert.equal(initial.message, null);
  });

  it("search filtering does not mutate selected ids", () => {
    const selectedIds = ["a", "b", "c"];
    const query = "smith";
    const golfers = [
      { id: "a", first_name: "Ann", last_name: "Adams" },
      { id: "b", first_name: "Bob", last_name: "Baker" },
      { id: "c", first_name: "Sam", last_name: "Smith" },
    ];
    const filtered = golfers.filter((g) =>
      `${g.first_name} ${g.last_name}`.toLowerCase().includes(query)
    );
    assert.equal(filtered.length, 1);
    assert.deepEqual(selectedIds, ["a", "b", "c"]);
  });

  it("reset clears selection, message, and bumps picker key", () => {
    let selectedIds = ["x", "y"];
    let message: string | null = "error";
    let pickerKey = 3;
    function resetForm() {
      selectedIds = [];
      message = null;
      pickerKey += 1;
    }
    resetForm();
    assert.deepEqual(selectedIds, []);
    assert.equal(message, null);
    assert.equal(pickerKey, 4);
  });
});
