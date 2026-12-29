import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { afterSecondReading, candidates, checkOverview, checkStatement, choosePapers, emaProduct, excerpt, fdaProduct, fdaSearch, medicineList, narrowness, overviewKey, overviewSearches, parseSources, statementsOf, substanceKey, type Product, type RawStatement, type SourceText } from "../src/lib/disease-overview-model";
import { pmcText } from "../src/lib/pmc-model";
import { foldWithMap } from "../src/lib/protocol-check";

// Every disease, paper, medicine and figure here is fictional.
const TEXT = "Examplitis is a fictional disease of the elbow. It affects 40 of 100 000 adults a year in Exampleland. Doctors first give fictizumab, then examplinib when EXM-1a is found. It may shorten life.";
const paper = (o: Partial<SourceText> = {}): SourceText => ({ id: "1", title: "Examplitis", journal: "J Fict", year: "2025", kind: "review", pmcid: "", text: TEXT, ...o });
const by = new Map([["1", { text: TEXT, folded: foldWithMap(TEXT) }]]);
const say = (text: string, quote: string, medicines: string[] = [], id = "1"): RawStatement => ({ text, medicines, refs: [{ id, quote }] });
const check = (s: RawStatement) => checkStatement(s, by, ["examplitis"]);

describe("disease overview: statements", () => {
  it("keeps a statement whose words stand in its paper, with the paper's own words", () => {
    const r = check(say("In Exampleland 40 of 100,000 adults get it each year.", "it affects 40 of 100 000 adults a year in exampleland"));
    assert.ok(typeof r !== "string");
    assert.equal(r.refs[0].quote, "It affects 40 of 100 000 adults a year in Exampleland");
  });
  it("leaves out invented passages, other papers, numbers, medicines and coded names that are not there", () => {
    assert.equal(check(say("It is rare.", "examplitis is a very rare disease of the knee")), "no passage of a paper holds it");
    assert.equal(check(say("It is of the elbow.", "Examplitis is a fictional disease of the elbow", [], "2")), "no passage of a paper holds it");
    assert.equal(check(say("41 of 100 000 adults get it.", "It affects 40 of 100 000 adults a year")), "a number is not in the passage");
    // The number is in the paper, but not in the passage given for it.
    assert.equal(check(say("40 of 100 000 adults get it.", "Examplitis is a fictional disease of the elbow")), "a number is not in the passage");
    assert.equal(check(say("Otherumab comes first.", "Doctors first give fictizumab, then examplinib", ["Otherumab"])), "names a medicine its papers do not");
    assert.equal(check(say("EXM-2b decides.", "then examplinib when EXM-1a is found")), "names something its papers do not");
    assert.ok(typeof check(say("EXM-1a decides on examplinib.", "then examplinib when EXM-1a is found", ["examplinib"])) !== "string");
  });
  it("lets a statement say the paper's year and a class's short form", () => {
    const src = new Map([["1", { text: "Angiotensin-converting enzyme inhibitors help in examplitis. IL-15 plays a part in it.", year: "2024", folded: foldWithMap("Angiotensin-converting enzyme inhibitors help in examplitis. IL-15 plays a part in it.") }]]);
    const c = (t: string, q: string, m: string[] = []) => typeof checkStatement(say(t, q, m), src, ["examplitis"]);
    assert.equal(c("A 2024 review names ACE inhibitors.", "Angiotensin-converting enzyme inhibitors help", ["ACE inhibitors"]), "object");
    assert.equal(c("Interleukin-15 plays a part.", "IL-15 plays a part in it"), "object");
    const titled = new Map([["1", { text: "The diagnosis rests on an A1C of 9 or more in this fictional disease.", year: "2027", title: "Examplitis, 2026: a consensus", folded: foldWithMap("The diagnosis rests on an A1C of 9 or more in this fictional disease.") }]]);
    assert.equal(typeof checkStatement(say("The 2026 consensus asks for an HbA1c of 9 or more.", "The diagnosis rests on an A1C of 9 or more"), titled, ["examplitis"]), "object");
    assert.equal(typeof checkStatement(say("The 2026 consensus asks for an HbB2d of 9 or more.", "The diagnosis rests on an A1C of 9 or more"), titled, ["examplitis"]), "string");
    assert.equal(c("A 2023 review names them.", "Angiotensin-converting enzyme inhibitors help"), "string");
    assert.equal(c("Interleukin-17 plays a part.", "IL-15 plays a part in it"), "string");
  });
  it("never lets a paper say what is approved", () => {
    for (const t of ["Fictizumab is approved for it.", "Fictizumab is licensed.", "The FDA allows fictizumab."]) assert.equal(check(say(t, "Doctors first give fictizumab, then examplinib")), "says what is approved");
  });
  it("builds the overview in a fixed order, numbers its papers by use, and drops what a second reading doubts", () => {
    const ok = say("It is a disease of the elbow.", "Examplitis is a fictional disease of the elbow");
    const raw = { plain: [ok], clinical: [{ heading: "How common it is", points: [say("40 of 100 000 adults a year in Exampleland.", "It affects 40 of 100 000 adults a year in Exampleland")] }, { heading: "What it is", points: [ok] }], treatment: [{ heading: "First treatments", points: [say("Certain death.", "It may shorten life."), say("Made up.", "nothing like this is written")] }] };
    const t = checkOverview(raw, [paper(), paper({ id: "2" })], ["examplitis"])!;
    assert.deepEqual(t.clinical.map((p) => p.heading), ["What it is", "How common it is"]);
    assert.deepEqual([t.sources.map((s) => s.id), t.read, t.dropped], [["1"], 2, 1]);
    const at = statementsOf(t).findIndex((s) => s.text === "Certain death.");
    const papers = [paper(), paper({ id: "2" })];
    const second = afterSecondReading(t, papers, ["examplitis"], new Map([[at, ""]]))!;
    assert.deepEqual([second.treatment, second.dropped], [[], 2]);
    const fixed = afterSecondReading(t, papers, ["examplitis"], new Map([[at, "It may shorten life."]]))!;
    assert.deepEqual([fixed.treatment[0].points[0].text, fixed.dropped], ["It may shorten life.", 1], "shortened to what its passage says");
    assert.equal(afterSecondReading(t, papers, ["examplitis"], new Map([[at, "It shortens life by 9 years."]]))!.treatment.length, 0, "the shorter one is checked too");
    assert.equal(second.plain[0].text, "Examplitis is a disease of the elbow.", "the first sentence names the disease");
    assert.equal(afterSecondReading(t, papers, ["examplitis"], new Map([[0, ""]])), null, "without a plain summary there is no overview");
  });
});

describe("disease overview: papers", () => {
  it("searches titles in every spelling, without short forms", () => {
    const s = overviewSearches(["haemophilia A", "HEMA"], 2026);
    assert.match(s[0].term, /"haemophilia A"\[ti\] OR "hemophilia A"\[ti\]/);
    assert.doesNotMatch(s[0].term, /HEMA"\[ti\]/);
  });
  it("prefers general papers and refuses other diseases", () => {
    const f = [{ id: "1", title: "Cardiac toxicity of tyrosine kinase inhibitors in small cell lung cancer" }, { id: "2", title: "Small Cell Lung Cancer: A Review" }, { id: "3", title: "Non-small cell lung cancer: a review" }];
    assert.equal(narrowness(f[1].title, ["small cell lung cancer"]), 0);
    assert.deepEqual(choosePapers(f, ["small cell lung cancer"], 5, new Set()).map((x) => x.id), ["2", "1"]);
    assert.deepEqual(choosePapers(f, ["small cell lung cancer"], 5, new Set(["2"])).map((x) => x.id), ["1"]);
  });
  it("reads book chapters too, never their authors", () => {
    const long = "A fictional chapter on examplitis. ".repeat(12);
    const r = parseSources(`<PubmedBookArticle><PMID>7</PMID><ArticleTitle>Examplitis.</ArticleTitle><BookTitle>Fict Book</BookTitle><AuthorList><Author><LastName>Hidden</LastName></Author></AuthorList><PubDate><Year>2025</Year></PubDate><Abstract><AbstractText>${long}</AbstractText></Abstract></PubmedBookArticle>`);
    assert.deepEqual([r[0].id, r[0].title, r[0].journal, r[0].year], ["7", "Examplitis", "Fict Book", "2025"]);
    assert.doesNotMatch(JSON.stringify(r), /Hidden/);
  });
  it("takes a full article only under a licence that allows reuse, some of every section", () => {
    const art = (id: string, lic: string) => `<article><front><article-id pub-id-type="pmc">${id}</article-id><permissions><license xlink:href="https://creativecommons.org/licenses/${lic}/4.0/"/></permissions></front><body><sec><title>Signs</title><p>The elbow hurts.</p></sec><sec><title>Care</title><p>Rest helps.</p></sec></body></article>`;
    const [a, b] = pmcText(art("11", "by") + art("12", "by-nc"), 1000);
    assert.match(a.text, /Signs\nThe elbow hurts\.\n\nCare\nRest helps\./);
    assert.deepEqual([b.licence, b.text], ["CC BY-NC", ""]);
  });
  it("is not written for a search in a registry's own syntax", () => {
    assert.equal(overviewKey("examplitis", ["Examplitis"]), "examplitis");
    for (const c of ["examplitis AND elbow", '"examplitis"', "ORPHA:586", "ab"]) assert.equal(overviewKey(c, [c]), null);
  });
});

const product = (o: Partial<Product>): Product => ({ agency: "us", brand: "Exemplar", substance: "examplinib", indication: "Exemplar is indicated for examplitis.", url: "", marks: [], group: "", since: "1", ...o });
const READ = { eu: { read: "2026-12-01" }, us: { read: "2026-12-01" } };

describe("disease overview: medicines", () => {
  it("evens out the names of a substance on both lists", () => {
    assert.equal(substanceKey("EXAMPLINIB MESYLATE"), "examplinib");
    assert.equal(substanceKey("BEVACIZUMAB-MALY"), "bevacizumab");
    assert.equal(substanceKey("fam-trastuzumab deruxtecan-nxki"), "trastuzumab deruxtecan");
    assert.equal(substanceKey("Pioglitazone and Metformin Hydrochloride"), substanceKey("metformin;pioglitazone"));
    assert.equal(substanceKey("GLYBURIDE-METFORMIN HYDROCHLORIDE"), "glyburide + metformin");
    assert.equal(substanceKey("METFORMIN ER 500 MG"), "metformin");
    assert.notEqual(substanceKey("fenofibric acid"), substanceKey("fenofibrate"));
  });
  it("cuts a long text to what names the disease, word for word", () => {
    const filler = "It is indicated for another fictional illness of the toe. ".repeat(60);
    const e = excerpt(`Exemplar is a kinase inhibitor. ${filler}Exemplar treats examplitis in adults. ${filler}`, ["examplitis"], 400);
    assert.match(e, /^Exemplar is a kinase inhibitor\./);
    assert.match(e, /\[…\] .*Exemplar treats examplitis in adults\./);
    assert.ok(e.length < 700);
  });
  it("judges originals one by one and counts their copies", () => {
    const c = candidates([product({}), product({ brand: "Examplinib", marks: ["generic"] }), product({ brand: "Exemplar Two", since: "2" }), product({ brand: "Else", indication: "For another illness." }), product({ agency: "eu", brand: "Examplinib Test", marks: ["generic"] })], ["examplitis"]);
    assert.deepEqual(c.map((x) => [x.product.agency, x.product.brand, x.others]), [["eu", "Examplinib Test", 0], ["us", "Exemplar", 1], ["us", "Exemplar Two", 0]]);
  });
  it("puts a salt only the FDA names with EMA's substance, never another medicine", () => {
    const c = candidates([product({ agency: "eu", substance: "examplinib" }), product({ substance: "EXAMPLINIB PIDOLATE" }), product({ brand: "Conjugate", substance: "examplinib vedotin" })], ["examplitis"]);
    assert.deepEqual(c.map((x) => `${x.product.agency} ${x.key}`).sort(), ["eu examplinib", "us examplinib", "us examplinib vedotin"]);
    assert.equal(substanceKey("GLYCOPYRROLATE"), substanceKey("glycopyrronium bromide"));
  });
  it("names a brand whose indication EMA's list leaves out beside the copies of its substance", () => {
    const c = candidates([product({ agency: "eu", brand: "Original", indication: "Please refer to the product information document." }), product({ agency: "eu", brand: "Copy", marks: ["biosimilar"] })], ["examplitis"]);
    const l = medicineList(c, [{ id: c[0].id, use: "treats", quote: "Exemplar is indicated for examplitis", kind: "" }], ["examplitis"], READ);
    assert.deepEqual(l.treats[0].eu?.brands.map((b) => [b.name, b.marks[0]]), [["Original", "read its product information"], ["Copy", "biosimilar"]]);
  });
  it("lists a medicine as a treatment only when the official words say so", () => {
    const c = candidates([product({ agency: "eu", indication: "Exemplar is a kinase inhibitor for the treatment of examplitis." }), product({ indication: "( 1.2 ) indicated for examplitis in adults" }), product({ brand: "Nausafix", substance: "nausafixone", indication: "For vomiting in examplitis." }), product({ brand: "Notthis", substance: "notthisol", indication: "Not studied in examplitis." }), product({ brand: "Badquote", substance: "badquotine", indication: "For pain in examplitis." })], ["examplitis"]);
    const id = (b: string, a = "us") => c.find((x) => x.product.brand === b && x.product.agency === a)!.id;
    const l = medicineList(c, [
      { id: id("Exemplar", "eu"), use: "treats", quote: "for the treatment of examplitis", kind: "kinase inhibitor" },
      { id: id("Exemplar"), use: "treats", quote: "( 1.2 ) indicated for examplitis in adults", kind: "wonder drug" },
      { id: id("Nausafix"), use: "related", quote: "For vomiting in examplitis", kind: "" },
      { id: id("Notthis"), use: "no", quote: "", kind: "" },
      { id: id("Badquote"), use: "treats", quote: "cures examplitis for ever", kind: "" },
    ], ["examplitis"], READ);
    assert.deepEqual(l.treats.map((m) => [m.name, m.kind, m.eu?.quote, m.us?.quote]), [["examplinib", "kinase inhibitor", "for the treatment of examplitis", "indicated for examplitis in adults"]]);
    assert.deepEqual(l.related.map((m) => m.name), ["badquotine", "nausafixone"], "a quote that is not in the text never makes a treatment");
    const one = medicineList(c, [{ id: id("Exemplar", "eu"), use: "treats", quote: "for the treatment of examplitis", kind: "" }, { id: id("Exemplar"), use: "related", quote: "indicated for examplitis in adults", kind: "" }], ["examplitis"], READ);
    assert.deepEqual([one.treats[0].us?.related, one.related.some((m) => m.name === "examplinib")], [true, false], "what the other agency lists it for is said, never lost");
    const unsorted = medicineList(c, null, ["examplitis"], READ);
    assert.deepEqual([unsorted.sorted, unsorted.treats.length], [false, 4]);
  });
  it("reads only authorised human medicines and approved applications", () => {
    const ema = { category: "Human", medicine_status: "Authorised", name_of_medicine: "Exemplar (previously Oldname)", international_non_proprietary_name_common_name: "examplinib", therapeutic_indication: "For&nbsp;examplitis", generic: "No", orphan_medicine: "Yes", marketing_authorisation_date: "19/04/2023", medicine_url: "https://www.ema.europa.eu/en/medicines/human/EPAR/exemplar" };
    assert.deepEqual(emaProduct(ema), { agency: "eu", brand: "Exemplar", substance: "examplinib", indication: "For examplitis", url: ema.medicine_url, marks: ["orphan"], group: "", since: "2023-04-19" });
    assert.equal(emaProduct({ ...ema, medicine_status: "Withdrawn" }), null);
    assert.equal(emaProduct({ ...ema, category: "Veterinary" }), null);
    const fda = { set_id: "00000000-0000-0000-0000-000000000000", indications_and_usage: ["1 INDICATIONS AND USAGE EXEMPLAR is indicated for examplitis."], openfda: { application_number: ["NDA999001"], brand_name: ["EXEMPLAR", "EXEMPLAR XR"], generic_name: ["EXAMPLINIB D/P"], substance_name: ["EXAMPLINIB MESYLATE"] } };
    assert.equal(fdaProduct(fda)!.substance, "EXAMPLINIB MESYLATE");
    assert.deepEqual([fdaProduct(fda)!.brand, fdaProduct(fda)!.indication], ["EXEMPLAR / EXEMPLAR XR", "EXEMPLAR is indicated for examplitis."]);
    assert.equal(fdaProduct({ ...fda, openfda: { ...fda.openfda, application_number: undefined } }), null, "sold without an approval");
    assert.match(fdaSearch(["examplitis"], "NDA* BLA*"), /^indications_and_usage:\("examplitis"\) AND .*NDA\* BLA\*\)$/);
  });
});
