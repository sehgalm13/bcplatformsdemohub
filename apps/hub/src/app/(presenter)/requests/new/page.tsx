import Link from "next/link";
import { requirePresenter } from "@/lib/session";
import { RequestForm } from "../RequestForm";
import { emptyRequest, formOptions } from "../options";

export const dynamic = "force-dynamic";

export default async function NewRequestPage() {
  await requirePresenter();
  const options = formOptions();
  return (
    <>
      <p className="muted small">
        <Link href="/requests">Storyline requests</Link> / new
      </p>
      <h1>New storyline request</h1>
      <p className="muted">
        Seven short sections. Save a draft at any time. Choices are limited to what the demo data can show, and the
        live preview shows the answer to your feasibility question as you go.
      </p>
      <RequestForm initial={emptyRequest(options)} options={options} />
    </>
  );
}
