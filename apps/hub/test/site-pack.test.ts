import assert from "node:assert/strict";
import { test } from "node:test";
import { sitesTitle } from "../src/lib/page-titles";
import { aggregateSites, type RegStudy } from "../src/lib/site-intel-model";
import { packSites, unpackSites } from "../src/lib/site-pack";

// Every study and hospital here is fictional.
const site = (name: string, city: string, recruiting: boolean) => ({ registry: "ctgov" as const, name, city, country: "Germany", geo: { lat: 50, lon: 8 }, status: recruiting ? "RECRUITING" : "COMPLETED", scope: "site" as const, recruiting });
const study = (key: string, sites: ReturnType<typeof site>[], more: Partial<RegStudy> = {}): RegStudy => ({ key, nctId: key, registries: ["ctgov"], title: `Study ${key}`, type: "OBSERVATIONAL", patientRegistry: false, phase: "", status: "RECRUITING", start: "2025-01", sponsor: "Example Pharma", sponsorClass: "INDUSTRY", sites, papers: [{ pmid: "1", kind: "named" }], ...more }) as RegStudy;

test("a kept search comes back as it was, each study once", () => {
  const studies = [study("NCT1", [site("Klinikum Beispielstadt", "Beispielstadt", true), site("Klinik Musterburg", "Musterburg", false)]), study("NCT2", [site("Klinikum Beispielstadt", "Beispielstadt", false)], { titleHidden: true, type: "INTERVENTIONAL" })];
  const whole = { fetched: { studies, notes: [{ registry: "isrctn", kind: "error", message: "down" }] }, result: aggregateSites(studies, ["Germany"], 2023), ror: { rows: 2 }, at: 5 };
  const parts = JSON.parse(JSON.stringify([...packSites(whole)])) as object[];
  assert.equal(parts.length, 1 + 2 + 2);
  const back = unpackSites<typeof whole>(parts)!;
  assert.deepEqual(back, JSON.parse(JSON.stringify(whole)));
  // The hospital's own status stays its own.
  const uni = back.result.sites.find((s) => s.name === "Klinikum Beispielstadt")!;
  assert.deepEqual(uni.studies.map((s) => [s.key, s.recruitingHere]), whole.result.sites.find((s) => s.name === "Klinikum Beispielstadt")!.studies.map((s) => [s.key, s.recruitingHere]));
  assert.equal(unpackSites([]), null);
  assert.equal(unpackSites([{ study: studies[0] }]), null);
});

test("page titles name the disease and what is shown; nothing odd in an address breaks them", () => {
  assert.equal(sitesTitle({}), "New search · BC Platforms Demo Hub");
  assert.equal(sitesTitle({ condition: "lung cancer", countries: ["Germany"] }), "Lung cancer · Hospitals · BC Platforms Demo Hub");
  assert.equal(sitesTitle({ condition: "lung cancer", view: "experts" }), "Lung cancer · KOLs · BC Platforms Demo Hub");
  assert.equal(sitesTitle({ condition: "lung cancer", mode: "results" }), "Lung cancer · Results · BC Platforms Demo Hub");
  assert.equal(sitesTitle({ condition: "lung cancer", mode: "rwd", cat: "bbmri" }), "Lung cancer · BBMRI-ERIC Directory (biobanks) · BC Platforms Demo Hub");
  assert.equal(sitesTitle({ mode: "rwd", cat: "ema", view: "studies" }), "HMA-EMA catalogue: studies · BC Platforms Demo Hub");
  assert.equal(sitesTitle({ condition: "a\u0000b", mode: "rwd", cat: "constructor", view: "__proto__" }), "A b · Real-world data sources · BC Platforms Demo Hub");
});
