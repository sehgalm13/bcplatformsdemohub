/**
 * "EHDEN data partner: <entry>" on a row whose ROR organisation is on EHDEN's list (mapping to OMOP, per
 * EHDEN). The entry is named because a department on the list ("MEB Karolinska Institutet") is matched to
 * its parent organisation.
 */
export function EhdenBadge({ names }: { names?: string[] }) {
  if (!names?.length) return null;
  return (
    <span className="si-place small" data-testid="si-ehden">
      <span className="chip">EHDEN data partner</span> {names.slice(0, 2).join("; ")}
      {names.length > 2 ? ` and ${names.length - 2} more` : ""} <span className="muted">(mapping to OMOP, per EHDEN)</span>
    </span>
  );
}
