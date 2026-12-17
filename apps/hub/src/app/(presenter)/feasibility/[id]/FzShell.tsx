import Link from "next/link";
import type { ReactNode } from "react";
import type { Tab } from "@/lib/feasibility-model";

export interface StepLink {
  tab: Tab;
  label: string;
  done: boolean;
  /** Not reachable yet (a step before it is not done), still clickable to look. */
  later?: boolean;
}

/**
 * The study's frame, like Site Intelligence's: a compact title bar, a sidebar with the steps (ticked when
 * done, the next one marked) and the content beside it. Styles are Site Intelligence's (.si-app).
 */
export function FzShell({
  id,
  title,
  crumb,
  intro,
  version,
  steps,
  current,
  nextTab,
  sample,
  children,
}: {
  id: string;
  title: string;
  crumb: ReactNode;
  intro: ReactNode;
  version: 1 | 2;
  steps: StepLink[];
  current: Tab;
  nextTab: Tab;
  sample: boolean;
  children: ReactNode;
}) {
  return (
    <div className="si-app fz-app" data-testid="fz-study" data-sample={sample ? "1" : "0"}>
      <header className="si-top" data-testid="fz-study-band">
        <div className="si-top-text">
          <p className="si-top-eyebrow">{crumb}</p>
          <h1>{title}</h1>
          {sample && (
            <p className="fz-sample-note" data-testid="fz-sample-note">
              Sample study for training and demos: fictional customer, records, partners and counts. View-only.
            </p>
          )}
          <div className="si-top-intro">{intro}</div>
        </div>
        <div className="si-top-actions">
          <span className={`fz-ver fz-ver-band ${version === 2 ? "fz-ver-2" : ""}`} data-testid="fz-version">
            {version === 2 ? "Version 2: public data + partners" : "Version 1: public data"}
          </span>
        </div>
      </header>
      <div className="si-body">
        <aside className="si-side" aria-label="Steps">
          <p className="si-side-label">Steps</p>
          <nav className="si-views fz-steps" data-testid="fz-steps">
            {steps.map((s, i) => (
              <Link
                key={s.tab}
                href={`/feasibility/${id}?tab=${s.tab}`}
                aria-current={s.tab === current ? "page" : undefined}
                data-testid={`fz-step-${s.tab}`}
                data-done={s.done ? "1" : "0"}
                className={s.tab === nextTab && s.tab !== "overview" ? "fz-step-next" : undefined}
              >
                <span className="fz-step-mark" aria-hidden="true">
                  {s.tab === "overview" ? "◎" : s.done ? "✓" : i}
                </span>
                <span>
                  {s.label}
                  {s.tab === nextTab && s.tab !== "overview" && <span className="muted"> Next step</span>}
                </span>
              </Link>
            ))}
          </nav>
          <p className="si-side-label">Study</p>
          <nav className="si-views">
            <Link href={`/feasibility/${id}?tab=terms`} aria-current={current === "terms" ? "page" : undefined} data-testid="fz-step-terms">
              Terms explained
            </Link>
            <Link href="/feasibility">All studies</Link>
          </nav>
        </aside>
        <div className="si-main">{children}</div>
      </div>
    </div>
  );
}
