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
  { step: "ranking", label: "Ranking", doThis: "The hospitals of the saved search, ranked by how close their studies are to your criteria. Tick whom to ask, our data partners or not.", get: "The list of whom to ask, and the reasons." },
  { step: "questions", label: "Questions and queries", doThis: "Prepare one package for everybody: short questions anybody can answer, and the exact counts with codes for those who can search their records. Agree it with the customer, approve it, send it.", get: "One email per hospital, ready to send." },
  { step: "answers", label: "Answers", doThis: "Write each reply in: paste it, or read the Excel file that came back.", get: "All answers side by side, and the counts pooled." },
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
export function StepAbout({ tab, view, studyId, steps }: { tab: Tab; view: string; studyId: string; steps: StudyStep[] }) {
  if (tab === "terms") return null;
  const texts: Partial<Record<Tab, ReactNode>> = {
    overview: (
      <>
        <P>{"From the customer's protocol to a feasibility report, one step at a time."}</P>
        <Guide steps={steps} />
        <h3>Questions, and queries</h3>
        <P>{"Questions are answered from experience: how many patients, whether the study fits. Queries are exact counts run on the hospital's own records with your criteria and codes. Everybody gets both and answers what it can."}</P>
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
    ranking: view === "data" ? (
      <>
        <P>{"Registries, databases and sample collections that name the disease, from public catalogues. Keep the ones the customer should know of: they stand in the report with what they declare about the criteria."}</P>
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
          <li>Not checkable: catalogues do not describe it; only counts from the records can tell.</li>
        </ul>
        <P>{"Each cell says what the source's own catalogue entry states. Sizes are whole sources, not eligible patients."}</P>
        <P>{"Ratings start from what the catalogue says and are yours to change."}</P>
      </>
    ) : null,
    questions: (
      <>
        <P>{"Everybody you chose gets the same, our data partners or not."}</P>
        <h3>Questions</h3>
        <P>{"Six are asked in every study. Claude adds up to five from the confirmed criteria; the hub leaves out any line with a number that is not in the criteria, or that names the customer or the study. Edit everything as you like."}</P>
        <h3>Queries</h3>
        <P>{"The criteria with their codes and every count to return, in an Excel file attached to the email. They follow the criteria by themselves: change them there."}</P>
        <h3>Approval</h3>
        <P>{"Hospitals read this before a confidentiality agreement, so agree it with the customer. Approving keeps questions and queries together as a numbered version; only an approved version can be sent, and what each hospital answers stays with the version it got."}</P>
      </>
    ),
    answers: view === "counts" ? (
      <>
        <P>{"Counts only, never patients. Write <10 for any count from 1 to 9 (an exact 1 to 9 is stored as <10). Leave a box empty when it was not given; those marked optional are nice to have."}</P>
        <P>{"Counts that answer an earlier version of the criteria are marked and left out of the pooled results until they are written in again."}</P>
      </>
    ) : (
      <>
        <P>{"Open a row and paste the reply: the answers are filled in from it for you to check. Or type them."}</P>
        <P>{"Numbers of patients are the hospitals' own estimates. The customer's report shows them, with who would take part; what hospitals wrote beside them stays internal."}</P>
      </>
    ),
    assessment: (
      <>
        <P>{"Give your verdict on what is known now. Before anybody answered it rests on public data; afterwards on the answers and counts."}</P>
        <P>{"The customer sees the verdict, rationale, conditions, limits and next steps. No pricing, competitors or other customers' names: the hub checks this when you save."}</P>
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
    </Info>
  );
}
