import assert from "node:assert/strict";
import { test } from "node:test";
import { PartnerImportError, cleanCell, importMessage, importPartners, parseDelimited } from "../src/lib/partner-import-model";

// Fictional rows only.
test("network list: columns found by name, people's columns never read", () => {
  const rows = parseDelimited(
    [
      "Data Partner Name;Country;Type;OMOP status;Contact person;Contact email;Phone;Notes",
      "Example University Hospital (fictional);Finland;University hospital;OMOP 5.4;Jane Example;jane@example.org;+358 40 123 4567;internal",
      '"Example Registry, North (fictional)";Sweden;Registry;;;;;',
      ";Germany;;;;;;",
      "Example University Hospital (fictional);Finland;dup;;;;;",
    ].join("\n"),
  );
  const imp = importPartners(rows);
  assert.equal(imp.partners.length, 2);
  assert.deepEqual(imp.partners[0], { name: "Example University Hospital (fictional)", country: "Finland", setting: "University hospital", dataModel: "OMOP 5.4", dataPeriod: "", refresh: "", accessRoute: "" });
  assert.equal(imp.partners[1].name, "Example Registry, North (fictional)");
  assert.deepEqual(imp.used, { name: "Data Partner Name", country: "Country", setting: "Type", dataModel: "OMOP status" });
  assert.deepEqual(imp.personal, ["Contact person", "Contact email", "Phone"]);
  assert.deepEqual(imp.ignored, ["Notes"]);
  assert.equal(imp.skipped, 1);
  assert.deepEqual(imp.duplicates, ["Example University Hospital (fictional)"]);
  assert.ok(!JSON.stringify(imp.partners).includes("jane"));
});

test("network list: header below a title row, comma CSV with quotes", () => {
  const rows = parseDelimited('Data partners export\nOrganisation,Country,Access route\n"Hospital ""A"" (fictional)",Spain,federated\n');
  const imp = importPartners(rows);
  assert.equal(imp.partners[0].name, 'Hospital "A" (fictional)');
  assert.equal(imp.partners[0].accessRoute, "federated");
  assert.equal(imp.noCountry, 0);
});

test("network list: cells with emails or phone numbers are dropped", () => {
  assert.equal(cleanCell("info@example.org", "setting"), "");
  assert.equal(cleanCell("+44 20 7946 0000", "setting"), "");
  assert.equal(cleanCell("  2012   to now ", "dataPeriod"), "2012 to now");
  assert.equal(cleanCell("OMOP 5.4", "dataModel"), "OMOP 5.4");
});

test("network list: a data networks file is read by its network column", () => {
  const imp = importPartners([["Data Network", "Countries", "Data model"], ["Example Network (fictional)", "Finland, Sweden", "OMOP"]]);
  assert.equal(imp.partners[0].name, "Example Network (fictional)");
  assert.equal(imp.partners[0].country, "Finland, Sweden");
});

test("network list: no name column is refused in words", () => {
  assert.throws(() => importPartners([["Country", "Type"], ["Finland", "x"]]), PartnerImportError);
  assert.throws(() => importPartners([["Contact name", "Country"], ["A", "Finland"]]), /name/);
  assert.throws(() => importPartners([["Partner", "Country"]]), /no partners/);
});

test("network list: the message counts what changed", () => {
  const m = { list: "direct" as const, at: "2026-12-22T10:00:00Z", by: "admin", file: "partners.csv", partners: 3, added: 2, updated: 1, left: 1, moved: 1, used: {}, personal: ["Email"], ignored: [] };
  const t = importMessage(m, { skipped: 1, duplicates: [], noCountry: 1 });
  assert.match(t, /^Direct data partners updated from partners.csv: 3 in the list \(2 new, 1 updated\)/);
  assert.match(t, /1 earlier direct data partner is no longer in this list/);
  assert.match(t, /1 was in the data networks list and is now in this one/);
  assert.match(importMessage({ ...m, list: "network", left: 2, moved: 0 }, { skipped: 0, duplicates: [], noCountry: 0 }), /^Data networks updated .* 2 earlier data networks are no longer/);
  assert.match(t, /Not read \(about people\): Email/);
});
