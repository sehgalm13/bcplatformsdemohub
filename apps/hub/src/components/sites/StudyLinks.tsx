import type { StudyLink } from "@/lib/site-intel-model";

/** A study's registry numbers: each a link to its registry's page, or plain text with the reason on hover when it is not linked. */
export function StudyLinks({ links }: { links: StudyLink[] }) {
  return (
    <>
      {links.map((l, k) => (
        <span key={l.label}>
          {k > 0 && " · "}
          {l.href ? (
            <a href={l.href} target="_blank" rel="noreferrer">
              {l.label}
            </a>
          ) : (
            <span className="muted si-unlinked" title={l.note} data-testid="si-unlinked">
              {l.label}
            </span>
          )}
        </span>
      ))}
    </>
  );
}
