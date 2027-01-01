import assert from "node:assert/strict";
import { test } from "node:test";
import { customerNames, isCustomers, questionOf, rankSites, WordIndex, wordsOf } from "../src/lib/ranking-model";
import { ctgovText } from "../src/lib/ranking-text";

const index = () => {
  const x = new WordIndex();
  x.add({ key: "A", text: "Fictional trial of beispielmab in ulcerative colitis. Endoscopic remission. Prior anti-TNF." });
  x.add({ key: "B", text: "Fictional registry of ulcerative colitis. Fatigue. Diet." });
  x.add({ key: "C", text: "Fictional trial of mustermab and beispielmab in ulcerative colitis. Endoscopic healing. Anti-TNF failure." });
  x.add({ key: "D", text: "Fictional survey of ulcerative colitis and diet. Fatigue." });
  x.add({ key: "E", text: "Ulcerative colitis and sleep." });
  x.add({ key: "F", text: "Ulcerative colitis and work." });
  return x;
};

test("words: names with numbers and dashes stay whole, numbers alone and short words say nothing", () => {
  assert.deepEqual(wordsOf("Anti-HPA-1a, CD38 and 52 weeks of Müller's IVIG at 5 mg"), ["anti-hpa-1a", "cd38", "weeks", "muller", "ivig"]);
});

test("closeness: what the protocol shares with a study decides, rare words most; words of every study count for nothing", () => {
  const c = index().closeness("Adults with ulcerative colitis starting Beispielmab after anti-TNF. Endoscopic remission.");
  assert.equal(Math.max(c.get("A")!.c, c.get("C")!.c), 1);
  assert.ok(c.get("A")!.c > 0.5 && c.get("C")!.c > 0.5);
  assert.equal(c.get("B")!.c, 0);
  assert.ok(c.get("A")!.words.includes("anti-TNF"), "written as the protocol writes it");
  assert.ok(c.get("A")!.words.includes("beispielmab"));
  assert.ok(![...c.values()].some((x) => x.words.includes("colitis")), "in every study: no reason");
});

test("closeness: of three studies two can name the medicine; a word of all three says nothing", () => {
  const x = new WordIndex();
  for (const [key, text] of [["A", "Rareitis. Beispielmab."], ["B", "Rareitis. Beispielmab."], ["C", "Rareitis. Sleep."]]) x.add({ key, text });
  const c = x.closeness("Rareitis treated with Beispielmab");
  assert.deepEqual([c.get("A")!.words, c.get("C")!.c], [["beispielmab"], 0]);
});

test("what is asked: who, treatments and outcomes; covariates and the period are left out, and nothing read means no ranking", () => {
  const items = [{ kind: "inclusion", wording: "Adults" }, { kind: "arm", wording: "Beispielmab" }, { kind: "covariate", wording: "Smoking" }, { kind: "period", wording: "2015 to 2024" }, { kind: "outcome", wording: "Remission" }];
  assert.equal(questionOf({ title: "T", condition: "ulcerative colitis" }, items), "T. ulcerative colitis. Adults. Beispielmab. Remission");
  assert.equal(questionOf({ title: "T", condition: "ulcerative colitis" }, [items[2]]), "");
});

test("the customer's own trials: under every name its company uses, as whole words at the start", () => {
  const list = [{ names: ["JNJ", "Johnson & Johnson", "Janssen"] }, { names: ["Roche", "Hoffmann-La Roche"] }, { names: ["Merck KGaA"] }, { names: ["MSD", "Merck Sharp & Dohme"] }];
  const jnj = customerNames("JNJ", list);
  assert.ok(isCustomers("Janssen Research & Development, LLC", jnj));
  assert.ok(isCustomers("Johnson & Johnson Enterprise Innovation Inc.", jnj));
  assert.ok(isCustomers("F. Hoffmann-La Roche AG", customerNames("Roche Diagnostics", list)));
  assert.ok(!isCustomers("Merck Sharp & Dohme LLC", customerNames("Merck KGaA, Darmstadt", list)));
  assert.ok(!isCustomers("Janssenia Foundation", jnj));
  assert.deepEqual(customerNames("Example Pharma (fictional)", list), ["Example Pharma (fictional)"]);
  assert.deepEqual(customerNames(" ", list), []);
});

const st = (key: string, start = "2026-01", sponsor = "Other", status = "Completed") => ({ key, nctId: key, start, sponsor, status });
test("places: closer and newer studies first, the customer's own twice, a withdrawn one for nothing", () => {
  const close = new Map([["A", { c: 1, words: ["beispielmab"] }], ["B", { c: 0.1, words: [] }], ["C", { c: 0.9, words: ["beispielmab"] }]]);
  const rank = (sites: { key: string; studies: ReturnType<typeof st>[] }[], own: string[] = []) => rankSites(sites, close, own, 2026);
  const r = rank([{ key: "far", studies: [st("B"), st("B2")].map((x) => ({ ...x, nctId: "B" })) }, { key: "near", studies: [st("A")] }, { key: "old", studies: [st("A", "2006-01")] }, { key: "gone", studies: [st("A", "2026-01", "Other", "Withdrawn")] }]);
  assert.deepEqual([...r].sort((a, b) => a[1].at - b[1].at).map(([k]) => k), ["near", "far", "old", "gone"]);
  assert.equal(r.get("gone")!.reasons.length, 0);
  const own = rank([{ key: "x", studies: [st("A")] }, { key: "y", studies: [st("C", "2026-01", "Example Pharma")] }], ["Example Pharma"]);
  assert.equal(own.get("y")!.place, 1);
  assert.equal(own.get("y")!.own, 1);
});
test("places: hospitals with equally close studies share one, in the order given; a study of another registry counts as average", () => {
  const close = new Map([["A", { c: 1, words: [] }], ["B", { c: 0.4, words: [] }], ["C", { c: 0.2, words: [] }]]);
  const r = rankSites([{ key: "one", studies: [st("A")] }, { key: "two", studies: [st("A")] }, { key: "ctis", studies: [{ ...st("2024-1"), nctId: undefined }] }, { key: "last", studies: [st("C")] }], close, [], 2026);
  assert.deepEqual(["one", "two", "ctis", "last"].map((k) => [r.get(k)!.place, r.get(k)!.tied, r.get(k)!.at]), [[1, 1, 0], [1, 1, 1], [3, 0, 2], [4, 0, 3]]);
  assert.equal(r.get("ctis")!.reasons[0].words, undefined, "not compared is said, not guessed");
});

test("a registered study's text: titles, conditions, treatments, outcomes and criteria", () => {
  assert.equal(
    ctgovText({ protocolSection: { identificationModule: { nctId: "NCT9", briefTitle: "T" }, conditionsModule: { conditions: ["UC"] }, armsInterventionsModule: { interventions: [{ name: "Beispielmab" }] }, outcomesModule: { primaryOutcomes: [{ measure: "Remission" }] }, eligibilityModule: { eligibilityCriteria: "Adults" } } }),
    "T. UC. Beispielmab. Remission. Adults",
  );
});
