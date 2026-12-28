import assert from "node:assert/strict";
import { test } from "node:test";
import { BROAD_DIAGNOSES, cleanLegalEntity, webSite, bbmriByRor, bbmriCsv, bbmriMatchLabel, bbmriRows, BbmriQueryError, compactBbmri, icdRelation, parseBbmriQuery, type BbmriRaw } from "../src/lib/bbmri-model";

/** A fictional collection in the Directory's shape, with people that must never be kept. */
const raw = (over: Partial<BbmriRaw> = {}): BbmriRaw =>
  ({
    id: "bbmri-eric:ID:XX_EX:collection:1",
    name: "Example Thoracic Collection (fictional)",
    acronym: "ETC",
    description: "Samples from patients. Ask jane.doe@example.org.",
    withdrawn: false,
    parent_collection: null,
    country: { label: "Germany" },
    size: 1200,
    number_of_donors: 400,
    type: [{ label: "Disease specific" }],
    data_categories: [{ label: "Biological samples" }, { label: "Clinical dataset" }],
    materials: [{ label: "Tissue (frozen)" }, { label: "Other" }],
    diagnosis_available: [{ code: "C34.9", label: "Malignant neoplasm of bronchus or lung, unspecified" }],
    age_low: 18,
    age_high: null,
    age_unit: [{ label: "Years" }],
    collaboration_commercial: null,
    combined_quality: [{ label: "Accredited/Certified by accredited body" }],
    keywords: ["thoracic oncology"],
    timestamp: "2024-05-01T10:00:00",
    biobank: { id: "bbmri-eric:ID:XX_EX", name: "Example Biobank (fictional)", location: "Exampleton", url: "https://biobank.example", juridical_person: "Example University Hospital (fictional)", collaboration_commercial: true, withdrawn: false },
    head: { first_name: "Jane", last_name: "Doe", email: "jane.doe@example.org" },
    contact: { email: "jane.doe@example.org" },
    ...over,
  }) as BbmriRaw;

test("compactBbmri keeps the declared figures and never the people", () => {
  const c = compactBbmri(raw())!;
  assert.doesNotMatch(JSON.stringify(c), /jane|doe|example\.org/i);
  assert.equal(c.biobank, "Example Biobank (fictional)");
  assert.equal(c.juridical, "Example University Hospital (fictional)");
  assert.equal(c.city, "Exampleton");
  assert.equal(c.samples, 1200);
  assert.equal(c.donors, 400);
  assert.deepEqual(c.materials, ["Tissue (frozen)"]);
  assert.deepEqual(c.icd, ["C34.9"]);
  // The collection does not answer; its biobank does.
  assert.equal(c.commercial, true);
  assert.equal(compactBbmri(raw({ collaboration_commercial: false }))!.commercial, false);
  assert.equal(compactBbmri(raw({ withdrawn: true })), null);
  assert.equal(compactBbmri(raw({ biobank: { id: "x", name: "y", withdrawn: true } })), null);
  assert.equal(compactBbmri(raw({ country: { label: "Czech Republic" } }))!.country, "Czechia");
});

test("ICD-10: the category, a block that contains it, not chapters or wide ranges", () => {
  assert.equal(icdRelation(["C34.9"], ["C34"]), "category");
  assert.equal(icdRelation(["C30-C39"], ["C34"]), "block");
  assert.equal(icdRelation(["C00-C97"], ["C34"]), null);
  assert.equal(icdRelation(["II", "C18"], ["C34"]), null);
  assert.equal(icdRelation(["M05"], ["M05", "M06"]), "category");
});

test("matching: own name first, a listed diagnosis, blocks, broad collections and description", () => {
  const many = Array.from({ length: BROAD_DIAGNOSES + 5 }, (_, i) => ({ code: `C${String(i).padStart(2, "0")}`, label: "x" }));
  const cs = [
    compactBbmri(raw({ id: "a", name: "General oncology (fictional)", diagnosis_available: [{ code: "C18", label: "colon" }, { code: "C34", label: "lung" }], size: 9000 }))!,
    compactBbmri(raw({ id: "b", name: "Lung Cancer Cohort (fictional)", diagnosis_available: [], size: 300 }))!,
    compactBbmri(raw({ id: "c", name: "Respiratory tumours (fictional)", diagnosis_available: [{ code: "C30-C39", label: "respiratory" }], keywords: [], size: 50000 }))!,
    compactBbmri(raw({ id: "d", name: "Hospital biobank (fictional)", diagnosis_available: many, keywords: [], size: 99999 }))!,
    compactBbmri(raw({ id: "e", name: "Tissue bank (fictional)", diagnosis_available: [], keywords: [], description: "Includes lung cancer resections.", size: 10 }))!,
  ];
  const rows = bbmriRows(cs, {}, parseBbmriQuery({ condition: "lung cancer" }));
  assert.deepEqual(rows.map((r) => [r.id, r.match]), [["b", "named"], ["a", "named"], ["c", "block"], ["d", "broad"], ["e", "description"]]);
  assert.equal(bbmriMatchLabel(rows[0]), "Names it");
  const lung = compactBbmri(raw({ id: "p", name: "Pulmonary hypertension (fictional)", diagnosis_available: [], keywords: ["hypertension"] }))!;
  const high = compactBbmri(raw({ id: "h", name: "Blood pressure cohort (fictional)", diagnosis_available: [{ code: "I10", label: "x" }], keywords: [] }))!;
  const q = { ...parseBbmriQuery({ condition: "high blood pressure" }), names: ["hypertension", "high blood pressure"] };
  assert.deepEqual(bbmriRows([lung, high], {}, q).map((r) => r.id), ["h"]);
  assert.equal(bbmriMatchLabel(rows[1]), "Lists it (1 of 2 diagnoses)");
  assert.equal(bbmriMatchLabel(rows[3]), `Broad (${BROAD_DIAGNOSES + 5} diagnoses)`);
  assert.deepEqual(bbmriRows(cs, {}, parseBbmriQuery({ condition: "lung cancer", broad: "0" })).map((r) => r.id), ["b", "a", "c"]);
  assert.deepEqual(bbmriRows(cs, {}, parseBbmriQuery({ minsamples: "40000" })).map((r) => r.id).sort(), ["c", "d"]);
  const closed = compactBbmri(raw({ id: "f", collaboration_commercial: false }))!;
  assert.deepEqual(bbmriRows([cs[1], closed], {}, parseBbmriQuery({ commercial: "1" })).map((r) => r.id), ["b"]);
  assert.throws(() => parseBbmriQuery({ biobank: "x" }), BbmriQueryError);
});

test("ROR cross-reference and CSV without labels or people", () => {
  const c = compactBbmri(raw())!;
  const ror = { [c.biobankId]: { id: "https://ror.org/0bbex", name: "Example University Hospital", city: "Exampleton", score: 1 } };
  assert.deepEqual(bbmriByRor([c], ror).get("https://ror.org/0bbex")?.names, ["ETC"]);
  const csv = bbmriCsv(bbmriRows([c], ror, parseBbmriQuery({ condition: "lung cancer" })), { query: "q", source: "BBMRI-ERIC Directory" });
  assert.match(csv, /^Source: BBMRI-ERIC Directory/);
  assert.match(csv, /directory\.bbmri-eric\.eu\/ERIC\/directory\/#\/collection\/bbmri-eric%3AID%3AXX_EX%3Acollection%3A1/);
  assert.match(csv, /C34\.9/);
  assert.doesNotMatch(csv, /Malignant neoplasm|jane|example\.org/i);
});

test("the legal entity is an organisation, never a person", () => {
  assert.equal(cleanLegalEntity("Jane Example - Rector of University of Exampleton"), "University of Exampleton");
  assert.equal(cleanLegalEntity("General Director IRCCS Ospedale Esempio"), "IRCCS Ospedale Esempio");
  assert.equal(cleanLegalEntity("General Director - IRCCS Istituto Esempio"), "IRCCS Istituto Esempio");
  assert.equal(cleanLegalEntity("Dekan der Medizinischen Fakultät der Universität Beispiel"), "Medizinischen Fakultät der Universität Beispiel");
  assert.equal(cleanLegalEntity("Dr. Jane Example"), "");
  assert.equal(cleanLegalEntity("Prof. Dr. J.A. Example"), "");
  assert.equal(cleanLegalEntity("Jane Example"), "");
  assert.equal(cleanLegalEntity("servicedesk@biobank.example"), "");
  assert.equal(cleanLegalEntity("Medical University of Exampleton"), "Medical University of Exampleton");
  const c = compactBbmri(raw({ biobank: { id: "bbmri-eric:ID:XX_EX", name: "Example Biobank (fictional)", juridical_person: "Dr. Jane Doe" } }))!;
  assert.equal(c.juridical, "");
});

test("a biobank website is kept only when it is a web address", () => {
  assert.equal(webSite("www.biobanc@example.org"), "");
  assert.equal(webSite("www.biobank.example"), "https://www.biobank.example/");
  assert.equal(webSite("http://biobank.example/x"), "http://biobank.example/x");
  assert.equal(webSite("not a site"), "");
});
