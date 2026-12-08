import type { Excerpt } from "@/lib/ehds";

/**
 * A citation: the article reference, opening to the verbatim text and its Official Journal source.
 * The hub never paraphrases a legal obligation; it shows the cited text.
 */
export function RegRef({ e }: { e: Excerpt | undefined }) {
  if (!e) return null;
  return (
    <details className="eh-ref" data-testid="reg-ref">
      <summary title={`${e.sourceShort}, ${e.ref}`}>{e.source === "aiact" ? `AI Act ${e.ref}` : e.ref}</summary>
      <div className="eh-ref-body">
        <p className="eh-ref-title">
          {e.ref}: {e.title}
        </p>
        <blockquote>{e.text}</blockquote>
        <p className="small muted">
          {e.sourceShort} ({e.oj}).{" "}
          <a href={e.url} target="_blank" rel="noopener noreferrer">
            Official text on EUR-Lex
          </a>
        </p>
      </div>
    </details>
  );
}

export function RegRefs({ ids, map }: { ids: string[]; map: Record<string, Excerpt> }) {
  if (!ids.length) return null;
  return (
    <span className="eh-refs">
      {ids.map((id) => (
        <RegRef key={id} e={map[id]} />
      ))}
    </span>
  );
}
