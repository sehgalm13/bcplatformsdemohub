import { Fragment, type ReactNode } from "react";
import { Info } from "@/components/sites/Info";

/** Said in every box about results. */
export const REAL_DATA = "Real public data: not synthetic, and not the BC Platforms partner network. Internal only.";

/**
 * Everything about the results of a search, behind the "i" beside their heading: which copy of the source they come from and
 * when it was read, how the rows are ordered, the limits and the source line.
 */
export function SourceNote({ testid, stamp, bare, children }: { testid: string; stamp: ReactNode; /** Inside another box: only which copy it is. */ bare?: boolean; children: ReactNode }) {
  if (bare) return <div data-testid={testid}>{children}</div>;
  return (
    <Info title="About these results" testid={testid} buttonTestid={`${testid}-i`}>
      <p className="muted">{stamp}</p>
      {children}
      <p>{REAL_DATA}</p>
    </Info>
  );
}

/** A label, what it says and a test id; left out when there is nothing to say. */
export type Fact = [label: string, value: ReactNode, testid?: string] | false | null | undefined | "" | 0;

/** The details of one row (a data source, a dataset, an institution) behind the "i" beside its name. */
export function RowInfo({ title, facts }: { title: string; facts: Fact[] }) {
  const list = facts.filter((f): f is [string, ReactNode, string?] => !!f && !!f[1]);
  if (!list.length) return null;
  return (
    <Info title={title} buttonTestid="si-row-i">
      <dl className="si-facts-list">
        {list.map(([label, value, testid]) => (
          <Fragment key={label}>
            <dt>{label}</dt>
            <dd data-testid={testid}>{value}</dd>
          </Fragment>
        ))}
      </dl>
    </Info>
  );
}

/** A matched ROR organisation, linked. */
export function RorLink({ ror }: { ror: { id: string; name: string } }) {
  return (
    <a href={ror.id} target="_blank" rel="noreferrer">
      {ror.name}
    </a>
  );
}

/** What a result table says when nothing matches, with the ways to widen the search. */
export function NoResults({ testid, what, tips }: { testid: string; what: string; tips: ReactNode[] }) {
  return (
    <div className="si-empty" data-testid={testid} role="status">
      <p>
        <strong>No {what} match this search.</strong>
      </p>
      <Info title="Ways to find more" testid={`${testid}-tips`}>
        {tips.length > 0 && (
          <ul>
            {tips.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        )}
      </Info>
    </div>
  );
}

/** The usual ways to widen a catalogue search, shown when nothing matches. */
export const NO_RESULT_TIPS = [
  "Check the spelling, or try a broader condition (for example lung cancer instead of a subtype).",
  "Tick more countries, or clear the other filters.",
  "Keep the weaker matches (description only) if they were left out.",
];

export { InfoTip } from "@/components/sites/Info";
