import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSiteEpidemiology, SiteEpiFileSchema } from "@demo-hub/content";
import { figureSentences, parsePubmedXml, plain, pubmedStudies, pubmedTerm, statesFigure, titleIsAbout, titleNames } from "../src/lib/pubmed-model";
import { ALL_COUNTRIES } from "../src/lib/site-intel-model";

// Studies and figures below are made up for the tests.

test("a condition's names in titles: its group in the mapping file, else as typed; no name in two groups", () => {
  const g = loadSiteEpidemiology().title_names;
  assert.ok(titleNames("NSCLC", g).includes("non-small cell lung cancer"));
  assert.deepEqual(titleNames("Example syndrome", g), ["Example syndrome"]);
  assert.throws(() => SiteEpiFileSchema.parse({ conditions: [], title_names: [["a1", "b1"], ["b1", "c1"]] }));
});

test("PubMed's XML: markup and entities made plain; authors, emails and cited references never read", () => {
  const [r] = parsePubmedXml(art("1", "[Prevalence of <i>X</i> disease in Germany].", '<AbstractText Label="RESULTS">It was &lt;5&#xb7;2% &amp; stable.</AbstractText>'));
  assert.deepEqual(r, { pmid: "1", title: "Prevalence of X disease in Germany", journal: "Fict J", year: "2023", doi: "", pmcid: "", review: false, abstract: [{ label: "RESULTS", text: "It was <5·2% & stable." }] });
  assert.doesNotMatch(JSON.stringify(r), /Hidden|example|cited/);
});

test("a power of ten keeps its raised number; other markup is dropped as before", () => {
  assert.equal(plain("below 100 x 10<sup>3</sup>/&#xb5;L and 5 x 10<sup>-9</sup>"), "below 100 x 10³/µL and 5 x 10⁻⁹");
  assert.equal(plain("cells<sup>12</sup> and <i>TP53</i>"), "cells12 and TP53");
});
