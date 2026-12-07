import "server-only";
import type { CatalystCapability } from "@demo-hub/content";
import { biomarkerView, compose, icd10View, promptVocabulary, type BiomarkerView, type Composition, type Icd10Row } from "./catalyst";
import { readPrompt, type PromptReading } from "./catalyst-prompt";
import { getContent } from "./content";
import { SimulatorError } from "./simulator";
import { fromSearchParams, type SimulatorRequestInput } from "./simulator-query";

export type CatalystToolView =
  | { tool: "catalyst-360"; prompt: string; reading: PromptReading; comp: Composition | null; input: SimulatorRequestInput | null }
  | { tool: "composer"; comp: Composition; input: SimulatorRequestInput }
  | { tool: "biomarker"; view: BiomarkerView; input: SimulatorRequestInput }
  | { tool: "icd10"; data: { countries: { code: string; name: string }[]; rows: Icd10Row[] }; input: SimulatorRequestInput }
  | { tool: "trials" };

const TOOLS: CatalystCapability[] = ["catalyst-360", "biomarker", "composer", "trials", "icd10"];

/** Data for one Catalyst tool, from URL parameters (shared by the page and the slide embeds). */
export async function catalystTool(q: URLSearchParams, defaultPrompt: string): Promise<CatalystToolView> {
  const c = getContent();
  const tool = (TOOLS.find((t) => t === q.get("tool")) ?? "catalyst-360") as CatalystCapability;
  const all = c.synthetic.countries.map((x) => x.code);
  const parsed = fromSearchParams(q);
  const input: SimulatorRequestInput = {
    ...parsed,
    indication: c.synthetic.indications.some((i) => i.id === parsed.indication) ? parsed.indication : c.synthetic.indications[0].id,
    countries: parsed.countries.length ? parsed.countries : all,
  };
  try {
    if (tool === "catalyst-360") {
      const prompt = q.get("prompt") || defaultPrompt;
      const reading = readPrompt(prompt, promptVocabulary());
      if (reading.problem) return { tool, prompt, reading, comp: null, input: null };
      const asked: SimulatorRequestInput = {
        indication: reading.indication!,
        countries: reading.countries.length ? reading.countries : all,
        stages: reading.stages,
        subtypes: reading.subtypes,
        biomarkers: reading.biomarkers,
        treatment: reading.treatment ?? undefined,
        ...(reading.minAge !== null ? { minAge: reading.minAge } : {}),
        ...(reading.maxAge !== null ? { maxAge: reading.maxAge } : {}),
      };
      const ind = c.synthetic.indications.find((i) => i.id === reading.indication)!;
      // Split the answer by what the question did not fix: country first, else stage, else sex.
      const dim = reading.countries.length !== 1 ? "country" : ind.stages && !reading.stages.length ? "stage" : "sex";
      return { tool, prompt, reading, comp: await compose(asked, dim), input: asked };
    }
    if (tool === "composer") return { tool, comp: await compose(input, q.get("segment")), input };
    if (tool === "biomarker") return { tool, view: await biomarkerView(input.indication, input.countries), input };
    if (tool === "icd10") return { tool, data: await icd10View(parsed.countries), input };
    return { tool: "trials" };
  } catch (e) {
    if (e instanceof SimulatorError && e.status === 400) {
      // An invalid criterion in the URL: fall back to the indication alone.
      return { tool: "composer", comp: await compose({ indication: input.indication, countries: all }, null), input: { indication: input.indication, countries: all } };
    }
    throw e;
  }
}
