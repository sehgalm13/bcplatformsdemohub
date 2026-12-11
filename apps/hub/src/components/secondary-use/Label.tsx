import { SyntheticLabel } from "@/components/charts/common";
import type { LabelElement, LabelStatus } from "@/lib/secondary-use-model";

const STATUS: Record<LabelStatus, string> = { ok: "From the data", flag: "Gap", declared: "Declared by the hospital", "not-assessed": "Not assessed" };

/** One element's overall state: a gap anywhere wins, then not assessed, then declared. */
export function elementState(e: LabelElement): LabelStatus {
  const s = e.items.map((i) => i.status);
  if (s.includes("flag")) return "flag";
  if (s.every((x) => x === "declared")) return "declared";
  if (s.includes("not-assessed")) return "not-assessed";
  return "ok";
}

/**
 * The data quality and utility label: the six elements of Article 78(3), each item computed from
 * the data, declared by the hospital, or marked not assessed. Illustrative layout: the visual
 * characteristics are set by implementing acts (Article 78(6)).
 */
export function QualityLabel({ elements, compact = false }: { elements: LabelElement[]; compact?: boolean }) {
  return (
    <figure className={`su-label${compact ? " su-label-compact" : ""}`} data-testid="quality-label">
      <div className="su-label-strip" aria-hidden="true">
        {elements.map((e) => (
          <span key={e.point} className={`su-seg su-seg-${elementState(e)}`} title={`(${e.point}) ${e.name}: ${STATUS[elementState(e)]}`}>
            {e.point}
          </span>
        ))}
      </div>
      <div className="su-label-grid">
        {elements.map((e) => (
          <section key={e.point} className="su-el" data-testid={`label-${e.point}`} data-state={elementState(e)}>
            <h4>
              ({e.point}) {e.name}
            </h4>
            <ul>
              {e.items.map((i) => (
                <li key={i.label} className={`su-item su-item-${i.status}`}>
                  <span className="su-item-label">{i.label}</span>
                  <span className="su-item-value">{i.value}</span>
                  {!compact && i.status !== "ok" && <span className={`su-tag su-tag-${i.status}`}>{STATUS[i.status]}</span>}
                </li>
              ))}
            </ul>
            {!compact && <p className="small muted">{e.how}</p>}
          </section>
        ))}
      </div>
      <figcaption className="pu-legend">
        <span>
          <span className="su-seg su-seg-ok">·</span> From the data
        </span>
        <span>
          <span className="su-seg su-seg-flag">·</span> Gap
        </span>
        <span>
          <span className="su-seg su-seg-declared">·</span> Declared by the hospital
        </span>
        <span>
          <span className="su-seg su-seg-not-assessed">·</span> Not assessed
        </span>
        <SyntheticLabel />
      </figcaption>
    </figure>
  );
}

/** A short form of the label for slides: the six elements with their state, and the gaps by name. */
export function LabelSummary({ elements }: { elements: LabelElement[] }) {
  const gaps = elements.flatMap((e) => e.items.filter((i) => i.status === "flag").map((i) => ({ point: e.point, ...i })));
  return (
    <div className="su-label-summary" data-testid="label-summary">
      <ol className="su-label-row">
        {elements.map((e) => (
          <li key={e.point} className={`su-seg su-seg-${elementState(e)}`} data-state={elementState(e)}>
            <span className="su-seg-point">({e.point})</span> {e.name}
            <span className="su-seg-state">{STATUS[elementState(e)]}</span>
          </li>
        ))}
      </ol>
      {gaps.length > 0 && (
        <p className="small su-gap">
          Gaps: {gaps.map((x) => `${x.label.replace("Completeness: ", "")} ${x.value}`).join(" · ")}
        </p>
      )}
    </div>
  );
}
