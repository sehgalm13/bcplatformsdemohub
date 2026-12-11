import Link from "next/link";
import { Gloss, type GlossEntry } from "./Gloss";
import type { RoadmapSummary as Summary, StartStep } from "@demo-hub/content";

/** "What this means": the roadmap in a few plain sentences, written from the numbers. */
export function RoadmapSummaryBox({ summary, compact = false, g }: { summary: Summary; compact?: boolean; g?: GlossEntry[] }) {
  return (
    <section className={`pu-summary${compact ? " pu-summary-compact" : ""}`} data-testid="roadmap-summary" aria-label="What this means">
      <p className="pu-summary-kicker">What this means</p>
      <p className="pu-summary-head">{summary.headline}</p>
      {summary.points.length > 0 && (
        <ul>
          {summary.points.map((p) => (
            <li key={p}>
              <Gloss text={p} g={g} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The first steps with a new client roadmap; shown until the first four are done. */
export function GettingStarted({ steps, base }: { steps: StartStep[]; base: string }) {
  return (
    <section className="pu-start" data-testid="getting-started" aria-label="Getting started">
      <p className="pu-summary-kicker">Getting started with this roadmap</p>
      <ol>
        {steps.map((s) => (
          <li key={s.id} className={s.done ? "done" : ""} data-testid={`start-${s.id}`} data-done={s.done ? "yes" : "no"}>
            <span className="pu-start-mark" aria-hidden="true">
              {s.done ? "✓" : ""}
            </span>
            {s.done ? <span>{s.title}</span> : <Link href={s.tab === "report" ? `${base}/report` : `${base}?tab=${s.tab}`}>{s.title}</Link>}
          </li>
        ))}
      </ol>
    </section>
  );
}
