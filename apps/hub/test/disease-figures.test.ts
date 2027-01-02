import assert from "node:assert/strict";
import { test } from "node:test";
import { asSentence, aside, checkFigure, figureCountries, firstOfEach, forSearch, near, fromOrphanet, fromStatistics, inWords, shownValue, UNSTATED, withFound, type CommonFigure, type FigureSource, type RawFigure } from "../src/lib/disease-figures-model";
import type { EpiFigure, OrphaRow } from "../src/lib/epi-model";

// Figures below are made up for the tests.
const paper: FigureSource = { id: "1", name: "Example J", title: "Epidemiology of asthma in Germany: a claims data study", year: "2021", url: "https://pubmed.ncbi.nlm.nih.gov/1/", text: "We used claims data of 2019. The prevalence of asthma was 4.2% (1,234,567 people) and the incidence 31.5 per 10,000 person-years. Type 2 diabetes was seen in 8%." };
const page: FigureSource = { id: "https://register.example.org/a", name: "register.example.org", title: "Asthma bronchiale", year: "", url: "https://register.example.org/a", text: "Im Jahr 2022 erkrankten in Deutschland 56.690 Menschen neu. Die rohe Erkrankungsrate lag bei 165,4 je 100.000 Einwohner.", page: true };
const sources = new Map([paper, page].map((s) => [s.id, s]));
const raw = (o: Partial<RawFigure>): RawFigure => ({ area: "Germany", measure: "prevalence", value: "4.2", per: "percent", people: "", year: "2019", who: "", refs: [{ id: "1", quote: "The prevalence of asthma was 4.2% (1,234,567 people)" }], ...o });
const check = (o: Partial<RawFigure>) => checkFigure(raw(o), sources, ["asthma"], ["Germany", "Europe"]);

test("a figure stands only with its number, unit, year and words in the source", () => {
  const ok = check({ people: "1,234,567" }) as CommonFigure;
  assert.equal(ok.value, "4.2%");
  assert.equal(ok.people, "1,234,567 people");
  assert.equal(ok.source.said, "The prevalence of asthma was 4.2% (1,234,567 people)");
  assert.equal(check({ value: "4.3" }), "the number is not in the passage");
  assert.equal(check({ refs: [{ id: "1", quote: "The prevalence of asthma was 4.2 percent of everybody" }] }), "no passage of the source holds it");
  assert.equal(check({ per: "per_1000" }), "the unit is not in the passage");
  assert.equal(check({ year: "2018" }), "the year is not in the source");
  assert.equal((check({ year: "2019" }) as CommonFigure).year, "2019");
  assert.equal(check({ area: "Spain" }), "an area nobody asked for");
  assert.equal(check({ refs: [{ id: "9", quote: "The prevalence of asthma was 4.2%" }] }), "a source that was not read");
  assert.equal(check({ refs: [{ id: "1", quote: "The prevalence of asthma was 4.2%" }, { id: page.id, quote: "Im Jahr 2022 erkrankten" }] }), "joins two sources");
  assert.equal(typeof check({ people: "999" }), "object");
  assert.equal((check({ people: "999" }) as CommonFigure).people, undefined, "a number of people that is not there is not shown");
});

test("pages in other languages write numbers their own way", () => {
  const at = (quote: string) => [{ id: page.id, quote }];
  const n = check({ measure: "incidence", value: "56.690", per: "people", year: "2022", refs: at("erkrankten in Deutschland 56.690 Menschen neu") }) as CommonFigure;
  assert.equal(n.value, "56,690 people");
  const r = check({ measure: "incidence", value: "165,4", per: "per_100000", year: "2022", refs: at("Die rohe Erkrankungsrate lag bei 165,4 je 100.000 Einwohner") }) as CommonFigure;
  assert.equal(r.value, "165.4 per 100,000");
  const two = new Map([["2", { ...page, id: "2", text: "Asthma in Deutschland: 1,234 je 100.000 Einwohner." }]]);
  assert.equal(checkFigure(raw({ value: "1,234", per: "per_100000", year: "", refs: [{ id: "2", quote: "1,234 je 100.000 Einwohner" }] }), two, ["asthma"], ["Germany"]), "a number that can be read in two ways");
});

test("millions, letters written in two parts, and what a source says near a number", () => {
  const two = new Map([["2", { ...page, id: "2", text: "In 2022 an estimated 2.48 million new cases of asthma were diagnosed. 24.850 Frauen und 33.490 Ma\u0308nner".normalize("NFC") }]]);
  const r = checkFigure(raw({ measure: "incidence", value: "2.48 million", per: "people", year: "2022", refs: [{ id: "2", quote: "an estimated 2.48 million new cases of asthma were diagnosed" }] }), two, ["asthma"], ["Germany"]) as CommonFigure;
  assert.equal(r.value, "2.48 million people");
  assert.equal(checkFigure(raw({ value: "48 million", per: "people", year: "", refs: [{ id: "2", quote: "an estimated 2.48 million new cases of asthma were diagnosed" }] }), two, ["asthma"], ["Germany"]), "the number is not in the passage");
  assert.equal(typeof checkFigure(raw({ value: "24.850", per: "people", year: "", refs: [{ id: "2", quote: "24.850 Frauen und 33.490 Ma\u0308nner" }] }), two, ["asthma"], ["Germany"]), "object");
  assert.match(near("Im Jahr 2023 erkrankten 24 850 Frauen neu", "24.850"), /erkrankten 24 850 Frauen/);
  assert.equal(near("124.850 Frauen", "24.850"), "");
});

test("a register's men and women are added up, each checked", () => {
  const reg = new Map([["2", { ...page, id: "2", text: "Im Jahr 2023 erkrankten 24.850 Frauen und 33.490 Männer neu." }]]);
  const both = (value: string) => checkFigure(raw({ measure: "incidence", value, per: "people", year: "2023", refs: [{ id: "2", quote: "Im Jahr 2023 erkrankten 24.850 Frauen und 33.490 Männer neu" }] }), reg, ["asthma"], ["Germany"]);
  const f = both("24.850 + 33.490") as CommonFigure;
  assert.deepEqual([f.value, f.who, f.year], ["58,340 people", "men and women added up", "2023"]);
  assert.equal(both("24.850 + 33.491"), "the number is not in the passage");
});

test("rates are shown per 100,000, exactly", () => {
  assert.equal(shownValue("31.5", "per_10000"), "315 per 100,000");
  assert.equal(shownValue("0.7", "per_million"), "0.07 per 100,000");
  assert.equal(shownValue("2.2", "per_1000"), "220 per 100,000");
  assert.equal(shownValue("1,100", "one_in"), "1 in 1,100");
  assert.equal(shownValue("27 000", "people"), "27,000 people");
});

test("the second reading gets a figure as a sentence", () => {
  const f = check({ who: "adults" }) as CommonFigure;
  assert.equal(asSentence(f, "asthma"), "In Germany, people living with asthma: 4.2%, 2019; counted: adults.");
});

test("official statistics: Orphanet's validated means, WHO before surveys, nothing wider than the disease", () => {
  const row = (o: Partial<OrphaRow>): OrphaRow => ({ type: "Prevalence at birth", area: "Europe", cls: "1-9 / 100 000", per100k: 3.96, validated: true, refs: [], ...o }) as OrphaRow;
  const o = fromOrphanet([row({ validated: false, per100k: 9 }), row({}), row({ type: "Point prevalence", per100k: null }), row({ type: "Lifetime Prevalence" })], { term: "Example", url: "https://x" });
  assert.deepEqual(o.map((f) => [f.measure, f.value]), [["birth", "4 per 100,000"], ["prevalence", "1 to 9 per 100,000"]]);
  const fig = (x: Partial<EpiFigure>): EpiFigure => ({ source: "who", label: "Prevalence of it, age-standardised (%)", area: "France", year: "2020", value: 2.7, sex: "T", ...x }) as EpiFigure;
  const s = fromStatistics([fig({ source: "eurostat", label: "People reporting it", value: 5 }), fig({ year: "2019" }), fig({})], "It counts all types.");
  assert.equal(s.length, 1);
  assert.deepEqual([s[0].value, s[0].year, s[0].standardised], ["2.7%", "2020", true]);
  assert.deepEqual(fromStatistics([fig({})], "Broader than the disease."), []);
});

test("a search shows its countries; Europe and the world only where a country has none", () => {
  const f = (area: string, o: Partial<CommonFigure> = {}): CommonFigure => ({ area, measure: "prevalence", value: "1%", year: "2020", who: "", source: { name: "Example J", url: "", said: "" }, ...o });
  const kept = withFound(null, ["France", "Italy", "Europe", "Worldwide"], [f("France"), f("France", { value: "2%" }), f("Europe")], "2027-01-02");
  assert.equal(kept.figures.length, 2, "the first of each");
  assert.deepEqual(forSearch(kept, ["France"]).figures.map((x) => x.area), ["France"]);
  const both = forSearch(kept, ["France", "Italy"]);
  assert.deepEqual([both.figures.map((x) => x.area), both.none, both.left], [["France", "Europe"], ["Italy"], 0]);
  assert.deepEqual(forSearch(withFound(null, ["Italy"], [f(UNSTATED)], ""), ["Italy"]).figures.map((x) => x.area), [UNSTATED]);
  assert.deepEqual(forSearch(withFound(null, ["Italy", "France"], [f(UNSTATED), f("Italy")], ""), ["Italy", "France"]).figures.map((x) => x.area), ["Italy", UNSTATED]);
  assert.deepEqual(forSearch(withFound(null, ["Italy"], [f(UNSTATED), f("Italy")], ""), ["Italy"]).figures.map((x) => x.area), ["Italy"]);
  const again = withFound(kept, ["France"], [f("France", { value: "3%" })], "2027-02-02");
  assert.deepEqual(firstOfEach(again.figures).map((x) => [x.area, x.value]), [["Europe", "1%"], ["France", "3%"]]);
  assert.equal(figureCountries(["Malta", "Germany", "Cyprus", "Estonia", "Latvia", "Lithuania", "Iceland", "Slovenia", "France", "Italy"]).slice(0, 3).join(), "Germany,France,Italy");
  assert.deepEqual(inWords({ figures: [f("France", { people: "300 people", who: "adults" })], none: [], left: 0 }), ["People living with it: France 1% (about 300 people, adults, 2020), Example J."]);
  assert.equal(aside(f("France", { year: "", source: { name: "", url: "", said: "", id: "1", year: "2021" } })), "published 2021");
});
