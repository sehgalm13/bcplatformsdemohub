/** What is compared of a study registered on ClinicalTrials.gov (pure): its titles, conditions, treatments, outcomes and criteria. */
export const TEXT_FIELDS = ["NCTId", "BriefTitle", "Condition", "InterventionName", "PrimaryOutcomeMeasure", "SecondaryOutcomeMeasure", "EligibilityCriteria"] as const;

interface Described {
  protocolSection: {
    identificationModule: { nctId: string; briefTitle?: string };
    conditionsModule?: { conditions?: string[] };
    armsInterventionsModule?: { interventions?: { name?: string }[] };
    outcomesModule?: { primaryOutcomes?: { measure?: string }[]; secondaryOutcomes?: { measure?: string }[] };
    eligibilityModule?: { eligibilityCriteria?: string };
  };
}
export function ctgovText(s: unknown): string {
  const p = (s as Described).protocolSection;
  return [
    p.identificationModule.briefTitle,
    ...(p.conditionsModule?.conditions ?? []),
    ...(p.armsInterventionsModule?.interventions ?? []).map((i) => i.name),
    ...[...(p.outcomesModule?.primaryOutcomes ?? []), ...(p.outcomesModule?.secondaryOutcomes ?? [])].map((o) => o.measure),
    p.eligibilityModule?.eligibilityCriteria,
  ]
    .filter(Boolean)
    .join(". ");
}
