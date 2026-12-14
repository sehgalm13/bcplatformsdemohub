import assert from "node:assert/strict";
import { test } from "node:test";
import { acceptRorForCustodian, compactHdr, hdrByRor, hdrChoices, hdrCsv, hdrHolders, hdrMatch, hdrPlaces, hdrRows, HdrQueryError, parseHdrQuery, textWords, type HdrRaw } from "../src/lib/hdruk-model";
import type { RorCandidate } from "../src/lib/site-intel-model";

/** A fictional Gateway dataset in the API's shape, with contact fields that must never be kept. */
function raw(over: { id?: number; title?: string; publisher?: string; keywords?: string; abstract?: string; spatial?: string; pop?: number; conforms?: string; sub?: string; status?: string }): HdrRaw {
  return {
    id: over.id ?? 1,
    status: over.status ?? "ACTIVE",
    updated: "2026-11-02T10:00:00.000000Z",
    latest_metadata: {
      metadata: {
        metadata: {
          summary: {
            title: over.title ?? "Example Lung Cancer Registry (fictional)",
            publisher: { name: over.publisher ?? "Example NHS Trust (fictional)" },
            datasetType: "Health and disease;,;Registry",
            datasetSubType: over.sub ?? "Cancer",
            keywords: over.keywords ?? "Oncology;,;Registry",
            abstract: over.abstract ?? "Records of patients. Contact jane.doe@example.org or see https://example.org/x for access.",
            populationSize: over.pop ?? 12000,
            contactPoint: "jane.doe@example.org",
          },
          coverage: { spatial: over.spatial ?? "United Kingdom,England,West Midlands" },
          provenance: { temporal: { startDate: "2015-01-01T00:00:00Z", endDate: null, accrualPeriodicity: "Monthly" } },
          accessibility: {
            access: { accessServiceCategory: "TRE/SDE", accessRights: "Email jane.doe@example.org" },
            formatAndStandards: { conformsTo: over.conforms ?? "OMOP;,;LOCAL" },
            usage: { resourceCreator: { name: "Jane Doe, John Roe" } },
          },
        },
      },
    },
  } as unknown as HdrRaw;
}

test("places: UK nations count as the United Kingdom, regions are areas, nothing is guessed", () => {
  assert.deepEqual(hdrPlaces("United Kingdom,England,West Midlands;,;US"), { countries: ["United Kingdom", "United States"], areas: ["England", "West Midlands"] });
  assert.deepEqual(hdrPlaces("https://www.geonames.org/2634343/west-midlands.html"), { countries: [], areas: ["West Midlands"] });
  assert.deepEqual(hdrPlaces("https://www.geonames.org/6269131/england.html"), { countries: ["United Kingdom"], areas: ["England"] });
  assert.deepEqual(hdrPlaces("Scotland"), { countries: ["United Kingdom"], areas: ["Scotland"] });
  assert.deepEqual(hdrPlaces("India;,;Pakistan;,;Punjab (India)"), { countries: ["India", "Pakistan"], areas: ["Punjab"] });
  assert.deepEqual(hdrPlaces(null), { countries: [], areas: [] });
  assert.deepEqual(hdrPlaces("E08000035"), { countries: ["United Kingdom"], areas: [] });
});

test("compactHdr keeps no contact point, people, access text, emails or web addresses", () => {
  const d = compactHdr(raw({}))!;
  const json = JSON.stringify(d);
  assert.doesNotMatch(json, /jane|doe|roe|@|example\.org/i);
  assert.equal(d.title, "Example Lung Cancer Registry (fictional)");
  assert.equal(d.publisher, "Example NHS Trust (fictional)");
  assert.equal(d.holderId, "h:example-nhs-trust-fictional");
  assert.deepEqual(d.types, ["Health and disease", "Registry"]);
  assert.deepEqual(d.standards, ["OMOP", "LOCAL"]);
  assert.equal(d.population, 12000);
  assert.equal(d.access, "TRE/SDE");
  assert.equal(d.start, "2015-01-01");
  assert.equal(d.updated, "2026-11-02");
  assert.match(d.descWords, /Records/);
  assert.equal(compactHdr(raw({ status: "DRAFT" })), null);
});

test("population: -1 is not given; a declared count of persons is used when no size is given", () => {
  assert.equal(compactHdr(raw({ pop: -1 }))!.population, null);
  const r = raw({ pop: 0 });
  (r.latest_metadata!.metadata!.metadata as { observations?: unknown }).observations = [{ observedNode: "Persons", measuredProperty: "Count", measuredValue: 350 }];
  assert.equal(compactHdr(r)!.population, 350);
});

test("textWords drops markup, emails and addresses", () => {
  assert.equal(textWords("<p>Lung cancer</p> mail a.b@c.org see www.x.org/y and https://z.org now"), "Lung cancer mail see and now");
});

test("matching: named in title, keywords or sub-type before description; description can be left out", () => {
  const ds = [
    compactHdr(raw({ id: 1, title: "Thoracic registry", keywords: "Lung cancer", pop: 100 }))!,
    compactHdr(raw({ id: 2, title: "Hospital records", keywords: "EHR", sub: "None", abstract: "All admissions, including lung cancer.", pop: 900000 }))!,
    compactHdr(raw({ id: 3, title: "Diabetes audit", keywords: "Diabetes", sub: "Metabolic", abstract: "Diabetes care.", pop: 5000 }))!,
  ];
  const q = parseHdrQuery({ condition: "lung cancer" });
  assert.equal(hdrMatch(ds[0], q), "named");
  assert.equal(hdrMatch(ds[1], q), "description");
  assert.equal(hdrMatch(ds[2], q), null);
  assert.deepEqual(hdrRows(ds, {}, q).map((r) => r.id), ["1", "2"]);
  assert.deepEqual(hdrRows(ds, {}, parseHdrQuery({ condition: "lung cancer", desc: "0" })).map((r) => r.id), ["1"]);
  assert.deepEqual(hdrRows(ds, {}, parseHdrQuery({})).map((r) => r.id), ["2", "3", "1"]);
});

test("filters: OMOP, access, population, countries (region-only datasets kept), custodian", () => {
  const uk = compactHdr(raw({ id: 1, spatial: "United Kingdom", conforms: "LOCAL" }))!;
  const us = compactHdr(raw({ id: 2, spatial: "US" }))!;
  const region = compactHdr(raw({ id: 3, spatial: "Yorkshire and The Humber", publisher: "Example SDE (fictional)" }))!;
  const ids = (q: Record<string, string>) => hdrRows([uk, us, region], {}, parseHdrQuery(q)).map((r) => r.id).sort();
  assert.deepEqual(ids({ countries: "United Kingdom" }), ["1", "3"]);
  assert.deepEqual(ids({ std: "omop" }), ["2", "3"]);
  assert.deepEqual(ids({ minpop: "20000" }), []);
  assert.deepEqual(ids({ access: "Direct access" }), []);
  assert.deepEqual(ids({ holder: "h:example-sde-fictional" }), ["3"]);
  assert.throws(() => parseHdrQuery({ holder: "x" }), HdrQueryError);
  assert.throws(() => parseHdrQuery({ std: "fhir" }), HdrQueryError);
  assert.throws(() => parseHdrQuery({ condition: "<script>" }), HdrQueryError);
});

test("holders, choices, ROR cross-reference and CSV", () => {
  const ds = [compactHdr(raw({ id: 1 }))!, compactHdr(raw({ id: 2, title: "Second dataset (fictional)" }))!];
  const inst = hdrHolders(ds);
  assert.deepEqual(Object.keys(inst), ["h:example-nhs-trust-fictional"]);
  assert.deepEqual(inst["h:example-nhs-trust-fictional"].countries, ["United Kingdom"]);
  inst["h:example-nhs-trust-fictional"].ror = { id: "https://ror.org/000000000", name: "Example NHS Trust", city: "Exampleton", score: 1 };
  assert.equal(hdrByRor(ds, inst).get("https://ror.org/000000000")?.names.length, 2);
  assert.deepEqual(hdrChoices(ds).access, [{ v: "TRE/SDE", n: 2 }]);
  const csv = hdrCsv(hdrRows(ds, inst, parseHdrQuery({ condition: "lung cancer" })), { query: "q", source: "HDR UK Innovation Gateway" });
  assert.match(csv, /^Source: HDR UK Innovation Gateway/);
  assert.match(csv, /https:\/\/healthdatagateway\.org\/en\/dataset\/1/);
  assert.match(csv, /Names it/);
  assert.doesNotMatch(csv, /jane|@/i);
});

test("a publisher is matched to ROR only when every word of its name is among the organisation's names", () => {
  const org = (id: string, names: string[]): RorCandidate => ({
    score: 0.97,
    chosen: true,
    matching_type: "FUZZY",
    organization: { id, names: names.map((value, i) => ({ value, types: i ? ["alias"] : ["ror_display"] })), locations: [{ geonames_details: { name: "London", country_name: "United Kingdom", lat: 51.5, lng: -0.1 } }] },
  } as unknown as RorCandidate);
  const ucl = [org("https://ror.org/0ucl", ["University College London", "UCL"])];
  assert.equal(acceptRorForCustodian({ name: "University College London Hospital (UCLH)", countries: [] }, ucl), null);
  assert.equal(acceptRorForCustodian({ name: "University College London", countries: ["United Kingdom"] }, ucl)?.id, "https://ror.org/0ucl");
  const trust = [org("https://ror.org/0nuh", ["Nottingham University Hospitals NHS Trust"])];
  assert.equal(acceptRorForCustodian({ name: "Nottingham University Hospitals - NHS Trust", countries: ["United Kingdom"] }, trust)?.id, "https://ror.org/0nuh");
  assert.equal(acceptRorForCustodian({ name: "Nottingham University Hospitals - NHS Trust", countries: ["United States"] }, trust), null);
});
