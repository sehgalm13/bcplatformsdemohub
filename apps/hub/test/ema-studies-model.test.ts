import assert from "node:assert/strict";
import { test } from "node:test";
import { acceptRorForStudyInstitution, fromStudiesExport, nameKey, orgOnly, orgsInText, parseCsv, parseStudyQuery, STUDY_COLUMNS, studiesByDataSource, studiesByRor, studiesCsv, studyLeaders, studyMatch, studyRowsOf, StudyQueryError } from "../src/lib/ema-studies-model";
import type { RorCandidate } from "../src/lib/site-intel-model";
import { fictionalStudyCsv } from "./study-csv-write";

const base = {
  Title: "Treatment patterns in lung cancer (fictional)",
  "URL LINK": "https://catalogues.ema.europa.eu/study/900001",
  "EU PAS number": "EUPAS900001",
  "Study ID": "900001",
  "DARWIN EU® study": "No",
  "Study countries": "Germany; Korea, Republic of",
  "Study description": "Patients followed in routine care. Contact jane.doe@example.org.",
  "Study status": "Ongoing",
  "Institutions conducting the study": "Example Pharma (fictional); Example University Hospital (fictional)",
  "Institution conducting the study if not in the list": "Prof. Jane Doe",
  "Additional institutions": "Example CRO (fictional)",
  "Additional institutions if not in the list": "Multiple centres: 12 centres are involved in the study\nBeispielstadt Klinikum (fictional)\nDr. John Roe\nJane Doe",
  "Networks conducting the study": "Example Network (fictional)",
  "Study start date (Actual)": "01/03/2024",
  "Study start date (Planned)": "01/01/2024",
  "Date of final study report (Planned)": "31/12/2026",
  "Source of funding": "Pharmaceutical company and other private sector",
  "More details on source of funding": "Example Pharma",
  "Study type": "Non-interventional study",
  "Scope of the study": "Drug utilisation",
  "Non-interventional study design": "Cohort",
  "Medicinal condition to be studied": "Non-small cell lung cancer",
  "Estimated number of subjects": "1,500",
  "Data source(s)": "Example Registry (fictional); Example EHR Database (fictional)",
  "CDM mapping": "Yes",
  "CDM name": "OMOP",
  Updated: "02/04/2025 - 09:14",
};

test("CSV: quotes, doubled quotes, newlines in cells and a BOM", () => {
  assert.deepEqual(parseCsv('﻿a,"b ""x""","c\nd"\r\n1,2,3\n'), [["a", 'b "x"', "c\nd"], ["1", "2", "3"]]);
  // Empty cells, a trailing empty cell, no final newline, blank lines.
  assert.deepEqual(parseCsv('a,,c\n1,2,\n\n"x",""'), [["a", "", "c"], ["1", "2", ""], ["x", ""]]);
  assert.deepEqual(parseCsv('"q ""a"", b",z'), [['q "a", b', "z"]]);
});

test("organisations only: never a person or an email", () => {
  assert.equal(orgOnly("Prof. Jane Doe"), "");
  assert.equal(orgOnly("Dr David Example"), "");
  assert.equal(orgOnly("Jane Doe"), "");
  assert.equal(orgOnly("NA"), "");
  assert.equal(orgOnly("info@example.org"), "");
  assert.equal(orgOnly("Optum"), "Optum");
  assert.equal(orgOnly("Taiwan"), "");
  assert.equal(orgOnly("Multilple centres: 8 centres are involved in the study"), "");
  assert.equal(orgOnly("Example University Hospital"), "Example University Hospital");
  assert.deepEqual(orgsInText("- Example Hospital\n• Dr. John Roe\nExample Institute; Jane Doe"), ["Example Hospital", "Example Institute"]);
});

test("the export: the fields kept, no contacts, people or emails", () => {
  const { studies, problems } = fromStudiesExport(parseCsv(fictionalStudyCsv([base])));
  assert.deepEqual(problems, []);
  const s = studies[0];
  assert.doesNotMatch(JSON.stringify(s), /jane|doe|roe|example\.org/i);
  assert.deepEqual(s.institutions, ["Example Pharma (fictional)", "Example University Hospital (fictional)"]);
  assert.deepEqual(s.otherInstitutions, ["Example CRO (fictional)", "Beispielstadt Klinikum (fictional)"]);
  assert.equal(s.centres, 12);
  assert.deepEqual(s.countries, ["Germany", "South Korea"]);
  assert.equal(s.start, "2024-03-01");
  assert.equal(s.startPlanned, false);
  assert.equal(s.subjects, 1500);
  assert.equal(s.cdm, "OMOP");
  assert.equal(s.funder, "Example Pharma");
  assert.equal(s.updated, "2025-04-02");
  assert.match(fromStudiesExport(parseCsv("Title,Other\nx,y\n")).problems[0], /lacks these columns/);
});

test("search: condition, status, data model, start year, institution and data source", () => {
  const rows = parseCsv(
    fictionalStudyCsv([
      base,
      { ...base, Title: "Asthma in primary care (fictional)", "Study ID": "900002", "Medicinal condition to be studied": "Asthma", "Study status": "Finalised", "CDM mapping": "No", "Study start date (Actual)": "01/01/2015", "Data source(s)": "Example Registry (fictional)" },
      { ...base, Title: "Hospital outcomes (fictional)", "Study ID": "900003", "Medicinal condition to be studied": "Heart failure", "Study description": "Includes lung cancer patients.", "Study start date (Actual)": "01/01/2025" },
    ]),
  );
  const { studies } = fromStudiesExport(rows);
  const ids = (q: Record<string, string>) => studyRowsOf(studies, parseStudyQuery(q)).map((r) => r.id);
  assert.deepEqual(ids({ condition: "lung cancer" }), ["900001", "900003"]);
  assert.deepEqual(ids({ condition: "lung cancer", desc: "0" }), ["900001"]);
  // All names of the disease; the words of a name apart are a weak match; only the opposite is none.
  const [s1] = studies;
  const kind = (over: Partial<typeof s1>, ...names: string[]) => studyMatch({ ...s1, title: "Fictional study", conditions: [], matchWords: "", descWords: "", ...over }, { ...parseStudyQuery({ condition: names[0] }), names });
  assert.equal(kind({ conditions: ["Myocardial infarction"] }, "heart attack"), null);
  assert.equal(kind({ conditions: ["Myocardial infarction"] }, "heart attack", "myocardial infarction"), "named");
  assert.equal(kind({ conditions: ["Heart failure"], matchWords: "Heart failure renal disease without active cancer" }, "renal cancer"), "description");
  assert.equal(kind({ conditions: ["Non-small cell lung cancer"], matchWords: "Non small cell lung cancer" }, "small cell lung cancer"), null);
  assert.deepEqual(ids({ sstatus: "finalised" }), ["900002"]);
  assert.deepEqual(ids({ scdm: "omop" }).sort(), ["900001", "900003"]);
  assert.deepEqual(ids({ since: "2024" }).sort(), ["900001", "900003"]);
  assert.deepEqual(ids({ ds: nameKey("Example EHR Database (fictional)") }).sort(), ["900001", "900003"]);
  assert.equal(ids({ inst: nameKey("Example University Hospital (fictional)") }).length, 3);
  assert.equal(ids({ inst: nameKey("Example CRO (fictional)") }).length, 0, "named as an additional institution only: it conducted none");
  assert.throws(() => parseStudyQuery({ inst: "x" }), StudyQueryError);
  const lead = studyLeaders(studyRowsOf(studies, parseStudyQuery({})));
  assert.equal(lead.institutions[0].n, 3);
  assert.equal(studiesByDataSource(studies).get(nameKey("Example Registry (fictional)")), 3);
  const ror = { [nameKey("Example University Hospital (fictional)")]: { id: "https://ror.org/0ex", name: "Example University Hospital", city: "X", score: 1 } };
  assert.equal(studiesByRor(studies, ror).get("https://ror.org/0ex")?.n, 3);
  const csv = studiesCsv(studyRowsOf(studies, parseStudyQuery({ condition: "lung cancer" })), { query: "q", source: "HMA-EMA" });
  assert.match(csv, /EUPAS900001/);
  assert.doesNotMatch(csv, /jane|doe|example\.org/i);
});

test("ROR for a study institution: chosen, 0.95 or more, every word of the name", () => {
  const org = (names: string[], score: number, chosen = true) =>
    [{ score, chosen, matching_type: "FUZZY", organization: { id: "https://ror.org/0x", names: names.map((value, i) => ({ value, types: i ? ["alias"] : ["ror_display"] })), locations: [{ geonames_details: { name: "Exampleton", country_name: "Germany", lat: 0, lng: 0 } }] } }] as unknown as RorCandidate[];
  assert.equal(acceptRorForStudyInstitution("Example University Hospital", org(["Example University Hospital"], 0.97))?.id, "https://ror.org/0x");
  assert.equal(acceptRorForStudyInstitution("Example University Hospital Pharmacy", org(["Example University Hospital"], 0.97)), null);
  assert.equal(acceptRorForStudyInstitution("Example University Hospital", org(["Example University Hospital"], 0.9)), null);
  assert.equal(acceptRorForStudyInstitution("Example University Hospital", org(["Example University Hospital"], 0.99, false)), null);
});
