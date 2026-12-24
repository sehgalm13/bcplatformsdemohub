import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSiteEpidemiology, SiteEpiFileSchema } from "@demo-hub/content";
import {
  bySex,
  emptyCountries,
  epiCsv,
  EpiQueryError,
  epiTable,
  eurostatGeo,
  formatValue,
  fromEurostat,
  fromGho,
  oecdCompact,
  oecdCoverage,
  oecdDownloadUrl,
  oecdFigures,
  fromOrpha,
  ghoDimLabel,
  jsonStatCells,
  matchCondition,
  orphaClassRange,
  orphaCodeOf,
  parseEpiQuery,
  sdmxKey,
  TOTALS,
  type EpiFigure,
  type JsonStat,
} from "../src/lib/epi-model";

// Figures below are made up for the tests.

test("the mapping file loads, and every condition says what its statistics count", () => {
  const f = loadSiteEpidemiology();
  assert.ok(f.conditions.length >= 30);
  for (const c of f.conditions) assert.ok(c.covers.length > 10, c.id);
  assert.throws(() =>
    SiteEpiFileSchema.parse({
      conditions: [
        { id: "a", name: "Lung cancer", covers: "Something counted here" },
        { id: "b", name: "Other", spellings: ["lung cancer"], covers: "Something counted here" },
      ],
    }),
  );
});

test("conditions are matched by name or spelling, case and accents ignored; ORPHAcodes are read", () => {
  const cs = loadSiteEpidemiology().conditions;
  assert.equal(matchCondition("NSCLC", cs)?.id, "lung-cancer");
  assert.equal(matchCondition("  Type 2  Diabetes ", cs)?.id, "diabetes");
  assert.equal(matchCondition("Alzheimer's disease", cs)?.id, "alzheimer");
  assert.equal(matchCondition("lung", cs), null);
  assert.equal(orphaCodeOf("ORPHA:586"), 586);
  assert.equal(orphaCodeOf("orpha 586"), 586);
  assert.equal(orphaCodeOf("586"), 586);
  assert.equal(orphaCodeOf("cystic fibrosis"), null);
});

test("a search names a condition; absent tick groups mean all; unknown values are refused", () => {
  assert.equal(parseEpiQuery({}), null);
  assert.equal(parseEpiQuery({ condition: ["asthma"] })?.condition, "asthma");
  const q = parseEpiQuery({ condition: "asthma" })!;
  assert.ok(q.countries.length > 40);
  assert.deepEqual(q.sources, ["eurostat", "oecd", "who", "orpha"]);
  const q2 = parseEpiQuery({ condition: "asthma", countries: ["France", "Germany"], sources: ["who"] })!;
  assert.deepEqual(q2.countries, ["France", "Germany"]);
  assert.deepEqual(q2.sources, ["who"]);
  assert.throws(() => parseEpiQuery({ condition: "asthma", countries: "Atlantis" }), EpiQueryError);
  assert.throws(() => parseEpiQuery({ condition: "asthma", sources: "ihme" }), EpiQueryError);
});

test("Eurostat geo codes: ISO alpha-2 with Greece EL and the UK; nothing outside Europe", () => {
  assert.equal(eurostatGeo("Germany"), "DE");
  assert.equal(eurostatGeo("Greece"), "EL");
  assert.equal(eurostatGeo("United Kingdom"), "UK");
  assert.equal(eurostatGeo("Japan"), null);
});

const js: JsonStat = {
  id: ["freq", "unit", "sex", "icd10", "geo", "time"],
  size: [1, 1, 1, 1, 3, 2],
  value: { "0": 40.1, "1": 39.5, "2": 30, "4": 45, "5": 44.2 },
  status: { "1": "p", "4": "e" },
  dimension: {
    freq: { category: { index: { A: 0 } } },
    unit: { category: { index: { RT: 0 } } },
    sex: { category: { index: { T: 0 } } },
    icd10: { category: { index: { C33_C34: 0 } } },
    geo: { category: { index: { DE: 0, FR: 1, EU27_2020: 2 } } },
    time: { category: { index: { "2022": 0, "2023": 1 } } },
  },
};

test("JSON-stat cells decode every dimension; missing values are skipped", () => {
  const cells = jsonStatCells(js);
  assert.equal(cells.length, 5);
  assert.deepEqual(cells[1].cat, { freq: "A", unit: "RT", sex: "T", icd10: "C33_C34", geo: "DE", time: "2023" });
  assert.equal(cells[1].flags, "p");
});

test("Eurostat figures: chosen countries and the EU total, flags in words; the table keeps the latest year", () => {
  const figs = fromEurostat(js, { series: "asdr", label: "Deaths per 100 000", unit: "per 100 000" }, ["Germany", "France"]);
  assert.equal(figs.length, 5);
  assert.equal(figs.find((f) => f.area === TOTALS.eu && f.year === "2022")?.note, "estimated");
  const t = epiTable(figs, ["Germany", "France", "Italy"]);
  assert.deepEqual(t.rows.map((r) => r.area), ["Germany", "France", "Italy", TOTALS.eu]);
  assert.equal(t.rows[0].cells.asdr?.year, "2023");
  assert.equal(t.rows[0].cells.asdr?.note, "provisional");
  assert.equal(t.rows[1].cells.asdr?.year, "2022");
  assert.deepEqual(emptyCountries(t), ["Italy"]);
  // A country not chosen is left out.
  assert.equal(fromEurostat(js, { series: "x", label: "x", unit: "" }, ["Germany"]).some((f) => f.area === "France"), false);
});

test("WHO GHO rows: ISO3 countries, WHO Europe and the world; sex kept as both sexes; other dimensions name the column", () => {
  const rows = [
    { SpatialDim: "DEU", TimeDim: 2022, Dim1Type: "SEX", Dim1: "SEX_BTSX", Dim2Type: "AGEGROUP", Dim2: "AGEGROUP_YEARS18-PLUS", NumericValue: 6.6, Low: 4.1, High: 9.6 },
    { SpatialDim: "DEU", TimeDim: 2022, Dim1Type: "SEX", Dim1: "SEX_FMLE", Dim2Type: "AGEGROUP", Dim2: "AGEGROUP_YEARS18-PLUS", NumericValue: 5.1 },
    { SpatialDim: "GLOBAL", TimeDim: 2022, Dim1Type: "SEX", Dim1: "SEX_BTSX", Dim2Type: "AGEGROUP", Dim2: "AGEGROUP_YEARS18-PLUS", NumericValue: 14.1 },
    { SpatialDim: "EUR", TimeDim: 2022, Dim1Type: "SEX", Dim1: "SEX_BTSX", Dim2Type: "AGEGROUP", Dim2: "AGEGROUP_YEARS18-PLUS", NumericValue: 8.7 },
    { SpatialDim: "FRA", TimeDim: 2022, Dim1Type: "SEX", Dim1: "SEX_BTSX", Dim2Type: "AGEGROUP", Dim2: "AGEGROUP_YEARS18-PLUS", NumericValue: 7 },
    { SpatialDim: "DEU", TimeDim: 2021, NumericValue: null },
  ];
  const figs = fromGho({ code: "X", name: "Prevalence of something" }, rows, ["Germany"]);
  assert.equal(figs.length, 3);
  assert.equal(figs[0].label, "Prevalence of something (aged 18+)");
  assert.equal(figs[0].low, 4.1);
  assert.deepEqual(figs.map((f) => f.area).sort(), ["Germany", TOTALS.who_eur, TOTALS.world].sort());
  assert.equal(ghoDimLabel("AGEGROUP_YEARS30-79"), "aged 30–79");
  assert.equal(ghoDimLabel("AGEGROUP_YEARSUNDER5"), "aged under 5");
  assert.equal(ghoDimLabel("DATANATURE_MODELLED"), "modelled");
});

test("a statistic given only by sex keeps one column per sex", () => {
  const f = (sex: "F" | "M" | "T", series = "s"): EpiFigure => ({ source: "oecd", series, label: "Deaths", area: "Germany", total: false, year: "2023", value: 1, unit: "", sex });
  assert.deepEqual(bySex([f("T"), f("F"), f("M")]).map((x) => x.sex), ["T"]);
  const split = bySex([f("F", "b")]);
  assert.equal(split[0].label, "Deaths (women)");
  assert.equal(split[0].series, "b|F");
});

test("OECD SDMX CSV: known units only, ISO3 countries, both sexes; keys have one slot per dimension", () => {
  const csv = [
    "DATAFLOW,REF_AREA,FREQ,MEASURE,UNIT_MEASURE,AGE,SEX,SOCIO_ECON_STATUS,DEATH_CAUSE,CALC_METHODOLOGY,TIME_PERIOD,OBS_VALUE,OBS_STATUS",
    "x,DEU,A,CSEM,DT_10P5HB,_T,_T,_Z,CICDCANC,STANDARD,2023,40.4,",
    "x,DEU,A,CSEM,DT_10P5HB,_T,F,_Z,CICDCANC,STANDARD,2023,30.1,",
    "x,DEU,A,CSEM,DT,_T,_T,_Z,CICDCANC,_Z,2023,45052,E",
    "x,FRA,A,CSEM,DT,_T,_T,_Z,CICDCANC,_Z,2023,30789,",
    "x,DEU,A,CSEM,ODD,_T,_T,_Z,CICDCANC,_Z,2023,1,",
  ].join("\n");
  // The table is told from its DATAFLOW column; unknown series and other codes are left out.
  const named = csv.replace(/^x,/gm, "OECD.ELS.HD:DSD_HEALTH_STAT@DF_COM(1.1),");
  assert.equal(oecdCompact(csv).flow, null, "no table named");
  const c = oecdCompact(named);
  assert.equal(c.flow, "DF_COM");
  assert.equal(c.rows.length, 4);
  const figs = oecdFigures(c.rows, "CICDCANC", ["Germany"]);
  assert.equal(figs.length, 2);
  assert.equal(figs.find((f) => f.series === "DT|_Z")?.note, "estimated");
  assert.equal(oecdFigures(c.rows, "CICDDBTM", ["Germany"]).length, 0);
  assert.deepEqual(oecdCoverage(c.rows), { countries: 2, first: "2023", last: "2023" });
  // The labelled download (STRUCTURE_ID) and a byte-order mark read the same; cancer incidence keys on CANCER_SITE.
  const labelled = "\uFEFFSTRUCTURE,STRUCTURE_ID,ACTION,REF_AREA,Reference area,UNIT_MEASURE,Unit,SEX,CALC_METHODOLOGY,CANCER_SITE,DEATH_CAUSE,TIME_PERIOD,OBS_VALUE\ndataflow,OECD.ELS.HD:DSD_HEALTH_STAT@DF_C(1.1),I,ITA,Italy,CS_10P5PS,per 100 000,_T,_Z,CICDMNBR,_Z,2012,99.5";
  const inc = oecdCompact(labelled);
  assert.equal(inc.flow, "DF_C");
  assert.equal(oecdFigures(inc.rows, "CICDMNBR", ["Italy"])[0].value, 99.5);
  assert.match(oecdCompact("a,b\n1,2").problems[0], /not an OECD data file/);
  assert.match(oecdCompact(named + "\nOECD.ELS.HD:DSD_HEALTH_STAT@DF_C(1.1),DEU,A,CNCR,CS_10P5PS,_T,_T,_Z,_Z,_Z,2012,1,").problems[0], /mixes two/);
  // The download link for the admin's browser: every country, the mapping's codes, totals.
  assert.equal(
    oecdDownloadUrl("DF_COM", ["CICDDBTM", "CICDCANC", "CICDCANC"], 2014),
    "https://sdmx.oecd.org/public/rest/data/OECD.ELS.HD,DSD_HEALTH_STAT@DF_COM,1.1/.A.CSEM.._T._T..CICDCANC+CICDDBTM.....?startPeriod=2014&dimensionAtObservation=AllDimensions&format=csvfile",
  );
  assert.ok(!oecdDownloadUrl("DF_C", ["CICDCANC"], 2014).includes("startPeriod"));
  assert.equal(sdmxKey(13, { 2: "A", 3: "CSEM", 8: "CICDDBTM" }), ".A.CSEM.....CICDDBTM.....");
  assert.equal(sdmxKey(13, { 2: "A", 3: "CNCR", 13: "CICDCANC" }).split(".").length, 13);
  assert.equal(sdmxKey(13, { 1: "DEU+FRA", 2: "A" }), "DEU+FRA.A...........");
});

test("Orphanet: classes as ranges per 100 000; the mean is kept only inside its class; areas and references", () => {
  assert.deepEqual(orphaClassRange("1-5 / 10 000"), [10, 60]);
  assert.deepEqual(orphaClassRange("1-9 / 1 000 000"), [0.1, 1]);
  assert.deepEqual(orphaClassRange("<1 / 1 000 000"), [0, 0.1]);
  assert.equal(orphaClassRange("Unknown"), null);
  const { rows, elsewhere } = fromOrpha(
    {
      ORPHAcode: 1,
      "Preferred term": "Example disease",
      Prevalence: [
        { PrevalenceGeographic: "GERMANY", PrevalenceType: "Point prevalence", PrevalenceClass: "1-5 / 10 000", ValMoy: "11.2", Source: "123[PMID]", PrevalenceValidationStatus: "Validated" },
        { PrevalenceGeographic: "GERMANY", PrevalenceType: "Prevalence at birth", PrevalenceClass: "1-9 / 100 000", ValMoy: "40", Source: "" },
        { PrevalenceGeographic: "CZECH REPUBLIC", PrevalenceType: "Point prevalence", PrevalenceClass: "1-9 / 100 000", ValMoy: "3" },
        { PrevalenceGeographic: "Worldwide", PrevalenceType: "Point prevalence", PrevalenceClass: "1-9 / 100 000" },
        { PrevalenceGeographic: "", PrevalenceType: "Point prevalence", PrevalenceClass: "1-5 / 10 000", ValMoy: "12" },
        { PrevalenceGeographic: "BRAZIL", PrevalenceType: "Point prevalence", PrevalenceClass: "1-9 / 100 000" },
      ],
    },
    ["Germany", "Czechia"],
  );
  assert.equal(elsewhere, 1);
  assert.deepEqual(rows.map((r) => r.area), ["Germany", "Germany", "Czechia", TOTALS.world, "Area not stated"]);
  assert.equal(rows[0].per100k, 11.2);
  assert.deepEqual(rows[0].refs, [{ text: "PMID 123", url: "https://pubmed.ncbi.nlm.nih.gov/123/" }]);
  // 40 per 100 000 is outside "1-9 / 100 000", so the mean is not shown.
  assert.equal(rows[1].per100k, null);
});

test("values are written plainly; the CSV states the source lines and is formula-safe", () => {
  assert.equal(formatValue({ value: 45052, unit: "" }), "45,052");
  assert.equal(formatValue({ value: 6.64, unit: "%", low: 4.1, high: 9.6 }), "6.6% [4.1–9.6]");
  const csv = epiCsv(
    { query: "condition \"x\"", condition: "Example", covers: "All of it", sourceLines: ["Eurostat, test"] },
    [{ source: "eurostat", series: "s", label: "=Deaths", area: "Germany", total: false, year: "2023", value: 1, unit: "", sex: "T" }],
    [],
  );
  assert.match(csv, /Source: Eurostat, test/);
  assert.match(csv, /'=Deaths/);
  assert.match(csv, /never on slides/);
});
