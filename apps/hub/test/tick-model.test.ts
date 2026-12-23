import { test } from "node:test";
import assert from "node:assert/strict";
import { choicesWith, isTicked, tickNote } from "../src/lib/tick-model";

test("nothing named means all was searched, so every box is ticked", () => {
  assert.equal(isTicked(new Set(), "Germany"), true);
  assert.equal(isTicked(new Set(["France"]), "Germany"), false);
  assert.equal(isTicked(new Set(["Germany"]), "Germany"), true);
});

test("a chosen value the data does not offer is still shown, with 0", () => {
  const out = choicesWith([{ v: "Germany", n: 4 }], ["Germany", "Malta", "Malta"]);
  assert.deepEqual(out, [{ v: "Germany", n: 4 }, { v: "Malta", n: 0 }]);
});

test("the legend note says all, or how many of how many are ticked", () => {
  const all = ["A", "B", "C"];
  assert.equal(tickNote(new Set(), all), "all 3");
  assert.equal(tickNote(new Set(all), all), "all 3");
  assert.equal(tickNote(new Set(["B"]), all), "1 of 3 ticked");
});
