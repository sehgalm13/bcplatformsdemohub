import type { ReactNode } from "react";
import { StudyTop } from "@/components/feasibility/StudyTop";
import { ViewTabs, type ViewTab } from "@/components/sites/ViewTabs";
import { stepOf, type StudyStep, type Tab } from "@/lib/feasibility-model";

/** What each page of a study is called, under its step. */
const HEAD: Record<Tab, string> = {
  overview: "Overview",
  terms: "Terms explained",
  protocol: "Protocol",
  criteria: "Criteria",
  public: "Search",
  candidates: "Candidates",
  partners: "Partners",
  counts: "Partners",
  assessment: "Report",
  "partner-assessment": "Report",
  report: "Report",
};

/**
 * The frame of a study's pages, in the look of Site Intelligence: the study and its steps on top, then one heading with its
 * explanations behind the "i", the step's views as tabs, and the page.
 */
export function FzShell({
  id,
  title,
  customer,
  version,
  steps,
  current,
  nextTab,
  sample,
  status,
  about,
  views,
  children,
}: {
  id: string;
  title: string;
  customer: string;
  version: 1 | 2;
  steps: StudyStep[];
  current: Tab;
  nextTab: Tab;
  sample: boolean;
  status: string;
  /** How the page works, behind the "i" beside its heading. */
  about?: ReactNode;
  views?: ViewTab[];
  children: ReactNode;
}) {
  return (
    <div className="si-app si-atlas fs-app" data-testid="fz-study" data-sample={sample ? "1" : "0"} data-tab={current}>
      <StudyTop id={id} title={title} customer={customer} version={version} sample={sample} steps={steps} current={stepOf(current)} next={stepOf(nextTab)} status={status} />
      <div className="sx-doc">
        <div className="fs-page-head">
          <h1>{HEAD[current]}</h1>
          {about}
          {views && views.length > 1 && <ViewTabs current={current} tabs={views} />}
        </div>
        {children}
      </div>
    </div>
  );
}
