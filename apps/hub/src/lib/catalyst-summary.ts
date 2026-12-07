/**
 * A plain-language summary of a cohort, written from the numbers by a fixed template (no AI),
 * for presenters to copy into an email or a meeting note. Pure; unit-tested.
 */
import type { Count } from "./simulator-query";

export interface SummaryInput {
  indication: string;
  criteria: string[];
  total: Count;
  segments: { dimLabel: string; rows: { label: string; n: Count }[] };
  countries: { name: string; n: Count }[];
}

const LABEL = "Illustrative (synthetic data)";

export function cohortSummary(x: SummaryInput): string[] {
  const lines: string[] = [];
  const total = x.total.value;
  lines.push(
    total === null
      ? `Fewer than 10 synthetic patients match: ${x.criteria.join("; ")}.`
      : `${x.total.display} synthetic patients match: ${x.criteria.join("; ")}.`,
  );
  const known = x.countries.filter((c) => c.n.value !== null && c.n.value > 0).sort((a, b) => b.n.value! - a.n.value!);
  if (known.length > 1 && total) {
    const top = known[0];
    lines.push(`${top.name} holds the most (${top.n.display}, ${Math.round((top.n.value! / total) * 100)}%); ${known.length} countries have 10 or more.`);
  } else if (known.length === 1) lines.push(`All released counts come from ${known[0].name}.`);
  const small = x.countries.filter((c) => c.n.value === null).length;
  if (small) lines.push(`${small} countr${small === 1 ? "y reports" : "ies report"} fewer than 10, shown as <10.`);
  const seg = x.segments.rows.filter((r) => r.n.value !== null).sort((a, b) => b.n.value! - a.n.value!);
  if (seg.length > 1 && total) {
    lines.push(`By ${/^[A-Z][a-z]/.test(x.segments.dimLabel) ? x.segments.dimLabel.charAt(0).toLowerCase() + x.segments.dimLabel.slice(1) : x.segments.dimLabel}: ${seg.slice(0, 3).map((r) => `${r.label} ${Math.round((r.n.value! / total) * 100)}%`).join(", ")}.`);
  }
  lines.push(`${LABEL}. Not a real patient count.`);
  return lines;
}
