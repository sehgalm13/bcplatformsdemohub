import type { Storyline } from "./schemas";

/**
 * A storyline's feasibility question in the simulator's URL form. Used by the hub's
 * storyline page and by assembled decks, so slides and simulator show the same cohort.
 */
export function storylineQuery(s: Storyline, countries: { code: string; name: string }[]): URLSearchParams {
  const q = new URLSearchParams();
  if (s.audience.indication) q.set("indication", s.audience.indication);
  const codes = countries.filter((c) => s.audience.countries.includes(c.name)).map((c) => c.code);
  if (codes.length) q.set("countries", codes.join(","));
  const p = s.simulator;
  if (p?.stages.length) q.set("stages", p.stages.join(","));
  if (p?.subtypes.length) q.set("subtypes", p.subtypes.join(","));
  if (p?.biomarkers.length) q.set("biomarkers", p.biomarkers.map((b) => `${b.id}:${b.status}`).join(","));
  if (p?.treatment) q.set("treatment", p.treatment);
  if (p?.data_types.length) q.set("data", p.data_types.join(","));
  if (p?.min_follow_up) q.set("followup", String(p.min_follow_up));
  if (p?.min_age !== undefined || p?.max_age !== undefined) q.set("age", `${p?.min_age ?? 18}-${p?.max_age ?? 120}`);
  return q;
}
