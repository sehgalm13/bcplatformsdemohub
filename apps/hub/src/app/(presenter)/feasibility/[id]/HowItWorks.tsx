import Link from "next/link";
import { T } from "@/components/feasibility/Term";
import type { Tab } from "@/lib/feasibility-model";
import type { StepLink } from "./FzShell";

/** What each step asks of the consultant and what it gives, in plain words. */
const GUIDE: { tab: Tab; label: string; v: 1 | 2; doThis: string; get: string }[] = [
  { tab: "protocol", label: "Protocol", v: 1, doThis: "Paste the protocol or upload the PDF. Claude proposes the criteria, each quoting the protocol, and you accept or drop each one.", get: "The study's items, each traceable to the customer's words." },
  { tab: "criteria", label: "Criteria", v: 1, doThis: "Work through three stages: settle the open decisions (yourselves, or by asking the customer), check the codes Claude suggested, then fill the details still missing. Put the inclusion and exclusion criteria in attrition order under All items.", get: "Criteria ready for the search and, later, for the partners." },
  { tab: "public", label: "Public search", v: 1, doThis: "One click searches the four trial registries and every public data catalogue for the condition in the study's countries.", get: "A dated snapshot of what public data says, kept with the study." },
  { tab: "candidates", label: "Candidate sources", v: 1, doThis: "Keep the data sources and institutions worth approaching, then rate how fit for purpose each one looks.", get: "A coverage matrix: what each candidate's catalogue entry declares about each criterion." },
  { tab: "assessment", label: "Public assessment", v: 1, doThis: "Read the landscape by country and the limits, then give your verdict and the next steps.", get: "The public data assessment that goes into the report." },
  { tab: "partners", label: "Partners and requests", v: 2, doThis: "Choose the data partners, freeze the criteria in a query pack and send it. Track each request and its governance steps.", get: "Requests out to the partners, each with its pack version." },
  { tab: "counts", label: "Counts", v: 2, doThis: "Type or paste the aggregate counts each partner returns.", get: "Counts per partner, checked in words; counts for out-of-date criteria are marked." },
  { tab: "partner-assessment", label: "Partner assessment", v: 2, doThis: "Read the pooled counts and the precision they allow, rate each partner and give your verdict.", get: "The eligible-patient answer that only partner data can give." },
  { tab: "report", label: "Report", v: 1, doThis: "Issue a numbered report and put the customer version on the account page.", get: "A frozen customer report (and an internal one), printable to PDF and shown on the private account page." },
];

export function HowItWorks({ studyId, steps, version, open }: { studyId: string; steps: StepLink[]; version: 1 | 2; open: boolean }) {
  return (
    <section className="card fz-how" data-testid="fz-how">
      <details open={open}>
        <summary>
          <h2>How this works</h2>
          <span className="small muted">From the customer&apos;s protocol to a feasibility report, one step at a time.</span>
        </summary>
        <p className="fz-how-versions">
          <span className="fz-ver">Version 1: public data</span> <T>{"answers where data and study experience are, from what public registries and catalogues declare. It never counts eligible patients."}</T>
          <br />
          <span className="fz-ver fz-ver-2">Version 2: public data + partners</span> <T>{"adds data partners, who run the criteria on their own data and return aggregate counts: the eligible-patient answer. Everything from Version 1 is kept."}</T>
        </p>
        <ol className="fz-how-steps">
          {GUIDE.map((g) => {
            const st = steps.find((s) => s.tab === g.tab);
            const label = g.tab === "partners" && version === 1 ? "Add data partners" : g.label;
            return (
              <li key={g.tab} data-done={st?.done ? "1" : "0"} className={g.v === 2 ? "fz-how-v2" : undefined}>
                <p className="fz-how-head">
                  <Link href={`/feasibility/${studyId}?tab=${g.tab}`}>{label}</Link>
                  {g.v === 2 && <span className="fz-ver fz-ver-2">Version 2</span>}
                  {st?.done && <span className="fz-how-done">Done</span>}
                </p>
                <p className="small">
                  <T>{g.doThis}</T>
                </p>
                <p className="small muted">
                  <strong>You get:</strong> <T>{g.get}</T>
                </p>
              </li>
            );
          })}
        </ol>
        <p className="small muted">
          Words with a dotted underline are explained when you point at them. <Link href={`/feasibility/${studyId}?tab=terms`}>All terms explained</Link>.
        </p>
      </details>
    </section>
  );
}
