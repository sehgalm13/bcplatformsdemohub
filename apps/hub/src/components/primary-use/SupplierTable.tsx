import type { PrimaryUseContent, SupplierRow } from "@demo-hub/content";
import { fmtDate } from "@/components/ehds/RoadmapBoard";

/** Systems grouped by supplier: what is at stake with each, least settled first. */
export function SupplierTable({ rows, content }: { rows: SupplierRow[]; content: PrimaryUseContent }) {
  const status = new Map(content.supplier_statuses.map((s) => [s.id, s.name]));
  const short = new Map(content.categories.map((x) => [x.id, x.short]));
  if (!rows.length) return null;
  return (
    <table className="ev-table pu-suppliers" data-testid="supplier-table">
      <thead>
        <tr>
          <th scope="col">Supplier</th>
          <th scope="col">Systems</th>
          <th scope="col">EHDS plans</th>
          <th scope="col">Categories not yet connected</th>
          <th scope="col">Earliest date at stake</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.supplier || "none"} data-testid="supplier-row">
            <td>{r.supplier || <span className="muted">Not recorded</span>}</td>
            <td>{r.systems.map((s) => s.name).join(", ")}</td>
            <td>
              <span className={`pu-sup pu-sup-${r.status}`}>{status.get(r.status)}</span>
            </td>
            <td>{r.open.length ? r.open.map((x) => short.get(x)).join(", ") : <span className="muted">None</span>}</td>
            <td>{r.due ? fmtDate(r.due) : "–"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
