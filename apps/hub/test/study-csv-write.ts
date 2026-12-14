import { STUDY_COLUMNS } from "../src/lib/ema-studies-model";

/** A fictional export: every column the tool reads plus the contact columns it must never read. */
export function fictionalStudyCsv(rows: Partial<Record<string, string>>[]): string {
  const head = [...STUDY_COLUMNS.slice(0, 13), "Main contact: First name", "Main contact: Last name", ...STUDY_COLUMNS.slice(13)];
  const q = (v: string) => `"${v.replace(/"/g, '""')}"`;
  return [head.map(q).join(","), ...rows.map((r) => head.map((h) => q(h.startsWith("Main contact") ? (h.endsWith("First name") ? "Jane" : "Doe") : (r[h] ?? ""))).join(","))].join("\r\n") + "\r\n";
}
