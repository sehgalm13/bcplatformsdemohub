import assert from "node:assert/strict";
import test from "node:test";
import { spellings } from "../src/lib/disease-names";
import { addressNames, addressParts, chosenNames, inCityOf, isChoice, isTrial, isUnitOnly, kindOf, meshFor, namesakeElsewhere, nameOptions, orgKind, orgRows, papersBySite, paperTypes, parsePapers, publicationsCsv, publicationsTerm, townsOf, studyPeopleOf, trialsOfPapers, trialUrl, unconfirmed, uninvert, withTrialSites, type Org, type OrgRow, type OrgShown, type Paper } from "../src/lib/publications-model.ts";
import { ncbiRequest } from "../src/lib/pubmed-model.ts";
import { ALL_COUNTRIES, linkedPapers, trialPapers, type RegStudy, type StudyRow } from "../src/lib/site-intel-model.ts";

const org = (o: Partial<Org>): Org => ({ id: "I1", ror: "https://ror.org/0example01", name: "Beispielstadt University Hospital", names: [], acronyms: [], city: "Beispielstadt", cc: "DE", kind: "hospital", ...o });
const paper = (o: Partial<Paper>): Paper => ({ id: "1", title: "Fictional paper", journal: "Fict J", year: "2025", trials: [], types: ["unclear"], ...o });

test("names: the typed one, spellings and dictionary names; broader ones start unticked", () => {
  assert.equal(uninvert("Thrombocytopenia, Neonatal Alloimmune"), "Neonatal Alloimmune Thrombocytopenia");
  assert.ok(spellings("fetal thrombocytopenia").includes("foetal thrombocytopaenia"));
  // Diseases named after a person, with and without the apostrophe.
  for (const typed of ["Hodgkin's lymphoma", "Hodgkin lymphoma", "Hodgkin’s lymphoma"]) for (const x of ["Hodgkin's lymphoma", "Hodgkin lymphoma"]) assert.ok(spellings(typed).includes(x), `${typed}: ${x}`);
  assert.deepEqual(spellings("wilson trial"), ["wilson trial"]);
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
  const t = publicationsTerm(q);
  assert.match(t, /^\("lung cancer"\[tiab\]\)/);
  assert.match(t, /\(\("EGFR"\[tiab\] AND "registry"\[tiab\]\) OR \("MET"\[tiab\]\)\)/);
  assert.match(t, /"Germany"\[ad\] OR "United Kingdom"\[ad\] OR "UK"\[ad\]/);
  assert.match(t, /2016:3000\[dp\]/);
  assert.match(t, /NOT \(Review\[pt\]/);
  assert.ok(!publicationsTerm({ ...q, countries: [] }).includes("[ad]"));
  // Every design: filed by PubMed, named in the text, or known by a trial number of any registry.
  for (const x of ['"Clinical Trial"[pt]', '"Observational Study"[pt]', '"randomised"[tiab]', '"phase I"[tiab]', '"phase 2"[tiab]', '"real-world"[tiab]', '"umin-ctr"[si]', "NCT0*[tiab]"]) assert.ok(t.includes(x), x);
  const h = publicationsTerm(q, "Carcinoma, Non-Small-Cell Lung");
  assert.match(h, /^"Carcinoma, Non-Small-Cell Lung"\[mh:noexp\]/);
  assert.match(h, /NOT \("lung cancer"\[tiab\]\)$/);
});

test("a search with every country but one is sent in the body: NCBI refuses long addresses", () => {
  const term = publicationsTerm({ names: ["lung cancer"], countries: ALL_COUNTRIES.slice(1), terms: "", thisYear: 2026 });
  const { address, init } = ncbiRequest(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=${encodeURIComponent(term)}`);
  assert.equal(address, "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi");
  assert.equal(init.method, "POST");
  assert.equal(init.body.get("term"), term);
});

test("PubMed records: title, journal, year and trial numbers; never people or abstracts", () => {
  const xml = `<PubmedArticle><PMID Version="1">97</PMID><PubDate><Year>2024</Year></PubDate><ISOAbbreviation>Fict J</ISOAbbreviation><ArticleTitle>A fictional <i>trial</i>.</ArticleTitle><Abstract><AbstractText>Secret; registered as nct01234567 and NCT90000001.</AbstractText></Abstract><AuthorList><Author><LastName>Never</LastName></Author></AuthorList><DataBankList><DataBank><DataBankName>ClinicalTrials.gov</DataBankName><AccessionNumberList><AccessionNumber>NCT90000001,NCT90000002</AccessionNumber></AccessionNumberList></DataBank><DataBank><DataBankName>UMIN-CTR</DataBankName><AccessionNumberList><AccessionNumber>UMIN000000001</AccessionNumber></AccessionNumberList></DataBank><DataBank><DataBankName>GEO</DataBankName><AccessionNumberList><AccessionNumber>GSE1, NCT01111111</AccessionNumber></AccessionNumberList></DataBank></DataBankList><ReferenceList><PMID>5</PMID></ReferenceList></PubmedArticle><PubmedArticle><PMID>98</PMID></PubmedArticle>`;
  assert.deepEqual(parsePapers(xml), [{ id: "97", title: "A fictional trial", journal: "Fict J", year: "2024", trials: ["NCT90000001", "NCT90000002", "UMIN000000001", "NCT01111111", "NCT01234567"], types: ["unclear"] }]);
});

test("study types: PubMed's filing, then the title, then the abstract's own design; never guessed", () => {
  const of = (title: string, o: { pt?: string[]; mesh?: string[]; abstract?: string } = {}) => paperTypes(o.pt ?? ["Journal Article"], o.mesh ?? [], title, o.abstract ?? "");
  assert.deepEqual(of("Drug X in lung cancer", { pt: ["Clinical Trial, Phase III", "Randomized Controlled Trial"] }), ["randomised", "phase3"]);
  // A phase in the title goes before PubMed's filing, which is sometimes wrong.
  assert.deepEqual(of("Drug X: a randomised, phase 3 trial", { pt: ["Clinical Trial, Phase II", "Randomized Controlled Trial"] }), ["randomised", "phase3"]);
  assert.deepEqual(of("Drug X: a phase 1b/2a dose-escalation study"), ["phase1", "phase2"]);
  assert.deepEqual(of("Drug X: results of the phase I/II trial"), ["phase1", "phase2"]);
  assert.deepEqual(of("Drug X: a single-arm trial"), ["trial"]);
  assert.deepEqual(of("Drug X in lung cancer", { abstract: "In this multicentre, open-label, phase II trial, patients received X." }), ["phase2"]);
  assert.deepEqual(of("Drug X in lung cancer", { abstract: "Patients were randomly assigned to X or Y." }), ["randomised"]);
  // A trial that is only wanted, planned or earlier is not this paper's design.
  assert.deepEqual(of("A receptor in lung cancer", { abstract: "A phase 3 trial is warranted. We need randomised studies." }), ["unclear"]);
  assert.deepEqual(of("Phases of care"), ["unclear"]);
  // A later analysis of a named trial has its phase; work on other studies has no design of its own.
  assert.deepEqual(of("Subgroup analysis of FICTA-MM in older patients", { abstract: "The phase 3 FICTA-MM trial (NCT90000001) showed a benefit." }), ["phase3"]);
  assert.deepEqual(of("Drug X versus Y", { abstract: "The phase 3 FICTA-MM trial showed a benefit; we looked at cells." }), ["unclear"]);
  assert.deepEqual(of("Drug X versus Y: an indirect comparison", { abstract: "Patients were randomised in both trials." }), ["unclear"]);
  assert.deepEqual(of("Drug X: a non-randomised comparison", { mesh: ["Retrospective Studies"] }), ["observational"]);
  // Real-world studies are observational too; the title decides against a trial only mentioned in the abstract.
  assert.deepEqual(of("Real-world use of drug X", { abstract: "In this phase 3 trial of 2015, patients were randomised." }), ["observational", "realworld"]);
  assert.deepEqual(of("Drug X in a retrospective cohort"), ["observational"]);
  assert.deepEqual(of("Outcomes of surgery", { abstract: "We used claims data from two insurers." }), ["observational", "realworld"]);
  const p = paper({ types: ["randomised", "phase3"], trials: ["NCT90000001"] });
  assert.ok(isTrial(p) && isChoice(p, "phase3") && isChoice(p, "registered") && !isChoice(p, "observational"));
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

test("addresses: footnote numbers, apostrophes, companies, and a namesake hospital in another town", () => {
  assert.ok(addressNames("4University of Beispielstadt, Beispielstadt, UK", org({ name: "University of Beispielstadt", kind: "university" })));
  assert.ok(addressNames("Department of X, Queens University, Beispielstadt", org({ name: "Queen's University", kind: "university" })));
  assert.ok(addressNames("Guy's and St Thomas's Hospital, London", org({ name: "St Thomas' Hospital", city: "London", cc: "GB" })));
  assert.ok(addressNames("Fictopharm Ltd, Othertown, UK", org({ name: "Fictopharm (United Kingdom)", kind: "company", cc: "GB" })));
  const paris = org({ name: "Hôpital Jean-Exemple", city: "Paris", cc: "FR", geo: { lat: 48.9, lon: 2.35 } });
  const towns = townsOf([paris, org({ id: "I9", name: "CHU de Musterville", city: "Musterville", cc: "FR", geo: { lat: 45.7, lon: 4.8 } })], "FR");
  assert.ok(namesakeElsewhere("Hôpital Jean-Exemple, Musterville, France", paris, towns));
  assert.ok(!namesakeElsewhere("Hôpital Jean-Exemple, Paris, France", paris, towns));
  assert.ok(!namesakeElsewhere("Hôpital Jean-Exemple, Paris, France; CHU de Musterville, Musterville, France", paris, towns));
  // A university hospital can have several places.
  assert.ok(!namesakeElsewhere("Hôpital Universitaire Jean-Exemple, Musterville", { ...paris, name: "Hôpital Universitaire Jean-Exemple" }, towns));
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
    { id: "1", orgs: [{ id: "I1", addresses: [at] }, { id: "I2", addresses: ["Musterburg, Germany"] }] },
    { id: "2", orgs: [{ id: "I1", addresses: [at] }, { id: "I3", addresses: ["Hôpital Exemple, Lyon"] }] },
    { id: "3", orgs: [{ id: "I1", addresses: ["Beispielstadt, Germany"] }] },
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
  // A trial site through the same ROR identifier, or exactly the same name in the same city.
  const site = (o: object) => ({ key: "k", name: "Uni", city: "Beispielstadt", country: "Germany", studies: [{ key: "a" }], ...o });
  const shown = withTrialSites(ranked, [site({ ror: { id: "https://ror.org/0example01" }, studies: [{ key: "a" }, { key: "b" }] }), site({ key: "z", name: "Abteiklinik Musterburg", city: "Anderswo" })]);
  assert.deepEqual(shown.map((r) => r.site?.studies ?? null), [2, null]);
  // Two rows of one name (without a ROR identifier): its studies count once.
  const twice = withTrialSites(ranked, [site({ key: "y", name: "Abteiklinik Musterburg gGmbH", city: "Musterburg" }), site({ key: "z", name: "ABTEIKLINIK MUSTERBURG", city: "Musterburg", studies: [{ key: "a" }, { key: "b" }] })]);
  assert.deepEqual([twice[1].site?.keys, twice[1].site?.studies], [["y", "z"], 2]);
  assert.equal(withTrialSites(ranked, [site({ name: "Abteiklinik Musterburg", city: "Musterburg", country: "Austria" })])[1].site, null);
  // A part of a hospital: not found itself, its parent is.
  const child = withTrialSites([{ ...ranked[1], parentRors: ["https://ror.org/0example01"] }], [site({ ror: { id: "https://ror.org/0example01" } })]);
  assert.deepEqual([child[0].site, child[0].parentSite?.name], [null, "Uni"]);
  assert.equal(kindOf("healthcare", ["IKK Beispiel"]), "other");
  assert.equal(kindOf("healthcare", ["BKK Klinik Beispielstadt"]), "hospital");
  const csv = publicationsCsv({ query: "q", sources: ["PubMed"], read: "Read: 2026-12-24", partial: "" }, [paper({ title: "=1+1", types: ["randomised", "phase3"] }), paper({ id: "2", types: ["observational", "realworld"] })], new Map([["1", [{ label: "NCT90000001", bySponsor: true }]]]), shown);
  assert.match(csv, /no match found/);
  // Two confirmed papers: a trial and an observational study.
  assert.match(csv, /Beispielstadt University Hospital,.*,2,1,1,0,1,/);
  assert.match(csv, /\n2,PubMed,Observational; Real-world,/);
  assert.match(csv, /NCT90000001 \(entered by the sponsor\)/);
  assert.ok(!/(^|,)"?=1\+1/m.test(csv));
});

test("a trial site matched to another ROR record of the same hospital is still the organisation it is named after", () => {
  const row = (o: Partial<OrgRow>): OrgRow => ({ ror: "r-trust", name: "Beispielsund Hospital Trust", city: "Beispielsund", cc: "NO", kind: "hospital", nameKeys: ["beispielsund hospital trust", "beispielsundsykehuset"], ids: ["1", "2", "3"], confirmed: ["1", "2", "3"], ...o });
  const plain = row({ ror: "r-plain", name: "Beispielsund Hospital", nameKeys: ["beispielsund hospital"], ids: ["2", "3", "4"], confirmed: ["3", "4"] });
  const site = { key: "ror:r-plain", name: "Beispielsund Hospital Trust", city: "Beispielsund", country: "Norway", ror: { id: "r-plain", name: "Beispielsund Hospital", names: ["Beispielsund Hospital"] }, studies: [{ key: "a" }, { key: "b" }] };
  const of = (rows: OrgRow[], ...sites: (typeof site)[]) => withTrialSites(rows, sites).map((r) => r.site?.studies ?? null);
  assert.deepEqual(of([row({})], site), [2]);
  // Both records lead to the one site: its papers are the larger count, never the sum.
  const both = withTrialSites([plain, row({})], [site]);
  assert.deepEqual(both.map((r) => r.site), [0, 1].map(() => ({ keys: ["ror:r-plain"], name: site.name, studies: 2 })));
  const papers = ["1", "2", "3", "4"].map((id) => paper({ id, types: ["observational"] }));
  assert.deepEqual([...papersBySite(both, papers)].map(([k, p]) => [k, p.ror, p.n]), [["ror:r-plain", "r-trust", 3]]);
  // Two such sites: a study of both counts once.
  assert.deepEqual(of([row({})], site, { ...site, key: "k2", name: "Beispielsundsykehuset", studies: [{ key: "b" }, { key: "c" }] }), [3]);
  // Another city or country, or a name that is only part of it: not this one.
  assert.deepEqual(of([row({})], { ...site, city: "Anderswo" }), [null]);
  assert.deepEqual(of([row({})], { ...site, country: "Sweden" }), [null]);
  assert.deepEqual(of([row({})], { ...site, name: "Beispielsund Hospital Trust Research" }), [null]);
  // A name two organisations share says neither, also when the second is only the site's own ROR record.
  assert.deepEqual(of([row({}), row({ ror: "r-other" })], site), [null, null]);
  assert.deepEqual(of([row({})], { ...site, ror: { id: "r-plain", name: "Beispielsund Hospital", names: ["Beispielsund Hospital", "Beispielsund Hospital Trust"] } }), [null]);
  // Its own ROR record or its parent goes first.
  assert.deepEqual(of([row({})], { ...site, key: "own", ror: { ...site.ror, id: "r-trust" }, studies: [{ key: "z" }] }, site), [1]);
  const part = withTrialSites([row({ parentRors: ["r-plain"] })], [site])[0];
  assert.deepEqual([part.site, part.parentSite?.studies], [null, 2]);
});

test("papers of a study: naming its number, entered by the sponsor, background", () => {
  const p = trialPapers([{ pmid: "1", type: "RESULT" }, { pmid: "1", type: "DERIVED" }, { pmid: "2", type: "RESULT" }, { pmid: "3", type: "BACKGROUND" }, { pmid: "2", type: "BACKGROUND" }, { type: "RESULT" }]);
  assert.deepEqual(p, [{ pmid: "1", kind: "named" }, { pmid: "2", kind: "sponsor" }, { pmid: "3", kind: "background" }]);
  assert.equal(linkedPapers({ papers: { named: ["1"], sponsor: ["2"], background: ["3"] } } as StudyRow), 2);
  assert.equal(linkedPapers({} as StudyRow), 0);
  const study = { key: "NCT90000001", nctId: "NCT90000001", papers: p } as RegStudy;
  const t = trialsOfPapers([study], [paper({ id: "1" }), paper({ id: "2" }), paper({ id: "3" }), paper({ id: "4", trials: ["DRKS00000001"] }), paper({ id: "2", trials: ["NCT90000001"] })].slice(0, 4));
  assert.deepEqual([...t.values()], [[{ label: "NCT90000001", here: true }], [{ label: "NCT90000001", bySponsor: true, here: true }], [], [{ label: "DRKS00000001" }]]);
  // The paper's own number says more than the sponsor's entry.
  assert.deepEqual(trialsOfPapers([study], [paper({ id: "2", trials: ["NCT90000001"] })]).get("2"), [{ label: "NCT90000001", here: true }]);
  assert.equal(trialUrl("2023-500000-10-00"), undefined);
});

test("papers per trial site: only confirmed ones, by the organisation the site was found to be", () => {
  const org = (o: Partial<OrgShown>): OrgShown => ({ ror: "r1", name: "Example", city: "", cc: "DE", kind: "hospital", nameKeys: [], ids: ["1", "2", "3"], confirmed: ["1", "2"], site: { keys: ["a", "b"], name: "Example", studies: 2 }, ...o });
  const papers = [paper({ id: "1", types: ["phase3"] }), paper({ id: "2", types: ["observational"] }), paper({ id: "3", types: ["phase1"] })];
  const by = papersBySite([org({}), org({ ror: "r2", site: null }), org({ ror: "r3", confirmed: [], site: { keys: ["c"], name: "C", studies: 1 } })], papers);
  assert.deepEqual([...by], [["a", { ror: "r1", n: 2, trials: 1, observational: 1, unclear: 0, open: 1 }], ["b", { ror: "r1", n: 2, trials: 1, observational: 1, unclear: 0, open: 1 }]]);
});

test("a paper without a number shows the one of its registered study, only when it belongs to exactly one", () => {
  const people = { n: 50, as: "planned" as const, registry: "ctgov" as const };
  const own = { label: "NCT90000001", here: true as const, people };
  assert.equal(studyPeopleOf(paper({ id: "1" }), [own])?.people?.n, 50);
  assert.equal(studyPeopleOf(paper({ id: "1", people: { counts: [12], said: "12 patients were included" } }), [own]), undefined);
  assert.equal(studyPeopleOf(paper({ id: "1" }), [own, { label: "NCT90000002" }]), undefined);
  assert.equal(studyPeopleOf(paper({ id: "1" }), [{ ...own, bySponsor: true }]), undefined);
  assert.equal(studyPeopleOf(paper({ id: "1" }), []), undefined);
});

test("interventional, observational and design not stated cover every paper once", () => {
  const all = [["phase3", "randomised"], ["trial"], ["observational"], ["observational", "realworld"], ["unclear"]] as Paper["types"][];
  for (const types of all) assert.equal([isTrial(paper({ types })), isChoice(paper({ types }), "observational"), isChoice(paper({ types }), "unclear")].filter(Boolean).length, 1);
});
