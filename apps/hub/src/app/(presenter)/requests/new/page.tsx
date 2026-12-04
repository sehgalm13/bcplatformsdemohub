import Link from "next/link";
import { requirePresenter } from "@/lib/session";
import { RequestForm } from "../RequestForm";
import { emptyRequest, formOptions } from "../options";

export const dynamic = "force-dynamic";

export default async function NewRequestPage({ searchParams }: { searchParams: Promise<{ indication?: string }> }) {
  await requirePresenter();
  const options = formOptions();
  const { indication } = await searchParams;
  const initial = emptyRequest(options);
  // Started from the data catalog: preselect that indication (only one the data supports).
  if (indication && options.indications.some((i) => i.id === indication)) initial.question.indication = indication;
  return (
    <>
      <p className="muted small">
        <Link href="/requests">Storyline requests</Link> / new
      </p>
      <h1>New storyline request</h1>
      <p className="muted">
        Seven short sections. Save a draft at any time. Choices are limited to what the demo data can show, and the
        live preview shows the answer to your feasibility question as you go. See the{" "}
        <Link href="/data">synthetic data catalog</Link> for what the data covers.
      </p>
      <RequestForm initial={initial} options={options} />
    </>
  );
}
