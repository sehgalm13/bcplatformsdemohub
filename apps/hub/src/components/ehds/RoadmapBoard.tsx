import type { GapItem, ReadinessModel } from "@demo-hub/content";
import type { Excerpt } from "@/lib/ehds";
import { RegRefs } from "./RegRef";

const fmtDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** The phased roadmap: recommendations in Now / Next / Later, most urgent first. */
export function RoadmapBoard({ items, model, refs, limit }: { items: GapItem[]; model: ReadinessModel; refs: Record<string, Excerpt>; limit?: number }) {
  return (
    <div className="eh-roadmap" data-testid="roadmap-board">
      {model.horizons.map((h) => {
        const col = items.filter((i) => i.horizon === h.id);
        const shown = limit ? col.slice(0, limit) : col;
        return (
          <section key={h.id} className={`eh-roadmap-col eh-h-${h.id}`}>
            <header>
              <strong>{h.label}</strong> <span className="muted small">{h.text}</span>
              <span className="eh-count">{col.length}</span>
            </header>
            <ol>
              {shown.map((i) => (
                <li key={i.questionId}>
                  <span className="eh-item-domain">{i.domainName}</span>
                  <span>{i.recommendation}</span>
                  <span className="eh-item-meta">
                    Maturity {i.maturity} → target {i.target}
                    {i.milestone && <> · relevant from {fmtDate(i.milestone)}</>}
                  </span>
                  <RegRefs ids={i.refs} map={refs} />
                </li>
              ))}
              {limit && col.length > limit && <li className="muted small">and {col.length - limit} more</li>}
              {!col.length && <li className="muted small">Nothing in this horizon.</li>}
            </ol>
          </section>
        );
      })}
    </div>
  );
}

export { fmtDate };
