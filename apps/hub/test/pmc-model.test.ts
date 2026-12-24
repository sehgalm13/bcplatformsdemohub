import assert from "node:assert/strict";
import { test } from "node:test";
import { articlesToRead, parsePmcXml, publishedStudiesCsv, resultSentences, reusable, statesLevel, withArticles } from "../src/lib/pmc-model";
import { parsePubmedXml, pubmedStudies } from "../src/lib/pubmed-model";

// Studies and figures below are made up for the tests.

const article = (id: string, licence: string, body: string) =>
  `<article article-type="research-article"><front><article-meta><article-id pub-id-type="pmid">9</article-id><article-id pub-id-type="pmcid">PMC${id}</article-id><contrib-group><contrib><name><surname>Hidden</surname></name><email>a@b.example</email></contrib></contrib-group><permissions><license>${licence}</license></permissions></article-meta></front>${body}<back><ack><p>Hidden thanked</p></ack></back></article>`;
const cc = (x: string) => `<ext-link xlink:href="https://creativecommons.org/licenses/${x}/4.0/"/>`;

test("only the Results paragraphs, the licence and the number are read: no people, tables, citation marks or other sections", () => {
  const xml = `<pmc-articleset>${article(
    "11",
    cc("by-nc-nd"),
    `<body><sec><title>Introduction</title><p>Prevalence is 9%.</p></sec><sec><title>2. Results</title><p>It was <italic>5%</italic> <xref ref-type="bibr" rid="b1">12</xref>.</p><sec><title>Women</title><p>Prevalence was 6% [<xref ref-type="bibr" rid="b2">3</xref>, <xref ref-type="bibr" rid="b3">4</xref>].</p><table-wrap><caption><p>Hidden caption</p></caption></table-wrap></sec></sec><sec><title>Results in context</title><p>Others found 7%.</p></sec></body>`,
  )}${article("12", "", "")}</pmc-articleset>`;
  const [a, b] = parsePmcXml(xml);
  assert.deepEqual(a, { pmcid: "11", licence: "CC BY-NC-ND", results: ["It was 5%.", "Prevalence was 6%."] });
  assert.deepEqual(b, { pmcid: "12", licence: "", results: [] });
  assert.doesNotMatch(JSON.stringify([a, b]), /Hidden|example/);
});

test("licences: only those allowing commercial reuse are quoted", () => {
  for (const l of ["CC BY", "CC BY-ND", "CC BY-SA", "Public domain"]) assert.ok(reusable(l), l);
  for (const l of ["CC BY-NC", "CC BY-NC-ND", "CC BY-NC-SA", ""]) assert.ok(!reusable(l), l);
});

test("a full article's sentence must state a level, not a change, a risk or a model", () => {
  assert.ok(statesLevel("The prevalence rate of RA was 6.4%."));
  assert.ok(statesLevel("Incidence decreased from 6.27 cases per 1000 person-years in 2007 to 5.08 in 2022."));
  assert.ok(!statesLevel("Incidence reductions exceeded 50% in Japan (−76%) and Italy (−70%)."));
  assert.ok(!statesLevel("The incidence rate (ASIR, per 100,000 persons) remained stable (Table 2)."));
  assert.ok(!statesLevel("The risk estimates for incidence were 17% and 18% lower."));
  assert.ok(!statesLevel("Smoking was seen in 20%."));
});

test("sentences must name the condition or its short form; those of a chosen country come first", () => {
  const results = ["The prevalence of obesity was 30%. Rheumatoid arthritis prevalence was 0.5% overall. RA prevalence was 0.6% in men. RA prevalence was 0.8% in Germany."];
  const abstract = "We studied rheumatoid arthritis (RA) and second primary arthritis (SPA).";
  assert.deepEqual(resultSentences(results, abstract, ["rheumatoid arthritis"], ["Germany"]), ["Rheumatoid arthritis prevalence was 0.5% overall.", "RA prevalence was 0.8% in Germany."]);
  assert.deepEqual(resultSentences(["SPLC prevalence was 3%."], "second primary lung cancer (SPLC)", ["lung cancer"], ["Germany"]), []);
});

test("figures from full articles join those from abstracts; articles without a reusable licence are linked only", () => {
  const rec = (pmid: string, title: string, pmc: string, text: string) =>
    `<PubmedArticle><PMID>${pmid}</PMID><ArticleTitle>${title}</ArticleTitle><Abstract><AbstractText Label="RESULTS">${text}</AbstractText></Abstract><ArticleIdList>${pmc ? `<ArticleId IdType="pmc">PMC${pmc}</ArticleId>` : ""}</ArticleIdList></PubmedArticle>`;
  const records = parsePubmedXml(
    rec("1", "Global prevalence of asthma", "", "The prevalence was 5%.") +
      rec("2", "Prevalence of asthma in Germany", "22", "It was common.") +
      rec("3", "Incidence of asthma in Germany", "23", "It was rare.") +
      rec("4", "Prevalence of asthma in German cities", "", "It varied.") +
      rec("5", "Prevalence of anxiety in patients with asthma in Germany", "25", "It varied."),
  );
  const s = pubmedStudies(records, ["asthma"], ["Germany"]);
  assert.deepEqual(articlesToRead(s), ["22", "23", "25"], "studies about the condition first, only those in PubMed Central");
  const body = "<body><sec><title>Results</title><p>Asthma prevalence was 8% in Germany.</p></sec></body>";
  const r = withArticles(s, parsePmcXml(article("22", cc("by"), body) + article("23", cc("by-nc"), body)), new Map(), ["asthma"], ["Germany"]);
  assert.deepEqual(r.main.map((x) => [x.pmid, x.fullLicence, x.quotes[0]]), [["2", "CC BY", "Asthma prevalence was 8% in Germany."], ["1", undefined, "The prevalence was 5%."]]);
  assert.deepEqual(r.toOpen.map((x) => x.pmid), ["3"]);
  assert.equal(r.noFigure, 2);
  const csv = publishedStudiesCsv({ query: "q", sourceLine: "PubMed, test" }, r);
  assert.match(csv, /Source: PubMed, test/);
  assert.match(csv, /Asthma prevalence was 8% in Germany\.,Full article \(CC BY\)/);
  assert.match(csv, /carries no licence that allows commercial reuse/);
});
