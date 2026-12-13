import assert from "node:assert/strict";
import { test } from "node:test";
import {
  aggregateSites,
  cleanFacility,
  ctgovParams,
  isPlaceholder,
  normaliseName,
  parseSiteQuery,
  SiteQueryError,
  sitesCsv,
  sortSites,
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

const studies = [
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
  const r = aggregateSites([study("NCT00000009", { locations: [de("=HYPERLINK(1)")] }), ...studies], ["Germany"], 2021);
  const csv = sitesCsv(sortSites(r.sites, "studies"), { query: "lung cancer", dataTimestamp: "2026-12-11T10:00:07", retrieved: "2026-12-13T09:00:00Z" });
  const lines = csv.trim().split("\n");
  assert.match(lines[0], /^# Source: ClinicalTrials\.gov/);
  assert.match(lines[1], /2026-12-11T10:00:07/);
  assert.match(lines[2], /Changes made/);
  assert.match(lines[3], /^Institution,/);
  assert.ok(csv.includes("'=HYPERLINK(1)"));
  assert.equal(lines.length, 4 + r.sites.length);
});
