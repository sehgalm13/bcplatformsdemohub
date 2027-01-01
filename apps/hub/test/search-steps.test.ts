import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { SearchSnapshot } from "../src/lib/saved-search-model";
import { listed, asOne, firstMissing, nextStep, resultsQuery, runKey, scopeOf, stepOf, stepQuery, stepsOf, type StepId } from "../src/lib/search-steps";
import { ALL_COUNTRIES } from "../src/lib/site-intel-model";

test("the disease and countries of an address, however they are written", () => {
  assert.deepEqual(scopeOf({ condition: "  Lung   cancer ", countries: ["Germany", "France", "Germany"] }), { condition: "Lung cancer", countries: scopeOf({ condition: "x", countries: "France,Germany" })!.countries });
  assert.equal(scopeOf({ countries: "France" }), null, "a search needs a disease");
  assert.equal(scopeOf({ condition: " " }), null);
  assert.deepEqual(scopeOf({ condition: "asthma", countries: ["European Union", "Italy"] })!.countries, ["Italy"], "no country, no scope");
  assert.equal(scopeOf({ condition: "asthma", countries: "Atlantis" }), null, "an unknown country never means all of them");
  assert.deepEqual(scopeOf({ condition: "asthma", countries: [...ALL_COUNTRIES] })!.countries, [], "all of them is the same as none named");
  const key = (c: string, l: string[]) => runKey(scopeOf({ condition: c, countries: l })!);
  assert.equal(key("Asthma", ["France", "Italy"]), key("asthma", ["Italy", "France"]));
  assert.notEqual(key("asthma", ["France"]), key("asthma", ["Italy"]));
});

test("no page is skipped", () => {
  assert.equal(firstMissing([], "sites"), null);
  assert.equal(firstMissing([], "rwd"), "sites");
  assert.equal(firstMissing(["sites"], "rwd"), null);
  assert.equal(firstMissing(["sites"], "epi"), "rwd");
  assert.equal(firstMissing(["sites", "epi", "studies"], "results"), "rwd", "a gap is found wherever it is");
  assert.equal(firstMissing(["studies", "epi", "rwd", "sites"], "results"), null);
  const way: string[] = ["sites"];
  while (way.at(-1) !== "results") way.push(nextStep(way.at(-1) as StepId));
  assert.deepEqual(way, ["sites", "rwd", "epi", "studies", "results"]);
  assert.deepEqual([{}, { mode: "rwd", cat: "bbmri" }, { mode: "epi" }, { mode: "studies" }, { view: "studies" }].map(stepOf), ["sites", "rwd", "epi", "studies", "sites"]);
});

test("a page's address: the search's disease and countries, its own settings kept", () => {
  const s = { condition: "asthma", countries: ["Italy"] };
  assert.equal(stepQuery("sites", s), "condition=asthma&countries=Italy");
  assert.equal(stepQuery("rwd", s), "mode=rwd&cat=all&go=1&condition=asthma&countries=Italy");
  assert.equal(stepQuery("rwd", s, "mode=rwd&cat=all&go=1&condition=copd&countries=Spain&weak=1"), "mode=rwd&cat=all&go=1&condition=asthma&countries=Italy&weak=1");
  assert.equal(stepQuery("sites", s, "condition=copd&since=2015"), "condition=asthma&countries=Italy&since=2015");
  assert.equal(resultsQuery(s), "mode=results&condition=asthma&countries=Italy");
});

test("a saved search run again goes through every page; one that cannot stays as it was", () => {
  const own = [{ step: "sites", query: "condition=asthma" }];
  assert.equal(stepsOf({ query: "condition=asthma", steps: own }), own, "its own pages");
  const old = stepsOf({ query: "condition=asthma&countries=Italy&since=2015" })!;
  assert.deepEqual(old.map((s) => s.step), ["sites", "rwd", "epi", "studies"]);
  assert.equal(old[0].query, "condition=asthma&countries=Italy&since=2015", "its settings as they were");
  assert.equal(old[2].query, "mode=epi&condition=asthma&countries=Italy");
  const data = stepsOf({ query: "mode=rwd&cat=all&go=1&condition=asthma&countries=Italy&weak=1" })!;
  assert.match(data[1].query, /weak=1/);
  assert.equal(data[0].query, "condition=asthma&countries=Italy");
  assert.equal(stepsOf({ query: "mode=rwd&cat=all&go=1&condition=asthma" }), null, "the registries are never searched worldwide unasked");
  assert.equal(stepsOf({ query: "mode=rwd&cat=bbmri&go=1&condition=asthma&countries=Italy" }), null, "one source alone");
  assert.equal(stepsOf({ query: "mode=rwd&cat=ern" }), null);
});

test("what the pages found becomes one result, and a page that failed is said", () => {
  const snap = (where: string) => ({ v: 1, where, title: "Asthma", at: "", settings: [{ label: "Searched", value: where }, { label: "Countries", value: "Italy" }], figures: [], gaps: [], tables: [], notes: [], sources: [] }) as SearchSnapshot;
  const one = asOne([{ step: "sites", snapshot: snap("Studies and sites") }, { step: "rwd", snapshot: snap("Real-world data sources") }, { step: "epi", snapshot: null }, { step: "studies", snapshot: snap("Published studies") }])!;
  assert.deepEqual(one.beside!.snapshots.map((s) => s.where), ["Real-world data sources", "Published studies"]);
  assert.deepEqual(one.beside!.not, ["Disease epidemiology could not be read."]);
  assert.equal(one.settings[0].value, "Studies and sites, Real-world data sources, Published studies");
  assert.equal(asOne([{ step: "sites", snapshot: null }]), null);
});

test("a list of one holder goes beyond the search it was opened from, whose address it keeps", () => {
  const sp = { condition: "asthma", countries: ["France"], holder: "x" };
  assert.equal(listed(sp), sp);
  assert.deepEqual(listed({ ...sp, whole: "countries" }), { ...sp, whole: "countries", countries: undefined });
  assert.deepEqual(listed({ ...sp, whole: ["all"] }), { ...sp, whole: ["all"], countries: undefined, condition: undefined });
});
