import { test } from "node:test";
import assert from "node:assert/strict";
import { byRegion, choicesWith, isTicked, regionOfCountry, tickNote, tickedLabel, tickedOf } from "../src/lib/tick-model";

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

test("country boxes are grouped by region in a fixed order, keeping each list's own order", () => {
  assert.equal(regionOfCountry("Germany"), "EU and EEA");
  assert.equal(regionOfCountry("Liechtenstein"), "EU and EEA");
  assert.equal(regionOfCountry("Réunion"), "EU and EEA");
  assert.equal(regionOfCountry("United Kingdom"), "Rest of Europe");
  assert.equal(regionOfCountry("Russian Federation"), "Rest of Europe");
  assert.equal(regionOfCountry("Japan"), "Rest of the world");
  assert.equal(regionOfCountry("European Union"), "Other entries");
  const groups = byRegion([{ v: "United States", n: 9 }, { v: "Germany", n: 8 }, { v: "France", n: 7 }, { v: "Other", n: 1 }]);
  assert.deepEqual(groups.map((g) => [g.region, g.items.map((i) => i.v)]), [
    ["EU and EEA", ["Germany", "France"]],
    ["Rest of the world", ["United States"]],
    ["Other entries", ["Other"]],
  ]);
});

test("a closed tick group says what is ticked", () => {
  assert.equal(tickedLabel(tickedOf(new Set(), ["Germany", "Spain"]), 2, "countries"), "All 2 countries");
  assert.equal(tickedLabel(tickedOf(new Set(["Spain"]), ["Germany", "Spain"]), 2, "countries"), "Spain");
  assert.equal(tickedLabel(["Germany", "Spain", "France", "Italy"], 42, "countries"), "4 of 42 countries");
  // Three names too long for the field are counted.
  assert.equal(tickedLabel(["Hospital inpatient records", "Primary care medical records"], 22, "types"), "2 of 22 types");
  assert.equal(tickedLabel([], 42, "countries"), "No countries ticked");
});
