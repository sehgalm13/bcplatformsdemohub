import Link from "next/link";
import type { CategoryCoverage, PrimaryUseContent } from "@demo-hub/content";
import { fmtDate } from "@/components/ehds/RoadmapBoard";

/**
 * Where each priority category stands in each system that holds it (rows: categories; columns:
 * systems). One sequential hue: darker = closer to "connected for exchange". The last column is
 * the category's status: its lowest level across holders (the bottleneck).
 */
const RAMP = ["var(--bc-chart-seq-100)", "var(--bc-chart-seq-300)", "var(--bc-chart-seq-500)", "var(--bc-chart-seq-700)"];
const ink = (l: number) => (l >= 2 ? "var(--bc-chart-on-fill-light)" : "var(--bc-color-ink)");

export function LevelCell({ level, levels, small }: { level: number | null | undefined; levels: PrimaryUseContent["levels"]; small?: boolean }) {
  if (level === undefined) return <span className="pu-cell pu-cell-none" aria-label="Not held">·</span>;
  if (level === null)
    return (
      <span className="pu-cell pu-cell-unknown" title="Not assessed yet">
        ?
      </span>
    );
  const l = levels.find((x) => x.level === level)!;
  return (
    <span className="pu-cell" style={{ background: RAMP[level], color: ink(level) }} title={`${level} ${l.name}`}>
      {level}
      {!small && <span className="pu-cell-name"> {l.name}</span>}
    </span>
  );
}

export function CoverageMatrix({
  coverage,
  systems,
  levels,
  compact,
  linkCategories = true,
}: {
  coverage: CategoryCoverage[];
  systems: { key: string; name: string }[];
  levels: PrimaryUseContent["levels"];
  compact?: boolean;
  /** Each category opens its page (off in slides and the printable report). */
  linkCategories?: boolean;
}) {
  const shown = systems.filter((s) => coverage.some((c) => c.holders.some((h) => h.key === s.key)));
  return (
    <figure className={`pu-matrix ${compact ? "pu-matrix-compact" : ""}`} data-testid="coverage-matrix">
      <div className="pu-matrix-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Priority category</th>
              <th scope="col">Due</th>
              {shown.map((s) => (
                <th key={s.key} scope="col" className="pu-sys">
                  {s.name}
                </th>
              ))}
              <th scope="col" className="pu-status-col">
                Status (lowest)
              </th>
            </tr>
          </thead>
          <tbody>
            {coverage.map((c) => (
              <tr key={c.id} className={c.applicable ? "" : "pu-na"} data-testid={`coverage-${c.id}`}>
                <th scope="row">
                  {linkCategories ? <Link href={`/ehds/primary-use/categories/${c.id}`}>{compact ? c.short : c.name}</Link> : compact ? c.short : c.name}
                </th>
                <td className="pu-due">{c.applicable ? fmtDate(c.due) : "Not applicable"}</td>
                {shown.map((s) => {
                  const h = c.holders.find((x) => x.key === s.key);
                  return (
                    <td key={s.key} className="pu-c">
                      {c.applicable ? <LevelCell level={h ? h.level : undefined} levels={levels} small /> : null}
                    </td>
                  );
                })}
                <td className="pu-status-col">
                  {!c.applicable ? (
                    <span className="muted small">·</span>
                  ) : c.holders.length === 0 ? (
                    <span className="pu-flag">No system holds it</span>
                  ) : c.status === null ? (
                    <LevelCell level={null} levels={levels} />
                  ) : (
                    <>
                      <LevelCell level={c.status} levels={levels} small={compact} />
                      {c.notAssessed > 0 && <span className="small muted"> · {c.notAssessed} not assessed</span>}
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <figcaption className="pu-legend">
        {levels.map((l) => (
          <span key={l.level}>
            <LevelCell level={l.level} levels={levels} small /> {l.name}
          </span>
        ))}
        <span>
          <LevelCell level={null} levels={levels} small /> Not assessed
        </span>
        <span>
          <LevelCell level={undefined} levels={levels} small /> Not held
        </span>
      </figcaption>
    </figure>
  );
}
