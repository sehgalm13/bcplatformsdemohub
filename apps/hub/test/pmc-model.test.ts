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
