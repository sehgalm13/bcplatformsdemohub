import type { ReactNode } from "react";
import { mentions, type Place } from "@/lib/dashboard-model";
import { Icon, type IconName } from "@/components/brand/Icon";
import { longDate } from "@/lib/leave-behind-email";
import type { Background } from "@/lib/project-background-model";
import { Info } from "./Info";
import { Linked } from "./Mention";
import { Needs } from "./Needs";

const ICONS: Record<string, IconName> = { Trials: "checklist", "Study papers": "research", "Real-world data sources": "data", "BC Platforms partners": "network" };

/**
 * The project background of a saved search, right after the disease overview (the user's request, 29 December 2026): for
 * whoever opens the search, what the customer wants and what the research says about it. Its one-sentence answer heads the page,
 * and what the disease is stands in the overview just above; without an overview it is said here.
 */
export function ProjectBackground({ b, customer, disease, places, note }: { b: Background | null; customer: string; /** Names that lead to their row in the results. */ places: [string, Place][]; /** Say what the disease is: nothing above does. */ disease: boolean; /** Being written, or a button to write it (again). */ note?: ReactNode }) {
  if (!b) return note ? <div className="ss-add">{note}</div> : null;
  return (
    <section className="sv-card pb" aria-labelledby="pb-h" data-testid="ss-background">
      <div className="sv-head">
        <h2 id="pb-h">Project background</h2>
        <About b={b} />
        {note && <div className="pb-note">{note}</div>}
      </div>
      {disease && b.disease.length > 0 && (
        <p className="pb-lead" data-testid="pb-disease">
          {b.disease.join(" ")}
        </p>
      )}
      <div className="pb-want" data-testid="pb-customer">
        <h3>What {customer} wants</h3>
        <p>{b.customer.length > 0 ? b.customer.join(" ") : b.needs.length ? "Each point stands below." : "The comments do not say yet what is wanted."}</p>
      </div>
      {b.needs.length > 0 && <Needs needs={b.needs.map((n) => ({ ...n, found: n.found.map((t) => mentions(t, places)) }))} />}
      {b.research.length > 0 && (
        <>
          <h3 className="pb-sub">What our research shows{b.needs.length > 0 && " beyond that"}</h3>
          <div className="pb-research" data-testid="pb-research">
            {b.research.map((r) => (
              <section key={r.heading}>
                <span className="pb-icon">
                  <Icon name={ICONS[r.heading] ?? "research"} size={20} />
                </span>
                <h4>{r.heading}</h4>
                <ul>
                  {r.points.map((t) => (
                    <li key={t}>
                      <Linked parts={mentions(t, places)} />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}
      {b.clarify.length > 0 && (
        <div className="pb-clarify" data-testid="pb-clarify">
          <h3>To settle with {customer}</h3>
          <ol>
            {b.clarify.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}

function About({ b }: { b: Background }) {
  return (
    <Info title="About the project background" testid="pb-about">
      <p>
        Written by Claude (AI) on {longDate(b.at.slice(0, 10))} from the customer&apos;s name, the comments, the disease overview with its treatments, and the searches below. The hub checks that every number and every name stands in them, and that every point
        wanted rests on words of a comment (point at it to see them); a second reading by Claude corrects or leaves out what they do not show{b.dropped > 0 ? ` (${b.dropped} left out here)` : ""}.
      </p>
      <p>Studies and papers show experience with the disease: not numbers of patients, not what data an institution holds, and not whether it would take part.</p>
      <h3>Searches it rests on</h3>
      <ul>
        {b.read.map((r) => (
          <li key={r.where}>
            {r.where}, {longDate(r.at.slice(0, 10))}
            {!r.saved && " (run for this section, for the same disease and countries)"}
            {r.gaps.length > 0 && `. ${r.gaps.join(" ")}`}
          </li>
        ))}
        {b.notSearched.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </Info>
  );
}
