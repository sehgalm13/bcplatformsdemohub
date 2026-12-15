import assert from "node:assert/strict";
import { test } from "node:test";
import {
  acceptRorForErdri,
  BROAD_DISEASES,
  compactErdri,
  erdriByRor,
  erdriChoices,
  erdriCsv,
  erdriHolderKey,
  erdriHolders,
  erdriMatch,
  erdriMatchLabel,
  erdriRows,
  ErdriQueryError,
  ernCode,
  orgField,
  parseErdriQuery,
  type ErdriRegistry,
} from "../src/lib/erdri-model";
import type { RorCandidate } from "../src/lib/site-intel-model";

/** Fictional records in the shape of ERDRI's search rows and detail records. */
const SEARCH = [
  {
    oid: 101,
    name: "Example Cystic Fibrosis Registry (fictional)",
    acronym: "ECFR",
    medicalArea: "Pulmonology",
    registryTypes: ["Clinical", "Epidemiology"],
    description: "Registry of people with cystic fibrosis. Contact jane.doe@example.org or www.example.org/cf",
    homepage: "www.ecfr.example",
    country: { name: "Czech Republic" },
    rareDisease: { orphaCodes: [{ code: "586", name: "Cystic fibrosis" }, { code: "586", name: "Cystic fibrosis" }] },
    enabled: true,
  },
  {
    oid: 102,
    name: "National Rare Disease Registry (fictional)",
    acronym: "NRDR",
    medicalArea: "Rare diseases",
    registryTypes: ["Epidemiology"],
    description: "All rare diseases in the country.",
    country: { name: "Spain" },
    rareDisease: { orphaCodes: Array.from({ length: BROAD_DISEASES + 1 }, (_, i) => ({ code: String(1000 + i), name: i === 0 ? "Cystic fibrosis" : `Rare disease ${i}` })) },
    enabled: true,
  },
  { oid: 103, name: "Muscle Registry (fictional)", acronym: "", medicalArea: "Neurology", registryTypes: ["Clinical"], description: "Also follows patients with cystic fibrosis related myopathy.", country: { name: "Germany" }, rareDisease: { orphaCodes: [{ code: "262", name: "Duchenne muscular dystrophy" }] }, enabled: true },
  { oid: 104, name: "Withdrawn registry", enabled: false, country: { name: "Italy" } },
];
const DETAILS: Record<string, Record<string, unknown>> = {
  "101": {
    oid: 101,
    institution: "Example University Hospital (fictional)",
    facility: "Prof. Fictional Person's clinic",
    department: "Department of Pulmonology",
    city: "Exampleton",
    streetNr: "Example street 1",
    postcode: "12345",
    sponsors: "Example Foundation (fictional); Dr. Fictional Person",
    respTitle: "Ms",
    respFirstName: "Fictional",
    respLastName: "Person",
    respEmail: "fictional.person@example.org",
    respPhone: "+420 123 456 789",
    owner: "fperson",
    ownerFullName: "PERSON, fictional",
    ownerEmail: "owner@example.org",
    numberOfCases: 1200,
    numberOfCasesAt: "2025-06-30T00:00:00Z",
    recruitmentStart: "2010-01-01T00:00:00Z",
    recruitmentEnd: null,
    recruitmentArea: "national",
    dataSources: ["University hospital"],
    erns: [{ id: 1, code: "ERN LUNG", description: "European Reference Network on respiratory diseases" }],
    bioBanks: [{ id: 9, name: "Example biobank" }],
    dealsWithCancers: false,
    numberOfDataElements: 80,
    created: "2023-09-29T15:34:10.293Z",
  },
  "102": { oid: 102, institution: "Fictional Person", facility: "Example Ministry of Health (fictional)", city: "Madrid", respFirstName: "Fictional", respLastName: "Person", numberOfCases: 60000, erns: [] },
};
const CODES = ["ERN-LUNG", "RITA", "EURACAN"];
const regs = () => SEARCH.map((s) => compactErdri(s, DETAILS[String(s.oid)], CODES)).filter((r): r is ErdriRegistry => !!r);

test("compaction: allowlisted fields; the responsible person, owner, phone, emails and street never kept", () => {
  const r = regs();
  assert.deepEqual(r.map((x) => x.id), ["101", "102", "103"]);
  const a = r[0];
  assert.equal(a.country, "Czechia");
  assert.equal(a.institution, "Example University Hospital (fictional)");
  assert.equal(a.facility, "", "a facility named after a person with a title is dropped");
  assert.equal(a.department, "Department of Pulmonology");
  assert.deepEqual(a.sponsors, ["Example Foundation (fictional)"]);
  assert.deepEqual(a.orpha, [{ code: "586", name: "Cystic fibrosis" }]);
  assert.deepEqual(a.ern, ["ERN-LUNG"]);
  assert.deepEqual([a.cases, a.casesAt, a.recruitStart, a.recruitEnd, a.scope, a.biobanks], [1200, "2025-06-30", "2010-01-01", "", "national", 1]);
  assert.equal(a.homepage, "https://www.ecfr.example/");
  assert.equal(a.holderId, erdriHolderKey("Example University Hospital (fictional)", "Czechia"));
  // The second record names a person as its institution: the facility becomes the holder.
  assert.equal(r[1].institution, "");
  assert.equal(r[1].facility, "Example Ministry of Health (fictional)");
  const json = JSON.stringify(r);
  assert.doesNotMatch(json, /@|Fictional Person|PERSON|fperson|\+420|Example street|12345/);
  // Descriptions are kept as words only, without emails or web addresses.
  assert.doesNotMatch(a.descWords, /jane|doe|example\.org/);
  assert.match(a.descWords, /cystic/);
});

test("organisation fields: titles, emails, phones and the record's people are dropped", () => {
  assert.equal(orgField("Example Hospital", []), "Example Hospital");
  assert.equal(orgField("Dr. Example", []), "");
  assert.equal(orgField("someone@example.org", []), "");
  assert.equal(orgField("+49 30 1234 5678", []), "");
  assert.equal(orgField("Anna Example", ["Anna Example"]), "");
  assert.equal(orgField("n/a", []), "");
  assert.equal(ernCode("ERN LUNG", CODES), "ERN-LUNG");
  assert.equal(ernCode("ERN RITA", CODES), "RITA");
  assert.equal(ernCode("ERN NEW", CODES), "NEW");
});

test("matching: Orphanet names or code first, then name or area, broad registries, then description", () => {
  const [a, b, c] = regs();
  assert.equal(erdriMatch(a, "cystic fibrosis"), "orpha");
  assert.equal(erdriMatch(a, "ORPHA:586"), "orpha");
  assert.equal(erdriMatch(a, "586"), "orpha");
  assert.equal(erdriMatch(b, "cystic fibrosis"), "broad");
  assert.equal(erdriMatch(c, "cystic fibrosis"), "description");
  assert.equal(erdriMatch(c, "neurology"), "named");
  assert.equal(erdriMatch(c, "sarcoma"), null);
  assert.equal(erdriMatch(c, ""), "any");
  const rows = erdriRows(regs(), {}, parseErdriQuery({ condition: "cystic fibrosis" }));
  assert.deepEqual(rows.map((r) => [r.id, r.match]), [["101", "orpha"], ["102", "broad"], ["103", "description"]]);
  assert.equal(erdriMatchLabel(rows[0]), "Rare disease listed (1 of 1 Orphanet disease)");
  assert.equal(erdriMatchLabel(rows[1]), `Broad registry: lists it (1 of ${BROAD_DISEASES + 1} Orphanet diseases)`);
  assert.deepEqual(erdriRows(regs(), {}, parseErdriQuery({ condition: "cystic fibrosis", broad: "0", desc: "0" })).map((r) => r.id), ["101"]);
});

test("filters: countries, types, ERN, biobank, cases, holder; bad input refused", () => {
  const q = (o: Record<string, string>) => erdriRows(regs(), {}, parseErdriQuery(o)).map((r) => r.id);
  assert.deepEqual(q({ countries: "Germany" }), ["103"]);
  assert.deepEqual(q({ types: "Clinical" }).sort(), ["101", "103"]);
  assert.deepEqual(q({ ern: "1" }), ["101"]);
  assert.deepEqual(q({ biobank: "1" }), ["101"]);
  assert.deepEqual(q({ mincases: "5000" }), ["102"]);
  assert.deepEqual(q({ holder: erdriHolderKey("Example University Hospital (fictional)", "Czechia") }), ["101"]);
  assert.throws(() => parseErdriQuery({ condition: "<b>" }), ErdriQueryError);
  assert.throws(() => parseErdriQuery({ mincases: "many" }), ErdriQueryError);
  assert.throws(() => parseErdriQuery({ holder: "x" }), ErdriQueryError);
  const ch = erdriChoices(regs());
  assert.deepEqual(ch.types[0], { v: "Clinical", n: 2 });
});

const org = (id: string, names: string[], city: string, country: string, score = 0.95): RorCandidate =>
  ({ score, chosen: true, organization: { id, names: names.map((value, i) => ({ value, types: i ? ["alias"] : ["ror_display"] })), locations: [{ geonames_details: { name: city, country_name: country } }] } }) as unknown as RorCandidate;

test("ROR: the holder's name in its city; holders, badges and the CSV", () => {
  const [a] = regs();
  assert.equal(acceptRorForErdri(a, [org("https://ror.org/01", ["Example University Hospital"], "Exampleton", "Czechia")])?.id, "https://ror.org/01");
  assert.equal(acceptRorForErdri(a, [org("https://ror.org/02", ["Example University Hospital"], "Elsewhere", "Czechia")]), null);
  assert.equal(acceptRorForErdri({ ...a, city: "" }, [org("https://ror.org/01", ["Example University Hospital"], "Exampleton", "Czechia")]), null);
  assert.equal(erdriHolders(regs()).length, 2);
  const ror = { [a.holderId]: { id: "https://ror.org/01", name: "Example UH", city: "Exampleton", score: 1 } };
  assert.deepEqual(erdriByRor(regs(), ror).get("https://ror.org/01"), { holderId: a.holderId, names: ["ECFR"] });
  const rows = erdriRows(regs(), ror, parseErdriQuery({ condition: "cystic fibrosis" }));
  const csv = erdriCsv(rows, { query: "condition: cystic fibrosis", source: "test" });
  assert.match(csv, /^Source: test\n/);
  assert.match(csv, /ORPHA:586 Cystic fibrosis/);
  assert.match(csv, /https:\/\/ror\.org\/01,Example UH/);
  assert.doesNotMatch(csv, /@|Fictional Person/);
});
