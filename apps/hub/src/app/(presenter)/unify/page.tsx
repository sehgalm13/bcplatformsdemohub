import { UnifyWalkthrough } from "@/components/unify/UnifyWalkthrough";
import { requirePresenter } from "@/lib/session";
import { SimulatorError } from "@/lib/simulator";
import { detailedChoices, detailedPatient } from "@/lib/detailed-patients";
import { opensOn, unifyFor, unifyForDetailed } from "@/lib/unify";

export const dynamic = "force-dynamic";

/** BC Unify: one synthetic hospital's raw records, stage by stage, to research-ready OMOP. */
export default async function UnifyPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requirePresenter();
  const q = await searchParams;
  const [patient, choices] = await Promise.all([detailedPatient(q.patient ?? (q.indication ? null : await opensOn())), detailedChoices()]);
  let view;
  try {
    view = patient ? await unifyForDetailed(patient) : await unifyFor(q.indication ?? null);
  } catch (e) {
    if (e instanceof SimulatorError) return <p className="issue-error">The synthetic extract is missing. Run: pnpm data:generate</p>;
    throw e;
  }
  const stage = view.content.stages.find((s) => s.id === q.stage)?.id;
  return <UnifyWalkthrough key={view.detailed?.key ?? view.indication.id} view={view} choices={choices} initial={stage} initialPart={q.part === "quality" ? "quality" : undefined} />;
}
