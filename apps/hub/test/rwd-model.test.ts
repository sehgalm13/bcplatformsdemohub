import assert from "node:assert/strict";
import { test } from "node:test";
import {
  acceptRorForInstitution,
  cdmLabel,
  emaCountry,
  parseCount,
  parseRwdQuery,
  rwdCsv,
  rwdMatch,
  rwdRows,
  RwdQueryError,
  sameSite,
  sourcesByRor,
  type EmaInstitution,
  type EmaSource,
} from "../src/lib/rwd-model";
import type { RorCandidate } from "../src/lib/site-intel-model";

test("counts and countries as the export spells them", () => {
  assert.equal(parseCount("1.142.728"), 1142728);
  assert.equal(parseCount("2500"), 2500);
  assert.equal(parseCount("1,00"), null);
  assert.equal(parseCount("about 10%"), null);
  assert.equal(emaCountry("United Kingdom (Northern Ireland)"), "United Kingdom");
  assert.equal(emaCountry("Korea, Republic of"), "South Korea");
  assert.equal(emaCountry("Türkiye"), "Turkey (Türkiye)");
});

test("a data holder matches ROR by country and website, or by a strong chosen match without a website", () => {
  const inst: EmaInstitution = { id: "3339001", name: "Beispielstadt University Hospital (fictional)", countries: ["Germany"], type: "Hospital", website: "https://www.uk-beispielstadt.example/" };
  const cand = (o: { name: string; country: string; site?: string; chosen?: boolean; score?: number }): RorCandidate => ({
    score: o.score ?? 0.8,
    chosen: !!o.chosen,
    organization: {
      id: "https://ror.org/0example01",
      names: [{ value: o.name, types: ["ror_display"] }],
      locations: [{ geonames_details: { name: "Beispielstadt", country_name: o.country } }],
      ...(o.site ? { links: [{ type: "website", value: o.site }] } : {}),
    },
  });
  assert.equal(acceptRorForInstitution(inst, [cand({ name: "Anything", country: "Germany", site: "https://uk-beispielstadt.example" })])?.id, "https://ror.org/0example01");
  assert.equal(acceptRorForInstitution(inst, [cand({ name: "Anything", country: "Austria", site: "https://uk-beispielstadt.example" })]), null);
  assert.equal(acceptRorForInstitution(inst, [cand({ name: "Beispielstadt University Hospital", country: "Germany", site: "https://other.example", chosen: true, score: 1 })]), null);
  const noSite = { ...inst, website: "" };
  assert.ok(acceptRorForInstitution(noSite, [cand({ name: "Beispielstadt University Hospital", country: "Germany", chosen: true, score: 1 })]));
  assert.equal(acceptRorForInstitution(noSite, [cand({ name: "Anderstadt Clinic", country: "Germany", chosen: true, score: 1 })]), null);
  assert.ok(sameSite("http://www.kcs.ac.rs/", "kcs.ac.rs"));
  assert.ok(!sameSite("https://example.org", "https://example.com"));
});

const src = (o: Partial<EmaSource>): EmaSource => ({
  id: "1",
  name: "Source",
  acronym: "",
  holder: "Holder",
  holderId: "h:holder",
  types: ["Hospital inpatient records"],
  settings: [],
  countries: ["Germany"],
  website: "",
  firstCollection: "",
  diseaseFocus: false,
  diseases: [],
  diseaseOther: "",
  rare: null,
  genetic: null,
  biomarker: null,
  cdm: null,
  cdmVersion: "",
  cdmStatus: "",
  linkage: null,
  refresh: "",
  population: null,
  activePopulation: null,
  populationIsMin: false,
  darwin: null,
  outdated: false,
  updated: "",
  ...o,
});

test("rwdMatch: a disease focus must name the condition; general sources are kept apart and can be left out", () => {
  const q = (o: Record<string, string> = {}) => parseRwdQuery({ condition: "lung cancer", ...o });
  const lung = src({ diseaseFocus: true, diseases: ["Non-small cell lung cancer"], countries: ["France"], cdm: "OMOP", genetic: true, population: 20000 });
  const diabetes = src({ diseaseFocus: true, diseases: ["Type 2 diabetes"] });
  const ehr = src({ diseaseFocus: false, population: 500000 });
  assert.equal(rwdMatch(lung, q()), "disease");
  assert.equal(rwdMatch(diabetes, q()), null);
  assert.equal(rwdMatch(ehr, q()), "general");
  assert.equal(rwdMatch(ehr, q({ general: "0" })), null);
  assert.equal(rwdMatch(lung, q({ countries: "Germany" })), null);
  assert.equal(rwdMatch(lung, q({ cdm: "omop", genetic: "1", minpop: "10000" })), "disease");
  assert.equal(rwdMatch(ehr, q({ cdm: "cdm" })), null);
  assert.equal(rwdMatch(src({ outdated: true }), q({ outdated: "0" })), null);
  assert.equal(rwdMatch(lung, q({ holder: "h:other" })), null);
  assert.throws(() => parseRwdQuery({ holder: "12345" }), RwdQueryError);
  // Rows: naming the condition first, then by population.
  const rows = rwdRows([ehr, lung], {}, q());
  assert.deepEqual(rows.map((r) => r.match), ["disease", "general"]);
  assert.throws(() => parseRwdQuery({ countries: "Atlantis" }), RwdQueryError);
  assert.throws(() => parseRwdQuery({ minpop: "-5" }), RwdQueryError);
});

test("sourcesByRor and the CSV", () => {
  const inst: Record<string, EmaInstitution> = { "h:holder": { id: "h:holder", name: "H", countries: ["Germany"], type: "Hospital", website: "", ror: { id: "https://ror.org/0example01", name: "H", city: "", score: 1 } } };
  const m = sourcesByRor([src({ acronym: "A" }), src({ id: "2", name: "B" })], inst);
  assert.deepEqual(m.get("https://ror.org/0example01"), { holderId: "h:holder", names: ["A", "B"] });
  const csv = rwdCsv(rwdRows([src({ name: "=cmd()", diseaseFocus: true, diseases: ["Lung cancer"] })], inst, parseRwdQuery({ condition: "lung cancer" })), { query: "q", source: "EMA" });
  assert.match(csv, /^Source: EMA/);
  assert.match(csv, /'=cmd\(\)/);
  assert.match(csv, /https:\/\/catalogues\.ema\.europa\.eu\/data-source\/1/);
});

import { fromEmaExport, holdersFromSources } from "../src/lib/rwd-model";
import { readXlsx } from "../src/lib/xlsx-lite";
import { fictionalEmaExport, makeXlsx } from "./xlsx-write";

test("readXlsx reads every sheet as rows of text", () => {
  const wb = readXlsx(makeXlsx({ One: [["a", "b & c"], ["", "ü"]], Two: [["x"]] }));
  assert.deepEqual(wb.get("One"), [["a", "b & c"], ["", "ü"]]);
  assert.deepEqual(wb.get("Two"), [["x"]]);
  assert.throws(() => readXlsx(Buffer.from("not a zip")), /xlsx/i);
});

test("fromEmaExport maps the catalogue's export: human rows, data model, linkage, population; never contacts", () => {
  const { sources, problems } = fromEmaExport(readXlsx(fictionalEmaExport()));
  assert.deepEqual(problems, []);
  assert.deepEqual(sources.map((s) => s.id), ["1000009101", "1000009102"]);
  const [lung, claims] = sources;
  assert.deepEqual(lung.types, ["Disease registry"]);
  assert.deepEqual(lung.countries, ["Germany", "Austria"]);
  assert.deepEqual(lung.diseases, ["Non-small cell lung cancer", "Small cell lung cancer"]);
  assert.equal(cdmLabel(lung), "OMOP 5.4 completed");
  assert.equal(lung.linkage, true);
  assert.equal(lung.darwin, true);
  // Sizes by age group only: the largest group, marked as a lower bound; a declared total is used as given.
  assert.equal(lung.population, 3400);
  assert.equal(lung.populationIsMin, true);
  assert.equal(claims.population, 5000000);
  assert.equal(claims.populationIsMin, false);
  assert.equal(claims.cdm, "");
  assert.equal(claims.outdated, true);
  assert.equal(lung.updated, "2026-11-10");
  assert.equal(lung.firstCollection, "2015-01-01");
  const text = JSON.stringify(sources);
  for (const leaked of ["Erika", "Musterfrau", "erika@"]) assert.ok(!text.includes(leaked), leaked);
  // Holders get a name key; the DARWIN EU filter.
  const holders = holdersFromSources(sources);
  assert.deepEqual(holders[lung.holderId].countries, ["Germany", "Austria"]);
  assert.equal(rwdRows(sources, holders, parseRwdQuery({ darwin: "1" })).length, 1);
  assert.deepEqual(parseRwdQuery({ holder: lung.holderId }).holder, lung.holderId);
  // A workbook that is not the export says so.
  assert.match(fromEmaExport(readXlsx(makeXlsx({ Other: [["x"]] }))).problems[0], /Data_sources/);
});

import { aliasRorForHolder } from "../src/lib/rwd-model";

test("a data holder is found in the alias list by its name or an exact spelling in the same country", () => {
  const defs = [
    { name: "Beispiel-Universitätsklinikum", country: "Germany", city: "Musterstadt", ror: "0abcdef12", spellings: ["Uniklinik Musterstadt*", "Beispiel University Hospital"] },
    { name: "Klinik ohne ROR", country: "Germany", city: "Musterstadt", spellings: ["Klinik X"] },
  ];
  assert.equal(aliasRorForHolder(defs, "Beispiel University Hospital", ["Germany"])?.id, "https://ror.org/0abcdef12");
  assert.equal(aliasRorForHolder(defs, "Beispiel-Universitaetsklinikum (BUK)", ["Germany", "Austria"])?.id, "https://ror.org/0abcdef12");
  // Prefix spellings need a city, which the catalogue does not give; other countries and entries without ROR do not count.
  assert.equal(aliasRorForHolder(defs, "Uniklinik Musterstadt", ["Germany"]), null);
  assert.equal(aliasRorForHolder(defs, "Beispiel University Hospital", ["France"]), null);
  assert.equal(aliasRorForHolder(defs, "Klinik X", ["Germany"]), null);
});

test("one data source by its catalogue ID, whatever the condition", () => {
  assert.throws(() => parseRwdQuery({ source: "abc" }), RwdQueryError);
  assert.equal(parseRwdQuery({ source: "1000009001" }).source, "1000009001");
});
