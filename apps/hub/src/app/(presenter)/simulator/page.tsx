import { getContent } from "@/lib/content";
import { PageBand } from "@/components/brand/PageBand";
import { requirePresenter } from "@/lib/session";
import { SimulatorError, runFeasibility } from "@/lib/simulator";
import { fromSearchParams, type SimulatorRequestInput, type SimulatorResult } from "@/lib/simulator-query";
import { SimulatorView, type IndicationMeta } from "./SimulatorView";

export const dynamic = "force-dynamic";

export default async function SimulatorPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requirePresenter();
  const { synthetic } = getContent();
  const q = new URLSearchParams(await searchParams);

  const indications: IndicationMeta[] = synthetic.indications.map((i) => ({
    id: i.id,
    name: i.name,
    minAge: i.min_age,
    stages: i.stages ? Object.keys(i.stages) : [],
    subtypes: i.subtypes ? { name: i.subtypes.name, values: Object.keys(i.subtypes.values) } : null,
    biomarkers: i.biomarkers.map((b) => ({ id: b.id, name: b.name, labels: b.labels })),
    treatments: i.treatments.map((t) => ({ id: t.id, name: t.name })),
    survival: Boolean(i.survival),
  }));

  const parsed = fromSearchParams(q);
  const initial: SimulatorRequestInput = {
    ...parsed,
    indication: parsed.indication || synthetic.indications[0].id,
    countries: parsed.countries.length ? parsed.countries : synthetic.countries.map((c) => c.code),
  };

  let result: SimulatorResult | null = null;
  let error: string | null = null;
  try {
    result = await runFeasibility(initial);
  } catch (e) {
    if (e instanceof SimulatorError) error = e.message;
    else throw e;
  }

  return (
    <>
      <PageBand eyebrow="Demos" icon="simulator" title="Feasibility simulator">
        Runs on a seeded synthetic OMOP extract ({synthetic.persons.toLocaleString("en-GB")} synthetic patients across{" "}
        {synthetic.countries.reduce((n, c) => n + c.sites.length, 0)} synthetic sites). It shows how a feasibility
        answer looks, not how many patients exist. Counts under 10 are suppressed.
      </PageBand>
      <SimulatorView
        indications={indications}
        countries={synthetic.countries.map((c) => ({ code: c.code, name: c.name }))}
        dataTypes={synthetic.data_types.map((d) => ({ id: d.id, name: d.name }))}
        initial={initial}
        initialResult={result}
        initialError={error}
      />
    </>
  );
}
