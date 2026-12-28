import assert from "node:assert/strict";
import { test } from "node:test";
import { loadSiteClaims, SiteClaimsFileSchema } from "@demo-hub/content";
import { allClaimsRows, CLAIMS_TYPE, claimsCountries, claimsCsv, claimsRows, parseClaimsQuery, ClaimsQueryError, type CuratedClaims } from "../src/lib/claims-model";
import { parseRwdQuery, rwdRows, type EmaSource } from "../src/lib/rwd-model";
import { parseOverviewQuery, sourceCard, sourceDef, tabParams, overviewSummary } from "../src/lib/rwd-overview-model";

// Fictional records only.
const ema = (over: Partial<EmaSource>): EmaSource => ({
  id: "1",
  name: "Example claims database",
  acronym: "",
  holder: "Example Insurer (fictional)",
  holderId: "h:example-insurer",
  types: [CLAIMS_TYPE],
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
  cdm: "OMOP",
  cdmVersion: "5.4",
  cdmStatus: "Completed",
  linkage: null,
  refresh: "",
  population: 1000,
  activePopulation: null,
  populationIsMin: false,
  darwin: null,
  outdated: false,
  updated: "2026-01-01",
  ...over,
});
const SOURCES = [
  ema({ id: "1", name: "Example claims A", countries: ["Germany"], population: 5000 }),
  ema({ id: "2", name: "Example claims B", countries: ["France"], population: 9000 }),
  ema({ id: "3", name: "Example hospital records", types: ["Hospital inpatient records"], countries: ["Germany"] }),
  ema({ id: "4", name: "Example claims C", countries: ["Germany"], population: 100 }),
];
const curated = (over: Partial<CuratedClaims>): CuratedClaims => ({
  id: "x",
  name: "Example national claims (fictional)",
  countries: ["Germany"],
  holder: "Example Ministry (fictional)",
  kind: "national",
  website: "https://example.org/",
  retrieved: "2026-12-15",
  statements: [{ about: "access", lang: "en", text: "Researchers apply to the example ministry.", url: "https://example.org/access" }],
  ...over,
});
const CURATED = [curated({ id: "de-x" }), curated({ id: "fr-y", name: "Example French claims", countries: ["France"], ema_id: "2", kind: "insurers" })];
const emaClaims = () => rwdRows(SOURCES, {}, parseRwdQuery({ rtypes: [CLAIMS_TYPE] }));

test("the EMA tab's type filter keeps a type name with a comma in it whole", () => {
  assert.deepEqual(parseRwdQuery({ rtypes: CLAIMS_TYPE }).types, [CLAIMS_TYPE]);
  assert.deepEqual(parseRwdQuery({ rtypes: [CLAIMS_TYPE, "Biobank"] }).types, [CLAIMS_TYPE, "Biobank"]);
  assert.deepEqual(emaClaims().map((r) => r.id).sort(), ["1", "2", "4"]);
});

test("a curated entry naming its catalogue record is one row with both; other claims sources stay apart", () => {
  const all = allClaimsRows(CURATED, emaClaims());
  assert.deepEqual(all.map((r) => r.key).sort(), ["c:de-x", "c:fr-y", "e:1", "e:4"]);
  const fr = all.find((r) => r.key === "c:fr-y")!;
  assert.equal(fr.ema?.id, "2");
  assert.equal(fr.kind, "insurers");
  assert.equal(fr.url, "https://example.org/");
  assert.equal(all.find((r) => r.key === "e:1")!.kind, null);
  // A non-claims source is never listed, even if passed in.
  assert.ok(!allClaimsRows([], rwdRows(SOURCES, {}, parseRwdQuery({}))).some((r) => r.key === "e:3"));
});

test("rows follow the chosen countries' order, curated first, then declared population", () => {
  const all = allClaimsRows(CURATED, emaClaims());
  const q = parseClaimsQuery({ countries: ["France", "Germany"] });
  assert.deepEqual(claimsRows(all, q).map((r) => r.key), ["c:fr-y", "c:de-x", "e:1", "e:4"]);
  assert.deepEqual(claimsRows(all, parseClaimsQuery({ countries: "Germany", src: "ema" })).map((r) => r.key), ["e:1", "e:4"]);
  assert.deepEqual(claimsRows(all, parseClaimsQuery({ src: "curated" })).map((r) => r.key).sort(), ["c:de-x", "c:fr-y"]);
  assert.deepEqual(claimsCountries(all), [{ v: "France", n: 1 }, { v: "Germany", n: 3 }]);
  assert.throws(() => parseClaimsQuery({ countries: "Atlantis" }), ClaimsQueryError);
  assert.throws(() => parseClaimsQuery({ src: "other" }), ClaimsQueryError);
});

test("the CSV says where each row comes from and keeps quotes with their translation and page", () => {
  const de = curated({ id: "de-q", statements: [{ about: "access", lang: "de", text: "Forschende stellen einen Antrag.", en: "Researchers apply.", url: "https://example.org/de" }] });
  const csv = claimsCsv(claimsRows(allClaimsRows([de], emaClaims()), parseClaimsQuery({})), { query: "countries all", sourceLines: ["line"] });
  assert.match(csv, /not patient data and not the BC Platforms partner network/);
  assert.match(csv, /Forschende stellen einen Antrag\. \[our translation: Researchers apply\.\] \(https:\/\/example\.org\/de\)/);
  assert.match(csv, /Example claims A,,Germany,Example Insurer \(fictional\),,,,1,/);
});

test("the overview's claims card is a reference list: its own tab link, never evidence, its own summary line", () => {
  const q = parseOverviewQuery({ condition: "lung cancer", countries: ["Germany", "France"] });
  const p = new URLSearchParams(tabParams("claims", q));
  assert.equal(p.get("cat"), "claims");
  assert.equal(p.get("go"), "1", "the search goes along, back to the other tabs");
  assert.equal(p.get("condition"), "lung cancer");
  assert.deepEqual(p.getAll("countries"), ["Germany", "France"]);
  const card = sourceCard(sourceDef("claims"), q, { status: "ok", total: 4, refs: [{ key: "c:x", title: "X", url: "https://example.org", holder: "", note: "" }] });
  assert.equal(card.total, 4);
  assert.equal(card.refs.length, 1);
  const s = overviewSummary(q, [card], []);
  assert.ok(s.points.some((x) => x === "4 claims or administrative databases cover Germany and France (the EMA catalogue's claims-type sources and the team's curated list): not described by condition, so not checked for lung cancer."));
  assert.ok(!s.points.some((x) => /badges/.test(x)));
});

test("the curated list in the repo parses, cites a page for every statement and translates every non-English one", () => {
  const f = loadSiteClaims();
  assert.ok(f.databases.length >= 5);
  for (const d of f.databases) {
    assert.ok(d.statements.some((s) => s.about === "access"), d.id);
    for (const s of d.statements) {
      assert.match(s.url, /^https:\/\//);
      if (s.lang !== "en") assert.ok(s.en, `${d.id}: ${s.text.slice(0, 30)}`);
      assert.doesNotMatch(s.text, /@|email protected/);
    }
  }
  // The schema refuses a statement in another language without a translation, and a database without an access statement.
  const bad = { databases: [{ ...curated({}), statements: [{ about: "access", lang: "de", text: "Forschende stellen einen Antrag.", url: "https://example.org" }] }] };
  assert.equal(SiteClaimsFileSchema.safeParse(bad).success, false);
  const noAccess = { databases: [{ ...curated({}), statements: [{ about: "data", lang: "en", text: "Claims of everyone insured.", url: "https://example.org" }] }] };
  assert.equal(SiteClaimsFileSchema.safeParse(noAccess).success, false);
});
