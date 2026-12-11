import type { ReactNode } from "react";
import { RegRefs } from "@/components/ehds/RegRef";
import { fmtDate } from "@/components/ehds/RoadmapBoard";
import type { Excerpt } from "@/lib/ehds";
import { Gloss, type GlossEntry } from "./Gloss";
import type { CapabilityStatus } from "@demo-hub/content";

const LEVEL_NAME: Record<string, string> = { no: "No", partly: "Partly", yes: "Yes" };

/** A capability's status as a chip: yes / partly / no / not assessed. */
export function CapabilityChip({ level }: { level: CapabilityStatus["level"] }) {
  return <span className={`pu-capchip pu-capchip-${level ?? "unknown"}`}>{level ? LEVEL_NAME[level] : "Not assessed"}</span>;
}

/**
 * What the hospital's systems will need to support, by group. Each capability is a question about
 * practice with the cited text; with `showStatus`, its status for one roadmap; `control` renders an
 * editor per capability (client roadmaps).
 */
export function CapabilityBoard({
  items,
  groups,
  owners,
  refs,
  showStatus = false,
  control,
  compact = false,
  g: gloss,
}: {
  items: CapabilityStatus[];
  groups: { id: string; name: string }[];
  owners: Record<string, string>;
  refs: Record<string, Excerpt>;
  showStatus?: boolean;
  control?: (c: CapabilityStatus) => ReactNode;
  compact?: boolean;
  g?: GlossEntry[];
}) {
  return (
    <div className={`pu-caps${compact ? " pu-caps-compact" : ""}`} data-testid="capability-board">
      {groups.map((g) => {
        const list = items.filter((x) => x.group === g.id);
        if (!list.length) return null;
        return (
          <section key={g.id} className="pu-capgroup">
            <h3>{g.name}</h3>
            <ul>
              {list.map((x) => (
                <li key={x.id} className="pu-cap" data-testid={`cap-${x.id}`}>
                  <div className="pu-cap-head">
                    <strong>{x.title}</strong>
                    {showStatus && <CapabilityChip level={x.level} />}
                  </div>
                  {!compact && (
                    <p>
                      <Gloss text={x.question} g={gloss} />
                    </p>
                  )}
                  {!compact && (
                    <div className="small muted pu-cap-meta">
                      Lead: {owners[x.owners[0]]} · from {fmtDate(x.due)} <RegRefs ids={x.refs} map={refs} />
                    </div>
                  )}
                  {control?.(x)}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
