import assert from "node:assert/strict";
import { test } from "node:test";
import {
  aggregateSites,
  cleanFacility,
  ctgovParams,
  ctisRowMatches,
  fromCtgov,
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
  assert.deepEqual(q.registries, ["ctgov", "ctis", "isrctn"]); // none chosen: all
  assert.deepEqual(parseSiteQuery({ condition: "lung cancer", registries: "ctis" })!.registries, ["ctis"]);
  assert.throws(() => parseSiteQuery({ condition: "lung cancer", registries: "who" }), SiteQueryError);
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
  assert.deepEqual(both.registries, ["ctgov", "ctis"]);
  assert.equal(both.euCt, "2024-500001-11-00");
  const r = aggregateSites(merged, ["Germany"], 2021);
  const uni = r.sites.find((s) => s.city === "Musterstadt")!;
  // NCT00000002 is listed by both registries at this hospital: still two studies, not three.
  assert.equal(uni.studies.length, 2);
  assert.deepEqual(uni.registries, ["ctgov", "ctis"]);
  // CTIS says the trial recruits in Germany; ClinicalTrials.gov says this site has completed: the site's own status wins.
  const st = uni.studies.find((x) => x.key === "NCT00000002")!;
  assert.equal(st.scope, "site");
  assert.equal(st.siteStatus, "Completed");
  const neu = r.sites.find((s) => s.city === "Neustadt")!;
  assert.equal(neu.studies.length, 2);
  assert.deepEqual(neu.registries, ["ctis"]);
  assert.equal(neu.recruitingHere, 2); // status in the country, as CTIS gives it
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
  assert.deepEqual(both.registries, ["ctgov", "isrctn"]);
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
import { findSite, shortlistChanges, shortlistCsv, shortlistKey, siteSnapshot } from "../src/lib/site-intel-model";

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
