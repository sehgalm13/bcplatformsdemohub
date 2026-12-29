import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { candidates, medicineList, type MedicineList, type Product, type SourceText, type Verdict } from "../src/lib/disease-overview-model";
import { afterCareReading, bareText, careEntries, careTrial, checkCare, listed, pipelineNames, practiceNames, trialsToRead, trialText, withElsewhere, withoutListed, type CareTrial, type CareVerdict, type Found, type Page, type RawCare } from "../src/lib/treatments-model";

const file = (f: string) => JSON.parse(readFileSync(new URL(`../../../tests/e2e/fixtures/${f}`, import.meta.url), "utf8"));
const given = file("ctgov-studies.json").overview["lung cancer"] as { papers: SourceText[]; products: Product[]; trials: CareTrial[]; pages: Page[] };
const said = file("protocol-ai.json").diseaseOverview["lung cancer"] as { verdicts: (Omit<Verdict, "id"> & { brand: string })[]; care: RawCare; careVerdicts: CareVerdict[] };
const names = ["lung cancer"];
const cands = candidates(given.products, names);
const meds: MedicineList = medicineList(cands, cands.flatMap((c) => said.verdicts.filter((v) => v.brand === c.product.brand).map((v) => ({ ...v, id: c.id }))), names, { eu: { read: "" }, us: { read: "" } });
const run = (raw: RawCare, found: Found = given, log?: (t: string, w: string) => void) => checkCare(raw, found, meds, names, 1, log);
const fact = (text: string, id: string, quote: string, medicines: string[] = []) => ({ text, refs: [{ id, quote }], medicines });
const paper = (text: string): SourceText => ({ id: "1", title: "Lung cancer care", journal: "J", year: "2024", kind: "review", pmcid: "", text });

describe("treatments: what stands", () => {
  const why = new Map<string, string>();
  const care = run(said.care, given, (t, w) => why.set(t, w));
  it("keeps rows whose facts are copied from a source and leaves the others out", () => {
    assert.deepEqual(practiceNames(care), ["Fictiplatin", "Breathing exercises", "Surgery"]);
    assert.equal(why.get("Examplinib"), "is on an agency's list");
    assert.equal(why.get("Invented therapy is often used."), "no passage of a paper holds it");
    assert.equal(why.get("Notused is popular."), "no passage of a paper holds it", "a blocked site is no source");
    assert.equal(why.get("Breathing exercises help 9 of 10 people."), "a number is not in the passage");
  });
  it("takes trials, phases and what is stopped from the registry; approved medicines are no candidates", () => {
    assert.deepEqual(care.pipeline.map((p) => [p.name, p.stage, p.stopped, p.trials.map((t) => t.id).join()]), [["Candidatib", "Phase 3", false, "NCT99000901"], ["Haltumab", "Phase 2", true, "NCT99000902"]]);
    assert.equal(why.get("Testumab"), "is on an agency's list");
    assert.deepEqual(pipelineNames(care), ["Candidatib (phase 3)"]);
  });
  it("reads a page without its layout, and says approval only with the page's words", () => {
    assert.match(care.pipeline[0].facts[1].text, /approved in the United States/);
    assert.equal(run({ specific: [fact("Candidatib is approved.", given.pages[0].url, "received orphan status none", ["candidatib"])], practice: [], pipeline: [] }).specific.length, 0);
    assert.equal(run({ specific: [fact("Fictiplatin is approved.", "99000102", "When the disease comes back, fictiplatin may be used")], practice: [], pipeline: [] }).specific.length, 0);
    assert.equal(bareText("## A [link](https://x.example/a_(b)) and **bold**\n- point"), "A link and bold point");
  });
  it("takes what a candidate is approved for elsewhere from the official text, without its section numbers", () => {
    const [c, h] = withElsewhere(care, given.products).pipeline;
    assert.deepEqual(c.elsewhere, [{ agency: "us", brand: "Candidox", url: given.products.at(-1)!.url, quote: "CANDIDOX is a fictional pathway blocker indicated for the treatment of: a fictional rash in adults. a fictional itch." }]);
    assert.equal(h.elsewhere, undefined);
  });
  it("takes a name with its code, the date a page bears, an agency only named, and drops a stop nobody states", () => {
    const page: Page = { url: "https://news.example/a", title: "News", read: "", text: `July 31, 2025. Ivonex met its goal in lung cancer. The FDA has accepted the application for Ivonex. Haltix was studied in 169 people. ${"More of the page. ".repeat(8)}` };
    const row = (name: string, text: string, quote: string, stopped = false) => ({ name, brand: "", company: "", what: "antibody", trials: [], stopped, facts: [fact(text, page.url, quote)] });
    const c = run({ specific: [], practice: [], pipeline: [row("Ivonex (AK112)", "In July 2025 the FDA had accepted an application for Ivonex.", "The FDA has accepted the application for Ivonex"), row("Haltix (HX-1)", "Haltix was studied in 169 people.", "Haltix was studied in 169 people", true)] }, { papers: [], trials: [], pages: [page] });
    assert.deepEqual(c.pipeline.map((p) => p.name), ["Ivonex"]);
    assert.match(careEntries(c)[0].statements[0].passages[0].source, /news\.example, dated July 31, 2025/);
    const t: CareTrial = { ...given.trials[0], id: "NCT99000903", medicines: ["AK112"] };
    assert.equal(run({ specific: [], practice: [], pipeline: [{ name: "Ivonex (AK112)", brand: "", company: "", what: "antibody", trials: [t.id], stopped: false, facts: [] }] }, { papers: [], trials: [t], pages: [] }).pipeline[0].name, "AK112", "only the names its sources use");
  });
  it("adds the sentence beside the copied words that holds a missing number, never one from far away", () => {
    const page: Page = { url: "https://news.example/b", title: "News", read: "", text: `The phase III TRIAL-2 study read out. At week 52, 21.86% reached the goal with Ivonex. On placebo it was 2.40% of people. ${"Filler words without any figure here. ".repeat(60)} The company employs 777 people.` };
    const say = (t: string, q: string) => run({ specific: [fact(t, page.url, q)], practice: [], pipeline: [] }, { papers: [], trials: [], pages: [page] }).specific;
    const s = say("In the phase 3 study 21.86% reached the goal versus 2.40% on placebo.", "The phase III TRIAL-2 study read out");
    assert.deepEqual(s[0].refs.map((r) => r.quote), ["The phase III TRIAL-2 study read out", "At week 52, 21.86% reached the goal with Ivonex.", "On placebo it was 2.40% of people."]);
    assert.equal(say("The study had 777 people.", "The phase III TRIAL-2 study read out").length, 0);
    assert.equal(say("The phase 2 study had 21.86%.", "The phase III TRIAL-2 study read out").length, 0);
  });
  it("takes no answer meant for another row, even when the numbers slip", () => {
    const bare = { ...care, pipeline: [{ ...care.pipeline[0], name: "Aaatinib", facts: [] }, ...care.pipeline] };
    const e = careEntries(bare);
    assert.deepEqual(e.map((x) => x.n), [0, 1, 2, 3, 4, 5]);
    const slipped = said.careVerdicts.map((v) => ({ ...v, n: v.n + 1 }));
    const last = afterCareReading(bare, given, slipped, names);
    assert.deepEqual(last.pipeline.map((p) => [p.name, p.facts.map((f) => f.text)]), [["Aaatinib", []], ["Candidatib", said.careVerdicts[4].fixes], ["Haltumab", ["The trial of haltumab was stopped because drug levels were too low."]]]);
    assert.equal(afterCareReading(care, given, said.careVerdicts.map((v) => ({ ...v, start: "somebody else entirely here" })), names).practice.length, 0);
  });
  it("applies the second reading: shorter facts, wrong labels out, unanswered rows out", () => {
    assert.equal(careEntries(care).length, 6);
    const last = afterCareReading(care, given, said.careVerdicts, names);
    assert.deepEqual(practiceNames(last), ["Fictiplatin", "Breathing exercises"]);
    assert.equal(last.pipeline[0].facts[0].text, "Candidatib received orphan designation for lung cancer in March 2025.");
    assert.ok(last.sources.every((s) => s.id !== "99000101"));
    const none = afterCareReading(care, given, [], names);
    assert.equal(none.practice.length, 0);
    assert.deepEqual(none.pipeline.map((p) => [p.name, p.facts.length]), [["Candidatib", 0], ["Haltumab", 0]], "a trial stands on the registry, with why it was stopped");
  });
});

describe("treatments: standing", () => {
  const row = (text: string, quote: string, found: Partial<Found>, id = "1") => run({ specific: [], pipeline: [], practice: [{ setting: "", treatment: "Oldmedicine", kind: "medicine", on_list: [], facts: [fact(text, id, quote)] }] }, { papers: [], trials: [], pages: [], ...found }).practice[0].standing;
  it("off-label only when a source says it, approved only on a page that names the disease", () => {
    assert.equal(row("Oldmedicine is used off-label.", "Oldmedicine is used off-label in most centres", { papers: [paper("Today Oldmedicine is used off-label in most centres.")] }), "off-label");
    assert.equal(row("Oldmedicine helps some people.", "Oldmedicine helps some of the people treated", { papers: [paper("Here Oldmedicine helps some of the people treated.")] }), "unlisted");
    const page = (text: string): Page => ({ url: "https://agency.example/old", title: "Agency", read: "", text: `${text} ${"More of the page follows here. ".repeat(5)}` });
    assert.equal(row("Oldmedicine is indicated for lung cancer.", "Oldmedicine is indicated for lung cancer in adults", { pages: [page("Oldmedicine is indicated for lung cancer in adults.")] }, "https://agency.example/old/"), "approved");
    assert.equal(row("Oldmedicine is not approved for lung cancer.", "Oldmedicine is not approved for lung cancer", { pages: [page("Oldmedicine is not approved for lung cancer.")] }, "https://agency.example/old"), "off-label");
  });
  it("finds a name on the agencies' lists by substance, salt and brand, never by part of a word", () => {
    assert.equal(listed("examplinib mesylate", meds), "examplinib");
    assert.equal(listed("Testuva", meds), "testumab");
    assert.equal(listed("exam", meds), null);
    const care = run(said.care);
    const later: MedicineList = { ...meds, treats: [...meds.treats, { name: "candidatib", kind: "", us: { brands: [], others: 0, quote: "" } }] };
    assert.deepEqual(withoutListed(care, later).pipeline.map((p) => p.name), ["Haltumab"]);
  });
});

describe("treatments: the registry's trials", () => {
  const raw = (o: { id?: string; title?: string; status?: string; phases?: string[]; why?: string; conditions?: string[] }) => ({
    protocolSection: { identificationModule: { nctId: o.id ?? "NCT00000001", briefTitle: o.title ?? "Study" }, statusModule: { overallStatus: o.status ?? "RECRUITING", completionDateStruct: { date: "2029-12-05" }, whyStopped: o.why }, conditionsModule: { conditions: o.conditions ?? ["Lung Cancer"] }, designModule: { phases: o.phases ?? ["PHASE2", "PHASE3"] }, armsInterventionsModule: { interventions: [{ type: "DRUG", name: "Alpha" }, { type: "DRUG", name: "Placebo to Alpha" }] } },
  });
  it("reads a record, without placebo, only when it names the disease", () => {
    const t = careTrial(raw({}), names)!;
    assert.deepEqual([t.phase, t.status, t.active, t.ends, t.medicines], ["Phase 2/3", "recruiting", true, "2029-12", ["Alpha"]]);
    assert.match(trialText(t), /Phase 2\/3 trial\. Status: recruiting\. Studied: Alpha/);
    assert.equal(careTrial(raw({ conditions: ["Asthma"] }), names), null);
  });
  it("gives the latest phase first and stopped ones only with a reason", () => {
    const l = [raw({ id: "NCT00000001", phases: ["PHASE1"] }), raw({ id: "NCT00000002", phases: ["PHASE3"] }), raw({ id: "NCT00000003", status: "TERMINATED" }), raw({ id: "NCT00000004", status: "TERMINATED", why: "Sponsor decision" })].map((r) => careTrial(r, names)!);
    assert.deepEqual(trialsToRead(l).map((t) => t.id), ["NCT00000002", "NCT00000001", "NCT00000004"]);
  });
});
