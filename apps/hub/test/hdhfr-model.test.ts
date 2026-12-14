import assert from "node:assert/strict";
import { test } from "node:test";
import { compactHdh, frenchTerms, hdhAges, hdhByRor, hdhCsv, hdhRows, HdhQueryError, holderOf, looksLikePerson, parseHdhQuery, type HdhRaw } from "../src/lib/hdhfr-model";

/** A fictional full record in the catalogue's shape, with contacts that must never be kept. */
const raw = (over: Partial<HdhRaw> = {}): HdhRaw => ({
  id: "0000-1",
  titles: [
    { content: "Example Lung Cohort (fictional)", language: "en" },
    { content: "Cohorte exemple du cancer du poumon (fictive)", language: "fr" },
  ],
  acronym: [{ content: "ELC", language: "fr" }],
  description: [{ content: "Patients suivis. Écrire à jean.exemple@example.org pour l'accès.", language: "fr" }],
  keywords: [{ content: "oncologie", language: "fr" }],
  population_coverage: "Adultes atteints d'un cancer (contact: jean.exemple@example.org)",
  geographic_coverage: ["http://data.europa.eu/nuts/code/FR"],
  temporal_coverage: { period_of_time_start_date: "2015-01-01", period_of_time_end_date: null },
  frequency_of_update: "http://publications.europa.eu/resource/authority/frequency/ANNUAL",
  number_of_records: 5000,
  effectif: 1200,
  minimum_age: 18,
  maximum_age: null,
  access_rights: "http://publications.europa.eu/resource/authority/access-right/SENSITIVE",
  primary_identifier: "https://catalogue-metadonnees.health-data-hub.fr/datasets/0000-1",
  creator: { name: "Example University Hospital (fictional)", website: "https://chu-exemple.example" },
  publisher: { name: "Health Data Hub", website: "https://health-data-hub.fr/" },
  samples: [{ tables: [{ columns: [1, 2, 3] }, { columns: [4] }] }],
  contacts: [{ contact_point_name: "Jean Exemple", contact_point_email: "jean.exemple@example.org" } as { contact_point_name: string }],
  ...over,
});

test("compactHdh keeps the declared figures and no contact, email or person", () => {
  const d = compactHdh(raw())!;
  assert.doesNotMatch(JSON.stringify(d), /jean|exemple@|example\.org/i);
  assert.equal(d.title, "Example Lung Cohort (fictional)");
  assert.equal(d.titleFr, "Cohorte exemple du cancer du poumon (fictive)");
  assert.equal(d.holder, "Example University Hospital (fictional)");
  assert.equal(d.viaPds, true);
  assert.equal(d.individuals, 1200);
  assert.equal(d.records, 5000);
  assert.equal(d.variables, 4);
  assert.equal(d.coverage, "national");
  assert.equal(d.frequency, "annual");
  assert.equal(d.access, "sensitive");
  assert.equal(hdhAges(d), "18+ years");
  assert.equal(compactHdh(raw({ geographic_coverage: ["http://data.europa.eu/nuts/code/FR522"] }))!.coverage, "FR522");
  assert.equal(compactHdh(raw({ effectif: -1 }))!.individuals, null);
});

test("the data holder is never a person", () => {
  assert.equal(looksLikePerson("Pr Timsit"), true);
  assert.equal(looksLikePerson("Jean Exemple", ["Jean Exemple"]), true);
  assert.equal(looksLikePerson("France PCI - Dr Jean EXEMPLE"), true);
  assert.equal(looksLikePerson("CHU Brest"), false);
  assert.equal(looksLikePerson("Santé publique France"), false);
  assert.equal(looksLikePerson("Example Insurer Group", ["Jean Exemple"]), false);
  // The publisher holds the data unless it is the Health Data Hub.
  assert.deepEqual(holderOf({ creator: { name: "Pr Exemple" }, publisher: { name: "CHU Exemple" } }), { name: "CHU Exemple", website: "", viaPds: false });
  // A person as creator of a dataset made available via the Health Data Hub: the website's address stands in.
  assert.equal(
    holderOf({ creator: { name: "Jean Exemple", website: "https://www.exemple-sante.example/x" }, publisher: { name: "Health Data Hub" }, contacts: [{ contact_point_name: "Jean Exemple" }] }).name,
    "exemple-sante.example",
  );
  // The full record: a creator who is the contact person is never kept.
  const d = compactHdh(raw({ creator: { name: "Jean Exemple", website: "https://chu-exemple.example" }, publisher: { name: "CHU Exemple" } }))!;
  assert.equal(d.holder, "CHU Exemple");
});

test("matching in English and with the French spellings, named before description", () => {
  assert.deepEqual(frenchTerms("lung cancer")[0], ["cancer", "poumon"]);
  assert.deepEqual(frenchTerms("melanoma"), [["melanome"]]);
  const frOnly = compactHdh(raw({ id: "2", titles: [{ content: "Registre des cancers du poumon", language: "fr" }] }))!;
  const inDesc = compactHdh(raw({ id: "3", titles: [{ content: "Entrepôt hospitalier", language: "fr" }], description: [{ content: "Tous les séjours, dont les cancers bronchiques.", language: "fr" }], effectif: 900000 }))!;
  const other = compactHdh(raw({ id: "4", titles: [{ content: "Registre AVC", language: "fr" }], description: [], population_coverage: "" }))!;
  const q = parseHdhQuery({ condition: "lung cancer" });
  assert.deepEqual(hdhRows([inDesc, other, frOnly], {}, q).map((r) => [r.id, r.match]), [["2", "named"], ["3", "description"]]);
  assert.deepEqual(hdhRows([inDesc, frOnly], {}, parseHdhQuery({ condition: "lung cancer", desc: "0" })).map((r) => r.id), ["2"]);
  assert.deepEqual(hdhRows([other], {}, parseHdhQuery({ condition: "stroke" })).map((r) => r.id), ["4"]);
  assert.deepEqual(hdhRows([inDesc, frOnly], {}, parseHdhQuery({ minpop: "100000" })).map((r) => r.id), ["3"]);
  assert.throws(() => parseHdhQuery({ holder: "x" }), HdhQueryError);
});

test("ROR cross-reference and CSV with the exact source", () => {
  const d = compactHdh(raw())!;
  const ror = { [d.holderId]: { id: "https://ror.org/0chuex", name: "CHU Exemple", city: "Exempleville", score: 1 } };
  assert.deepEqual(hdhByRor([d], ror).get("https://ror.org/0chuex")?.names, ["ELC"]);
  const csv = hdhCsv(hdhRows([d], ror, parseHdhQuery({ condition: "lung cancer" })), { query: "q", source: "Health Data Hub, Catalogue national de métadonnées" });
  assert.match(csv, /^Source: Health Data Hub, Catalogue national de métadonnées/);
  assert.match(csv, /https:\/\/catalogue-metadonnees\.health-data-hub\.fr\/datasets\/0000-1/);
  assert.doesNotMatch(csv, /jean|@/i);
});
