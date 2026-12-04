import "server-only";
import { PERSONA_EYEBROW, type StorylineRequestInput } from "@demo-hub/content";
import { getContent } from "@/lib/content";

export interface FormOptions {
  indications: {
    id: string;
    name: string;
    minAge: number;
    stages: string[];
    subtypes: { name: string; values: string[] } | null;
    biomarkers: { id: string; name: string }[];
    treatments: { id: string; name: string }[];
    survival: boolean;
  }[];
  countries: { code: string; name: string }[];
  dataTypes: { id: string; name: string }[];
  personas: { id: string; title: string; label: string; side: "buying" | "partner"; proof: string }[];
}

/** Every choice on the form comes from the synthetic data and the persona files. */
export function formOptions(): FormOptions {
  const c = getContent();
  return {
    indications: c.synthetic.indications.map((i) => ({
      id: i.id,
      name: i.name,
      minAge: i.min_age,
      stages: i.stages ? Object.keys(i.stages) : [],
      subtypes: i.subtypes ? { name: i.subtypes.name, values: Object.keys(i.subtypes.values) } : null,
      biomarkers: i.biomarkers.map((b) => ({ id: b.id, name: b.name })),
      treatments: i.treatments.map((t) => ({ id: t.id, name: t.name })),
      survival: Boolean(i.survival),
    })),
    countries: c.synthetic.countries.map((x) => ({ code: x.code, name: x.name })),
    dataTypes: c.synthetic.data_types.filter((d) => d.id !== "diagnoses").map((d) => ({ id: d.id, name: d.name })),
    personas: c.personas
      .map((p) => ({
        id: p.id,
        title: p.title,
        label: PERSONA_EYEBROW[p.id].replace(/^For /, ""),
        side: (p.id.startsWith("partner-") ? "partner" : "buying") as "buying" | "partner",
        proof: p.proof_moment,
      }))
      .sort((a, b) => a.title.localeCompare(b.title)),
  };
}

export function emptyRequest(o: FormOptions): StorylineRequestInput {
  return {
    meeting: { title: "", prospect: "", fictional: false, kind: "offering", duration_minutes: 45, meeting_date: "" },
    situation: "",
    priorities: ["", "", ""],
    buying_group: [],
    decision_maker: "",
    question: {
      indication: o.indications[0]?.id ?? "",
      countries: [],
      min_age: 18,
      max_age: 120,
      stages: [],
      subtypes: [],
      biomarkers: [],
      treatment: undefined,
      data_types: [],
      min_follow_up: 0,
      survival_by: "treatment",
    },
    sensitivities: "",
    procurement_route: "",
    known_limits: [],
    next_step: { description: "", owners: [""], date: "" },
    claims_needed: [],
    open_questions: [""],
  };
}
