import Link from "next/link";
import { notFound } from "next/navigation";
import { Logo } from "@/components/brand/Logo";
import { FeasibilityReportView } from "@/components/feasibility/FeasibilityReportView";
import { db } from "@/lib/db";
import { draftReports } from "@/lib/feasibility-report";
import type {
  InternalFeasibility,
  PublicFeasibility,
} from "@/lib/feasibility-report-model";
import { requirePresenter } from "@/lib/session";
import { PrintReport } from "./PrintReport";

export const dynamic = "force-dynamic";

/**
 * A feasibility report: an issued version (?v=N), or a draft preview of the workspace as it is now
 * (?draft=1). ?view=internal adds the internal sections (never in the customer version).
 */
export default async function ReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ v?: string; draft?: string; view?: string }>;
}) {
  await requirePresenter();
  const { id } = await params;
  const q = await searchParams;
  const internalView = q.view === "internal";
  let customer: PublicFeasibility;
  let internal: InternalFeasibility;
  let draft = false;
  if (q.draft) {
    const d = await draftReports(id, 0, new Date().toISOString());
    if (!d) notFound();
    customer = d.customer;
    internal = d.internal;
    draft = true;
  } else {
    const rep = await db.feasibilityReport.findFirst({
      where: { studyId: id, ...(q.v ? { version: Number(q.v) || -1 } : {}) },
      orderBy: { version: "desc" },
    });
    if (!rep) notFound();
    customer = rep.customer as unknown as PublicFeasibility;
    internal = rep.internal as unknown as InternalFeasibility;
  }
  const self = (view: string) =>
    `/feasibility/${id}/report?${draft ? "draft=1" : `v=${customer.version}`}${view === "internal" ? "&view=internal" : ""}`;
  return (
    <div
      className="rp fz-rp"
      data-testid="fz-report"
      data-view={internalView ? "internal" : "customer"}
    >
      <nav className="rp-tools no-print">
        <Link href={`/feasibility/${id}?tab=report`}>‹ Back to the study</Link>
        <Link
          href={self(internalView ? "customer" : "internal")}
          data-testid="fz-report-switch"
        >
          {internalView ? "Customer version" : "Internal version"}
        </Link>
        <PrintReport />
        <span className="small muted">
          {internalView
            ? "Internal: never send this version."
            : "This is what the customer sees."}
        </span>
      </nav>
      <article className="fzr-sheet">
        <header className="fzr-cover">
          <div className="fzr-band">
            <Logo height={28} />
            <span className="fzr-band-label">Feasibility report</span>
          </div>
          <div className="fzr-cover-body">
            <p className="fzr-meta">
              {draft
                ? "Draft, not issued"
                : `Version ${customer.version} · issued ${new Date(customer.issuedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}`}
            </p>
            <h1>{customer.title}</h1>
            <p className="fzr-for">
              Prepared for <strong>{customer.customer}</strong> by BC Platforms
            </p>
            {draft && (
              <p className="issue-warning" data-testid="fz-report-draft">
                Draft preview of the workspace as it is now. Issue the report to
                freeze a version for the customer.
              </p>
            )}
            {internalView && (
              <p className="issue-warning">
                Internal version: includes notes, trial sponsors and the
                activity log.
              </p>
            )}
          </div>
        </header>
        <FeasibilityReportView r={customer} />
        {internalView && (
          <section className="fzr fzr-internal fzr-section" data-testid="fz-report-internal">
            <h2>Internal</h2>
            <p className="small">AI reading: {internal.reading}</p>
            {(internal.countSources ?? []).length > 0 && (
              <>
                <h3>Where the counts came from</h3>
                <ul className="small">
                  {(internal.countSources ?? []).map((c, i) => (
                    <li key={i}>
                      {c.name}: {c.source || "source not recorded"} (entered by{" "}
                      {c.enteredBy.join(", ") || "nobody yet"})
                    </li>
                  ))}
                </ul>
              </>
            )}
            {internal.notes && <p className="small">Notes: {internal.notes}</p>}
            {internal.candidateNotes.length > 0 && (
              <>
                <h3>Notes on candidates</h3>
                <ul className="small">
                  {internal.candidateNotes.map((c, i) => (
                    <li key={i}>
                      {c.title}: {c.notes}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {internal.sponsors.length > 0 && (
              <>
                <h3>Lead sponsors at the trial institutions</h3>
                <ul className="small">
                  {internal.sponsors.map((s, i) => (
                    <li key={i}>
                      {s.institution}: {s.sponsors.join("; ")}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <h3>Activity</h3>
            <ul className="small">
              {internal.log.map((g, i) => (
                <li key={i}>
                  {g.at.slice(0, 16).replace("T", " ")} {g.by}: {g.action}
                  {g.detail ? ` (${g.detail})` : ""}
                </li>
              ))}
            </ul>
          </section>
        )}
      </article>
    </div>
  );
}
