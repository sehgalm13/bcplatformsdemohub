import { InfoTip } from "@/components/sites/Info";

/** Next steps as rows of action, owner and date (empty rows are skipped when saving). */
export function NextStepRows({ saved, readonly }: { saved: { action: string; owner: string; date: string }[]; readonly: boolean }) {
  const empty = readonly ? (saved.length ? 0 : 1) : Math.max(3 - saved.length, 2);
  const rows = [...saved, ...Array.from({ length: empty }, () => ({ action: "", owner: "", date: "" }))].slice(0, 12);
  return (
    <fieldset className="fz-ns" data-testid="fz-next-steps">
      <legend>
        Next steps <InfoTip title="Next steps" text="What happens next, who does it and by when. Empty rows are left out." />
      </legend>
      <div className="fz-ns-grid">
        <span className="small muted">Action</span>
        <span className="small muted">Owner</span>
        <span className="small muted">Date</span>
        {rows.map((r, i) => (
          <div key={i} className="fz-ns-row">
            <input name="ns_action" defaultValue={r.action} maxLength={500} disabled={readonly} aria-label={`Next step ${i + 1}: action`} placeholder={i === 0 ? "e.g. Visit the three hospitals that would take part" : ""} />
            <input name="ns_owner" defaultValue={r.owner} maxLength={200} disabled={readonly} aria-label={`Next step ${i + 1}: owner`} placeholder={i === 0 ? "e.g. BC Platforms" : ""} />
            <input name="ns_date" defaultValue={r.date} maxLength={100} disabled={readonly} aria-label={`Next step ${i + 1}: date`} placeholder={i === 0 ? "e.g. January 2027" : ""} />
          </div>
        ))}
      </div>
    </fieldset>
  );
}
