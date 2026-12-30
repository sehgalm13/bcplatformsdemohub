/** A small invented export of detailed patients, as `export-patients.sql` writes it (names and codes are made up where a vocabulary would need a licence). */
const cell = (v: string | number) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
export type Line = [kind: string, patient: string | number, name: string, n: string | number, data: string];

const concept = (id: number, vocabulary: string, domain: string, code: string, name: string): Line => ["concept", "NULL", vocabulary, id, `${domain}|${code}|${name}`];
const records = (patient: number, name: string, list: string[]): Line => ["records", patient, name, list.length, list.join(";")];
const original = (patient: number, name: string, list: string[]): Line => ["original", patient, name, "NULL", list.join(";")];

export function exportLines(): Line[] {
  const months = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"));
  return [
    ["info", "NULL", "demo-hub-patients-2", 3, "vocabulary v5.0 TEST; exported 2026-12-30"],
    concept(8507, "Gender", "Gender", "M", "MALE"),
    concept(8532, "Gender", "Gender", "F", "FEMALE"),
    concept(201826, "SNOMED", "Condition", "EX-1", "Type 2 diabetes, example (disorder)"),
    concept(320128, "SNOMED", "Condition", "EX-2", "High blood pressure, example (disorder)"),
    concept(443614, "SNOMED", "Condition", "EX-3", "Example kidney disease stage 1 (disorder)"),
    concept(443601, "SNOMED", "Condition", "EX-4", "Example kidney disease stage 2 (disorder)"),
    concept(4112853, "SNOMED", "Condition", "EX-5", "Breast cancer, example (disorder)"),
    concept(260139, "SNOMED", "Condition", "EX-6", "Example cold (disorder)"),
    concept(900001, "SNOMED", "Condition", "EX-7", "Example disease nobody listed (disorder)"),
    concept(3004410, "LOINC", "Measurement", "4548-4", "Hemoglobin A1c/Hemoglobin.total in Blood"),
    concept(3004249, "LOINC", "Measurement", "8480-6", "Systolic blood pressure"),
    concept(43054909, "LOINC", "Observation", "72166-2", "Tobacco smoking status"),
    concept(900010, "SNOMED", "Observation", "EX-20", "Example nut (substance)"),
    concept(900020, "RxNorm", "Drug", "860975", "24 HR metformin hydrochloride 500 MG Extended Release Oral Tablet"),
    concept(900021, "RxNorm", "Drug", "314076", "lisinopril 10 MG Oral Tablet"),
    concept(900022, "RxNorm", "Drug", "999001", "examplum 5 MG Oral Tablet"),
    concept(900030, "SNOMED", "Procedure", "EX-30", "Example scan (procedure)"),
    concept(900040, "SNOMED", "Device", "EX-40", "Example meter (physical object)"),
    concept(8554, "UCUM", "Unit", "%", "percent"),
    concept(8876, "UCUM", "Unit", "mm[Hg]", "millimeter mercury column"),
    concept(9202, "Visit", "Visit", "OP", "Outpatient Visit"),
    ["icd10", "NULL", "ICD10CM", 900001, "I63.9|Example"],
    ["left out", "NULL", "observation", 4, "3|Employment status"],
    ["patient", 1, "person", "NULL", "8532|1960||19900110|20261201"],
    ["patient", 2, "person", "NULL", "8507|1940|20200301|19900101|20200301"],
    ["patient", 3, "person", "NULL", "8532|2010||20120101|20261001"],
    records(1, "condition", ["19950601,,320128", "20100301,,201826", "20120301,,443614", "20150301,,443601", "20250101,20250110,260139"]),
    records(1, "drug", [...months.slice(0, 11).map((m, i) => `2026${m}01,2026${months[i + 1]}01,900020`), "20261201,,900020", "20261201,,900021", "20050101,,900022"]),
    records(1, "measurement", [...months.map((m, i) => `2026${m}01,,3004410,,${(7.9 - i / 10).toFixed(1)},,8554`), "20261201,,3004249,,142,,8876"]),
    records(1, "observation", ["20261201,,43054909,,,,,Ex-smoker (finding)", "20000101,,900010"]),
    records(1, "procedure", ["20260301,,900030"]),
    records(1, "device", ["20110101,,900040"]),
    records(1, "visit", [...months.map((m) => `2026${m}01,,9202`)]),
    records(2, "condition", ["20000101,,201826", "20190101,,900001"]),
    records(2, "measurement", ["20190101,,3004410,,6.8,,8554"]),
    records(3, "condition", ["20170101,,4112853"]),
    original(1, "allergy", ["20000101||EX-20|Example nut (substance)|allergy|food|Rash (finding)|SEVERE||"]),
    original(1, "vaccination", ["20251001||140|Influenza  split virus  trivalent  PF", "20241001||140|Influenza  split virus  trivalent  PF"]),
    original(1, "medicine for", ["||860975|EX-1|Type 2 diabetes, example (disorder)", "||314076|EX-2|High blood pressure, example (disorder)"]),
    original(1, "stay", ["20260301|20260304|inpatient|Hospital admission (procedure)|Type 2 diabetes, example (disorder)"]),
    original(1, "imaging", ["20260301||CT|Computed Tomography|Thoracic structure (body structure)"]),
    original(1, "care plan", ["20100301||EX-50|Example diabetes plan (record artifact)|Type 2 diabetes, example (disorder)"]),
    original(1, "dropped condition", ["20050101||EX-60|History of example operation (situation)"]),
  ];
}
export const exportCsv = (lines: Line[] = exportLines()) => ["kind,patient,name,n,data", ...lines.map((l) => l.map(cell).join(","))].join("\n");
