"use client";

import { useEffect, useState, type ReactNode } from "react";

/** A table row that opens in place: its details stand in a row of their own under it. A link to `#<id>` opens it. */
export function FoldRow({ id, label, cells, span, testId, children }: { id: string; /** What the row is, for the button that opens it. */ label: string; /** The row's cells, after the button. */ cells: ReactNode; span: number; testId?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const look = () => location.hash === `#${id}` && setOpen(true);
    look();
    window.addEventListener("hashchange", look);
    return () => window.removeEventListener("hashchange", look);
  }, [id]);
  return (
    <>
      <tr id={id} className="ff-row" data-open={open ? "" : undefined} data-testid={testId} onClick={(e) => !(e.target as Element).closest("a, button, input, select, [role=button]") && setOpen(!open)}>
        <td className="ff-open">
          <button type="button" className="ff-button" aria-expanded={open} aria-controls={`${id}-more`} aria-label={`${open ? "Close" : "Open"} ${label}`} onClick={() => setOpen(!open)}>
            <span aria-hidden="true">›</span>
          </button>
        </td>
        {cells}
      </tr>
      {/* In the page also while closed, so what it holds can be searched and tested; its fields keep what was typed. */}
      <tr id={`${id}-more`} className="ff-more" hidden={!open}>
        <td colSpan={span + 1}>
          <div className="ff-body">{children}</div>
        </td>
      </tr>
    </>
  );
}
