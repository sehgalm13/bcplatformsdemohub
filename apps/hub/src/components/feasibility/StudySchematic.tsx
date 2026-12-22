import Link from "next/link";
import { GROUP_ROLE_LABEL, WINDOW_LABEL, place, type FlowBox, type Schematic, type TimelineRow, type WindowKind } from "@/lib/study-summary-model";

/**
 * The study schematic, drawn by the hub from the checked design parts and the criteria: the flow (data and
 * period, inclusion, exclusion, index date, groups, outcomes) and a timeline of the windows around the index
 * date. Missing parts are drawn as missing (dashed amber), never filled in. A table view gives the same content.
 */

const KIND_COLOUR: Record<WindowKind, string> = {
  lookback: "var(--bc-chart-series-1)",
  washout: "var(--bc-chart-series-7)",
  exposure: "var(--bc-chart-series-2)",
  follow_up: "var(--bc-chart-series-3)",
  outcome: "var(--bc-chart-series-6)",
  grace: "var(--bc-chart-series-5)",
  other: "var(--bc-color-muted)",
};
const GROUP_COLOURS = ["var(--bc-chart-series-1)", "var(--bc-chart-series-2)", "var(--bc-chart-series-3)", "var(--bc-chart-series-7)", "var(--bc-chart-series-5)", "var(--bc-chart-series-6)"];
const MISSING = "var(--bc-chart-series-4)";

function ItemLink({ studyId, box, children }: { studyId: string; box: FlowBox; children: React.ReactNode }) {
  return box.itemId ? (
    <Link href={`/feasibility/${studyId}?tab=criteria&view=all#item-${box.itemId}`} title={box.quote ? `Protocol: "${box.quote}"` : undefined}>
      {children}
    </Link>
  ) : (
    <span title={box.quote ? `Protocol: "${box.quote}"` : undefined}>{children}</span>
  );
}

function Missing({ what }: { what: string }) {
  return (
    <div className="fz-flow-box fz-flow-missing" data-testid="fz-flow-missing">
      <span className="fz-flow-label">{what}</span>
      <span>Not stated in the protocol</span>
    </div>
  );
}

const LIST_MAX = 6;
function CriteriaBox({ studyId, label, boxes, sign }: { studyId: string; label: string; boxes: FlowBox[]; sign: string }) {
  return (
    <div className={`fz-flow-box fz-flow-${sign === "−" ? "excl" : "incl"}`}>
      <span className="fz-flow-label">
        {sign} {label} ({boxes.length})
      </span>
      {boxes.length ? (
        <ul>
          {boxes.slice(0, LIST_MAX).map((b, i) => (
            <li key={i}>
              <ItemLink studyId={studyId} box={b}>
                {b.text}
              </ItemLink>
            </li>
          ))}
          {boxes.length > LIST_MAX && <li className="muted">and {boxes.length - LIST_MAX} more (Criteria step)</li>}
        </ul>
      ) : (
        <span className="muted">None</span>
      )}
    </div>
  );
}

const Arrow = () => <div className="fz-flow-arrow" aria-hidden="true" />;

export function StudyFlow({ studyId, s }: { studyId: string; s: Schematic }) {
  return (
    <div className="fz-flow" data-testid="fz-flow" aria-label="Who is in the study, step by step">
      <div className="fz-flow-row">
        {s.source ? (
          <div className="fz-flow-box">
            <span className="fz-flow-label">Data</span>
            <ItemLink studyId={studyId} box={s.source}>
              {s.source.text}
            </ItemLink>
          </div>
        ) : (
          <Missing what="Data" />
        )}
        {s.period ? (
          <div className="fz-flow-box">
            <span className="fz-flow-label">Study period</span>
            <ItemLink studyId={studyId} box={s.period}>
              {s.period.text}
            </ItemLink>
          </div>
        ) : (
          <Missing what="Study period" />
        )}
      </div>
      <Arrow />
      <CriteriaBox studyId={studyId} label="Inclusion criteria" boxes={s.inclusion} sign="+" />
      <Arrow />
      <CriteriaBox studyId={studyId} label="Exclusion criteria" boxes={s.exclusion} sign="−" />
      <Arrow />
      {s.index ? (
        <div className="fz-flow-box fz-flow-index">
          <span className="fz-flow-label">Index date (time zero)</span>
          <ItemLink studyId={studyId} box={s.index}>
            {s.index.text}
          </ItemLink>
        </div>
      ) : (
        <Missing what="Index date (time zero)" />
      )}
      <Arrow />
      {s.groups.length ? (
        <div className="fz-flow-row fz-flow-groups" data-testid="fz-flow-groups">
          {s.groups.map((g, i) => (
            <div key={i} className="fz-flow-box fz-flow-group" style={{ borderTopColor: GROUP_COLOURS[i % GROUP_COLOURS.length] }}>
              <span className="fz-flow-label">{GROUP_ROLE_LABEL[g.role]}</span>
              <strong>
                <ItemLink studyId={studyId} box={g}>
                  {g.text}
                </ItemLink>
              </strong>
              {g.detail && <span className="small">{g.detail}</span>}
            </div>
          ))}
        </div>
      ) : (
        <Missing what="Cohorts, arms or comparators" />
      )}
      <Arrow />
      {s.outcomes.length ? (
        <div className="fz-flow-box fz-flow-outcomes">
          <span className="fz-flow-label">Outcomes</span>
          <ul>
            {s.outcomes.map((o, i) => (
              <li key={i}>
                <ItemLink studyId={studyId} box={o}>
                  {o.text}
                </ItemLink>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <Missing what="Outcomes" />
      )}
    </div>
  );
}

const W = 720;
const LABEL_W = 210;
const PAD = 30;
const ROW_H = 44;
const TOP = 34;

/** Bound labels short enough for the label column (the table gives them in full). */
const brief = (label: string) => (label === "index date" ? "index" : label === "until an event (open)" ? "open end" : label === "any time before" ? "any time" : label);
const short = (label: string) => label.replace(/ before$/, "").replace(/ after$/, "");
const tickLabel = (r: TimelineRow, side: "from" | "to") => {
  const b = r[side];
  if (b.days === null || b.days === 0) return "";
  return `${b.days < 0 ? "−" : "+"}${short(b.label)}`;
};

export function StudyTimeline({ s }: { s: Schematic }) {
  const rows = s.rows.filter((r) => !r.otherAnchor);
  const others = s.rows.filter((r) => r.otherAnchor);
  if (!rows.length && !others.length) {
    return (
      <p className="fz-flow-missing fz-timeline-empty" data-testid="fz-timeline-empty">
        The protocol states no time windows around the index date (no look-back, washout or follow-up), so there is no timeline to draw.
      </p>
    );
  }
  const innerW = W - LABEL_W - PAD * 2;
  const x = (days: number) => LABEL_W + PAD + innerW * place(days, s.before, s.after);
  const x0 = x(0);
  const H = TOP + rows.length * ROW_H + 34;
  const ticks: { x: number; label: string }[] = [];
  for (const r of rows)
    for (const side of ["from", "to"] as const) {
      const d = r[side].days;
      const l = tickLabel(r, side);
      if (d !== null && l && !ticks.some((t) => Math.abs(t.x - x(d)) < 56)) ticks.push({ x: x(d), label: l });
    }
  return (
    <figure className="fz-timeline" data-testid="fz-timeline">
      {rows.length > 0 && (
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Time windows around the index date" style={{ width: "100%", height: "auto", maxWidth: W }}>
          <defs>
            <marker id="fz-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill="var(--bc-color-muted)" />
            </marker>
          </defs>
          <line x1={LABEL_W + PAD} x2={W - PAD} y1={H - 24} y2={H - 24} stroke="var(--bc-chart-axis)" />
          <line x1={x0} x2={x0} y1={TOP - 14} y2={H - 20} stroke="var(--bc-color-ink)" strokeWidth={2} />
          <text x={x0} y={TOP - 18} textAnchor="middle" fontSize={12} fontWeight={700} fill="var(--bc-color-ink)">
            Index date
          </text>
          {ticks.map((t, i) => (
            <g key={i}>
              <line x1={t.x} x2={t.x} y1={H - 28} y2={H - 20} stroke="var(--bc-chart-axis)" />
              <text x={t.x} y={H - 6} textAnchor={t.x > W - PAD - 30 ? "end" : t.x < LABEL_W + PAD + 30 ? "start" : "middle"} fontSize={11} fill="var(--bc-color-muted)">
                {t.label}
              </text>
            </g>
          ))}
          {rows.map((r, i) => {
            const y = TOP + i * ROW_H + 8;
            const colour = KIND_COLOUR[r.kind];
            const fx = r.from.days !== null ? x(r.from.days) : r.from.open ? LABEL_W + PAD : null;
            const tx = r.to.days !== null ? x(r.to.days) : r.to.open ? W - PAD : null;
            const stub = 44;
            const a = fx ?? (tx !== null ? Math.max(LABEL_W + PAD, tx - stub) : x0 - stub / 2);
            const b = tx ?? (fx !== null ? Math.min(W - PAD, fx + stub) : x0 + stub / 2);
            const solidA = fx ?? b;
            const solidB = tx ?? a;
            return (
              <g key={i} data-testid="fz-timeline-row">
                <title>{`${r.label}: from ${r.from.label} to ${r.to.label}. Protocol: "${r.quote}"`}</title>
                <text x={LABEL_W - 6} y={y + 10} textAnchor="end" fontSize={13} fontWeight={600} fill="var(--bc-color-ink)">
                  {r.label.length > 28 ? `${r.label.slice(0, 27)}…` : r.label}
                </text>
                <text x={LABEL_W - 6} y={y + 25} textAnchor="end" fontSize={11} fill={r.from.label === "not stated" || r.to.label === "not stated" ? "var(--bc-color-roadmap)" : "var(--bc-color-muted)"}>
                  {brief(r.from.label)} → {brief(r.to.label)}
                </text>
                {fx !== null && tx !== null ? (
                  Math.abs(tx - fx) < 3 ? (
                    <path d={`M${fx},${y + 2} l7,7 l-7,7 l-7,-7 z`} fill={colour} />
                  ) : (
                    <rect x={Math.min(fx, tx)} y={y + 3} width={Math.abs(tx - fx)} height={14} rx={3} fill={colour} opacity={0.85} />
                  )
                ) : (
                  <>
                    {fx !== null || tx !== null ? (
                      <rect x={Math.min(solidA, solidB)} y={y + 3} width={Math.max(2, Math.abs(solidB - solidA))} height={14} rx={3} fill={colour} opacity={0.85} />
                    ) : null}
                    <rect x={Math.min(a, b)} y={y + 3} width={Math.abs(b - a)} height={14} rx={3} fill="none" stroke={MISSING} strokeWidth={2} strokeDasharray="4 3" />
                  </>
                )}
                {r.from.open && <line x1={LABEL_W + PAD + 10} x2={LABEL_W + PAD} y1={y + 10} y2={y + 10} stroke="var(--bc-color-muted)" strokeWidth={2} markerEnd="url(#fz-arrow)" />}
                {r.to.open && <line x1={W - PAD - 10} x2={W - PAD} y1={y + 10} y2={y + 10} stroke="var(--bc-color-muted)" strokeWidth={2} markerEnd="url(#fz-arrow)" />}
              </g>
            );
          })}
        </svg>
      )}
      <figcaption className="small muted">
        Each side of the index date is scaled to its furthest stated point, so lengths compare within a side, not across it. An arrow means open-ended (&quot;any time before&quot;, &quot;until death or the end of data&quot;); a dashed amber outline means the protocol does not state that end.
        {others.length > 0 && ` ${others.length} window${others.length === 1 ? " is" : "s are"} counted from another date and listed in the table only.`}
      </figcaption>
    </figure>
  );
}

export function SchematicTable({ s }: { s: Schematic }) {
  return (
    <details className="fz-schematic-table" data-testid="fz-schematic-table">
      <summary>Show the schematic as a table</summary>
      <table>
        <thead>
          <tr>
            <th>Part</th>
            <th>What the protocol states</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Design</td>
            <td>{s.shapeLabel}</td>
          </tr>
          <tr>
            <td>Data</td>
            <td>{s.source?.text ?? "Not stated"}</td>
          </tr>
          <tr>
            <td>Study period</td>
            <td>{s.period?.text ?? "Not stated"}</td>
          </tr>
          <tr>
            <td>Inclusion criteria</td>
            <td>{s.inclusion.map((b) => b.text).join("; ") || "None"}</td>
          </tr>
          <tr>
            <td>Exclusion criteria</td>
            <td>{s.exclusion.map((b) => b.text).join("; ") || "None"}</td>
          </tr>
          <tr>
            <td>Index date</td>
            <td>{s.index?.text ?? "Not stated"}</td>
          </tr>
          {s.groups.map((g, i) => (
            <tr key={`g${i}`}>
              <td>{GROUP_ROLE_LABEL[g.role]}</td>
              <td>
                {g.text}
                {g.detail ? `: ${g.detail}` : ""}
              </td>
            </tr>
          ))}
          <tr>
            <td>Outcomes</td>
            <td>{s.outcomes.map((o) => o.text).join("; ") || "Not stated"}</td>
          </tr>
        </tbody>
      </table>
      {s.rows.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Window</th>
              <th>From</th>
              <th>To</th>
              <th>Counted from</th>
              <th>Protocol&apos;s words</th>
            </tr>
          </thead>
          <tbody>
            {s.rows.map((r, i) => (
              <tr key={i}>
                <td>
                  {r.label} <span className="muted small">({WINDOW_LABEL[r.kind].toLowerCase()})</span>
                </td>
                <td>{r.from.label}</td>
                <td>{r.to.label}</td>
                <td>{r.relativeTo}</td>
                <td className="small">&ldquo;{r.quote}&rdquo;</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </details>
  );
}
