"use client";

import { useState } from "react";
import { columnHint, shownCell, type SnapTable } from "@/lib/saved-search-model";
import { InfoTip } from "./Info";

const FIRST = 25;
const nf = (n: number) => n.toLocaleString("en-GB");

/** The tables of a saved search, one at a time, as they were when it was saved. */
export function SnapTables({ tables }: { tables: SnapTable[] }) {
  const [open, setOpen] = useState(0);
  const [all, setAll] = useState(false);
  const t = tables[open];
  if (!t) return null;
  const rows = all ? t.rows : t.rows.slice(0, FIRST);
  return (
    <div className="ss-tables">
      {tables.length > 1 && (
        <div className="ss-tabs" role="tablist" aria-label="Results">
          {tables.map((x, i) => (
            <button
              key={x.id}
              type="button"
              role="tab"
              id={`ss-tab-${x.id}`}
              aria-selected={i === open}
              aria-controls="ss-panel"
              onClick={() => {
                setOpen(i);
                setAll(false);
              }}
            >
              {x.title} <span>{nf(x.total)}</span>
            </button>
          ))}
        </div>
      )}
      <div className="card" id="ss-panel" role={tables.length > 1 ? "tabpanel" : undefined} aria-labelledby={tables.length > 1 ? `ss-tab-${t.id}` : undefined}>
        <p className="small muted ss-order">
          {t.total > t.rows.length ? `The first ${nf(t.rows.length)} of ${nf(t.total)}` : `All ${nf(t.total)}`}, {t.order}
        </p>
        <div className="table-scroll">
          <table data-testid={`ss-table-${t.id}`}>
            <thead>
              <tr>
                {t.columns.map((c) => (
                  <th key={c.label} scope="col" className={c.num ? "ss-num" : undefined}>
                    {c.label}
                    {columnHint(c.label) && (
                      <>
                        {" "}
                        <InfoTip title={c.label} text={columnHint(c.label)} testid="ss-column-i" />
                      </>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  {r.map((c, j) => {
                    const said = shownCell(t.columns[j]?.label ?? "", c);
                    const inner =
                      typeof c === "object" && c.href ? (
                        <a href={c.href} target="_blank" rel="noreferrer">
                          {c.t}
                        </a>
                      ) : said.title ? (
                        <span className={said.tick ? "ss-tick" : undefined} title={said.title} aria-label={said.title}>
                          {said.t}
                        </span>
                      ) : (
                        said.t
                      );
                    const cls = t.columns[j]?.num ? "ss-num" : undefined;
                    return j === 0 ? (
                      <th key={j} scope="row">
                        {inner}
                      </th>
                    ) : (
                      <td key={j} className={cls}>
                        {inner || <span className="muted">–</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {t.rows.length > rows.length && (
          <button type="button" className="secondary ss-more" onClick={() => setAll(true)} data-testid="ss-more">
            Show all {nf(t.rows.length)}
          </button>
        )}
      </div>
    </div>
  );
}
