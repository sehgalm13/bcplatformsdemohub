import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { barsOf, before, chosenRows, dashFor, figureTarget, isChosen, NOTHING, numberIn, phaseOf, ranking, sortedRows, stateOf, toggled } from "../src/lib/dashboard-model";
import { PARTNER_COLUMN, shownCell, type SnapTable } from "../src/lib/saved-search-model";

const hospitals: SnapTable = {
  id: "hospitals", title: "Institutions", total: 5, order: "most studies first",
  columns: [{ label: "Institution" }, { label: "Country" }, { label: "Studies", num: true }, { label: "Observational", num: true }, { label: "Interventional", num: true }, { label: "Recruiting now", num: true }, { label: PARTNER_COLUMN }],
  rows: [["Alpha", "Germany", 7, 2, 5, 1, "BC direct data partner: Alpha"], [{ t: "Bêta", href: "https://x" }, "France", 5, 0, 5, 0, ""], ["Gamma", "Germany", 3, 3, 0, 0, 'Name includes "Net"'], ["Delta", "France", 1, 0, 1, 1, ""], ["Epsilon", "Germany", 1, 0, 1, 0, ""]],
};
const studies: SnapTable = {
  id: "studies", title: "Registered studies", total: 900, order: "the latest start first",
  columns: [{ label: "Title" }, { label: "Type" }, { label: "Phase" }, { label: "Status" }, { label: "Start" }, { label: "Lead sponsor" }],
  rows: [["A", "Interventional", "Phase 2/Phase 3", "Recruiting", "2026-01-01", "X"], ["B", "Interventional", "Therapeutic exploratory (Phase II)", "Recruiting ongoing", "2026", "X"], ["C", "Observational", "", "Completed", "2023-05", "Y"], ["D", "Observational", "", "Terminated", "1990-05", "Y"], ["E", "Interventional", "Phase 2", "", "", "Z"]],
};

describe("dashboard: charts from a table's columns", () => {
  it("gives a list of institutions its ranking, countries and chips", () => {
    const d = dashFor(hospitals);
    assert.deepEqual(d.facets.map((f) => f.id), ["Country"]);
    assert.deepEqual(d.flags.map((f) => f.id), ["Recruiting now", "Observational", PARTNER_COLUMN]);
    assert.deepEqual(d.metrics.map((m) => m.id), ["Studies"]);
    const top = ranking(hospitals, d, d.metrics[0], NOTHING, 2);
    assert.deepEqual(top, [{ label: "Alpha", n: 7, row: 0, parts: [5, 2] }, { label: "Bêta", n: 5, row: 1, parts: [5, 0] }]);
  });
  it("gives studies their years by type, with gaps, and evens out the registries' words", () => {
    const d = dashFor(studies);
    assert.deepEqual(d.facets.map((f) => f.id), ["Start", "Phase", "Status", "Lead sponsor"]);
    assert.deepEqual(d.series?.labels, ["Interventional", "Observational"]);
    const years = barsOf(studies, d, d.facets[0], NOTHING);
    assert.deepEqual([years[0].label, years.at(-1)!.label, years.length], ["2002", "2026", 25]);
    assert.deepEqual(years.at(-1), { label: "2026", n: 2, parts: [2, 0] });
    assert.deepEqual(years.find((y) => y.label === "2024"), { label: "2024", n: 0, parts: [0, 0] });
    assert.deepEqual(before(studies, d.facets[0]), { year: "2002", n: 1 });
    assert.deepEqual(phaseOf("Phase 2/Phase 3"), ["Phase 2/3"]);
    assert.deepEqual(phaseOf("Therapeutic confirmatory  (Phase III)"), ["Phase 3"]);
    for (const [said, state] of [["Recruiting ongoing", "Recruiting"], ["Enrolling by invitation", "Recruiting"], ["Active, not recruiting", "Running, no longer recruiting"], ["Ongoing, recruitment ended", "Running, no longer recruiting"], ["Recruiting complete, study complete", "Completed"], ["Recruiting complete, study continuing", "Running, no longer recruiting"], ["Authorised, recruitment pending", "Not yet recruiting"], ["Authorised, recruiting", "Recruiting"], ["Withdrawn", "Stopped early"], ["Unknown", "Unknown"]]) assert.deepEqual(stateOf(said), [state], said);
  });
  it("ranks nobody where all have the same number, and says a match once", () => {
    const same = { ...hospitals, columns: [{ label: "Institution" }, { label: "Sources", num: true as const }, { label: "Records", num: true as const }], rows: [["a", 1, 5], ["b", 1, 2], ["c", 1, 1]] };
    assert.deepEqual(dashFor(same).metrics.map((m) => m.id), ["Records"]);
    assert.equal(shownCell("Match", "Names it: Names it (name or diagnosis)").t, "Names it (name or diagnosis)");
    assert.equal(shownCell("Match", "Names it: the name").t, "Names it: the name");
  });
  it("draws nothing for a column of one value, units that differ, or lists by name with commas", () => {
    assert.equal(dashFor({ ...hospitals, rows: hospitals.rows.filter((r) => r[1] === "France") }).facets.length, 0);
    assert.equal(dashFor({ id: "s", title: "S", total: 3, order: "", columns: [{ label: "Statistic" }, { label: "Value", num: true }, { label: "Unit" }], rows: [["a", 1, "x"], ["b", 2, "y"], ["c", 3, "z"]] }).metrics.length, 0);
    const c = dashFor({ id: "d", title: "D", total: 2, order: "", columns: [{ label: "Data source" }, { label: "Countries" }], rows: [["a", "Korea, Republic of; France"], ["b", "France; Spain"]] });
    assert.deepEqual(barsOf({ id: "d", title: "D", total: 2, order: "", columns: [], rows: [["a", "Korea, Republic of; France"], ["b", "France; Spain"]] }, c, c.facets[0], NOTHING).map((b) => [b.label, b.n]), [["France", 2], ["Korea, Republic of", 1], ["Spain", 1]]);
    assert.equal(numberIn("≥ 10,784,312"), 10784312);
  });
});

describe("dashboard: what a click does", () => {
  const d = dashFor(hospitals);
  it("narrows the others, while its own chart still shows what else there is", () => {
    const c = toggled(NOTHING, "Country", "Germany");
    assert.deepEqual(chosenRows(hospitals, d, c), [0, 2, 4]);
    assert.deepEqual(barsOf(hospitals, d, d.facets[0], c).map((b) => [b.label, b.n]), [["Germany", 3], ["France", 2]]);
    const rec = { ...c, flags: ["Recruiting now"] };
    assert.deepEqual(chosenRows(hospitals, d, rec), [0]);
    assert.deepEqual(barsOf(hospitals, d, d.facets[0], rec).map((b) => [b.label, b.n]), [["France", 1], ["Germany", 1]]);
    assert.equal(isChosen(toggled(c, "Country", "Germany")), false);
  });
  it("finds without accents, counts a name that only looks like a partner's as none, and keeps the others in the ranking", () => {
    assert.deepEqual(chosenRows(hospitals, d, { ...NOTHING, find: "beta fr" }), [1]);
    assert.deepEqual(chosenRows(hospitals, d, { ...NOTHING, flags: [PARTNER_COLUMN] }), [0]);
    assert.deepEqual(chosenRows(hospitals, d, { ...NOTHING, row: 2 }), [2]);
    assert.equal(ranking(hospitals, d, d.metrics[0], { ...NOTHING, row: 2 }).length, 5);
  });
  it("sorts numbers as numbers, empty cells last either way", () => {
    assert.deepEqual(sortedRows(hospitals, [0, 1, 2, 3, 4], { col: 2, down: false }), [3, 4, 2, 1, 0]);
    assert.deepEqual(sortedRows(studies, [0, 1, 2, 3, 4], { col: 4, down: true }).at(-1), 4);
    assert.deepEqual(sortedRows(studies, [0, 1, 2, 3, 4], { col: 4, down: false }).at(-1), 4);
  });
  it("leads from a figure to its list", () => {
    const t = [hospitals, studies];
    assert.deepEqual(figureTarget({ label: "Institutions recruiting now", value: "2" }, t), { table: "hospitals", flag: "Recruiting now" });
    assert.deepEqual(figureTarget({ label: "On BC Platforms' partner lists", value: "1" }, t), { table: "hospitals", flag: PARTNER_COLUMN });
    assert.deepEqual(figureTarget({ label: "Registered studies", value: "900" }, t), { table: "studies" });
    assert.equal(figureTarget({ label: "EHDEN data partners (OMOP)", value: "9" }, t), null);
  });
});
