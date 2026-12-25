import assert from "node:assert/strict";
import test from "node:test";
import { addressNames, addressParts, chosenNames, inCityOf, isUnitOnly, kindOf, meshFor, nameOptions, orgKind, orgRows, parsePapers, publicationsCsv, publicationsTerm, spellings, trialsOfPapers, trialUrl, unconfirmed, uninvert, withTrialSites, type Org, type Paper } from "../src/lib/publications-model.ts";
import { linkedPapers, trialPapers, type RegStudy, type StudyRow } from "../src/lib/site-intel-model.ts";

const org = (o: Partial<Org>): Org => ({ id: "I1", ror: "https://ror.org/0example01", name: "Beispielstadt University Hospital", names: [], acronyms: [], city: "Beispielstadt", cc: "DE", kind: "hospital", ...o });
const paper = (o: Partial<Paper>): Paper => ({ pmid: "1", title: "Fictional paper", journal: "Fict J", year: "2025", trials: [], ...o });

test("names: the typed one, spellings and dictionary names; broader ones start unticked", () => {
  assert.equal(uninvert("Thrombocytopenia, Neonatal Alloimmune"), "Neonatal Alloimmune Thrombocytopenia");
  assert.ok(spellings("fetal thrombocytopenia").includes("foetal thrombocytopaenia"));
  const mesh = { ui: "D1", terms: ["Thrombocytopenia, Neonatal Alloimmune", "Neonatal Thrombocytopenia", "Fetal and Neonatal Alloimmune Thrombocytopenia"] };
  const o = nameOptions("neonatal alloimmune thrombocytopenia", ["FNAIT"], mesh);
  assert.deepEqual(o.filter((x) => x.byDefault).map((x) => x.name), ["neonatal alloimmune thrombocytopenia", "FNAIT", "Fetal and Neonatal Alloimmune Thrombocytopenia"]);
  assert.deepEqual(o.filter((x) => !x.byDefault).map((x) => x.name), ["Neonatal Thrombocytopenia"]);
  // Only an exact name finds the heading.
  assert.equal(meshFor(["neonatal alloimmune thrombocytopaenia"], [mesh])?.ui, "D1");
  assert.equal(meshFor(["thrombocytopenia"], [mesh]), null);
  assert.deepEqual(chosenNames(["lung cancer", 'x" OR all[sb]', "lung cancer"]), ["lung cancer", "x OR all sb"]);
  assert.equal(chosenNames(undefined), null);
});

test("the search: names in title or abstract, author address in a chosen country, no reviews", () => {
  const q = { names: ["lung cancer"], countries: ["Germany", "United Kingdom"], terms: "EGFR, registry OR MET", thisYear: 2026 };
  const t = publicationsTerm(q, "trial");
  assert.match(t, /^\("lung cancer"\[tiab\]\)/);
  assert.match(t, /\(\("EGFR"\[tiab\] AND "registry"\[tiab\]\) OR \("MET"\[tiab\]\)\)/);
  assert.match(t, /"Germany"\[ad\] OR "United Kingdom"\[ad\] OR "UK"\[ad\]/);
  assert.match(t, /2016:3000\[dp\]/);
  assert.match(t, /NOT \(Review\[pt\]/);
  assert.ok(!publicationsTerm({ ...q, countries: [] }, "trial").includes("[ad]"));
  // A trial number of any registry, in the record or the abstract; real-world studies never have one and are no randomised trials.
  assert.match(t, /"clinicaltrials.gov"\[si\].*"umin-ctr"\[si\].*NCT0\*\[tiab\]/);
  const rw = publicationsTerm(q, "realworld");
  assert.match(rw, /"real-world"\[ti\].*"Observational Study"\[pt\]\) NOT \("Randomized Controlled Trial"\[pt\]/);
  assert.match(rw, /\) NOT \("clinicaltrials.gov"\[si\]/);
  // What is left out is counted apart: study papers in neither list.
  assert.match(publicationsTerm(q, "rest"), /cohort\[tiab\].* NOT \("clinicaltrials.gov"\[si\].* NOT \(\("real-world"\[ti\]/);
  const h = publicationsTerm(q, "either", "Carcinoma, Non-Small-Cell Lung");
  assert.match(h, /^"Carcinoma, Non-Small-Cell Lung"\[mh:noexp\]/);
  assert.match(h, /NOT \("lung cancer"\[tiab\]\)$/);
});

test("PubMed records: title, journal, year and trial numbers; never people or abstracts", () => {
  const xml = `<PubmedArticle><PMID Version="1">97</PMID><PubDate><Year>2024</Year></PubDate><ISOAbbreviation>Fict J</ISOAbbreviation><ArticleTitle>A fictional <i>trial</i>.</ArticleTitle><Abstract><AbstractText>Secret; registered as nct01234567 and NCT90000001.</AbstractText></Abstract><AuthorList><Author><LastName>Never</LastName></Author></AuthorList><DataBankList><DataBank><DataBankName>ClinicalTrials.gov</DataBankName><AccessionNumberList><AccessionNumber>NCT90000001,NCT90000002</AccessionNumber></AccessionNumberList></DataBank><DataBank><DataBankName>UMIN-CTR</DataBankName><AccessionNumberList><AccessionNumber>UMIN000000001</AccessionNumber></AccessionNumberList></DataBank><DataBank><DataBankName>GEO</DataBankName><AccessionNumberList><AccessionNumber>GSE1</AccessionNumber></AccessionNumberList></DataBank></DataBankList><ReferenceList><PMID>5</PMID></ReferenceList></PubmedArticle><PubmedArticle><PMID>98</PMID></PubmedArticle>`;
  assert.deepEqual(parsePapers(xml), [{ pmid: "97", title: "A fictional trial", journal: "Fict J", year: "2024", trials: ["NCT90000001", "NCT90000002", "UMIN000000001", "NCT01234567"] }]);
});

test("an address confirms an organisation only when it names it", () => {
  const o = org({ names: ["Universitätsklinikum Beispielstadt"], acronyms: ["UKB", "NHS"] });
  assert.ok(addressNames("Department of X, Universitatsklinikum Beispielstadt, Germany", o));
  assert.ok(addressNames("Clinic II, UKB, Beispielstadt, Germany", o));
  assert.ok(!addressNames("Clinic II, UKB, Musterburg, Germany", o));
  assert.ok(!addressNames("Department of X, Beispielstadt, Germany", o));
  // Many organisations carry it.
  assert.ok(!addressNames("Exampletown NHS Trust, Beispielstadt", o));
  // A name many places share needs the city.
  const st = org({ name: "St Mary's Hospital", city: "Exampletown", cc: "GB" });
  assert.ok(addressNames("St Mary’s Hospital, Exampletown, UK", st));
  assert.ok(!addressNames("St Mary's Hospital, Othertown, UK", st));
  // Universities: any word order within one part of the address.
  const uni = org({ name: "University of Beispielstadt", kind: "university" });
  assert.ok(addressNames("Institute, Beispielstadt University, Germany", uni));
  assert.ok(!addressNames("University of Musterburg, Institute of Beispielstadt", uni));
});

test("cities in their usual spellings, parts of an address, and departments called clinics", () => {
  assert.ok(inCityOf("University Hospital Duesseldorf, Duesseldorf", "Düsseldorf"));
  assert.ok(inCityOf("Klinikum, München", "Munich"));
  assert.ok(inCityOf("University Hospital Frankfurt, Germany", "Frankfurt am Main"));
  assert.ok(!inCityOf("Klinikum, Berlin", "Munich"));
  assert.deepEqual(addressParts("University Hospital, LMU, Munich").slice(0, 4), ["University Hospital", "LMU", "Munich", "University Hospital, LMU"]);
  assert.ok(isUnitOnly("Clinic for Rheumatology"));
  assert.ok(isUnitOnly("Department of Cardiology"));
  assert.ok(!isUnitOnly("Clinic for Rheumatology of the University Hospital"));
  assert.ok(!isUnitOnly("Klinikum Beispielstadt"));
});

test("organisation rows: only the chosen countries; ranked only when every paper was read; unconfirmed papers apart", () => {
  const orgs = new Map([
    ["I1", org({})],
    ["I2", org({ id: "I2", ror: "r2", name: "Abteiklinik Musterburg", city: "Musterburg" })],
    ["I3", org({ id: "I3", ror: "r3", name: "Hôpital Exemple", city: "Lyon", cc: "FR" })],
  ]);
  const at = "Beispielstadt University Hospital, Beispielstadt";
  const papers = [
    { pmid: "1", orgs: [{ id: "I1", addresses: [at] }, { id: "I2", addresses: ["Musterburg, Germany"] }] },
    { pmid: "2", orgs: [{ id: "I1", addresses: [at] }, { id: "I3", addresses: ["Hôpital Exemple, Lyon"] }] },
    { pmid: "3", orgs: [{ id: "I1", addresses: ["Beispielstadt, Germany"] }] },
  ];
  const ranked = orgRows(papers, orgs, ["Germany"], true);
  assert.deepEqual(ranked.map((r) => r.name), ["Beispielstadt University Hospital", "Abteiklinik Musterburg"]);
  assert.deepEqual(ranked[0].confirmed, ["1", "2"]);
  assert.deepEqual(unconfirmed(ranked[0]), ["3"]);
  assert.ok(!JSON.stringify(ranked).includes("Musterburg, Germany"));
  assert.deepEqual(orgRows(papers, orgs, ["Germany"], false).map((r) => r.name), ["Abteiklinik Musterburg", "Beispielstadt University Hospital"]);
  assert.equal(orgRows(papers, orgs, [], true).length, 3);
  assert.equal(orgKind("healthcare"), "hospital");
  assert.equal(orgKind("facility"), "other");
  // A trial site only through the same ROR identifier.
  const shown = withTrialSites(ranked, [{ key: "k", name: "Uni", ror: { id: "https://ror.org/0example01" }, studies: [1, 2] }, { key: "z", name: "Abteiklinik Musterburg", studies: [1] }]);
  assert.deepEqual(shown.map((r) => r.site?.studies ?? null), [2, null]);
  // A part of a hospital: not found itself, its parent is.
  const child = withTrialSites([{ ...ranked[1], parentRors: ["https://ror.org/0example01"] }], [{ key: "k", name: "Uni", ror: { id: "https://ror.org/0example01" }, studies: [1] }]);
  assert.deepEqual([child[0].site, child[0].parentSite?.name], [null, "Uni"]);
  assert.equal(kindOf("healthcare", ["IKK Beispiel"]), "other");
  assert.equal(kindOf("healthcare", ["BKK Klinik Beispielstadt"]), "hospital");
  const csv = publicationsCsv({ query: "q", sources: ["PubMed"], read: "Read: 2026-12-24", partial: "" }, { trial: [paper({ title: "=1+1" })], realworld: [paper({ pmid: "2" })] }, new Map([["1", [{ label: "NCT90000001", bySponsor: true }]]]), shown);
  assert.match(csv, /no match found/);
  // Two confirmed papers: one of each list.
  assert.match(csv, /Beispielstadt University Hospital,.*,2,1,1,1,/);
  assert.match(csv, /\n2,Real-world studies,/);
  assert.match(csv, /NCT90000001 \(entered by the sponsor\)/);
  assert.ok(!/(^|,)"?=1\+1/m.test(csv));
});

test("papers of a study: naming its number, entered by the sponsor, background", () => {
  const p = trialPapers([{ pmid: "1", type: "RESULT" }, { pmid: "1", type: "DERIVED" }, { pmid: "2", type: "RESULT" }, { pmid: "3", type: "BACKGROUND" }, { pmid: "2", type: "BACKGROUND" }, { type: "RESULT" }]);
  assert.deepEqual(p, [{ pmid: "1", kind: "named" }, { pmid: "2", kind: "sponsor" }, { pmid: "3", kind: "background" }]);
  assert.equal(linkedPapers({ papers: { named: ["1"], sponsor: ["2"], background: ["3"] } } as StudyRow), 2);
  assert.equal(linkedPapers({} as StudyRow), 0);
  const study = { key: "NCT90000001", nctId: "NCT90000001", papers: p } as RegStudy;
  const t = trialsOfPapers([study], [paper({ pmid: "1" }), paper({ pmid: "2" }), paper({ pmid: "3" }), paper({ pmid: "4", trials: ["DRKS00000001"] }), paper({ pmid: "2", trials: ["NCT90000001"] })].slice(0, 4));
  assert.deepEqual([...t.values()], [[{ label: "NCT90000001", here: true }], [{ label: "NCT90000001", bySponsor: true, here: true }], [], [{ label: "DRKS00000001" }]]);
  // The paper's own number says more than the sponsor's entry.
  assert.deepEqual(trialsOfPapers([study], [paper({ pmid: "2", trials: ["NCT90000001"] })]).get("2"), [{ label: "NCT90000001", here: true }]);
  assert.equal(trialUrl("2023-500000-10-00"), undefined);
});
