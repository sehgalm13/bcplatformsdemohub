import { PatientSummaryWalkthrough } from "@/components/primary-use/PatientSummaryWalkthrough";
import { excerptMap, getEhds } from "@/lib/ehds";
import { detailedChoices, detailedPatient } from "@/lib/detailed-patients";
import { patientSummaryFor, patientSummaryForDetailed } from "@/lib/patient-summary";
import { requirePresenter } from "@/lib/session";
import { SimulatorError } from "@/lib/simulator";

export const dynamic = "force-dynamic";

/** Patient summary service (EHDS Primary use, roadmap): an illustrative walkthrough on synthetic data. */
export default async function PatientSummaryPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requirePresenter();
  const q = await searchParams;
  const [patient, choices] = await Promise.all([detailedPatient(q.patient), detailedChoices()]);
  let view;
  try {
    view = patient ? await patientSummaryForDetailed(patient) : await patientSummaryFor(q.indication ?? null);
  } catch (e) {
    if (e instanceof SimulatorError) return <p className="issue-error">The synthetic extract is missing. Run: pnpm data:generate</p>;
    throw e;
  }
  const all = excerptMap(getEhds());
  const refs = Object.fromEntries([view.content.annex, ...view.content.refs].filter((id) => all[id]).map((id) => [id, all[id]]));
  const stage = view.content.stages.find((s) => s.id === q.stage)?.id;
  return <PatientSummaryWalkthrough key={view.detailed?.key ?? view.indication.id} view={view} choices={choices} refs={refs} initial={stage} />;
}
