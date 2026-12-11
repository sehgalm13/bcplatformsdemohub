import { RegRefs } from "@/components/ehds/RegRef";
import { fmtDate } from "@/components/ehds/RoadmapBoard";
import { Gloss, type GlossEntry } from "./Gloss";
import type { Excerpt } from "@/lib/ehds";

/** Dates that shape a hospital's plan, each with the text it comes from. */
export function PuTimeline({
  items,
  refs,
  today,
  compact = false,
  g,
}: {
  items: { date: string; title: string; text: string; refs: string[] }[];
  refs: Record<string, Excerpt>;
  today: string;
  compact?: boolean;
  g?: GlossEntry[];
}) {
  const next = items.find((t) => t.date >= today)?.date;
  return (
    <ol className={`pu-timeline${compact ? " pu-timeline-compact" : ""}`} data-testid="pu-timeline">
      {items.map((t) => (
        <li key={t.date} className={t.date === next ? "pu-tl-next" : t.date < today ? "pu-tl-past" : ""}>
          <span className="pu-tl-date">{fmtDate(t.date)}</span>
          <div>
            <strong>{t.title}</strong>
            {!compact && (
              <p>
                <Gloss text={t.text} g={g} />
              </p>
            )}
            {!compact && <RegRefs ids={t.refs} map={refs} />}
          </div>
        </li>
      ))}
    </ol>
  );
}
