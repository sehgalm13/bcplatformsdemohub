import { SyntheticLabel } from "@/components/charts/common";
import type { CategoryExample as Example, CxField } from "@/lib/category-model";

/**
 * One synthetic patient's data in one priority category: what the hospital's systems hold, the
 * assembled item by item with who registered it and when, the checks and the simulated hand-over.
 * Illustrative: not a product interface and not the European EHR exchange format.
 */
export function CategoryExample({ x, compact = false }: { x: Example; compact?: boolean }) {
  if (!x.available)
    return (
      <p className="muted pu-cx-empty" data-testid="cx-empty">
        {x.empty}
      </p>
    );
  const sysName = new Map(x.sources.map((s) => [s.system, s]));
  return (
    <div className={`pu-cx${compact ? " pu-cx-compact" : ""}`} data-testid="category-example" data-example={x.id}>
      <div className="pu-cx-col">
        <h3 className="pu-cx-h">In the hospital&apos;s systems</h3>
        {x.sources.map((s) => (
          <div key={s.system} className="pu-cx-src" data-testid={`cx-source-${s.system}`}>
            <p className="pu-cx-src-head">
              <strong>{s.name}</strong>{" "}
              <span className="small muted">
                {s.idLabel}: <code>{s.idValue}</code>
              </span>
            </p>
            <pre>{s.rows.join("\n")}</pre>
          </div>
        ))}
        {!compact && <p className="small muted">Each system keeps its own identifier, codes and date format. Linked to {x.patient.pseudonym}.</p>}
      </div>
      <div className="pu-cx-col pu-cx-doc">
        <h3 className="pu-cx-h">Assembled for exchange</h3>
        {x.groups.map((g) => (
          <section key={g.heading} className="pu-cx-group">
            <h4>{g.heading}</h4>
            <dl>
              {g.fields.map((f) => (
                <Field key={f.key} f={f} source={sysName.get(f.system)} compact={compact} pseudonym={x.patient.pseudonym} />
              ))}
            </dl>
          </section>
        ))}
      </div>
      {!compact && (
        <div className="pu-cx-col">
          <h3 className="pu-cx-h">Checks</h3>
          <ul className="ps-checks" data-testid="cx-checks">
            {x.checks.map((c) => (
              <li key={c.check} className={`ps-check-${c.status}`}>
                <strong>{c.check}</strong> <span className="small muted">{c.note}</span>
              </li>
            ))}
          </ul>
          <h3 className="pu-cx-h">Made available (simulated)</h3>
          <ol className="pu-cx-exchange" data-testid="cx-exchange">
            {x.exchange.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ol>
          <SyntheticLabel />
        </div>
      )}
    </div>
  );
}

function Field({ f, source, compact, pseudonym }: { f: CxField; source?: Example["sources"][number]; compact: boolean; pseudonym: string }) {
  return (
    <div className="pu-cx-field" data-testid={`cx-field-${f.key}`}>
      <dt>{f.label}</dt>
      <dd>
        {f.value}
        {!compact && (f.code || f.fromText) && (
          <span className="pu-cx-tags">
            {f.code && <span className="pu-cx-tag">coded</span>}
            {f.fromText && <span className="pu-cx-tag pu-cx-tag-text">from free text, signed</span>}
          </span>
        )}
        {!compact && (
          <details className="pu-cx-lineage">
            <summary>Where it came from</summary>
            <ol>
              <li>
                Recorded in {source?.name ?? f.system}: <code>{f.raw}</code>
              </li>
              {source && (
                <li>
                  Linked by {source.idLabel} <code>{source.idValue}</code> to {pseudonym}
                </li>
              )}
              {f.code && (
                <li>
                  Coded <code>{f.code.local}</code> → {f.code.standard ?? f.code.conceptId} ({f.code.name})
                </li>
              )}
              {f.author && (
                <li>
                  Registered by {f.author}, {f.at}
                </li>
              )}
            </ol>
          </details>
        )}
      </dd>
    </div>
  );
}
