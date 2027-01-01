import { HOSPITAL_STATUS, reworded, YES_NO, type Answer, type AskedHospital, type HospitalQuestion, type QuestionSet } from "./hospital-questions-model";
import { csvCell } from "./site-intel-model";

/** The comparison as a file: a row per hospital, a column per question. Internal. */
export function hospitalsCsv(title: string, set: QuestionSet, rows: AskedHospital[], on: string): string {
  const q = (set.versions.at(-1) ?? set.draft).questions;
  const words = (x: HospitalQuestion, a: Answer | undefined) => (a ? [x.answer === "yesno" ? YES_NO[a.value] : a.value, a.text].filter(Boolean).join(". ") : "");
  const lines: (string | number)[][] = [
    [`# Internal: hospitals asked for "${title}", ${on}. Numbers of patients are the hospitals' own estimates.`],
    ["Rank", "Hospital", "City", "Country", "ROR ID", "Status", "Sent on", ...q.map((x) => x.text), "Notes (internal)"],
    ...rows.map((r) => [r.rank?.place ?? "", r.name, r.city, r.country, r.ror, HOSPITAL_STATUS[r.status], r.sentOn, ...q.map((x) => words(x, r.answers[x.id]) + (reworded(set, r, x) && r.answers[x.id] ? " [asked in other words]" : "")), r.notes]),
  ];
  return lines.map((l) => (l.length === 1 ? String(l[0]) : l.map(csvCell).join(","))).join("\n") + "\n";
}
