import type { Why } from "@/lib/ranking";
import { StudyLinks } from "./StudyLinks";

/** The studies that put a hospital where it stands, each with the words it shares with the protocol's criteria. */
export function RankWhy({ why, customer, first }: { why: Why; customer: string; /** Only so many studies. */ first?: number }) {
  return (
    <div className="rk-why" data-testid="rk-why">
      <p>
        <strong>
          Rank {why.place.toLocaleString("en-GB")} of {why.of.toLocaleString("en-GB")}
        </strong>
        {why.tied > 0 && `, shared with ${why.tied.toLocaleString("en-GB")} whose studies are equally close`}
        {why.own > 0 && (
          <>
            {" · "}
            {why.own} {why.own === 1 ? "study" : "studies"} for {customer}
          </>
        )}
      </p>
      <ol>
        {why.studies.slice(0, first).map((s) => (
          <li key={s.key}>
            <StudyLinks links={s.links} /> {s.title}
            {s.start && <span className="muted"> ({s.start.slice(0, 4)})</span>}
            <span className="rk-words">{s.words === null ? "Not on ClinicalTrials.gov, so not compared" : s.words.length ? `In both: ${s.words.join(", ")}` : "Few words in common"}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
