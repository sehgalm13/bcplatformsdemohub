import type { ReactNode } from "react";
import { longDate } from "@/lib/leave-behind-email";
import { STATUS_WORDS, type Background } from "@/lib/project-background-model";
import { Info } from "./Info";

/**
 * The project background of a saved search, right after the disease overview (the user's request, 29 December 2026): for
 * whoever opens the search, what the disease is, what the customer wants, and what the research says about it.
 */
export function ProjectBackground({ b, customer, note }: { b: Background | null; customer: string; /** Being written, or a button to write it (again). */ note?: ReactNode }) {
  if (!b) return note ? <div className="ss-add">{note}</div> : null;
  return (
    <section className="card pb" aria-labelledby="pb-h" data-testid="ss-background">
      <div className="pb-head">
        <h2 id="pb-h">Project background</h2>
        <About b={b} />
        {note && <div className="pb-note">{note}</div>}
      </div>
      {b.headline && <p className="ss-headline">{b.headline}</p>}
      <div className="pb-two">
        {b.disease.length > 0 && (
          <section data-testid="pb-disease">
            <h3>The disease</h3>
            <p>{b.disease.join(" ")}</p>
          </section>
        )}
        <section data-testid="pb-customer">
          <h3>What {customer} wants</h3>
          {b.customer.length > 0 ? <p>{b.customer.join(" ")}</p> : <p className="muted">{b.needs.length ? "Each point is in the table below." : "The comments do not say yet what is wanted."}</p>}
        </section>
      </div>
      {b.needs.length > 0 && (
        <section data-testid="pb-needs">
          <h3>What we found on each point</h3>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>What is wanted</th>
                  <th>What our research shows</th>
                  <th>What stays open</th>
                </tr>
              </thead>
              <tbody>
                {b.needs.map((n, i) => (
                  <tr key={n.need}>
                    <td>
                      <strong>
                        {i + 1}. {n.need}
                      </strong>
                      <div className="small muted pb-quote">“{n.quote}”</div>
                      <span className={`pb-status pb-${n.status}`}>{STATUS_WORDS[n.status]}</span>
                    </td>
                    <td>{n.found.length ? <Points l={n.found} /> : "–"}</td>
                    <td>{n.open || "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {b.research.length > 0 && (
        <section data-testid="pb-research">
          <h3>What our research shows{b.needs.length > 0 && " beyond that"}</h3>
          <div className="pb-research">
            {b.research.map((r) => (
              <div key={r.heading}>
                <h4>{r.heading}</h4>
                <Points l={r.points} />
              </div>
            ))}
          </div>
        </section>
      )}
      {b.clarify.length > 0 && (
        <section data-testid="pb-clarify">
          <h3>To settle with {customer}</h3>
          <Points l={b.clarify} />
        </section>
      )}
    </section>
  );
}
const Points = ({ l }: { l: string[] }) => (
  <ul>
    {l.map((t) => (
      <li key={t}>{t}</li>
    ))}
  </ul>
);

function About({ b }: { b: Background }) {
  return (
    <Info title="About the project background" testid="pb-about">
      <p>
        Written by Claude (AI) on {longDate(b.at.slice(0, 10))} from the customer&apos;s name, the comments, the disease overview with its treatments, and the searches below. The hub checks that every number and every name stands in them, and that every point
        wanted rests on words of a comment (shown under it); a second reading by Claude corrects or leaves out what they do not show{b.dropped > 0 ? ` (${b.dropped} left out here)` : ""}.
      </p>
      <p>Studies and papers show experience with the disease: not numbers of patients, not what data an institution holds, and not whether it would take part.</p>
      <h3>Searches it rests on</h3>
      {b.read.map((r) => (
        <div key={r.where} className="pb-read">
          <strong>{r.where}</strong>, {longDate(r.at.slice(0, 10))}
          {!r.saved && " (run for this section, for the same disease and countries; its lists are not kept here)"}
          <ul className="small">
            {r.figures.map((f) => (
              <li key={f.label}>
                {f.label}: {f.value}
              </li>
            ))}
            {r.gaps.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
          {!r.saved && <p className="small muted">{r.sources.join(" ")}</p>}
        </div>
      ))}
      {b.notSearched.map((t) => (
        <p key={t}>{t}</p>
      ))}
    </Info>
  );
}
