import assert from "node:assert/strict";
import { test } from "node:test";
import {
  aggregateSites,
  cleanFacility,
  ctgovParams,
  ctisRowMatches,
  fromCtgov,
  compactCtis,
  fromCtis,
  mergeStudies,
  isPlaceholder,
  normaliseName,
  parseSiteQuery,
  SiteQueryError,
  sitesCsv,
  sortSites,
  type CtisSearchRow,
  type CtisTrial,
  type CtLocation,
  type CtStudy,
} from "../src/lib/site-intel-model";

// Crafted study records (fictional names), shaped like ClinicalTrials.gov API v2 responses.
const study = (
  nctId: string,
  o: { type?: string; start?: string; sponsor?: string; cls?: string; registry?: boolean; locations: CtLocation[] },
): CtStudy => ({
  protocolSection: {
    identificationModule: { nctId, briefTitle: `Study ${nctId}` },
    statusModule: { overallStatus: "RECRUITING", startDateStruct: { date: o.start ?? "2022-01" } },
    sponsorCollaboratorsModule: { leadSponsor: { name: o.sponsor ?? "Example Pharma", class: o.cls ?? "INDUSTRY" } },
    designModule: { studyType: o.type ?? "INTERVENTIONAL", patientRegistry: o.registry },
    contactsLocationsModule: { locations: o.locations },
  },
});
const de = (facility: string | undefined, city = "Musterstadt", status = "RECRUITING"): CtLocation => ({ facility, city, country: "Germany", status });

test("normaliseName folds umlauts, accents, case, punctuation and legal suffixes", () => {
  assert.equal(normaliseName("Universitätsklinikum Musterstadt"), normaliseName("Universitaetsklinikum Musterstadt"));
  assert.equal(normaliseName("Klinik Beispiel gGmbH"), normaliseName("Klinik-Beispiel"));
  assert.equal(normaliseName("Hôpital d'Exemple"), "hopital d exemple");
  assert.equal(normaliseName("Szpital Kliniczny Łukowy, Przykładów"), "szpital kliniczny lukowy przykladow");
  assert.equal(normaliseName("Prøvekøbing Sygehus"), "provekobing sygehus");
  assert.equal(normaliseName("Example & Partners, Inc."), "example and partners");
  assert.equal(normaliseName("Universitaetsklinikum Musterstadt AöR"), normaliseName("Universitätsklinikum Musterstadt"));
});

test("cleanFacility drops site numbers, codes and HTML entities", () => {
  assert.equal(cleanFacility("Example Hospital ( Site 1201)"), "Example Hospital");
  assert.equal(cleanFacility("Example Hospital /ID# 268473"), "Example Hospital");
  assert.equal(cleanFacility("1200.23.49010 Example Klinik GmbH"), "Example Klinik GmbH");
  assert.equal(cleanFacility("Hospital d&#39;Exemple"), "Hospital d'Exemple");
});

test("isPlaceholder flags generic sponsor labels and keeps named institutions", () => {
  for (const p of [
    undefined,
    "",
    "Research Site",
    "Example Pharma Investigative Site",
    "Example Bio Pharma Investigational Site Number : 276002",
    "Example Clinical Site #56",
    "Local Institution - 0063",
    "Site DE49008",
    "Site 75",
    "Site reference no. 112517",
    "Investigator Site - Le Mans",
    "Example Study location 34-007",
    "CESAR Study Center",
    "For additional information regarding investigative sites for this trial, contact 1-800-000-0000",
    "Practice",
    "ES001",
    "Multiple sites all over Germany",
  ])
    assert.equal(isPlaceholder(p), true, `should flag: ${p}`);
  for (const n of [
    "German Cancer Research Center",
    "Spanish Research Center for Respiratory Diseases",
    "Example investigational trial site Musterstadt University",
    "Institut Exemple - Site Paris",
    "Hospital 2 de Maig",
    "Example Hospital ( Site 1201)",
  ])
    assert.equal(isPlaceholder(n), false, `should keep: ${n}`);
});

test("parseSiteQuery validates input", () => {
  assert.equal(parseSiteQuery({}), null);
  const q = parseSiteQuery({ condition: "lung cancer", countries: "Germany,France", types: "observational", status: "active", since: "2015" })!;
  assert.deepEqual(q.countries, ["Germany", "France"]);
  assert.deepEqual(q.types, ["OBSERVATIONAL"]);
  // Every search runs all registries: a choice in an old link is ignored.
  assert.deepEqual(parseSiteQuery({ condition: "lung cancer", registries: "drks" }), parseSiteQuery({ condition: "lung cancer" }));
  assert.throws(() => parseSiteQuery({ condition: "lung cancer", countries: "Atlantis" }), SiteQueryError);
  assert.throws(() => parseSiteQuery({ condition: 'x" OR AREA[x]' }), SiteQueryError);
  assert.throws(() => parseSiteQuery({ condition: "lung", since: "1900" }), SiteQueryError);
  assert.throws(() => parseSiteQuery({ condition: "lung", status: "open" }), SiteQueryError);
});

test("ctgovParams builds the advanced filter and asks for no contact fields", () => {
  const q = parseSiteQuery({ condition: "lung cancer", terms: "EGFR", countries: "Germany,Turkey (Türkiye)", types: "OBSERVATIONAL", status: "recruiting", since: "2015" })!;
  const p = ctgovParams(q);
  assert.equal(p.get("query.cond"), "lung cancer");
  assert.equal(p.get("query.term"), "EGFR");
  assert.equal(
    p.get("filter.advanced"),
    '(AREA[LocationCountry]"Germany" OR AREA[LocationCountry]"Turkey") AND AREA[StudyType]OBSERVATIONAL AND AREA[StartDate]RANGE[2015-01-01,MAX]',
  );
  assert.equal(p.get("filter.overallStatus"), "RECRUITING|NOT_YET_RECRUITING");
  assert.ok(!/contact|email|phone/i.test(p.get("fields")!));
  // Both study types: no type filter.
  assert.equal(ctgovParams(parseSiteQuery({ condition: "lung cancer", types: "INTERVENTIONAL,OBSERVATIONAL" })!).get("filter.advanced"), null);
});

const raw = [
  study("NCT00000001", {
    type: "OBSERVATIONAL",
    registry: true,
    start: "2023-05",
    sponsor: "Example University",
    cls: "OTHER",
    locations: [de("Universitätsklinikum Musterstadt"), de("Universitaetsklinikum Musterstadt", "Musterstadt", "COMPLETED"), de("Research Site", "Beispielburg"), { facility: "Example Hospital", city: "Paris", country: "France" }],
  }),
  study("NCT00000002", { start: "2016-02", locations: [de("Universitaetsklinikum Musterstadt", "Musterstadt", "COMPLETED"), de("Klinik Beispiel gGmbH", "Beispielburg"), de("Research Site", "Beispielburg")] }),
  study("NCT00000003", { start: "2024-09", sponsor: "Other Pharma", locations: [de("Klinik-Beispiel", "Beispielburg"), de(undefined, "Beispielburg")] }),
];
const studies = raw.map(fromCtgov);

test("aggregateSites groups spellings, counts each study once per site and keeps placeholders apart", () => {
  const r = aggregateSites(studies, ["Germany"], 2021);
  assert.equal(r.studies, 3);
  assert.equal(r.siteRecords, 8); // the French location is out of scope
  assert.equal(r.unnamedRecords, 3);
  assert.equal(r.sites.length, 2);
  const uni = r.sites.find((s) => s.city === "Musterstadt")!;
  assert.equal(uni.studies.length, 2);
  assert.equal(uni.name, "Universitaetsklinikum Musterstadt"); // the most frequent spelling
  assert.deepEqual(uni.variants, ["Universitätsklinikum Musterstadt"]);
  assert.equal(uni.observational, 1);
  assert.equal(uni.recruitingHere, 1); // one listing of NCT00000001 recruits here
  assert.equal(uni.recentStarts, 1);
  assert.equal(uni.latestStart, "2023-05");
  assert.equal(uni.industry, 1);
  const klinik = r.sites.find((s) => s.city === "Beispielburg")!;
  assert.equal(klinik.studies.length, 2);
  assert.deepEqual(klinik.sponsors, [{ name: "Example Pharma", n: 1 }, { name: "Other Pharma", n: 1 }]);
  // Unnamed records grouped by country, city and sponsor.
  const ex = r.unnamed.find((u) => u.sponsor === "Example Pharma")!;
  assert.equal(ex.records, 1);
  assert.equal(r.unnamed.reduce((a, u) => a + u.records, 0), 3);
  assert.deepEqual(r.byCountry, [{ country: "Germany", sites: 2, studies: 3, unnamedRecords: 3 }]);
  // No country selected: every country counts.
  assert.equal(aggregateSites(studies, [], 2021).sites.length, 3);
});

test("sortSites orders by the chosen measure, then latest start", () => {
  const r = aggregateSites(studies, ["Germany"], 2021);
  assert.equal(sortSites(r.sites, "studies")[0].city, "Beispielburg"); // tie on 2 studies; later start first
  assert.equal(sortSites(r.sites, "observational")[0].city, "Musterstadt");
});

test("sitesCsv states the source and changes and guards against formulas", () => {
  const r = aggregateSites([fromCtgov(study("NCT00000009", { locations: [de("=HYPERLINK(1)")] })), ...studies], ["Germany"], 2021);
  const csv = sitesCsv(sortSites(r.sites, "studies"), {
    query: "lung cancer",
    sources: ["ClinicalTrials.gov. Data processed: 2026-12-11 10:00 UTC.", "EU CTIS. Source: European Medicines Agency (EMA)."],
    retrieved: "2026-12-13T09:00:00Z",
  });
  const lines = csv.trim().split("\n");
  assert.match(lines[0], /^# Source: ClinicalTrials\.gov/);
  assert.match(lines[1], /^# Source: EU CTIS\. Source: European Medicines Agency/);
  assert.match(lines[4], /Changes made/);
  assert.match(lines[5], /^Institution,Other spellings,City,Country,ROR ID,ROR name,Type \(Wikidata\),Beds \(Wikidata\),Beds year,Registries,/);
  assert.ok(csv.includes("'=HYPERLINK(1)"));
  assert.equal(lines.length, 6 + r.sites.length);
});

// ---------- EU CTIS ----------

const ctisRow = (ctNumber: string, ctStatus: number, countries: string[]): CtisSearchRow => ({
  ctNumber,
  ctStatus,
  ctTitle: `Trial ${ctNumber}`,
  trialCountries: countries,
  trialPhase: "Therapeutic confirmatory (Phase III)",
  decisionDateOverall: "15/03/2024",
});
const ctisSite = (name: string, city: string, country: string) => ({
  organisationAddressInfo: {
    organisation: { name },
    address: { city, countryName: country },
    // Present in real records; must never reach the result.
    email: "investigator@example.org",
    phone: "+00 000",
  },
  personInfo: { firstName: "Example", lastName: "Investigator", email: "investigator@example.org" },
});
const ctisTrial = (ctNumber: string, nct: string | null, sites: ReturnType<typeof ctisSite>[], start?: string): CtisTrial =>
  ({
    ctNumber,
    authorizedApplication: {
      authorizedPartI: {
        trialDetails: {
          clinicalTrialIdentifiers: { secondaryIdentifyingNumbers: { nctNumber: nct ? { number: nct } : null } },
          trialInformation: { trialDuration: { estimatedRecruitmentStartDate: "2024-05-01" } },
        },
        sponsors: [{ primary: true, isCommercial: true, organisation: { name: "Example Pharma", type: "Pharmaceutical company" } }],
      },
      authorizedPartsII: [{ trialSites: sites }],
    },
    events: { trialEvents: start ? [{ events: [{ notificationType: "START_OF_TRIAL", date: start }, { notificationType: "END_OF_TRIAL", date: "2020-01-01" }] }] : [] },
  }) as CtisTrial;

test("fromCtis reads sites, status by country and start, and keeps no personal data", () => {
  const s = fromCtis(
    ctisRow("2024-500001-11-00", 4, ["Germany:4", "France:5"]),
    ctisTrial("2024-500001-11-00", "nct00000002", [ctisSite("Universitätsklinikum Beispielstadt", "Beispielstadt", "Germany"), ctisSite("Hopital Exemple", "Lyon", "France")], "2024-06-10"),
  );
  assert.equal(s.key, "NCT00000002"); // the NCT number, normalised, is the study key
  assert.equal(s.euCt, "2024-500001-11-00");
  assert.equal(s.type, "INTERVENTIONAL");
  assert.equal(s.start, "2024-06-10"); // the start-of-trial notice, not the end
  assert.equal(s.sponsorClass, "INDUSTRY");
  assert.deepEqual(
    s.sites.map((x) => [x.name, x.country, x.status, x.recruiting, x.scope]),
    [
      ["Universitätsklinikum Beispielstadt", "Germany", "Ongoing, recruiting", true, "country"],
      ["Hopital Exemple", "France", "Ongoing, recruitment ended", false, "country"],
    ],
  );
  assert.ok(!/investigator|Example Investigator|\+00/i.test(JSON.stringify(s)));
  // No start notice: the estimated recruitment start.
  assert.equal(fromCtis(ctisRow("2024-500002-11-00", 2, ["Germany:2"]), ctisTrial("2024-500002-11-00", null, [])).start, "2024-05-01");
  assert.equal(fromCtis(ctisRow("2024-500002-11-00", 2, ["Germany:2"]), ctisTrial("2024-500002-11-00", "not an id", [])).nctId, undefined);
});

test("ctisRowMatches filters by country and status", () => {
  const q = parseSiteQuery({ condition: "lung cancer", countries: "Germany", status: "recruiting" })!;
  assert.equal(ctisRowMatches(ctisRow("a", 4, ["France:4", "Germany:5"]), q), true);
  assert.equal(ctisRowMatches(ctisRow("b", 8, ["Germany:8"]), q), false);
  assert.equal(ctisRowMatches(ctisRow("c", 4, ["France:4"]), q), false);
  assert.equal(ctisRowMatches(ctisRow("d", 8, ["Spain:8"]), parseSiteQuery({ condition: "lung cancer" })!), true);
});

test("mergeStudies counts a trial in both registries once and joins its sites", () => {
  const ctis = [
    fromCtis(ctisRow("2024-500001-11-00", 4, ["Germany:4"]), ctisTrial("2024-500001-11-00", "NCT00000002", [ctisSite("Universitaetsklinikum Musterstadt", "Musterstadt", "Germany"), ctisSite("Klinikum Neu", "Neustadt", "Germany")], "2024-06-10")),
    fromCtis(ctisRow("2025-500003-11-00", 3, ["Germany:3"]), ctisTrial("2025-500003-11-00", null, [ctisSite("Klinikum Neu", "Neustadt", "Germany")], "2025-02-01")),
  ];
  const merged = mergeStudies(studies, ctis);
  assert.equal(merged.length, 4); // three ClinicalTrials.gov studies, one CTIS-only trial
  const both = merged.find((s) => s.key === "NCT00000002")!;
  assert.equal(both.euCt, "2024-500001-11-00");
  const r = aggregateSites(merged, ["Germany"], 2021);
  const uni = r.sites.find((s) => s.city === "Musterstadt")!;
  // NCT00000002 is listed by both registries at this hospital: still two studies, not three.
  assert.equal(uni.studies.length, 2);
  // CTIS says the trial recruits in Germany; ClinicalTrials.gov says this site has completed: the site's own status wins.
  const st = uni.studies.find((x) => x.key === "NCT00000002")!;
  assert.equal(st.scope, "site");
  assert.equal(st.siteStatus, "Completed");
  const neu = r.sites.find((s) => s.city === "Neustadt")!;
  assert.equal(neu.studies.length, 2);
  assert.deepEqual(neu.registries, ["ctis"]);
  assert.equal(neu.recruitingHere, 2); // status in the country, as CTIS gives it
});

test("mergeStudies keeps two NCT numbers apart when they share an EU CT number", () => {
  const phase1 = { ...studies[0], key: "NCT90000011", nctId: "NCT90000011", euCt: "2024-500009-11-00" };
  const phase2 = { ...studies[0], key: "NCT90000012", nctId: "NCT90000012", euCt: "2024-500009-11-00" };
  const ctis = fromCtis(ctisRow("2024-500009-11-00", 4, ["Germany:4"]), ctisTrial("2024-500009-11-00", "NCT90000012", [ctisSite("Klinikum Neu", "Neustadt", "Germany")], "2024-06-10"));
  for (const merged of [mergeStudies([phase1, phase2], [ctis]), mergeStudies([ctis], [phase1, phase2])]) {
    assert.deepEqual(merged.map((s) => s.nctId).sort(), ["NCT90000011", "NCT90000012"]);
    // The CTIS record's sites go to the trial it names.
    const second = merged.find((s) => s.nctId === "NCT90000012")!;
    assert.ok(second.registries.includes("ctis") && second.sites.some((x) => x.city === "Neustadt"));
    assert.ok(!merged.find((s) => s.nctId === "NCT90000011")!.sites.some((x) => x.city === "Neustadt"));
  }
  // The other trial with the number is in CTIS too.
  assert.ok(mergeStudies([phase1, phase2], [ctis]).every((s) => s.registries.includes("ctis")));
});

// ---------- ROR ----------
import { acceptRorMatch, distinctiveTokens, mergeByRor, sameCity, type RorCandidate } from "../src/lib/site-intel-model";

const cand = (name: string, city: string, country: string, o: { score?: number; chosen?: boolean; lat?: number; lng?: number; parent?: string; also?: string[] } = {}): RorCandidate => ({
  score: o.score ?? 1,
  chosen: o.chosen ?? true,
  organization: {
    id: `https://ror.org/x${name.length}${city.length}`,
    names: [{ value: name, types: ["ror_display", "label"] }, ...(o.also ?? []).map((v) => ({ value: v, types: ["alias"] }))],
    locations: [{ geonames_details: { name: city, country_name: country, lat: o.lat, lng: o.lng } }],
    relationships: o.parent ? [{ type: "parent", label: o.parent, id: "https://ror.org/parent" }] : [],
  },
});
const lyon = { lat: 45.748, lon: 4.847 };
const bron = { lat: 45.738, lon: 4.913 };

test("sameCity and distinctiveTokens", () => {
  assert.ok(sameCity("München", "Munich"));
  assert.ok(sameCity("Frankfurt", "Frankfurt am Main"));
  assert.ok(sameCity("Halle (Saale)", "Halle"));
  assert.ok(!sameCity("Lübeck", "Kiel"));
  // Type words, departments, acronyms and the city never decide a match.
  assert.deepEqual(distinctiveTokens("Universitätsklinikum Musterstadt", "Musterstadt", "Germany"), []);
  assert.deepEqual(distinctiveTokens("EXHP - Hôpital Nord; Service d'Oncologie", "Marseille", "France"), ["nord"]);
  assert.deepEqual(distinctiveTokens("Hopitaux Universitaires Paris Centre - Hopital Exemple", "Paris", "France"), ["exemple"]);
});

test("acceptRorMatch accepts the same institution and rejects namesakes, groups and other campuses", () => {
  const site = (name: string, city: string, country = "Germany", geo: { lat: number; lon: number } | null = null) => ({ name, city, country, geo });
  // Same place, same name.
  const m = acceptRorMatch(site("Universitaetsklinikum Musterstadt", "Musterstadt"), [cand("University Hospital Musterstadt", "Musterstadt", "Germany", { parent: "Musterstadt University" })]);
  assert.equal(m?.name, "University Hospital Musterstadt");
  assert.equal(m?.parent, "Musterstadt University");
  // ROR chose a namesake in another city: rejected.
  assert.equal(acceptRorMatch(site("Krankenhaus Martha-Maria Beispielstadt", "Beispielstadt"), [cand("Krankenhaus Mara", "Anderstadt", "Germany", { score: 0.97 })]), null);
  // A hospital is not its group: the identifying word "Spandau" is missing.
  assert.equal(acceptRorMatch(site("Example Klinikum Spandau", "Berlin"), [cand("Example Klinikum", "Berlin", "Germany")]), null);
  // Another country.
  assert.equal(acceptRorMatch(site("Example Klinik Gauting", "Gauting"), [cand("Example", "Szeged", "Hungary", { score: 0.94, chosen: false })]), null);
  // Filed under the nearby city (6 km) with two identifying words: accepted.
  assert.ok(acceptRorMatch(site("Hopital Louis Exemple", "Bron", "France", bron), [cand("Hôpital Louis Exemple", "Lyon", "France", { ...{ lat: lyon.lat, lng: lyon.lon } })]));
  // Without coordinates the city must agree.
  assert.equal(acceptRorMatch(site("Hopital Louis Exemple", "Bron", "France"), [cand("Hôpital Louis Exemple", "Lyon", "France", { lat: lyon.lat, lng: lyon.lon })]), null);
  // Another campus far away: rejected.
  assert.equal(
    acceptRorMatch(site("Clinica Universidad de Ejemplo", "Madrid", "Spain", { lat: 40.42, lon: -3.7 }), [cand("Clinica Universidad de Ejemplo", "Pamplona", "Spain", { lat: 42.82, lng: -1.64 })]),
    null,
  );
  // A lower score is enough when the city agrees and every identifying word is found, not otherwise.
  assert.ok(acceptRorMatch(site("Hôpital Bichat - Claude - Bernard", "Paris", "France"), [cand("Hôpital Bichat-Claude-Bernard", "Paris", "France", { score: 0.86, chosen: false })]));
  assert.equal(acceptRorMatch(site("Hôpital Bichat - Claude - Bernard", "Paris", "France"), [cand("Hôpital Bichat-Claude-Bernard", "Paris", "France", { score: 0.8, chosen: false })]), null);
  // A group acronym in front is not required.
  assert.ok(acceptRorMatch(site("EXHP - Hopital Nord", "Marseille", "France"), [cand("Hôpital Nord", "Marseille", "France")]));
});

test("mergeByRor combines rows of one organisation and counts each study once", () => {
  const r = aggregateSites(studies, ["Germany"], 2021);
  const [a, b] = r.sites;
  const match = { id: "https://ror.org/xyz", name: "Example Organisation", city: a.city, score: 1 };
  const merged = mergeByRor(r, new Map([[a.key, match], [b.key, match]]), 2021);
  assert.equal(merged.sites.length, r.sites.length - 1);
  const row = merged.sites.find((s) => s.ror?.id === "https://ror.org/xyz")!;
  const keys = new Set([...a.studies, ...b.studies].map((s) => s.key));
  assert.equal(row.studies.length, keys.size);
  assert.ok(row.variants.length >= 1);
  assert.equal(merged.byCountry[0].sites, merged.sites.length);
});

// ---------- OpenAlex ----------
import { openalexFilter, openalexSearch, openalexWorksUrl } from "../src/lib/site-intel-model";

test("openalexSearch keeps to five boolean operators and cannot break the filter", () => {
  const s = openalexSearch('lung cancer, "stage IV"');
  assert.equal(s, '"lung cancer stage IV" AND ("real-world" OR observational OR retrospective OR registry OR "cohort study")');
  assert.equal((s.match(/\b(AND|OR|NOT)\b/g) ?? []).length, 5);
  assert.ok(!s.includes(","));
  const f = openalexFilter("lung cancer", 2022, 2026, ["I1", "I2"]);
  assert.equal(f.split(",").length, 3);
  assert.match(f, /publication_year:2022-2026/);
  assert.match(f, /authorships\.institutions\.lineage:I1\|I2$/);
  assert.match(openalexWorksUrl("lung cancer", 2022, 2026, "I1"), /^https:\/\/openalex\.org\/works\?filter=/);
});

test("sorting by real-world papers puts uncounted rows last", () => {
  const r = aggregateSites(studies, ["Germany"], 2021);
  const withPapers = r.sites.map((s, i) => ({ ...s, papers: i === 0 ? null : i * 5 }));
  const sorted = sortSites(withPapers, "papers");
  assert.equal(sorted.at(-1)!.papers, null);
  assert.ok((sorted[0].papers ?? 0) >= (sorted[1].papers ?? 0));
});

// ---------- ISRCTN ----------
import { fromIsrctn, isrctnMatches, isrctnQuery, isrctnStatus, parseIsrctnXml } from "../src/lib/site-intel-model";

const ISRCTN_XML = `<allTrials totalCount="2" xmlns="http://www.67bricks.com/isrctn">
<fullTrial><trial>
  <isrctn dateAssigned="2024-01-01">12345678</isrctn>
  <trialDescription><title>Fictional observational study &amp; registry</title></trialDescription>
  <externalRefs><clinicalTrialsGovNumber>nct00000002</clinicalTrialsGovNumber></externalRefs>
  <trialDesign><primaryStudyDesign>Observational</primaryStudyDesign><secondaryStudyDesign>Cohort study</secondaryStudyDesign><overallEndDate>2030-12-31T00:00:00.000Z</overallEndDate></trialDesign>
  <participants><recruitmentCountries><country>England</country></recruitmentCountries>
    <trialCentres>
      <trialCentre id="a"><name>Example Teaching Hospital</name><city>Exampleton</city><country>England</country></trialCentre>
      <trialCentre id="b"><name>tbc</name><city>-</city><country>Scotland</country></trialCentre>
    </trialCentres>
    <recruitmentStart>2024-02-01T00:00:00.000Z</recruitmentStart><recruitmentEnd>2029-06-30T00:00:00.000Z</recruitmentEnd>
  </participants>
</trial>
<contact id="c"><forename>Example</forename><surname>Person</surname><contactDetails><email>person@example.org</email></contactDetails></contact>
<sponsor id="s"><organisation>Example University</organisation><commercialStatus>Non-commercial</commercialStatus></sponsor>
</fullTrial>
<fullTrial><trial><isrctn>87654321</isrctn><trialDescription><title>Fictional interventional trial</title></trialDescription>
  <externalRefs><clinicalTrialsGovNumber/></externalRefs>
  <trialDesign><primaryStudyDesign>Interventional</primaryStudyDesign><overallEndDate>2020-01-01T00:00:00.000Z</overallEndDate></trialDesign>
  <participants><trialCentres><trialCentre id="d"><name>Example Teaching Hospital</name><city>Exampleton</city><country>England</country></trialCentre></trialCentres>
    <recruitmentStart>2015-01-01T00:00:00.000Z</recruitmentStart><recruitmentEnd>2018-01-01T00:00:00.000Z</recruitmentEnd></participants>
</trial><sponsor id="t"><organisation>Example Pharma</organisation><commercialStatus>Commercial</commercialStatus></sponsor></fullTrial>
</allTrials>`;
const TODAY = "2026-06-01";

test("parseIsrctnXml reads trial metadata and never contact people", () => {
  const [a, b] = parseIsrctnXml(ISRCTN_XML);
  assert.equal(a.isrctn, "ISRCTN12345678");
  assert.equal(a.title, "Fictional observational study & registry");
  assert.equal(a.nct, "nct00000002");
  assert.equal(a.sponsor, "Example University");
  assert.deepEqual(a.centres.map((c) => c.name), ["Example Teaching Hospital", "tbc"]);
  assert.equal(b.sponsorCommercial, true);
  assert.ok(!/person@example\.org|Person/.test(JSON.stringify([a, b])));
});

test("ISRCTN status comes from recruitment dates; sites map to the tool's countries", () => {
  const [a, b] = parseIsrctnXml(ISRCTN_XML);
  assert.deepEqual(isrctnStatus(a, TODAY), { text: "Recruiting", recruiting: true, active: true });
  assert.equal(isrctnStatus(b, TODAY).text, "Ended");
  assert.equal(isrctnStatus({ recruitmentStart: "2027-01-01", recruitmentEnd: "", overallEnd: "" }, TODAY).text, "Not yet recruiting");
  const s = fromIsrctn(a, TODAY);
  assert.equal(s.key, "NCT00000002");
  assert.equal(s.type, "OBSERVATIONAL");
  assert.deepEqual(s.sites.map((x) => [x.country, x.scope, x.registry]), [
    ["United Kingdom", "study", "isrctn"],
    ["United Kingdom", "study", "isrctn"],
  ]);
  const q = parseSiteQuery({ condition: "lung cancer", status: "recruiting" })!;
  assert.equal(isrctnMatches(a, q, TODAY), true);
  assert.equal(isrctnMatches(b, q, TODAY), false);
  assert.equal(isrctnQuery(parseSiteQuery({ condition: "lung cancer", countries: "United Kingdom,Turkey (Türkiye)" })!), 'condition:"lung cancer" AND (recruitmentCountry:"United Kingdom" OR recruitmentCountry:"Turkey")');
});

test("an ISRCTN record with an NCT number joins that study; placeholders stay apart", () => {
  const today = TODAY;
  const isr = parseIsrctnXml(ISRCTN_XML).map((t) => fromIsrctn(t, today));
  const merged = mergeStudies(studies, [], isr);
  const both = merged.find((s) => s.key === "NCT00000002")!;
  assert.equal(both.isrctn, "ISRCTN12345678");
  assert.equal(merged.length, studies.length + 1);
  const r = aggregateSites(merged, ["United Kingdom"], 2021);
  assert.equal(r.sites.length, 1);
  assert.equal(r.sites[0].studies.length, 2);
  assert.equal(r.unnamedRecords, 1); // "tbc"
});

import { sitesSearchHref } from "../src/lib/site-intel-model";
test("sitesSearchHref keeps only countries Site Intelligence knows", () => {
  assert.equal(sitesSearchHref("Breast cancer", ["Germany", "Atlantis", "United Kingdom"]), "/sites?condition=Breast+cancer&countries=Germany&countries=United+Kingdom");
});

// ---------- shortlists ----------
import { findSite, shortlistChanges,
  registryOfKey,
  withoutContacts, shortlistCsv, shortlistKey, siteSnapshot } from "../src/lib/site-intel-model";

test("a shortlist snapshot finds its institution again and reports what changed", () => {
  const before = aggregateSites(studies, ["Germany"], 2021);
  const uni = before.sites.find((s) => s.city === "Musterstadt")!;
  const snap = siteSnapshot({ ...uni, papers: 10 });
  assert.equal(snap.siteKey, shortlistKey(uni));
  assert.deepEqual(snap.studyKeys, ["NCT00000001", "NCT00000002"]);

  // Unchanged: nothing reported.
  assert.deepEqual(shortlistChanges([snap], before.sites.map((s) => (s.key === uni.key ? { ...s, papers: 10 } : s))), []);

  // A new study at the same hospital (another spelling), one gone, papers up.
  const later = aggregateSites(
    [
      studies[0],
      fromCtgov(study("NCT00000004", { start: "2026-01", locations: [de("Universitätsklinikum Musterstadt GmbH")] })),
    ],
    ["Germany"],
    2021,
  );
  const now = later.sites.map((s) => (s.city === "Musterstadt" ? { ...s, papers: 12 } : s));
  assert.ok(findSite(snap, now));
  const [c] = shortlistChanges([snap], now);
  assert.equal(c.found, true);
  assert.deepEqual(c.added.map((a) => a.key), ["NCT00000004"]);
  assert.deepEqual(c.removed, ["NCT00000002"]);
  assert.deepEqual(c.papers, [10, 12]);

  // Gone from the result.
  const [gone] = shortlistChanges([snap], []);
  assert.equal(gone.found, false);

  // A registry was not fully read: only what is new counts, nothing is reported as gone or lower.
  assert.deepEqual(shortlistChanges([snap], [], ["ctgov"]), []);
  // A registry none of its studies is known from alone says nothing about it: gone is gone.
  assert.equal(shortlistChanges([snap], [], ["isrctn"])[0].found, false);
  assert.deepEqual(["NCT01234567", "ISRCTN12345678", "DRKS00012345", "2023-509434-19-00"].map(registryOfKey), ["ctgov", "isrctn", "drks", "ctis"]);
  const [part] = shortlistChanges([{ ...snap, recruiting: 9 }], now, ["ctgov"]);
  assert.deepEqual([part.added.map((x) => x.key), part.removed, part.recruiting], [["NCT00000004"], [], [9, 9]]);
});

test("shortlistCsv says it is internal and lists status and notes", () => {
  const snap = siteSnapshot(aggregateSites(studies, ["Germany"], 2021).sites[0]);
  const csv = shortlistCsv({ name: "Test list", purpose: "NSCLC RWE", search: "condition=lung+cancer" }, [
    { ...snap, status: "contacted", notes: "=call back", addedBy: "e2e", addedAt: "2026-12-13T10:00:00Z" },
  ]);
  const lines = csv.trim().split("\n");
  assert.match(lines[0], /Internal record/);
  assert.match(lines[3], /^Institution,City,Country,ROR ID,Status,Notes/);
  assert.match(lines[4], /,Contacted,'=call back,/);
});

// ---------- Wikidata ----------
import { parseWikidata, wikidataQuery, WIKIDATA_BEDS_FROM } from "../src/lib/site-intel-model";

test("parseWikidata keeps the latest recent bed count and meaningful types only", () => {
  const row = (ror: string, extra: Record<string, string>) =>
    Object.fromEntries(Object.entries({ ror, item: "http://www.wikidata.org/entity/Q1", ...extra }).map(([k, v]) => [k, { value: v }]));
  const facts = parseWikidata([
    row("0aaaaaa11", { typeLabel: "university hospital", beds: "1200", bedsDate: "2015-01-01T00:00:00Z" }),
    row("0aaaaaa11", { typeLabel: "organization", beds: "1350", bedsDate: "2021-01-01T00:00:00Z", parentLabel: "Example University" }),
    row("0bbbbbb22", { typeLabel: "skyscraper", beds: "1500", bedsDate: "1945-01-01T00:00:00Z" }),
    row("0ccccc33", { typeLabel: "hospital", beds: "400" }),
  ]);
  assert.deepEqual(facts.get("0aaaaaa11"), { qid: "Q1", types: ["university hospital"], beds: { n: 1350, year: 2021 }, parents: ["Example University"] });
  assert.deepEqual(facts.get("0bbbbbb22")?.types, []);
  assert.equal(facts.get("0bbbbbb22")?.beds, null); // only a count from 1945: too old (before WIKIDATA_BEDS_FROM)
  assert.ok(WIKIDATA_BEDS_FROM >= 2010);
  assert.deepEqual(facts.get("0ccccc33")?.beds, { n: 400, year: null }); // undated: shown as "year not given"
  // Only well-formed ROR ids reach the query.
  const q = wikidataQuery(["02na8dn90", 'x" } DELETE {']);
  assert.match(q, /VALUES \?ror \{ "02na8dn90" \}/);
});

// ---------- topics, study and sponsor views ----------
import { findRepoRoot, loadSiteTopics } from "@demo-hub/content";
import { siteTopics, sponsorKey, sponsorRows, studyRows, topicMatcher, viewCsv } from "../src/lib/site-intel-model";

test("topics come from titles: capitals match only in capitals, whole words only", () => {
  const topics = loadSiteTopics(findRepoRoot()).groups.flatMap((g) => g.topics);
  const m = topicMatcher(topics);
  assert.deepEqual(m("Patients who met the criteria").includes("met"), false);
  assert.ok(m("MET exon 14 skipping in NSCLC").includes("met"));
  assert.ok(m("Adjuvant osimertinib after resection").includes("adjuvant"));
  assert.ok(!m("Neoadjuvant chemotherapy").includes("adjuvant"));
  assert.ok(m("Neoadjuvant chemotherapy").includes("neoadjuvant"));
  assert.ok(m("Anti-PD-1 therapy").includes("immunotherapy"));
  const site = aggregateSites(
    [
      fromCtgov(study("NCT1", { locations: [de("Example Klinik")], start: "2024-01" })),
      fromCtgov(study("NCT2", { locations: [de("Example Klinik")], start: "2024-02" })),
    ].map((s, i) => ({ ...s, title: i === 0 ? "EGFR registry study" : "EGFR and immunotherapy" })),
    ["Germany"],
    2021,
  ).sites[0];
  assert.deepEqual(siteTopics(site, m).slice(0, 2), [
    { id: "egfr", n: 2 },
    { id: "immunotherapy", n: 1 },
  ]);
});

test("study rows keep studies with a site in the chosen countries; sponsor spellings merge", () => {
  const rows = studyRows(studies, ["Germany"]);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].key, "NCT00000003"); // latest start first
  assert.equal(studyRows(studies, ["Spain"]).length, 0);
  assert.equal(sponsorKey("F. Hoffmann-La Roche AG"), sponsorKey("Hoffmann-La Roche"));
  assert.equal(sponsorKey("Novartis Pharmaceuticals"), sponsorKey("Novartis"));
  assert.notEqual(sponsorKey("Example Pharma"), sponsorKey("Other Example Pharma"));
  const sp = sponsorRows(rows, aggregateSites(studies, ["Germany"], 2021).sites);
  assert.deepEqual(sp.map((r) => [r.name, r.studies]), [
    ["Example Pharma", 1],
    ["Example University", 1],
    ["Other Pharma", 1],
  ]);
  assert.deepEqual(sp[0].topSites.map((x) => x.city).sort(), ["Beispielburg", "Musterstadt"]);
  const csv = viewCsv("sponsors", sp, { query: "x", sources: ["S"], retrieved: "2026" });
  assert.match(csv.split("\n")[3], /^Sponsor,Other spellings,Industry,Studies/);
});

import { siteTopicsByGroup } from "../src/lib/site-intel-model";
test("siteTopicsByGroup keeps a frequent group from crowding out the others", () => {
  const groups = [{ topics: [{ id: "egfr" }] }, { topics: [{ id: "advanced" }, { id: "first-line" }, { id: "early" }] }];
  const m = (t: string) => (t.includes("EGFR") ? ["egfr", "advanced"] : ["advanced", "first-line", "early"]);
  const site = { studies: ["EGFR a", "b", "c", "d"].map((title, i) => ({ key: `S${i}`, title })) } as unknown as Parameters<typeof siteTopicsByGroup>[0];
  assert.deepEqual(siteTopicsByGroup(site, groups, m), [
    { id: "egfr", n: 1 },
    { id: "advanced", n: 4 },
    { id: "early", n: 3 },
  ]);
});

import { ALL_COUNTRIES, aliasIndex, rorOrganisation, withoutCityPrefix, type SiteAliasDef } from "../src/lib/site-intel-model";
import { loadSiteAliases } from "@demo-hub/content";

// Fictional institutions: the alias list's rules, not its content.
const aliasDefs: SiteAliasDef[] = [
  {
    name: "Beispiel-Universitätsklinikum",
    country: "Germany",
    city: "Musterstadt",
    city_spellings: ["Musterstadt-Süd"],
    ror: "0abcdef12",
    spellings: ["Uniklinik Musterstadt*", "Beispiel University Hospital", "Universitaetsklinikum Musterstadt Campus*"],
  },
  { name: "Thoraxzentrum Musterstadt", country: "Germany", city: "Musterstadt", spellings: ["Uniklinik Musterstadt Thoraxzentrum*"] },
];

test("aliasIndex matches spellings in the same city and country; the longest spelling wins", () => {
  const find = aliasIndex(aliasDefs);
  assert.equal(find("Beispiel University Hospital", "Musterstadt", "Germany")?.name, "Beispiel-Universitätsklinikum");
  // Case, accents, punctuation, legal suffixes, ae/ä and a trailing department.
  assert.equal(find("UNIKLINIK MUSTERSTADT gGmbH; Klinik für Onkologie", "Musterstadt", "Germany")?.ror, "0abcdef12");
  assert.equal(find("Universitätsklinikum Musterstadt - Campus Nord", "Musterstadt-Süd", "Germany")?.name, "Beispiel-Universitätsklinikum");
  // A more specific spelling in another entry wins over the shorter prefix.
  assert.equal(find("Uniklinik Musterstadt Thoraxzentrum, Studienzentrale", "Musterstadt", "Germany")?.name, "Thoraxzentrum Musterstadt");
  // The entry's own name counts; a prefix needs a whole word after it.
  assert.equal(find("Beispiel Universitaetsklinikum", "Musterstadt", "Germany")?.id, "beispiel-universitaetsklinikum");
  assert.equal(find("Uniklinik Musterstadtfeld", "Musterstadt", "Germany"), undefined);
  // Another city or country never matches; an exact spelling without * takes no departments.
  assert.equal(find("Beispiel University Hospital", "Anderstadt", "Germany"), undefined);
  assert.equal(find("Beispiel University Hospital", "Musterstadt", "Austria"), undefined);
  assert.equal(find("Beispiel University Hospital, Oncology", "Musterstadt", "Germany"), undefined);
});

test("aliasIndex refuses a spelling claimed twice in one city and a ROR id given twice", () => {
  assert.throws(() => aliasIndex([...aliasDefs, { name: "Other", country: "Germany", city: "Musterstadt", spellings: ["Beispiel University Hospital"] }]), /both claim/);
  assert.doesNotThrow(() => aliasIndex([...aliasDefs, { name: "Other", country: "Germany", city: "Anderstadt", spellings: ["Beispiel University Hospital"] }]));
  assert.throws(() => aliasIndex([...aliasDefs, { name: "Other", country: "Germany", city: "Anderstadt", ror: "0abcdef12", spellings: ["X Klinik"] }]), /ROR id/);
});

test("the alias list in content/sites/aliases.yaml loads without conflicts and uses known countries", () => {
  const f = loadSiteAliases();
  assert.ok(f.institutions.length > 50);
  assert.doesNotThrow(() => aliasIndex(f.institutions));
  for (const a of f.institutions) assert.ok(ALL_COUNTRIES.includes(a.country), a.country);
});

test("withoutCityPrefix drops a leading city only", () => {
  assert.equal(withoutCityPrefix("Musterstadt - Centre Exemple", "Musterstadt"), "Centre Exemple");
  assert.equal(withoutCityPrefix("Rome - Ospedale Esempio", "Roma"), "Ospedale Esempio");
  assert.equal(withoutCityPrefix("Klinik Beispiel - Onkologie", "Musterstadt"), "Klinik Beispiel - Onkologie");
  // "Musterstadt Clinic - The Cancer Center" is not "The Cancer Center": the part before the dash must be the city.
  assert.equal(withoutCityPrefix("Musterstadt Clinic - The Cancer Center", "Musterstadt"), "Musterstadt Clinic - The Cancer Center");
});

test("aggregateSites combines alias spellings into one row named by the list; city spellings and city prefixes group too", () => {
  const studies = [
    fromCtgov(study("NCT00000101", { locations: [de("Uniklinik Musterstadt, Klinik für Onkologie"), de("Klinik Beispiel", "Munich")] })),
    fromCtgov(study("NCT00000102", { locations: [de("Beispiel University Hospital"), de("Klinik Beispiel", "München")] })),
    fromCtgov(study("NCT00000103", { locations: [de("Musterstadt - Uniklinik Musterstadt"), de("Musterstadt - Klinik Zwei"), de("Klinik Zwei")] })),
  ];
  const r = aggregateSites(studies, ["Germany"], 2022, aliasIndex(aliasDefs));
  const uni = r.sites.find((s) => s.alias)!;
  assert.equal(uni.name, "Beispiel-Universitätsklinikum");
  assert.equal(uni.key, "alias:beispiel-universitaetsklinikum");
  assert.equal(uni.studies.length, 3);
  assert.ok(uni.variants.includes("Beispiel University Hospital"));
  assert.deepEqual(r.aliased, { rows: 1, spellings: 3 });
  // "Munich" and "München" are one place; "Musterstadt - Klinik Zwei" is "Klinik Zwei" in Musterstadt.
  assert.equal(r.sites.filter((s) => s.name === "Klinik Beispiel").length, 1);
  assert.equal(r.sites.find((s) => s.name === "Klinik Beispiel")!.studies.length, 2);
  assert.equal(r.sites.filter((s) => /Klinik Zwei/.test(s.name)).length, 1);
  // Without the list nothing is combined by alias.
  assert.equal(aggregateSites(studies, ["Germany"], 2022).aliased, undefined);
});

test("mergeByRor keeps the alias name when a ROR-matched row joins an alias row", () => {
  const studies = [
    fromCtgov(study("NCT00000201", { locations: [de("Beispiel University Hospital")] })),
    fromCtgov(study("NCT00000202", { locations: [de("Musterstadt Medical Centre"), de("Musterstadt Medical Centre")] })),
    fromCtgov(study("NCT00000203", { locations: [de("Musterstadt Medical Centre")] })),
  ];
  const r = aggregateSites(studies, ["Germany"], 2022, aliasIndex(aliasDefs));
  const org = rorOrganisation({ id: "https://ror.org/0abcdef12", names: [{ value: "Beispiel Universitätsklinikum", types: ["ror_display"] }], locations: [{ geonames_details: { name: "Musterstadt", country_name: "Germany" } }] });
  const matches = new Map(r.sites.map((s) => [s.key, org]));
  const merged = mergeByRor(r, matches, 2022);
  assert.equal(merged.sites.length, 1);
  assert.equal(merged.sites[0].name, "Beispiel-Universitätsklinikum");
  assert.equal(merged.sites[0].studies.length, 3);
  assert.equal(merged.sites[0].ror?.score, 1);
});

import { allWordsIn, conditionIcd } from "../src/lib/disease-names";
import { compactDrks, drksMatches, fromDrks, JsonArraySplitter, placeDrksSites, secondaryRegistryIds, shownTitle, studyRows, type DrksRaw } from "../src/lib/site-intel-model";

// A fictional DRKS export record (raw shape), with contact people that must never be read.
const drksRaw = (o: Partial<{ id: string; title: string; reg: string; upd: string; type: string; status: string; start: string; countries: string[]; institutes: { name: string; city: string }[]; nct: string; icd: string }> = {}): DrksRaw => ({
  drksId: o.id ?? "DRKS00090001",
  registrationDrks: o.reg ?? "2025-03-01",
  lastUpdate: o.upd ?? "2025-03-01",
  trialDescriptions: [
    { idLocale: { locale: "de" }, title: "Fiktive Studie" },
    { idLocale: { locale: "en" }, title: o.title ?? "Fictional real-world study in lung cancer" },
  ],
  studyCharacteristic: { type: o.type ?? "NON_INTERVENTIONAL", phase: null },
  studiedHealthConditions: [{ code: o.icd ?? "C34.9", studiedHealthConditionDescriptions: [{ idLocale: { locale: "en" }, comment: null }] }],
  recruitment: {
    institutes: o.institutes ?? [{ name: "Klinik Beispiel", city: "Musterstadt" }],
    countries: (o.countries ?? ["DE"]).map((code) => ({ idCountry: { code } })),
    status: o.status ?? "RECRUITING",
    actualStartDate: o.start ?? "2025-04-01",
    scheduledStartDate: null,
  },
  secondaryIds: { otherPrimaryRegisterId: o.nct ?? null },
  otherSecondaryIds: [],
  trialContacts: [
    { idContactIdType: { type: "PRIMARY_SPONSOR" }, contact: { affiliation: "Beispiel University", firstName: "Erika", lastName: "Musterfrau", email: "erika@example.org" } as never },
    { idContactIdType: { type: "SCIENTIFIC_QUERIES" }, contact: { affiliation: "Other Org", firstName: "Max", email: "max@example.org" } as never },
  ],
});

test("compactDrks keeps ids, title, design, status, sponsor organisation and institutes; never contact people", () => {
  const r = compactDrks(drksRaw({ nct: "nct90000009" }))!;
  assert.equal(r.id, "DRKS00090001");
  assert.equal(r.nct, "NCT90000009");
  assert.equal(r.title, "Fictional real-world study in lung cancer");
  assert.equal(r.type, "OBSERVATIONAL");
  assert.equal(r.sponsor, "Beispiel University");
  assert.deepEqual(r.icd, ["C34.9"]);
  assert.deepEqual(r.countries, ["DE"]);
  assert.equal(r.open, true);
  const text = JSON.stringify(r);
  for (const leaked of ["Musterfrau", "Erika", "example.org", "Other Org", "Max"]) assert.ok(!text.includes(leaked), leaked);
  // CC BY from 2025: an old entry updated in 2025 is open; one registered and last updated before 2025 is not.
  assert.equal(compactDrks(drksRaw({ reg: "2019-01-01", upd: "2025-01-02" }))!.open, true);
  assert.equal(compactDrks(drksRaw({ reg: "2019-01-01", upd: "2024-12-31" }))!.open, false);
  assert.equal(compactDrks({ drksId: "not-an-id" }), null);
});

test("drksMatches reads the condition from the English title or the ICD-10 category, and the other choices", () => {
  const q = (extra: Record<string, string> = {}) => parseSiteQuery({ condition: "lung cancer", countries: "Germany", ...extra })!;
  const base = compactDrks(drksRaw())!;
  assert.ok(drksMatches(base, q()));
  // "cancer" also as carcinoma; acronyms spelled out; or only the ICD-10 code.
  assert.ok(drksMatches(compactDrks(drksRaw({ title: "Outcomes in bronchial carcinoma of the lung", icd: "Z00" }))!, q()));
  assert.ok(drksMatches(compactDrks(drksRaw({ title: "Registry of NSCLC patients", icd: "Z00" }))!, q({ condition: "non-small cell lung cancer" })));
  assert.ok(drksMatches(compactDrks(drksRaw({ title: "A study of patients", icd: "C34.1" }))!, q()));
  // A subtype is not inferred from the category; another condition does not match.
  assert.equal(drksMatches(compactDrks(drksRaw({ title: "A study of patients", icd: "C34.1" }))!, q({ condition: "small cell lung cancer" })), false);
  assert.equal(drksMatches(compactDrks(drksRaw({ title: "Asthma registry", icd: "J45" }))!, q()), false);
  assert.deepEqual(conditionIcd("Rheumatoid arthritis"), ["M05", "M06"]);
  // Countries, type, status and start year.
  assert.equal(drksMatches(base, q({ countries: "France" })), false);
  assert.equal(drksMatches(base, q({ types: "INTERVENTIONAL" })), false);
  assert.equal(drksMatches(compactDrks(drksRaw({ status: "COMPLETE_FOLLOW_UP_COMPLETE" }))!, q({ status: "active" })), false);
  assert.ok(drksMatches(compactDrks(drksRaw({ status: "PENDING" }))!, q({ status: "recruiting" })));
  assert.equal(drksMatches(base, q({ since: "2026" })), false);
  assert.ok(allWordsIn("breast cancers", "Tumours of the breast"));
  assert.equal(allWordsIn("lung cancer", "Lungs of runners"), false);
});

test("fromDrks hides titles of entries before 2025 and places institutes of multi-country studies by city", () => {
  const old = fromDrks(compactDrks(drksRaw({ reg: "2019-01-01", upd: "2020-01-01" }))!);
  assert.equal(old.titleHidden, true);
  assert.match(shownTitle(old), /^Title not shown/);
  assert.equal(old.sites[0].country, "Germany");
  assert.equal(old.sites[0].status, "Recruiting ongoing");
  assert.equal(old.sites[0].scope, "study");
  assert.equal(fromDrks(compactDrks(drksRaw())!).titleHidden, undefined);
  const recs = placeDrksSites([
    compactDrks(drksRaw({ id: "DRKS00090010", institutes: [{ name: "A", city: "München" }] }))!,
    compactDrks(drksRaw({ id: "DRKS00090011", countries: ["AT"], institutes: [{ name: "B", city: "Wien" }] }))!,
    compactDrks(drksRaw({ id: "DRKS00090012", countries: ["DE", "AT"], institutes: [{ name: "C", city: "Munich" }, { name: "D", city: "Wien" }, { name: "E", city: "Nowhere" }] }))!,
  ]);
  const multi = fromDrks(recs[2]);
  assert.deepEqual(multi.sites.map((s) => [s.name, s.country]), [["C", "Germany"], ["D", "Austria"]]);
});

test("JsonArraySplitter returns each object of a streamed array, whatever the chunk boundaries", () => {
  const items = [{ a: 1, s: 'brace } and [bracket] and "quote"' }, { b: [1, { c: "\\\\" }] }, { d: "ünïcödé" }];
  const text = JSON.stringify(items);
  for (const size of [1, 3, 7, 64]) {
    const sp = new JsonArraySplitter();
    const out: unknown[] = [];
    for (let i = 0; i < text.length; i += size) for (const o of sp.push(text.slice(i, i + size))) out.push(JSON.parse(o));
    assert.deepEqual(out, items, `chunk size ${size}`);
  }
});

test("registry numbers in ClinicalTrials.gov's secondary ids merge studies across all four registries", () => {
  assert.deepEqual(secondaryRegistryIds(["DRKS-ID: DRKS00006283", "EU-CT No: 2022-501058-12-00"]), { drks: "DRKS00006283", euCt: "2022-501058-12-00" });
  assert.deepEqual(secondaryRegistryIds(["DRKS ID 00003498", "ISRCTN 12345678"]), { drks: "DRKS00003498", isrctn: "ISRCTN12345678" });
  const ct = fromCtgov({
    protocolSection: { identificationModule: { nctId: "NCT00000301", briefTitle: "Visible title", secondaryIdInfos: [{ id: "DRKS-ID: DRKS00090001" }] }, contactsLocationsModule: { locations: [de("Klinik Beispiel")] } },
  });
  const dr = fromDrks(compactDrks(drksRaw({ reg: "2019-01-01", upd: "2020-01-01" }))!);
  // Either order: one study, the visible title, both registries, sites from both.
  for (const merged of [mergeStudies([ct], [dr]), mergeStudies([dr], [ct])]) {
    assert.equal(merged.length, 1);
    assert.equal(merged[0].title, "Visible title");
    assert.equal(merged[0].titleHidden, undefined);
    assert.equal(merged[0].sites.length, 2);
  }
  assert.match(studyRows([dr], ["Germany"])[0].title, /^Title not shown/);
  // A study whose record names no institution is counted by the search, so it is in the list too, under no hospital.
  const bare = { ...dr, sites: [] };
  assert.deepEqual(studyRows([bare], ["Germany"]).map((r) => [r.sites, r.countries]), [[0, ["Germany"]]]);
  assert.equal(studyRows([bare], ["Spain"]).length, 0);
});

import { filterSites, pageOf, parseSiteTableFilter, tableFilterActive, type Site } from "../src/lib/site-intel-model";

test("the institutions table filters by words, country, recruiting and study design, and pages", () => {
  const base = { variants: [], registries: [], geo: null, studies: [], interventional: 0, recentStarts: 0, latestStart: "", sponsors: [], industry: 0 } as const;
  const sites: Site[] = [
    { ...base, key: "a", name: "Universitätsklinikum Beispielstadt", city: "Beispielstadt", country: "Germany", observational: 2, recruitingHere: 0, variants: ["Uniklinik Beispielstadt"] },
    { ...base, key: "b", name: "Hôpital Exemple", city: "Lyon", country: "France", observational: 0, interventional: 2, recruitingHere: 3, ror: { id: "https://ror.org/0x", name: "Centre Hospitalier Exemple" } as Site["ror"] },
    { ...base, key: "c", name: "Klinik Muster", city: "Musterburg", country: "Germany", observational: 1, interventional: 1, recruitingHere: 1 },
    { ...base, key: "d", name: "Praxis Ohne Typ", city: "Musterburg", country: "Germany", observational: 0, recruitingHere: 0 },
  ];
  const f = parseSiteTableFilter({ find: "  universitatsklinikum  ", country: "", recruiting: "1" });
  assert.equal(f.find, "universitatsklinikum");
  assert.equal(f.recruiting, true);
  assert.equal(tableFilterActive(parseSiteTableFilter({})), false);
  const keys = (x: Partial<ReturnType<typeof parseSiteTableFilter>>) => filterSites(sites, { find: "", country: "", recruiting: false, design: "", ...x }).map((s) => s.key);
  assert.deepEqual(keys({}), ["a", "b", "c", "d"]);
  // Accents and case folded; every word must start a word somewhere (name, other spellings, ROR name, city).
  assert.deepEqual(keys({ find: "universitatsklinikum" }), ["a"]);
  assert.deepEqual(keys({ find: "uniklinik beisp" }), ["a"]);
  assert.deepEqual(keys({ find: "centre hospitalier" }), ["b"]);
  assert.deepEqual(keys({ find: "lyon" }), ["b"]);
  assert.deepEqual(keys({ find: "spital" }), []);
  assert.deepEqual(keys({ country: "Germany" }), ["a", "c", "d"]);
  assert.deepEqual(keys({ recruiting: true }), ["b", "c"]);
  // Study design: observational only, interventional only, or both (studies without a type not counted).
  assert.deepEqual(keys({ design: "observational" }), ["a"]);
  assert.deepEqual(keys({ design: "interventional" }), ["b"]);
  assert.deepEqual(keys({ design: "both" }), ["c"]);
  assert.deepEqual(keys({ design: "both", recruiting: true }), ["c"]);
  assert.equal(parseSiteTableFilter({ design: "both" }).design, "both");
  assert.equal(parseSiteTableFilter({ design: "nonsense", observational: "1" }).design, "");
  assert.equal(tableFilterActive(parseSiteTableFilter({ design: "interventional" })), true);
  assert.deepEqual(pageOf(1263, 2, 150), { page: 2, pages: 9, from: 150, to: 300 });
  assert.deepEqual(pageOf(1263, 99, 150), { page: 9, pages: 9, from: 1200, to: 1263 });
  assert.deepEqual(pageOf(0, 1, 150), { page: 1, pages: 1, from: 0, to: 0 });
  assert.equal(pageOf(10, Number.NaN, 150).page, 1);
});

import { siteStudyList, sponsorRows, sponsorStudyList, studyLinks, studyRefLinks, studyRows } from "../src/lib/site-intel-model";

test("studyLinks links an EU CT number to CTIS only when the trial was read from CTIS", () => {
  const fromCtgov = studyLinks({ nctId: "NCT90000001", euCt: "2023-509999-19-00", registries: ["ctgov"] });
  assert.equal(fromCtgov[0].href, "https://clinicaltrials.gov/study/NCT90000001");
  assert.equal(fromCtgov[1].href, undefined);
  assert.match(fromCtgov[1].note!, /CTIS did not return this trial/);
  const fromCtis = studyLinks({ nctId: "NCT90000001", euCt: "2023-509999-19-00", registries: ["ctgov", "ctis"] });
  assert.equal(fromCtis[1].href, "https://euclinicaltrials.eu/ctis-public/view/2023-509999-19-00");
  assert.deepEqual(
    studyLinks({ isrctn: "ISRCTN90000001", drks: "DRKS00090001", registries: ["ctgov"] }).map((l) => l.href),
    ["https://www.isrctn.com/ISRCTN90000001", "https://drks.de/search/en/trial/DRKS00090001"],
  );
  // A study key that is an EU CT number belongs to a trial read from CTIS (others are keyed by NCT, ISRCTN or DRKS numbers).
  assert.equal(studyRefLinks("2024-500001-11-00")[0].href, "https://euclinicaltrials.eu/ctis-public/view/2024-500001-11-00");
  assert.equal(studyRefLinks("DRKS00090001")[0].href, "https://drks.de/search/en/trial/DRKS00090001");
});

test("the studies behind each count are exactly the studies it counts", () => {
  const r = aggregateSites(studies, ["Germany"], 2021);
  const uni = r.sites.find((s) => s.city === "Musterstadt")!;
  assert.equal(siteStudyList(uni, "all", 2021).length, uni.studies.length);
  assert.deepEqual(siteStudyList(uni, "observational", 2021).map((x) => x.key), ["NCT00000001"]);
  assert.equal(siteStudyList(uni, "interventional", 2021).length, uni.interventional);
  assert.ok(siteStudyList(uni, "interventional", 2021).every((x) => x.type.startsWith("interventional")));
  assert.equal(siteStudyList(uni, "recruiting", 2021).length, uni.recruitingHere);
  assert.equal(siteStudyList(uni, "recent", 2021).length, uni.recentStarts);
  const first = siteStudyList(uni, "all", 2021)[0];
  assert.equal(first.links[0].href, "https://clinicaltrials.gov/study/NCT00000001");
  assert.match(first.status, /^status at this site: /);
  const rows = studyRows(studies, ["Germany"]);
  for (const sp of sponsorRows(rows, r.sites)) {
    assert.equal(sponsorStudyList(rows, sp, "all").length, sp.studies);
    assert.equal(sponsorStudyList(rows, sp, "observational").length, sp.observational);
    assert.equal(sponsorStudyList(rows, sp, "recruiting").length, sp.recruiting);
  }
});

test("countries are compared by ISO code, whatever their spelling", async () => {
  const { sameCountry, countryCode } = await import("../src/lib/site-intel-model");
  // ROR writes the Netherlands as "The Netherlands" (GeoNames); the registries write "Netherlands".
  assert.ok(sameCountry("Netherlands", "The Netherlands"));
  assert.ok(sameCountry("Netherlands", "Netherlands (the)"));
  assert.ok(sameCountry("Netherlands", "Whatever ROR calls it", "NL"));
  assert.ok(sameCountry("Turkey (Türkiye)", "Türkiye"));
  assert.ok(sameCountry("South Korea", "Korea, Republic of"));
  assert.ok(sameCountry("Russia", "Russian Federation"));
  assert.ok(sameCountry("Czechia", "Czech Republic"));
  assert.ok(sameCountry("United States", "United States of America"));
  assert.ok(sameCountry("Vietnam", "Viet Nam"));
  assert.ok(sameCountry("Iran", "Iran, Islamic Republic of"));
  assert.ok(sameCountry("Côte d'Ivoire", "Ivory Coast"));
  assert.ok(sameCountry("United Kingdom", "England"));
  assert.ok(!sameCountry("Netherlands", "Belgium"));
  assert.ok(!sameCountry("Austria", "Australia"));
  assert.ok(!sameCountry("Congo", "Democratic Republic of the Congo"));
  assert.ok(!sameCountry("Netherlands", "", "BE"));
  assert.equal(countryCode("Atlantis"), "");
  // Unknown names still compare by spelling.
  assert.ok(sameCountry("Atlantis", "the Atlantis"));
});

test("acceptRorMatch takes a Dutch institution in either language (ROR says 'The Netherlands')", () => {
  const nl = (also: string[]) => {
    const c = cand("Voorbeeld University Medical Center", "Voorbeeld", "The Netherlands", { also });
    c.organization.locations![0].geonames_details!.country_code = "NL";
    return c;
  };
  const items = [nl(["VUMC-X", "Voorbeelds Universitair Medisch Centrum"])];
  const site = (name: string) => ({ name, city: "Voorbeeld", country: "Netherlands", geo: null });
  const en = acceptRorMatch(site("Voorbeeld University Medical Center"), items);
  const du = acceptRorMatch(site("Voorbeelds Universitair Medisch Centrum"), items);
  assert.ok(en && du);
  assert.equal(en.id, du.id);
  // A Belgian site is still not taken for a Dutch organisation.
  assert.equal(acceptRorMatch({ ...site("Voorbeeld University Medical Center"), country: "Belgium" }, items), null);
});

test("acceptRorMatch never takes a hospital for its university", () => {
  const items = [cand("Voorbeeld University", "Voorbeeld", "Netherlands", { score: 1, chosen: false, also: ["Universiteit Voorbeeld"] })];
  assert.equal(acceptRorMatch({ name: "Voorbeeld University Medical Center", city: "Voorbeeld", country: "Netherlands", geo: null }, items), null);
  assert.equal(acceptRorMatch({ name: "Voorbeelds universitair medisch centrum", city: "Voorbeeld", country: "Netherlands", geo: null }, items), null);
  assert.ok(acceptRorMatch({ name: "Universiteit Voorbeeld", city: "Voorbeeld", country: "Netherlands", geo: null }, items));
});

test("matchByRorNames joins other spellings to organisations matched in the same search, without requests", async () => {
  const { normaliseName } = await import("../src/lib/site-intel-model");
  const { matchByRorNames } = await import("../src/lib/hospital-match-model");
  const row = (name: string, city = "Voorbeeld", country = "Netherlands") => ({ key: name, name, city, country }) as unknown as Parameters<typeof matchByRorNames>[0][number];
  const org = (id: string, name: string, names: string[], city = "Voorbeeld") => ({ id, name, city, score: 1, names: [name, ...names] });
  const umc = org("umc", "Voorbeeld University Medical Center", ["VUMC-X", "Voorbeeldumc", "UMC St. Voorbeeld", "Academic Hospital Voorbeeld"]);
  const uni = org("uni", "Voorbeeld University", ["Universiteit Voorbeeld"]);
  const rows = [
    row("Voorbeeld University Medical Center"),
    row("Voorbeeld University"),
    row("Voorbeeld UMC"),
    row("Voorbeeldumc"),
    row("VUMC-X"),
    row("UMC Voorbeeld"),
    row("Stichting Voorbeeld universitair medisch centrum"),
    row("Voorbeeld Radiotherapy Clinic"),
    row("Voorbeeld UMC", "Elders"),
    row("Voorbeeld UMC", "Voorbeeld", "Belgium"),
  ];
  rows[8] = { ...rows[8], key: "elsewhere" };
  rows[9] = { ...rows[9], key: "belgium" };
  const out = matchByRorNames(rows, new Map([["Voorbeeld University Medical Center", umc], ["Voorbeeld University", uni]]));
  const to = (k: string) => out.get(k)?.id;
  assert.equal(to("Voorbeeld UMC"), "umc");
  assert.equal(to("Voorbeeldumc"), "umc");
  assert.equal(to("VUMC-X"), "umc");
  assert.equal(to("UMC Voorbeeld"), "umc");
  assert.equal(to("Stichting Voorbeeld universitair medisch centrum"), "umc");
  assert.equal(to("Voorbeeld Radiotherapy Clinic"), undefined);
  assert.equal(to("elsewhere"), undefined);
  assert.equal(to("belgium"), undefined);
  // "Stichting" (foundation) is a legal word, like gGmbH.
  assert.equal(normaliseName("Stichting Martini Ziekenhuis"), normaliseName("Martini Ziekenhuis"));
  // Two organisations that both fit leave the row apart.
  const twin = org("twin", "Voorbeeld Hospital", ["Ziekenhuis Voorbeeld"]);
  const amb = matchByRorNames([row("Voorbeeld University Hospital"), row("Ziekenhuis Voorbeeld"), row("General Hospital Voorbeeld")], new Map([["Voorbeeld University Hospital", umc], ["Ziekenhuis Voorbeeld", twin]]));
  assert.equal(amb.get("General Hospital Voorbeeld"), undefined);
});

test("cleanCity drops postcodes registries put in the city", async () => {
  const { cleanCity, aggregateSites } = await import("../src/lib/site-intel-model");
  assert.equal(cleanCity("GE Rotterdam", "Netherlands"), "Rotterdam");
  assert.equal(cleanCity("3015 GE Rotterdam", "Netherlands"), "Rotterdam");
  assert.equal(cleanCity("81675 München", "Germany"), "München");
  assert.equal(cleanCity("D-81675 München", "Germany"), "München");
  assert.equal(cleanCity("00-927 Warszawa", "Poland"), "Warszawa");
  assert.equal(cleanCity("Paris Cedex 13", "France"), "Paris");
  assert.equal(cleanCity("Lyon 69008", "France"), "Lyon");
  // Only Dutch cities lose two leading capitals; real names are kept.
  assert.equal(cleanCity("LA Jolla", "United States"), "LA Jolla");
  assert.equal(cleanCity("Den Haag", "Netherlands"), "Den Haag");
  assert.equal(cleanCity("Rotterdam", "Netherlands"), "Rotterdam");
  assert.equal(cleanCity("12345", "Germany"), "12345");
  // Records with and without the postcode letters become one institution.
  const study = (key: string, city: string) => ({ key, title: "t", registries: ["ctgov"], type: "INTERVENTIONAL", patientRegistry: false, phase: "", status: "Recruiting", start: "2024-01", sponsor: "Voorbeeld", sponsorClass: "OTHER", sites: [{ name: "Voorbeeld Medisch Centrum", city, country: "Netherlands", status: "Recruiting", recruiting: true, scope: "site", registry: "ctgov" }] }) as unknown as Parameters<typeof aggregateSites>[0][number];
  const r = aggregateSites([study("a", "Voorbeeldstad"), study("b", "GE Voorbeeldstad")], ["Netherlands"], 2020);
  assert.equal(r.sites.length, 1);
  assert.equal(r.sites[0].city, "Voorbeeldstad");
});

test("a word one letter off the city counts as the city", async () => {
  const { distinctiveTokens, oneEditApart } = await import("../src/lib/site-intel-model");
  const { matchByRorNames } = await import("../src/lib/hospital-match-model");
  assert.ok(oneEditApart("voorbeeldstad", "voorbeelsstad"));
  assert.ok(oneEditApart("groeningen", "groningen"));
  assert.ok(!oneEditApart("groningen", "groningen"));
  assert.ok(!oneEditApart("voorbeeld", "voorbeeldstad"));
  assert.deepEqual(distinctiveTokens("UMC Voorbeeldsstad", "Voorbeeldstad", "Netherlands"), []);
  assert.deepEqual(distinctiveTokens("Martini Ziekenhuis", "Voorbeeldstad", "Netherlands"), ["martini"]);
  const row = (name: string) => ({ key: name, name, city: "Voorbeeldstad", country: "Netherlands" }) as unknown as Parameters<typeof matchByRorNames>[0][number];
  const m = { id: "umc", name: "Voorbeeldstad University Hospital", city: "Voorbeeldstad", score: 1, names: ["Voorbeeldstad University Hospital", "UMC Voorbeeldstad"] };
  const out = matchByRorNames([row("Voorbeeldstad University Hospital"), row("UMC Voorbeeldsstad")], new Map([["Voorbeeldstad University Hospital", m]]));
  assert.equal(out.get("UMC Voorbeeldsstad")?.id, "umc");
});

test("compactCtis keeps what fromCtis reads and nothing about people", () => {
  const row = ctisRow("2024-500001-11-00", 4, ["Germany:4"]);
  const full = ctisTrial("2024-500001-11-00", "NCT00000002", [ctisSite("Klinikum Neu", "Neustadt", "Germany")], "2024-06-10");
  const small = compactCtis({ ...full, contacts: "Nina Neverwritten" } as typeof full);
  assert.deepEqual(fromCtis(row, small), fromCtis(row, full));
  assert.ok(!JSON.stringify(small).includes("Neverwritten"));
  assert.ok(JSON.stringify(full).includes("investigator@example.org"));
  assert.ok(!/person|email|phone|investigator/i.test(JSON.stringify(small)));
  assert.deepEqual(compactCtis(small), small);
});

import { peopleKind, peopleOf, studyPeople } from "../src/lib/site-intel-model";
test("participants: the registry's number with what it is; placeholders and empty targets are none", () => {
  assert.deepEqual(peopleOf("ctgov", 183, "actual"), [{ n: 183, as: "actual", registry: "ctgov" }]);
  assert.deepEqual(peopleOf("isrctn", "250", "planned"), [{ n: 250, as: "planned", registry: "isrctn" }]);
  for (const none of [undefined, null, "", "about 50", -9999, 9999, 99999999, 12.5]) assert.deepEqual(peopleOf("drks", none, "planned"), []);
  assert.deepEqual(peopleOf("ctgov", 0, "planned"), []);
  // A withdrawn trial: nobody took part.
  assert.equal(peopleOf("ctgov", 0, "actual")[0].n, 0);
});
test("participants per study: ClinicalTrials.gov's number first, a part of the study last, every registry's kept", () => {
  const eu = peopleOf("ctis", 43, "planned", true);
  assert.equal(peopleKind(eu[0]), "planned, EU and EEA only");
  assert.equal(studyPeople({ participants: [...eu, ...peopleOf("drks", 100, "planned")] })!.n, 100);
  assert.equal(studyPeople({ participants: [...peopleOf("drks", 90, "actual"), ...peopleOf("ctgov", 312, "planned")] })!.registry, "ctgov");
  assert.equal(studyPeople({}), undefined);
  const row = { ctNumber: "2025-500002-22-00", trialCountries: ["Germany:4"], totalNumberEnrolled: "43" };
  const trial = { ctNumber: "2025-500002-22-00", authorizedApplication: { authorizedPartI: { rowSubjectCount: 62 } } };
  assert.deepEqual(fromCtis(row, compactCtis(trial)).participants, [{ n: 105, as: "planned", registry: "ctis" }]);
  assert.equal(fromCtis(row, { ctNumber: row.ctNumber }).participants![0].euOnly, true);
  assert.deepEqual(fromDrks(compactDrks({ drksId: "DRKS00090050", recruitment: { plannedParticipants: 100, totalParticipants: 88 } })!).participants, [{ n: 88, as: "actual", registry: "drks" }]);
  const ct = { ...fromDrks(compactDrks({ drksId: "DRKS00090051", secondaryIds: { otherPrimaryRegisterId: "NCT90000051" }, recruitment: { plannedParticipants: 60 } })!) };
  const merged = mergeStudies([{ ...ct, drks: undefined, registries: ["ctgov"], participants: peopleOf("ctgov", 312, "actual") }], [ct]);
  assert.equal(merged.length, 1);
  assert.deepEqual(merged[0].participants!.map((p) => p.n), [312, 60]);
  assert.equal(studyPeople(merged[0])!.n, 312);
});

test("contact details in a registry's name field are cut off; a person or a pointer is no name (all fictional)", () => {
  for (const [raw, clean] of [
    ["Klinik Musterburg, Musterweg 2, 12345 Musterburg, Tel.: 0999/123 45 67, E-Mail: studie@example.org", "Klinik Musterburg, Musterweg 2, 12345 Musterburg"],
    ['Residenz "Am Park" Parkweg 1 Tel: +49 99 999 999-0 Fax:+49 99 999 999-1', 'Residenz "Am Park" Parkweg 1'],
    ["Example CRO GmbH; www.example.org", "Example CRO GmbH"],
    ["Ana MUSTER , Professor 09 99 99 99 99 Ext. +33 ana.muster@example.org", ""],
    ["Amuster@Example.Com", ""],
    ["please see https://example.org/sites/", ""],
    // Not contact details
    ["Tel Aviv Sourasky Medical Center", "Tel Aviv Sourasky Medical Center"],
    ["Example Cancer Center - 3 Mobile Circle", "Example Cancer Center - 3 Mobile Circle"],
    ["Example Cancer Center @ Example Medical Center", "Example Cancer Center @ Example Medical Center"],
    ["Rehaklinik Musterburg (seit 01.01.2019)", "Rehaklinik Musterburg (seit 01.01.2019)"],
  ]) assert.equal(withoutContacts(raw), clean);
  for (const code of ["Ps0009 205", "N01266 209", "USA04-0", "DE-05"]) assert.equal(isPlaceholder(code), true, code);
  for (const name of ["M2M Med. Sp. z o.o.", "CHU-Nord", "GP 24 Clinic"]) assert.equal(isPlaceholder(name), false, name);
});
