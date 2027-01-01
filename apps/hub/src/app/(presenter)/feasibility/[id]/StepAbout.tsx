import Link from "next/link";
import type { ReactNode } from "react";
import { T } from "@/components/feasibility/Term";
import { Info } from "@/components/sites/Info";
import type { StepId, StudyStep, Tab } from "@/lib/feasibility-model";
import { READING_GROUPS } from "@/lib/protocol-reading";

/** What each step asks of the consultant and what it gives, in plain words. */
const GUIDE: { step: StepId; label: string; doThis: string; get: string }[] = [
  { step: "protocol", label: "Protocol", doThis: "Upload the PDF or paste the text. Claude proposes the criteria, each quoting the protocol, and you accept or drop each one. Then confirm the study type.", get: "The study's items, each traceable to the customer's words." },
  { step: "criteria", label: "Criteria", doThis: "Work through three stages: settle the open decisions (yourselves, or by asking the customer), check the codes Claude suggested, then fill the details still missing.", get: "Criteria a data partner can run, in attrition order, and one email with the questions for the customer." },
  { step: "search", label: "Search", doThis: "Search every trial registry, publication database and data catalogue in Site Intelligence, already filled in from the protocol. Tick what is worth approaching.", get: "A dated copy of what public data says, and the study's candidates." },
  { step: "candidates", label: "Candidates", doThis: "See what each candidate's own catalogue entry declares about the criteria, and rate how fit for purpose it looks.", get: "The coverage matrix and the ratings of the report." },
  { step: "partners", label: "Partners", doThis: "When eligible patients must be counted: choose data partners, freeze the criteria in a query pack, send it, and enter the aggregate counts they return.", get: "Counts per partner, checked and pooled." },
  { step: "report", label: "Report", doThis: "Give your verdict, then issue a numbered report and put the customer version on the account page.", get: "A frozen customer report and an internal one." },
];

const Guide = ({ steps }: { steps: StudyStep[] }) => (
  <ol className="fs-guide" data-testid="fz-how">
    {GUIDE.map((g) => {
      const st = steps.find((s) => s.id === g.step)!;
      return (
        <li key={g.step} data-done={st.done ? "1" : "0"}>
          <Link href={st.href}>{g.label}</Link>
          {st.done && <span className="fs-guide-done"> ✓ done</span>}
          <p>
            <T>{g.doThis}</T>
          </p>
          <p className="muted">
            <strong>You get:</strong> <T>{g.get}</T>
          </p>
        </li>
      );
    })}
  </ol>
);

const P = ({ children }: { children: string }) => (
  <p>
    <T>{children}</T>
  </p>
);

/** The explanations of one page of a study, behind the "i" beside its heading. */
export function StepAbout({ tab, studyId, steps, version, withPartners }: { tab: Tab; studyId: string; steps: StudyStep[]; version: 1 | 2; withPartners: boolean }) {
  if (tab === "terms") return null;
  const texts: Partial<Record<Tab, ReactNode>> = {
    overview: (
      <>
        <P>{"From the customer's protocol to a feasibility report, one step at a time."}</P>
        <Guide steps={steps} />
        <h3>Public data, and partners</h3>
        <P>{"Public data (Version 1) answers where data and study experience are, from what public registries and catalogues declare. It never counts eligible patients."}</P>
        <P>{"With data partners (Version 2) the partners run the criteria on their own data and return aggregate counts: the eligible-patient answer. Everything done before is kept."}</P>
        <p>
          Words with a dotted underline are explained when you point at them. <Link href={`/feasibility/${studyId}?tab=terms`}>All terms explained</Link>
        </p>
      </>
    ),
    protocol: (
      <>
        <P>{"Bring the protocol in, let Claude propose the criteria (each quoting the protocol), accept or drop each one, then confirm the study type."}</P>
        <h3>The PDF</h3>
        <P>{"Up to 20 MB. The text is extracted on BC Platforms' own server, without AI, with headings, tables and page numbers; about 10 seconds a page on the current hosting plan. Headings stand on their own line, tables as \"cell | cell\" rows. Check the text and edit it if needed."}</P>
        <h3>Reading by Claude</h3>
        <P>{`Five readers work at once, each with its own instructions: ${READING_GROUPS.map((g) => g.label.toLowerCase()).join("; ")}. Only the ticked sections are sent. Each item quotes the protocol; the hub checks every quote, number and window; you confirm each item.`}</P>
        <P>{"Sections ticked by default: design, population, criteria, exposure, outcomes, variables, follow-up and code lists. Background, references, statistics and administrative sections are left out. A subsection is read with its section, and the list of sentences no item covers counts the ticked sections only."}</P>
        <h3>Items and sentences</h3>
        <P>{"Confirmed items are shaded in the text; they are edited on the Criteria step. Most sentences need an item; titles, background and purely descriptive sentences do not: add the ones that matter, then mark the rest as checked."}</P>
        <h3>Study type</h3>
        <P>{"It decides what the criteria must include (for example two arms and an outcome for a comparison) and which precision the partner counts give. Tick every type that applies."}</P>
      </>
    ),
    criteria: (
      <>
        <P>{"Three stages, in order; each asks for one kind of thing."}</P>
        <P>{"1. Decisions: points the protocol leaves open. Decide each one yourselves, or leave it for the customer: their points go to them in one email, and you write each answer here when it comes back."}</P>
        <P>{"2. Codes: Claude suggested them. A person looks each one up and confirms it before the report goes to the customer."}</P>
        <P>{"3. Details: fields the criteria still lack, and only those. If a field is not needed for an item, say so and it is not asked for again."}</P>
        <P>{"Inclusion and exclusion criteria are applied in the order shown: the attrition order."}</P>
      </>
    ),
    candidates: (
      <>
        <P>{"What each candidate source declares about the criteria, and how fit for purpose it looks."}</P>
        <h3>The marks</h3>
        <ul data-testid="fz-legend">
          <li>
            <span className="fc-mark" data-state="declared" /> Declared: the catalogue entry says the source has it.
          </li>
          <li>
            <span className="fc-mark" data-state="declared-no" /> Declared as not: the entry says it does not.
          </li>
          <li>
            <span className="fc-mark" data-state="not-stated" /> Not stated: the entry is silent. Never read as a yes.
          </li>
          <li>Not checkable: catalogues do not describe it; only counts from data partners can tell.</li>
        </ul>
        <P>{"Each cell says what the source's own catalogue entry states. Sizes are whole sources, not eligible patients."}</P>
        <P>{"Ratings start from what the catalogue says and are yours to change. An institution has no catalogue entry to suggest ratings from: rate it from what the team knows, or leave Unknown."}</P>
        <P>{"What is marked as our partner is internal and never in the customer report."}</P>
      </>
    ),
    hospitals: (
      <>
        <P>{"Ask the best-placed hospitals what no public source shows: how many eligible patients they see, and whether the study fits their practice."}</P>
        <h3>The questions</h3>
        <P>{"Six questions are asked in every study. Claude adds up to five from the confirmed criteria; the hub leaves out any line with a number that is not in the criteria, or that names the customer or the study. Edit everything as you like."}</P>
        <h3>Approval</h3>
        <P>{"Hospitals read this before a confidentiality agreement, so agree the text with the customer. Approving keeps it as a numbered version; only an approved version can be sent, and each hospital's answers stay with the version it got."}</P>
        <h3>The answers</h3>
        <P>{"Paste a reply and the answers are filled in from it for you to check, or type them. They are the hospitals' own estimates, internal, and not in the customer's report."}</P>
      </>
    ),
    partners: (
      <>
        <P>{"Choose the data partners, freeze the criteria in a query pack and send it to each partner. Partners run it on their own data and return aggregate counts; track each request and its governance steps here."}</P>
        <P>{"Only partners in BC Platforms' lists can be asked. A partner that is missing is added in Unify; then an admin uploads the new export on Admin, Uploads."}</P>
        <P>{"The pack freezes the criteria and lists exactly the counts each partner returns. For each partner: download its pack (printable or CSV template), send it, then set the status to Sent. When the counts come back, enter them under Counts."}</P>
      </>
    ),
    counts: (
      <>
        <P>{"Aggregate counts only. Write <10 for any count from 1 to 9 (an exact 1 to 9 is stored as <10). Leave a box empty when the partner did not give it; boxes marked optional are nice to have."}</P>
        <P>{"Values that answer an earlier version of the criteria are marked and left out of the pooled results until they are entered again."}</P>
      </>
    ),
    assessment: (
      <>
        <P>{"Read what public data shows country by country and what it cannot tell, then give your verdict."}</P>
        <P>{"The customer sees the verdict, rationale, sources to approach, limits and next steps. No pricing, competitors or other customers' names: the hub checks this when you save."}</P>
      </>
    ),
    "partner-assessment": (
      <>
        <P>{"The partners' aggregate counts, pooled, with the precision they allow for the study type. Rate each partner, then give the verdict that goes into the report with partners."}</P>
        <P>{"Counts of 1 to 9 show as <10 and are left out of pooled totals, which then read \"at least\". A dash means the partner did not give the count."}</P>
        <P>{"Precision is computed from the counts with the formula shown; it is not a study result."}</P>
      </>
    ),
    report: (
      <>
        <P>{"Issue a numbered report once nothing blocks it. The customer version shows only what the customer may see (no internal notes, sponsors or count sources); the internal version keeps everything."}</P>
        <P>{"Issuing freezes the version: what the customer gets stays as it is, and later changes need a new version."}</P>
      </>
    ),
  };
  if (!texts[tab]) return null;
  return (
    <Info title={tab === "overview" ? "How a study works" : "About this step"} testid="fz-about">
      {texts[tab]}
      {version === 1 && tab === "candidates" && !withPartners && <P>{"Add data partners (step 5) when patients who meet the criteria must be counted."}</P>}
    </Info>
  );
}
