import { PatientSummaryWalkthrough } from "@/components/primary-use/PatientSummaryWalkthrough";
import { excerptMap, getEhds } from "@/lib/ehds";
import { patientSummaryFor } from "@/lib/patient-summary";
import { requirePresenter } from "@/lib/session";
import { SimulatorError } from "@/lib/simulator";

export const dynamic = "force-dynamic";

/** Patient summary service (EHDS Primary use, roadmap): an illustrative walkthrough on synthetic data. */
export default async function PatientSummaryPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requirePresenter();
  const q = await searchParams;
  let view;
  try {
    view = await patientSummaryFor(q.indication ?? null, q.setting ?? null);
  } catch (e) {
    if (e instanceof SimulatorError) return <p className="issue-error">The synthetic extract is missing. Run: pnpm data:generate</p>;
    throw e;
  }
  const all = excerptMap(getEhds());
  const refs = Object.fromEntries([view.content.annex, ...view.content.refs].filter((id) => all[id]).map((id) => [id, all[id]]));
  const stage = view.content.stages.find((s) => s.id === q.stage)?.id;
  return <PatientSummaryWalkthrough key={`${view.indication.id}:${view.setting}`} view={view} refs={refs} initial={stage} />;
}
