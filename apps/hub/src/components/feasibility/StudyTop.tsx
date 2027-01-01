import Link from "next/link";
import { ViewTransition, type ReactNode } from "react";
import type { StepId, StudyStep } from "@/lib/feasibility-model";

/**
 * The top of every page of a feasibility study: what it is, for whom, and its six steps. It stands over each of the study's
 * own pages.
 */
export function StudyTop({
  title,
  customer,
  sample,
  steps,
  current,
  next,
  status,
  about,
}: {
  title: string;
  customer: string;
  sample: boolean;
  steps: StudyStep[];
  current: StepId;
  /** The step to do next, marked in the bar. */
  next?: StepId;
  /** Where the study stands, in a few words. */
  status?: ReactNode;
  /** The "i" beside the title. */
  about?: ReactNode;
}) {
  return (
    <ViewTransition name="fs-top" share="sx-modes" default="none">
      <header className="fs-top" data-testid="fz-study-band" data-sample={sample ? "1" : "0"}>
        <div className="fs-head">
          <Link href="/feasibility" className="fs-back" title="All feasibility studies, in Site Intelligence">
            <span aria-hidden="true">‹</span> Feasibility studies
          </Link>
          <strong className="fs-title" title={title}>
            {title}
          </strong>
          {about}
          <span className="fs-who">{customer}</span>
          {sample && (
            <span className="fs-sample" data-testid="fz-sample-note">
              Sample: fictional, to look at only
            </span>
          )}
          {status && (
            <span className="fs-status" data-testid="fz-status">
              {status}
            </span>
          )}
        </div>
        <nav className="fs-steps" aria-label="Steps of the study" data-testid="fz-steps">
          {steps.map((s, i) => (
            <Link key={s.id} href={s.href} aria-current={s.id === current ? "page" : undefined} data-testid={`fz-step-${s.id}`} data-done={s.done ? "1" : "0"} data-next={s.id === next && s.id !== "overview" ? "" : undefined} title={s.id === next && s.id !== "overview" ? "The next step" : undefined}>
              {i > 0 && (
                <span className="fs-mark" aria-hidden="true">
                  {s.done ? "✓" : i}
                </span>
              )}
              {s.label}
              {s.done && <span className="sr-only"> (done)</span>}
            </Link>
          ))}
        </nav>
      </header>
    </ViewTransition>
  );
}
