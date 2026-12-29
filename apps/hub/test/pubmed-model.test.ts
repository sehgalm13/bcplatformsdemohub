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

test("the search: names and epidemiology in the title, the chosen countries or Europe or worldwide, ten years; typed syntax cannot escape", () => {
  const t = pubmedTerm(["lung cancer"], ["Germany"], 2026);
  assert.match(t, /"lung cancer"\[ti\]/);
  assert.match(t, /"Germany"\[tiab\] OR "German"\[tiab\]/);
  assert.match(t, /"worldwide"\[ti\]/);
  assert.match(t, /2016:3000\[dp\]/);
  assert.doesNotMatch(pubmedTerm(["lung cancer"], ALL_COUNTRIES, 2026), /\[tiab\]/);
  assert.ok(pubmedTerm(['x"[ti]) OR (y'], ["Germany"], 2026).startsWith('("x ti OR y"[ti])'));
});

test("a sentence counts only when it states an absolute prevalence or incidence", () => {
  assert.ok(statesFigure("The prevalence was 1.26% on average."));
  assert.ok(statesFigure("Incidence decreased from 46.7/100,000 to 13.4/100,000."));
  assert.ok(statesFigure("The prevalence rate was 208·8 cases (186·8-241·1) per 100 000 population."));
  assert.ok(!statesFigure("Mortality was 12%."));
  assert.ok(!statesFigure("Incidences were 26.9% and 12.6% lower than expected."));
  assert.ok(!statesFigure("Incidence rate ratios and 95% confidence intervals were calculated."));
  assert.ok(!statesFigure("Age-standardized incidence rates per 100,000 person-years were predicted through 2035."));
  assert.ok(!statesFigure("Incidence was higher (IRR 1.43, 95% CI 1.21-1.70)."));
  assert.ok(statesFigure("Crude prevalence increased between 2000 and 2010 to 0.65%."));
  assert.ok(!statesFigure("Incident cases and deaths increased worldwide (100.4% and 82.3%, respectively)."));
  assert.ok(!statesFigure("Regression explained 55% of the variability in incidence."));
  assert.ok(!statesFigure("The highest AAPC in incidence was in France (5.8 %)."));
  assert.ok(!statesFigure("Projections give 1.8 million incident cases, representing 69.3% and 92.0% increases."));
  assert.ok(!statesFigure("Incidence decreased by 12% from 2010 to 2020."));
});

test("sentences come from results and conclusions, never the background; without labels not from the opening sentence", () => {
  assert.deepEqual(
    figureSentences([
      { label: "BACKGROUND", text: "The prevalence is 9%." },
      { label: "RESULTS", text: "We read 10 records. The prevalence was 2%. The incidence was 3%. The prevalence in men was 4%." },
    ]),
    ["The prevalence was 2%.", "The incidence was 3%."],
  );
  assert.deepEqual(figureSentences([{ label: "", text: "It has a prevalence of up to 1%. We found a prevalence of 0.8%." }]), ["We found a prevalence of 0.8%."]);
});

test("titles about the condition itself are told apart from titles about its patients", () => {
  const ra = ["rheumatoid arthritis"];
  for (const t of [
    "Prevalence of Rheumatoid Arthritis in Germany",
    "Temporal trends in prevalence, incidence, and mortality for rheumatoid arthritis in Quebec",
    "Epidemiology and Treatment of Patients with Rheumatoid Arthritis, Psoriatic Arthritis and Psoriasis",
    "Determination of Rheumatoid Arthritis Incidence and Prevalence in Alberta",
  ])
    assert.ok(titleIsAbout(t, ra), t);
  for (const t of ["Prevalence of cognitive impairment in patients with rheumatoid arthritis", "Rheumatoid arthritis and incidence of twelve cardiovascular diseases", "Interstitial lung disease in rheumatoid arthritis: a review"])
    assert.ok(!titleIsAbout(t, ra), t);
  assert.ok(!titleIsAbout("Incidence of patients with non-cystic fibrosis bronchiectasis in Germany", ["cystic fibrosis"]));
  assert.ok(!titleIsAbout("Prevalence and characteristics of early stage EGFR-mutated lung cancer in Europe", ["lung cancer"]));
  assert.ok(titleIsAbout("Prevalence of Parkinson's disease in France", ["parkinson disease"]));
});

const art = (pmid: string, title: string, abstract: string) =>
  `<PubmedArticle><MedlineCitation><PMID Version="1">${pmid}</PMID><Article><Journal><JournalIssue><PubDate><MedlineDate>2023 Nov-Dec</MedlineDate></PubDate></JournalIssue><ISOAbbreviation>Fict J</ISOAbbreviation></Journal><ArticleTitle>${title}</ArticleTitle><Abstract>${abstract}</Abstract><AuthorList><Author><LastName>Hidden</LastName><Affiliation>a@b.example</Affiliation></Author></AuthorList></Article></MedlineCitation><PubmedData><ReferenceList><Reference><ArticleIdList><ArticleId IdType="doi">10.9/cited</ArticleId></ArticleIdList></Reference></ReferenceList></PubmedData></PubmedArticle>`;

test("PubMed's XML: markup and entities made plain; authors, emails and cited references never read", () => {
  const [r] = parsePubmedXml(art("1", "[Prevalence of <i>X</i> disease in Germany].", '<AbstractText Label="RESULTS">It was &lt;5&#xb7;2% &amp; stable.</AbstractText>'));
  assert.deepEqual(r, { pmid: "1", title: "Prevalence of X disease in Germany", journal: "Fict J", year: "2023", doi: "", pmcid: "", review: false, abstract: [{ label: "RESULTS", text: "It was <5·2% & stable." }] });
  assert.doesNotMatch(JSON.stringify(r), /Hidden|example|cited/);
});

test("studies: a chosen country in the title first, then worldwide; those about its patients apart; no figure counted only", () => {
  const abs = (s: string) => `<AbstractText Label="RESULTS">${s}</AbstractText>`;
  const s = pubmedStudies(
    parsePubmedXml(
      art("1", "Global prevalence of asthma", abs("The prevalence was 5%.")) +
        art("2", "Prevalence of asthma in Germany", abs("The prevalence was 8%.")) +
        art("3", "Prevalence of anxiety in patients with asthma", abs("The prevalence was 20% in German clinics.")) +
        art("4", "Prevalence of asthma in France", abs("It was common.")) +
        art("5", "Prevalence of asthma in Spain: results from the Global Burden of Disease Study", abs("The prevalence was 7%.")),
    ),
    ["asthma"],
    ["Germany", "France"],
  );
  assert.deepEqual(s.main.map((x) => [x.pmid, x.areas]), [["2", ["Germany"]], ["1", ["Global"]]]);
  assert.deepEqual(s.among.map((x) => [x.pmid, x.areas]), [["3", ["Germany"]]]);
  assert.equal(s.noFigure.length, 1);
  assert.equal(s.elsewhere, 1, "a data source's name does not make a study global");
});

test("a power of ten keeps its raised number; other markup is dropped as before", () => {
  assert.equal(plain("below 100 x 10<sup>3</sup>/&#xb5;L and 5 x 10<sup>-9</sup>"), "below 100 x 10³/µL and 5 x 10⁻⁹");
  assert.equal(plain("cells<sup>12</sup> and <i>TP53</i>"), "cells12 and TP53");
});
