import type { SecondaryUseContent } from "@demo-hub/content";
import { RegRefs } from "@/components/ehds/RegRef";
import { Gloss, type GlossEntry } from "@/components/primary-use/Gloss";
import type { Excerpt } from "@/lib/ehds";
import { ROLE_NAME } from "@/lib/secondary-use";

/**
 * The end-to-end workflow as a strip of steps: who acts, what it means for the hospital or the
 * researcher, and the legal time limit where the cited text sets one.
 */
export function WorkflowStrip({
  c,
  refs,
  g,
  compact = false,
  current,
}: {
  c: SecondaryUseContent;
  refs: Record<string, Excerpt>;
  g?: GlossEntry[];
  compact?: boolean;
  current?: string;
}) {
  return (
    <ol className={`su-flow${compact ? " su-flow-compact" : ""}`} data-testid="su-workflow">
      {c.workflow.map((s, i) => (
        <li key={s.id} className={`su-step${s.id === current ? " su-step-current" : ""}`} data-testid={`su-step-${s.id}`}>
          <span className="su-step-n">{i + 1}</span>
          <strong>{s.title}</strong>
          <span className="su-who">
            {s.who.map((w) => (
              <span key={w} className={`su-role su-role-${w}`}>
                {ROLE_NAME[w]}
              </span>
            ))}
          </span>
          {!compact && (
            <>
              <p className="su-step-line">
                <span className="su-step-who">Hospital</span>
                <Gloss text={s.hospital} g={g} />
              </p>
              <p className="su-step-line">
                <span className="su-step-who">Researcher</span>
                <Gloss text={s.researcher} g={g} />
              </p>
            </>
          )}
          {s.limit && (
            <span className="su-limit">
              within {s.limit.months} months{s.limit.extend ? ` (+${s.limit.extend})` : ""}
            </span>
          )}
          {!compact && <RegRefs ids={s.refs} map={refs} />}
        </li>
      ))}
    </ol>
  );
}
