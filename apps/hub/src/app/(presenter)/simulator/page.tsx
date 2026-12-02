import { getContent } from "@/lib/content";
import { requirePresenter } from "@/lib/session";
import { SimulatorForm } from "./SimulatorForm";

export const dynamic = "force-dynamic";

export default async function SimulatorPage({
  searchParams,
}: {
  searchParams: Promise<{ indication?: string; countries?: string; biomarker?: string }>;
}) {
  await requirePresenter();
  const q = await searchParams;
  const { synthetic } = getContent();

  return (
    <>
      <h1>Feasibility simulator</h1>
      <p className="muted">
        Counts come from a seeded synthetic OMOP extract (<code>pnpm data:generate</code>). They show how a
        feasibility answer looks, not how many patients exist.
      </p>
      <SimulatorForm
        indications={synthetic.indications.map((i) => ({
          id: i.id,
          name: i.name,
          biomarkers: i.biomarkers.map((b) => ({ id: b.id, name: b.name })),
        }))}
        countries={synthetic.countries.map((c) => ({ code: c.code, name: c.name }))}
        initial={{
          indication: q.indication ?? synthetic.indications[0].id,
          countries: q.countries?.split(",").filter(Boolean) ?? synthetic.countries.map((c) => c.code),
          biomarker: q.biomarker ?? "",
        }}
        autoRun={Boolean(q.indication)}
      />
    </>
  );
}
