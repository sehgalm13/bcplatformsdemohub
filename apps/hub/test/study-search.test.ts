import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { SnapInstitution, SnapRecord } from "../src/lib/feasibility-public-model";
import { recordCounts, recordRows, parseRecordFilter, periodWords, statedWords } from "../src/lib/study-records-model";
import { firstSearch, institutionKey, joined, keepHolder, keepRecord, keepSite, keptWords, narrowedBy, otherScope, plannedFrom, queryIn, sameScope, sameSearch, searchIn } from "../src/lib/study-search-model";

test("the study's search: what decides what is found, and nothing else", () => {
  const s = searchIn({ study: "abc", condition: " Lung cancer ", countries: ["Finland", "Germany"], status: "any", view: "studies", page: "2", find: "x", partners: "1" });
  assert.equal(s, "condition=Lung+cancer&countries=Finland&countries=Germany");
  assert.ok(sameSearch(s, "countries=Germany&condition=lung+cancer&countries=Finland&view=publications"), "order, case and the view do not matter");
  assert.ok(!sameSearch(s, "condition=lung+cancer&countries=Finland"));
  assert.ok(!sameSearch(s, `${s}&since=2015`));
  assert.ok(!sameSearch(s, `${s}&types=OBSERVATIONAL`));
  assert.ok(sameSearch(s, `${s}&types=OBSERVATIONAL&types=INTERVENTIONAL`), "both types is every type");
  assert.ok(!sameSearch("", ""), "no search is not a search");
  assert.equal(searchIn({}), "");
  assert.equal(searchIn({ condition: "ab" }), "", "one that cannot be searched");
  assert.ok(sameScope(s, "lung cancer", ["Germany", "Finland"]));
  assert.ok(!sameScope(s, "lung cancer", ["Germany"]));
});

test("a study starts from the protocol's disease and countries, never from its first year", () => {
  assert.equal(firstSearch({ search: "", condition: "asthma", countries: ["Italy"] }, null), "condition=asthma&countries=Italy");
  assert.equal(firstSearch({ search: "condition=copd", condition: "asthma", countries: ["Italy"] }, null), "condition=copd", "its own search goes before");
  assert.equal(firstSearch({ search: "", condition: "asthma", countries: ["Italy"] }, { condition: "severe asthma", countries: ["Spain"], since: 2016, sinceFrom: "" }), "condition=severe+asthma&countries=Spain");
  assert.equal(firstSearch({ search: "", condition: "", countries: [] }, null), "");
  const planned = { search: "", startSearch: "condition=copd&since=2015", condition: "asthma", countries: ["Italy"] };
  assert.equal(firstSearch(planned, null), "condition=copd&since=2015", "the saved search it was planned from, settings and all");
  assert.equal(firstSearch({ ...planned, search: "condition=gout" }, null), "condition=gout");
});

test("a study planned from a saved search: its settings, and what the protocol names instead", () => {
  assert.equal(plannedFrom("condition=Asthma&countries=Italy&since=2015&view=publications&find=x"), "condition=Asthma&countries=Italy&since=2015");
  assert.equal(plannedFrom("mode=rwd&cat=all&condition=Asthma&countries=Italy&status=planned&types=x&go=1"), "condition=Asthma&countries=Italy", "of another kind only the disease and countries");
  assert.equal(plannedFrom("mode=rwd&cat=ern&countries=Italy"), "");
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const from = (condition: string, countries: string[], search = "condition=Asthma&countries=Germany&countries=Italy&since=2015") => otherScope(search, { condition, countries }, same);
  assert.equal(from("asthma", ["Italy", "Germany"]), null);
  assert.equal(from("", []), null, "a protocol that names neither says nothing against the search");
  assert.equal(from("asthma", ["Italy"], ""), null);
  assert.deepEqual(from("asthma", ["Italy", "Spain"]), { disease: false, missing: ["Spain"], extra: ["Germany"], search: "condition=Asthma&countries=Italy&countries=Spain&since=2015" });
  assert.deepEqual(from("copd", []), { disease: true, missing: [], extra: [], search: "condition=copd&countries=Germany&countries=Italy&since=2015" });
  assert.equal(from("asthma", ["Italy"], "condition=Asthma"), null, "every country covers the protocol's");
});

test("what narrows a search is said in words", () => {
  const words = (q: string) => narrowedBy(queryIn(q)!, () => "Biomarker X");
  assert.deepEqual(words("condition=asthma"), []);
  assert.deepEqual(words("condition=asthma&terms=real-world&types=OBSERVATIONAL&since=2018").length, 3);
  assert.match(words("condition=asthma&types=OBSERVATIONAL").join(), /only observational studies/);
});

const site = { key: "ror:https://ror.org/01", name: "Example Hospital", city: "Town", country: "Finland", ror: "https://ror.org/01", studies: 3, observational: 1, interventional: 2, recruiting: 1, recent: 0, latestStart: "", papers: null, registries: ["CT.gov"], sponsors: ["Some Pharma"] } as unknown as SnapInstitution;
test("an institution found by both searches is one candidate, its evidence joined and its own words kept", () => {
  const a = keepSite(site, ["ClinicalTrials.gov line"]);
  const b = keepHolder({ key: site.key, name: "EXAMPLE HOSPITAL", ror: site.ror!, city: "Town", countries: ["Finland"], evidence: ["2 data sources (EMA)"] }, "Catalogue line");
  assert.equal(a.key, b.key);
  assert.equal(a.key, institutionKey(site.key));
  const both = joined(a.data, b.data);
  assert.equal(both.title, "Example Hospital");
  assert.equal(both.matchLabel, "Trial experience; Holds or studies real-world data");
  assert.ok(both.evidence.includes("2 data sources (EMA)") && both.evidence.length === a.data.evidence.length + 1);
  assert.deepEqual(joined(both, b.data), both, "keeping it again changes nothing");
  assert.ok(!JSON.stringify(a).includes("Some Pharma"), "sponsors stay internal");
});
test("what keeping did, in words", () => {
  assert.equal(keptWords(3, 1, 12), "3 kept. 1 was already kept. 12 candidates in all.");
  assert.equal(keptWords(0, 2, 2), "2 were already kept: nothing new. 2 candidates in all.");
});

const rec = (id: string, over: Partial<SnapRecord> = {}, meta: Partial<SnapRecord["meta"]> = {}) =>
  ({ key: `ema:${id}`, source: "ema", sourceLabel: "EMA data sources", id, title: `Réseau ${id}`, holder: "Holder", url: "", strong: true, matchLabel: "", size: "", ...over, meta: { countries: ["Finland"], dataModel: null, genomic: null, linkage: null, periodFrom: null, periodTo: null, ageMin: null, ageMax: null, size: "", conditionMatch: "strong", ...meta } }) as unknown as SnapRecord;
test("records of a real-world data search: kinds, weaker matches, filters", () => {
  const all = [rec("w", { strong: false }), rec("a", {}, { dataModel: "OMOP 5.4", genomic: true }), rec("b", {}, { countries: ["Italy"] }), rec("c", {}, { countries: [] }), rec("s", { key: "emaStudies:s", source: "emaStudies" })];
  const ids = (sp: Record<string, string>) => recordRows(all, parseRecordFilter(sp)).map((r) => r.id);
  assert.deepEqual(ids({}), ["a", "b", "c"]);
  assert.deepEqual(ids({ weaker: "1" }), ["a", "b", "c", "w"], "weaker ones last");
  assert.deepEqual(ids({ kind: "studies" }), ["s"]);
  assert.deepEqual(ids({ kind: "all" }), ["a", "b", "c", "s"]);
  assert.deepEqual(ids({ kind: "nonsense" }), ["a", "b", "c"]);
  assert.deepEqual(ids({ country: "Italy" }), ["b", "c"], "one that names no country is kept, and says so");
  assert.deepEqual(ids({ omop: "1" }), ["a"]);
  assert.deepEqual(ids({ genomic: "1" }), ["a"]);
  assert.deepEqual(ids({ find: "reseau b" }), ["b"], "accents do not matter");
  assert.deepEqual(recordCounts(all, { kind: "data", weaker: false }).byCountry, [{ country: "Finland", n: 1 }, { country: "Italy", n: 1 }]);
  assert.equal(recordCounts(all, { kind: "data", weaker: false }).weaker, 1);
  assert.equal(periodWords({ periodFrom: "2010-01-01", periodTo: null }), "from 2010");
  assert.equal(statedWords(null, "yes", "no"), "not stated");
  assert.equal(keepRecord(all[1], []).key, "ema:a");
});
