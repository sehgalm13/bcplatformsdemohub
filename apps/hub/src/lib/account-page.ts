import "server-only";
import { lintProspectText, type Issue } from "@demo-hub/content";
import { z } from "zod";
import { getContent } from "./content";

export const NextStepSchema = z.object({
  action: z.string().min(1),
  owner: z.string().min(1),
  date: z.string().min(1),
});
export type NextStep = z.infer<typeof NextStepSchema>;

/** "action | owner | date" per line. */
export function parseNextSteps(text: string): NextStep[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const [action = "", owner = "", date = ""] = line.split("|").map((p) => p.trim());
      return { action, owner, date };
    });
}

export function formatNextSteps(steps: NextStep[]): string {
  return steps.map((s) => `${s.action} | ${s.owner} | ${s.date}`).join("\n");
}

/** Account-page rules: no pricing, competitors or other prospects. */
export function lintAccountPage(
  fields: { headline: string; summary: string; nextSteps: NextStep[] },
  otherAccountNames: string[],
): Issue[] {
  const c = getContent();
  const opts = { banned: c.banned, otherAccountNames };
  const label = (field: string) => (i: Issue) => ({ ...i, message: `${field}: ${i.message}` });
  return [
    ...lintProspectText(fields.headline, opts).map(label("Headline")),
    ...lintProspectText(fields.summary, opts).map(label("Summary")),
    ...fields.nextSteps.flatMap((s, n) =>
      lintProspectText(s.action, opts).map(label(`Next step ${n + 1}`)),
    ),
  ];
}

/** Everything a prospect may see. Built from an explicit allowlist of fields. */
export interface PublicAccountPage {
  prospect: string;
  headline: string;
  summary: string;
  covered: string[];
  nextSteps: NextStep[];
}

export function toPublicAccountPage(input: {
  accountName: string;
  storylineId: string;
  headline: string;
  summary: string;
  nextSteps: unknown;
}): PublicAccountPage {
  const c = getContent();
  const storyline = c.storylines.find((s) => s.id === input.storylineId);
  const steps = z.array(NextStepSchema).safeParse(input.nextSteps);
  return {
    prospect: input.accountName,
    headline: input.headline,
    summary: input.summary,
    covered: (storyline?.agenda ?? [])
      .filter((i) => i.kind !== "appendix" && i.kind !== "recap")
      .map((i) => i.title),
    nextSteps: steps.success ? steps.data : [],
  };
}
