import assert from "node:assert/strict";
import { test } from "node:test";
import { MOST, paperColumns, underName } from "../src/lib/paper-model";
import type { SnapTable } from "../src/lib/saved-search-model";

// Fictional content only.
const table = (columns: SnapTable["columns"], rows: SnapTable["rows"]): SnapTable => ({ id: "t", title: "T", total: rows.length, order: "", columns, rows });
const labels = (t: SnapTable, cols: number[]) => cols.map((j) => t.columns[j].label);

test("on paper every filled column is there: numbers and short words as columns, places and long texts under the name", () => {
  const t = table(
    [{ label: "Institution" }, { label: "City" }, { label: "Country" }, { label: "Studies", num: true }, { label: "Recruiting now", num: true }, { label: "Remarks" }, { label: "Never filled" }, { label: "BC Platforms partner" }],
    [
      ["Example Clinic", "Testberg", "Germany", 12, 3, "A long remark that nobody could read in a column of its own beside the numbers", "", ""],
      [{ t: "St. Example", href: "https://example.org" }, "", "France", 1, 0, "", "", "Member of Example Net (BC data network)"],
    ],
  );
  const p = paperColumns(t);
  assert.deepEqual(labels(t, p.cols), ["Studies", "Recruiting now", "BC Platforms partner"]);
  assert.deepEqual(p.under, [{ col: 1 }, { col: 2 }, { col: 5, label: "Remarks" }]);
  assert.equal(p.beside, true, "a town and a country follow the name on its line");
  assert.deepEqual(underName(t, 0, p.under), { plain: "Testberg · Germany", more: [{ label: "Remarks", text: "A long remark that nobody could read in a column of its own beside the numbers" }] });
  assert.deepEqual(underName(t, 1, p.under), { plain: "France", more: [] });
});

test("a column mostly short stays one; too many columns send the longest texts under the name; names and places alone are columns", () => {
  const trial = table([{ label: "Title" }, { label: "Phase" }, { label: "Studies", num: true }, { label: "Kind" }], [["A", "Therapeutic confirmatory (Phase III), extended", 1, "x"], ["B", "Phase 2", 1, "x"], ["C", "Phase 3", 1, "x"]]);
  assert.deepEqual(labels(trial, paperColumns(trial).cols), ["Phase", "Studies", "Kind"]);
  const wide = table([{ label: "Name" }, ...Array.from({ length: 11 }, (_, i) => ({ label: `C${i}` }))], [["A", ...Array.from({ length: 11 }, (_, i) => "x".repeat(i + 1))]]);
  const p = paperColumns(wide);
  assert.equal(p.cols.length, MOST);
  assert.deepEqual(p.under.map((u) => u.label), ["C8", "C9", "C10"]);
  const partners = table([{ label: "Data partner" }, { label: "Country" }, { label: "Region" }], [["Example Hospital", "Belgium", "Vlaanderen"]]);
  assert.deepEqual(labels(partners, paperColumns(partners).cols), ["Country", "Region"]);
});
