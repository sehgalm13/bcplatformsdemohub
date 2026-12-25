import assert from "node:assert/strict";
import { test } from "node:test";
import { doiKey, epmcQuery, newPapers, parseEpmcPapers, parsePmcPapers, pmcTerm, reportsStudy, type MorePaper } from "../src/lib/more-papers-model";
import { databaseOf, paperItem, paperUrl, parsePapers, type Paper } from "../src/lib/publications-model";

const q = { names: ["rheumatoid arthritis"], countries: ["Germany", "United Kingdom"], terms: "EGFR, real-world OR registry", thisYear: 2026 };

test("both databases are asked the same question as PubMed, for what PubMed does not have", () => {
  const p = pmcTerm(q);
  assert.ok(p.includes('"rheumatoid arthritis"[tiab]') && p.includes('"Germany"[ad]') && p.includes('"England"[ad]') && p.includes("2016:3000[pubdate]") && p.includes('"cohort"[tiab]') && p.endsWith('NOT "pmc pubmed"[Filter]'));
  const e = epmcQuery(q);
  assert.ok(e.includes('TITLE_ABS:"rheumatoid arthritis"') && e.includes('AFF:"Germany"') && e.includes("FIRST_PDATE:[2016-01-01 TO 2026-12-31]") && e.includes('TITLE_ABS:"cohort"') && e.includes("TITLE_ABS:retrospective*") && e.includes("(SRC:PPR OR SRC:PMC)"));
  assert.ok(e.includes('((TITLE_ABS:"EGFR" AND TITLE_ABS:"real-world") OR (TITLE_ABS:"registry"))'));
  assert.ok(!/\[(tiab|ad)\]/.test(e));
  for (const open of [p, e]) assert.equal(open.split("(").length, open.split(")").length);
  assert.ok(!pmcTerm({ ...q, countries: [] }).includes("[ad]") && !epmcQuery({ ...q, countries: [] }).includes("AFF:"));
});

const article = (o: { type?: string; ids?: string; title?: string; abstract?: string; subject?: string }) =>
  `<article article-type="${o.type ?? "abstract"}" xml:lang="en"><front><journal-meta><journal-id journal-id-type="iso-abbrev">Fict J</journal-id></journal-meta><article-meta>${o.ids ?? '<article-id pub-id-type="pmcid">PMC90000001</article-id><article-id pub-id-type="doi">10.1/ABC</article-id>'}<article-categories><subj-group><subject>${o.subject ?? "Posters"}</subject></subj-group></article-categories><title-group><article-title>${o.title ?? "A cohort of <italic>rheumatoid arthritis</italic>"}<xref ref-type="fn">*</xref></article-title></title-group><contrib-group><contrib><name><surname>Neverwritten</surname></name><email>never@example.org</email></contrib></contrib-group><aff>Neverstreet 1</aff><pub-date pub-type="epub"><year>2024</year></pub-date><pub-date pub-type="collection"><year>2025</year></pub-date><abstract><p>${o.abstract ?? "We included 90 patients with rheumatoid arthritis, NCT01234567."}</p></abstract></article-meta></front><body><p>Neverbody</p></body></article>`;

test("PubMed Central: only the head of an article is read, people never", () => {
  const [p] = parsePmcPapers(article({}), q.names);
  assert.deepEqual(p, { id: "PMC90000001", title: "A cohort of rheumatoid arthritis", journal: "Fict J", year: "2024", trials: ["NCT01234567"], types: ["observational"], kind: "abstract", doi: "10.1/abc", people: { counts: [90], said: "We included 90 patients with rheumatoid arthritis, NCT01234567." } });
  assert.ok(!/Never|never/.test(JSON.stringify(parsePmcPapers(article({}) + article({ type: "research-article" }), q.names))));
  assert.equal(parsePmcPapers(article({ type: "research-article", title: "4CPS-184 Rheumatoid arthritis in clinics" }), q.names)[0].kind, "abstract");
  assert.equal(parsePmcPapers(article({ type: "research-article" }), q.names)[0].kind, undefined);
  const none = (o: Parameters<typeof article>[0]) => assert.equal(parsePmcPapers(article(o), q.names).length, 0, JSON.stringify(o));
  for (const type of ["review-article", "case-report", "letter", "editorial", "correction", "retraction", "book-review"]) none({ type });
  none({ subject: "Journal Club" });
  none({ title: "21st Meeting of the Fictional Society" });
  none({ title: "Rheumatoid arthritis: a systematic review" });
  none({ title: "Arthritis in mice", abstract: "A cohort of mice with rheumatoid arthritis." });
  // Found by the database, but about something else.
  none({ title: "A cohort of gout", abstract: "We included 90 patients with gout." });
  none({ title: "A cohort of gout", abstract: "Some of the patients had rheumatoid arthritis." });
  // One patient's story, which PubMed files as a case report.
  none({ title: "P17 A bend in the road: a patient with rheumatoid arthritis and a rash" });
  none({ title: "A case of rheumatoid arthritis" });
  none({ title: "Rheumatoid arthritis and pleurisy", abstract: "A 72-year-old retired lady was enrolled in a registry." });
  for (const title of ["A case series of rheumatoid arthritis", "A case-control study of rheumatoid arthritis", "Experience of patients with rheumatoid arthritis"]) assert.equal(parsePmcPapers(article({ title }), q.names).length, 1, title);
});

test("Europe PMC: preprints and unlisted articles; a preprint that became an article says so", () => {
  const base = { title: "Rheumatoid arthritis in a cohort", abstractText: "<h4>Methods</h4> We included 90 patients.", pubYear: "2025", authorString: "Neverwritten N" };
  const l = parseEpmcPapers(
    [
      { ...base, source: "PPR", id: "PPR900", doi: "10.2/x.v1", pubTypeList: { pubType: ["Preprint"] }, bookOrReportDetails: { publisher: "Fictional Preprints" } },
      { ...base, source: "PPR", id: "PPR901", commentCorrectionList: { commentCorrection: [{ type: "Preprint of", source: "MED", id: "97" }] } },
      { ...base, source: "PMC", id: "PMC90000002", pubTypeList: { pubType: ["Abstract"] } },
      { ...base, source: "PMC", id: "PMC90000003", pubTypeList: { pubType: ["review-article", "Review", "Journal Article"] } },
      { ...base, source: "PMC", id: "PMC90000004", pubTypeList: { pubType: "Letter" } },
      { ...base, source: "PPR", id: "../x" },
    ],
    q.names,
  );
  assert.deepEqual(l.map((p) => [p.id, p.kind, p.pmid, p.journal]), [["PPR900", "preprint", undefined, "Fictional Preprints"], ["PPR901", "preprint", "97", ""], ["PMC90000002", "abstract", undefined, ""]]);
  assert.ok(!JSON.stringify(l).includes("Neverwritten"));
});

test("each work counts once: PubMed first, then articles, abstracts, preprints", () => {
  const pub = (o: Partial<Paper>): Paper => ({ id: "1", title: "A fictional cohort of rheumatoid arthritis patients", journal: "", year: "", trials: [], types: ["observational"], ...o });
  const more = (o: Partial<MorePaper>): MorePaper => pub(o);
  const got = newPapers(
    [pub({ pmc: "PMC1" })],
    [
      more({ id: "PMC1", title: "Another title that is long enough here" }), // the free copy of a paper PubMed has
      more({ id: "PPR1", kind: "preprint" }), // the same title
      more({ id: "PMC2", kind: "abstract", title: "OS06.5.A A FICTIONAL COHORT OF RHEUMATOID ARTHRITIS PATIENTS" }), // the same, at a congress
      more({ id: "PMC3", pmid: "55", title: "PubMed has it and left it out for a reason" }),
      more({ id: "PPR2", kind: "preprint", title: "Outcomes of rheumatoid arthritis in a region" }),
      more({ id: "PMC4", title: "Outcomes of rheumatoid arthritis in a region" }), // the article goes before its preprint
      more({ id: "PMC5", kind: "abstract", title: "TMIC-67. Response to treatment in 120 people" }),
      more({ id: "PMC6", kind: "abstract", title: "P11.15.B Response to treatment in 120 people" }), // two congresses
      more({ id: "PMC9", kind: "abstract", title: "4CPS-184 Response to treatment in 120 people" }),
      more({ id: "PMC4", title: "Outcomes of rheumatoid arthritis in a region" }), // both databases gave it
      more({ id: "PMC7", title: "Arthritis" }),
      more({ id: "PMC8", title: "Arthritis" }), // a short title proves nothing
    ],
  );
  assert.deepEqual(got.map((p) => p.id), ["PMC4", "PMC7", "PMC8", "PMC5"]);
});

test("addresses, versions and kinds", () => {
  assert.equal(doiKey("https://doi.org/10.21203/RS.3.rs-1/v2"), "10.21203/rs.3.rs-1");
  assert.deepEqual(["97", "PMC1", "PPR1"].map(databaseOf), ["pubmed", "pmc", "epmc"]);
  assert.deepEqual(["97", "PMC1", "PPR1"].map(paperUrl), ["https://pubmed.ncbi.nlm.nih.gov/97/", "https://pmc.ncbi.nlm.nih.gov/articles/PMC1/", "https://europepmc.org/article/PPR/PPR1"]);
  assert.ok(reportsStudy({ title: "A fictional cohort", abstract: "patients and mice", filed: ["research-article"] }));
  assert.ok(!reportsStudy({ title: "In vivo dynamics", abstract: "patients and mice", filed: ["research-article"] }));
  const [p] = parsePapers('<PubmedArticle><MedlineCitation><PMID>97</PMID><Article><ArticleTitle>T</ArticleTitle></Article></MedlineCitation><PubmedData><ArticleIdList><ArticleId IdType="pmc">PMC5</ArticleId></ArticleIdList><ReferenceList><Reference><ArticleIdList><ArticleId IdType="pmc">PMC6</ArticleId></ArticleIdList></Reference></ReferenceList></PubmedData></PubmedArticle>');
  assert.equal(p.pmc, "PMC5");
  assert.deepEqual(paperItem({ ...p, kind: "preprint" }).links.map((l) => l.label), ["PubMed 97", "Free full article"]);
  assert.ok(paperItem({ ...p, kind: "preprint" }).note!.includes("not peer reviewed"));
});
