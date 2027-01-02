"use client";
import { useId, useState } from "react";
import type { StudyLink, StudyListItem } from "@/lib/site-intel-model";
import { StudyLinks } from "@/components/sites/StudyLinks";

type Loaded = { studies: StudyListItem[] } | { error: string };

/** A study given by its registry number only (shortlists keep the numbers, not the titles). */
export type StudyRef = { key: string; links: StudyLink[] };

/**
 * A count of studies that opens the studies it counts: each with a link to every registry that lists it, its title and
 * facts. The list is loaded from `src` (the same search, cached) when the count is opened, so a results page stays small;
 * or given in `refs` when the page already holds the registry numbers. A count of 0 is plain text.
 */
export function StudyCount({
  n,
  heading,
  src,
  refs,
  testId,
  noun = "study",
}: {
  n: number;
  heading: string;
  src?: string;
  refs?: StudyRef[];
  testId?: string;
  /** What is counted: the wording of the tooltip and messages. */
  noun?: "study" | "paper" | "record";
}) {
  const many = noun === "study" ? "studies" : `${noun}s`;
  const id = useId().replace(/:/g, "");
  // The list is drawn only once opened, so a closed count is just its number (in the page's text and its size).
  const [opened, setOpened] = useState(false);
  const [data, setData] = useState<Loaded | null>(
    refs
      ? {
          studies: refs.map((r) => ({
            ...r,
            title: "",
            type: "",
            phase: "",
            start: "",
            sponsor: "",
            status: "",
          })),
        }
      : null,
  );
  if (!n) return <>{n}</>;
  const load = () => {
    setOpened(true);
    // A list that could not be loaded is asked for again when it is opened again.
    if ((data && !("error" in data)) || !src) return;
    setData(null);
    fetch(src, { headers: { accept: "application/json" } })
      .then(async (res) => setData((await res.json()) as Loaded))
      .catch(() =>
        setData({ error: `The ${many} could not be loaded. Try again.` }),
      );
  };
  return (
    <>
      <button
        type="button"
        className="fz-countbtn"
        popoverTarget={`sc-${id}`}
        onClick={load}
        title={`Open the ${n === 1 ? noun : `${n} ${many}`}`}
        aria-label={heading.includes(n.toLocaleString("en-GB")) ? heading : `${n.toLocaleString("en-GB")}, ${heading}`}
        aria-haspopup="dialog"
        data-testid={testId}
      >
        {n.toLocaleString("en-GB")}
      </button>
      <div
        id={`sc-${id}`}
        popover="auto"
        role="dialog"
        aria-label={heading}
        className="fz-studypop si-studypop"
        data-testid="si-studypop"
      >
        {opened && (
          <>
            <div className="fz-studypop-head">
              <strong>{heading}</strong>
              <button
                type="button"
                className="secondary small"
                popoverTarget={`sc-${id}`}
                popoverTargetAction="hide"
              >
                Close
              </button>
            </div>
            {!data ? (
              <p className="small muted" role="status">Loading the {many}…</p>
            ) : "error" in data ? (
              <p className="small issue-warning" role="alert">{data.error}</p>
            ) : (
              <ul>
                {data.studies.map((st) => (
                  <li key={st.key}>
                    <StudyLinks links={st.links} />
                    {st.title ? ` ${st.title} ` : " "}
                    {st.note && <span className="muted small">({st.note})</span>}
                    {st.type && (
                      <span className="muted small">
                        ({st.type}
                        {st.phase ? `, ${st.phase}` : ""}; start{" "}
                        {st.start || "not given"}
                        {st.sponsor ? `; ${st.sponsor}` : ""}; {st.status})
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </>
  );
}
