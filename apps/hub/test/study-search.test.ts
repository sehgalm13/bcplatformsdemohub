import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { SnapInstitution, SnapRecord } from "../src/lib/feasibility-public-model";
import { recordCounts, recordRows, parseRecordFilter, periodWords, statedWords } from "../src/lib/study-records-model";
import { institutionKey, joined, keepRecord, keepSite, narrowedBy, otherScope, plannedFrom, queryIn, sameSearch, searchIn } from "../src/lib/study-search-model";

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
test("an institution kept again gains what is new, and its own words stay", () => {
  const a = keepSite(site, ["ClinicalTrials.gov line"]);
  assert.equal(a.key, institutionKey(site.key));
  const more = { ...a.data, title: "EXAMPLE HOSPITAL", evidence: ["2 data sources (EMA)"], matchLabel: "Holds or studies real-world data" };
  const both = joined(a.data, more);
  assert.equal(both.title, "Example Hospital");
  assert.equal(both.matchLabel, "Trial experience; Holds or studies real-world data");
  assert.ok(both.evidence.includes("2 data sources (EMA)") && both.evidence.length === a.data.evidence.length + 1);
  assert.deepEqual(joined(both, more), both, "keeping it again changes nothing");
  assert.ok(!JSON.stringify(a).includes("Some Pharma"), "sponsors stay internal");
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

test("the ranking a study keeps: filters, places, words and the file", async () => {
  const { filterRanking, parseRankFilter, placeWords, rankCountries, rankingCsv, sharedWords } = await import("../src/lib/study-ranking-model");
  type Hospital = import("../src/lib/study-ranking-model").RankedHospital;
  const h = (name: string, country: string, place: number, over: Partial<Hospital> = {}): Hospital => ({ ...site, key: name, name, country, place, tied: 0, own: 0, names: [], why: [], ...over });
  const rows = [h("Hôpital Exemple", "France", 1, { names: ["CHU Exemple"], why: [{ key: "n", words: null, own: false }, { key: "a", words: ["egfr", "stage"], own: true }], own: 1 }), h("Klinik Muster", "Germany", 2, { tied: 1 }), h("=EVIL()", "Germany", 2, { tied: 1 })];
  const names = (sp: Record<string, string>) => filterRanking(rows, parseRankFilter(sp), (r) => r.name.startsWith("Klinik")).map((r) => r.name);
  assert.equal(names({}).length, 3);
  assert.deepEqual(names({ find: "hopital" }), ["Hôpital Exemple"], "accents do not matter");
  assert.deepEqual(names({ find: "chu" }), ["Hôpital Exemple"], "nor the spelling a registry uses");
  assert.deepEqual(names({ country: "Germany", partners: "1" }), ["Klinik Muster"]);
  assert.deepEqual(rankCountries(rows), [["Germany", 2], ["France", 1]]);
  assert.deepEqual(rows.map(placeWords), ["1", "2=", "2="]);
  assert.equal(sharedWords(rows[0]), "egfr, stage", "of the closest study that could be compared");
  const csv = rankingCsv({ at: "2027-01-01T00:00:00Z", by: "x", of: 9, recruiting: 1, studies: 3, compared: 2, recentFrom: 2023, rows, index: { a: { title: "A", observational: true, type: "", start: "", sponsor: "", links: [{ label: "NCT1", href: "x" }] } }, notes: [], sourceLines: ["ClinicalTrials.gov line"] }, { title: "Study", customer: "Customer (fictional)", search: "asthma" }, () => "", (r) => r.place === 1);
  assert.match(csv, /NCT1 \(egfr, stage\)/);
  assert.match(csv, /3 of 9 hospitals/);
  assert.doesNotMatch(csv, /,=EVIL/, "no formula");
});

test("how old a saved search is, by the calendar", async () => {
  const { agoWords, daysSince, OLD_DAYS } = await import("../src/lib/saved-search-model");
  const now = new Date("2027-01-31T01:00:00Z");
  assert.equal(daysSince(new Date("2027-01-30T23:00:00Z"), now), 1);
  assert.equal(daysSince(new Date("2027-01-01T12:00:00Z"), now), OLD_DAYS, "30 days old is not more than 30");
  assert.deepEqual([0, 1, 45].map(agoWords), ["today", "yesterday", "45 days ago"]);
});
