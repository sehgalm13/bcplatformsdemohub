import type { PrimaryUseContent, WorkPackage } from "@demo-hub/content";
import { RegRefs } from "@/components/ehds/RegRef";
import { fmtDate } from "@/components/ehds/RoadmapBoard";
import type { Excerpt } from "@/lib/ehds";

const STATUS_LABEL: Record<string, string> = { todo: "To do", "in-progress": "In progress", done: "Done" };

/**
 * The integration roadmap: one lane per due date (Article 105), packages in the order the work
 * happens (assess, decide, supplier, register, code, connect). `action` renders the status
 * control for editable roadmaps; without it the status is shown as text.
 */
export function RoadmapLanes({
  lanes,
  content,
  refs,
  action,
  limit,
  compact,
  detail,
}: {
  lanes: { due: string; packages: WorkPackage[] }[];
  content: PrimaryUseContent;
  refs: Record<string, Excerpt>;
  action?: (p: WorkPackage) => React.ReactNode;
  limit?: number;
  compact?: boolean;
  /** Repeat each step's explanation and helpers on every card (the printable report). */
  detail?: boolean;
}) {
  const owner = new Map(content.owners.map((o) => [o.id, o.name]));
  const cat = new Map(content.categories.map((c) => [c.id, c.short]));
  if (!lanes.length) return <p className="muted">No work packages: every applicable category is connected for exchange.</p>;
  return (
    <div className={`pu-lanes ${compact ? "pu-lanes-compact" : ""}`} data-testid="roadmap-lanes">
      {lanes.map((l) => {
        const shown = limit ? l.packages.slice(0, limit) : l.packages;
        const done = l.packages.filter((p) => p.status === "done").length;
        return (
          <section key={l.due} className="pu-lane">
            <header>
              <strong>Before {fmtDate(l.due)}</strong>
              <span className="muted small">
                {l.packages.length} packages{done ? ` · ${done} done` : ""}
              </span>
            </header>
            <ol>
              {shown.map((p) => (
                <li key={p.key} className={`pu-pkg pu-pkg-${p.status} pu-step-${p.step}`} data-testid={`pkg-${p.key}`}>
                  <div className="pu-pkg-head">
                    <span className="pu-pkg-step">{p.title}</span>
                    <span className="pu-pkg-owner">{owner.get(p.owners[0])}</span>
                  </div>
                  <p className="pu-pkg-what">
                    {p.step === "capability" ? (
                      <span className="pu-pkg-cap">Capability</span>
                    ) : (
                      <>
                        {p.system ? <strong>{p.system.name}: </strong> : null}
                        {p.categories.map((x) => cat.get(x)).join(", ")}
                      </>
                    )}
                  </p>
                  {detail && (
                    <>
                      <p className="small muted">{p.text}</p>
                      {p.owners.length > 1 && <p className="small muted">With: {p.owners.slice(1).map((o) => owner.get(o)).join(", ")}</p>}
                    </>
                  )}
                  {!compact && <RegRefs ids={p.refs} map={refs} />}
                  {!compact && <Delivers p={p} content={content} open={detail} />}
                  {action ? action(p) : p.status !== "todo" && <span className={`pu-status pu-status-${p.status}`}>{STATUS_LABEL[p.status]}</span>}
                </li>
              ))}
              {limit && l.packages.length > limit && <li className="muted small">and {l.packages.length - limit} more</li>}
            </ol>
          </section>
        );
      })}
    </div>
  );
}

/** What a package delivers and when it counts as done (the report shows it open). */
function Delivers({ p, content, open }: { p: WorkPackage; content: PrimaryUseContent; open?: boolean }) {
  const step = p.step === "capability" ? null : content.steps.find((s) => s.id === p.step);
  const items = step ? step.deliverables : ["The capability in place in the hospital's systems", "Evidence for it, such as a test result or the supplier's written statement"];
  const done = step ? step.done_when : "The capability is assessed again and recorded as Yes.";
  const body = (
    <>
      <ul>
        {items.map((d) => (
          <li key={d}>{d}</li>
        ))}
      </ul>
      <p className="small">
        <strong>Done when:</strong> {done}
      </p>
    </>
  );
  if (open) return <div className="pu-deliv pu-deliv-open">{body}</div>;
  return (
    <details className="pu-deliv" data-testid={`deliv-${p.key}`}>
      <summary>What it delivers</summary>
      {body}
    </details>
  );
}

export { STATUS_LABEL };
