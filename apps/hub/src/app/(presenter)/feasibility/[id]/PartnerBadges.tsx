import type { PartnerMark } from "@/lib/partner-match-model";

/** A row's marks against BC Platforms' partner lists (internal), each with what it is based on as its tooltip. */
export function PartnerBadges({ marks, block }: { marks: PartnerMark[] | undefined; block?: boolean }) {
  if (!marks?.length) return null;
  const Tag = block ? "div" : "span";
  return (
    <Tag className={block ? "fz-pmarks" : "fz-pmarks fz-pmarks-inline"}>
      {marks.map((m) => (
        <span key={m.text} className={`fz-pmark fz-pmark-${m.kind}`} title={m.title} data-testid={`fz-pmark-${m.kind}`}>
          {m.text}
        </span>
      ))}
    </Tag>
  );
}
