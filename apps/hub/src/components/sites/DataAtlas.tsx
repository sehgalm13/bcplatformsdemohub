"use client";

import Link from "next/link";
import { addRwdToShortlist } from "@/app/(presenter)/sites/shortlists/actions";
import { EhdenBadge } from "@/app/(presenter)/sites/EhdenBadge";
import { ErnBadge } from "@/app/(presenter)/sites/ErnBadge";
import { PartnerBadges } from "@/components/partners/PartnerBadges";
import type { ErnBadgeInfo } from "@/lib/ern-model";
import type { PartnerMark } from "@/lib/partner-match-model";
import { DATA_LOOK, type DataItem, type HeldIn } from "@/lib/rwd-map-model";
import type { StudyListItem } from "@/lib/site-intel-model";
import { KeepOne } from "./KeepForm";
import { Atlas, Latest, useDetails, type AtlasFrame, type AtlasLists, type Keeping } from "./SiteAtlas";
import { StudyCount } from "./StudyCount";

const nf = (n: number) => n.toLocaleString("en-GB");
const LATEST = 5;

/** A number of an institution's records that opens exactly those records. */
export function RecordCount({ n, name, inst, query, which, what, weaker, testId }: { n: number; name: string; inst: string; query: string; which: string; what: string; weaker?: boolean; testId?: string }) {
  return (
    <StudyCount
      n={n}
      noun="record"
      heading={`${name}: ${nf(n)} ${what}`}
      src={`/sites/records?${query}&inst=${encodeURIComponent(inst)}&which=${which}${weaker ? "&weaker=1" : ""}`}
      testId={testId}
    />
  );
}

/** One source of an institution: its records, and how many weaker matches are not counted. */
export function SourceCount({ s, name, inst, query }: { s: HeldIn; name: string; inst: string; query: string }) {
  return (
    <>
      {s.n > 0 && <RecordCount n={s.n} name={name} inst={inst} query={query} which={s.source} what={`${s.unit[s.n === 1 ? 0 : 1]} (${s.label})`} />}
      {s.weaker > 0 && (
        <span className="muted rw-weaker">
          {s.n > 0 && "+ "}
          <RecordCount n={s.weaker} name={name} inst={inst} query={query} which={s.source} what={`weaker ${s.weaker === 1 ? "match" : "matches"} in ${s.label}, not counted`} weaker /> weaker
        </span>
      )}
    </>
  );
}

export interface DataExtra {
  marks?: PartnerMark[];
  ern?: ErnBadgeInfo;
  ehden?: string[];
}

/** The institutions of a real-world data search, in the frame of the hospitals: beside the map what the chosen one holds. */
export function DataAtlas({
  extra,
  shortlists,
  onShortlists,
  page,
  keeping,
  ...frame
}: AtlasFrame<DataItem> & {
  keeping?: Keeping;
  /** Marks and badges of the institutions that have any. */
  extra: Record<string, DataExtra>;
  shortlists: AtlasLists[];
  onShortlists: Record<string, AtlasLists[]>;
  /** The page's address, to come back to when a shortlist refuses. */
  page: string;
}) {
  return (
    <Atlas
      {...frame}
      look={DATA_LOOK}
      details={(x, close) => <Details key={x.key} x={x} query={frame.query} extra={extra[x.key]} shortlists={shortlists} on={onShortlists[x.key]} keeping={keeping} page={page} onClose={close} />}
    />
  );
}

function Details({ x, query, extra, shortlists, on, keeping, page, onClose }: { keeping?: Keeping; x: DataItem; query: string; extra?: DataExtra; shortlists: AtlasLists[]; on?: AtlasLists[]; page: string; onClose: () => void }) {
  const got = useDetails<{ studies: StudyListItem[] }>(`/sites/records?${query}&inst=${encodeURIComponent(x.key)}&which=all`);
  const list = got && !("error" in got) ? got.studies : null;
  const big = (n: number, which: string, what: string) => (n ? <RecordCount n={n} name={x.name} inst={x.key} query={query} which={which} what={what} testId={`sm-card-${which}`} /> : <span className="muted">0</span>);
  return (
    <section className="sx-details" aria-label={x.name} data-testid="sm-card">
      <button type="button" className="sx-close" aria-label="Close" onClick={onClose}>
        ×
      </button>
      <header>
        <h2>{x.name}</h2>
        <p>{[x.city, x.country].filter(Boolean).join(", ") || "Place not given"}</p>
        <PartnerBadges marks={extra?.marks} block short />
        {(extra?.ern || extra?.ehden?.length) && (
          <p className="si-rwd">
            <ErnBadge info={extra.ern} compact />
            <EhdenBadge names={extra.ehden} compact />
          </p>
        )}
      </header>
      <div className="sx-pair">
        <div>
          <strong>{big(x.held, "held", "data records")}</strong>
          <span>{x.held === 1 ? "record" : "records"} of data it holds</span>
        </div>
        <div>
          <strong>{big(x.conducted, "conducted", "studies conducted")}</strong>
          <span>{x.conducted === 1 ? "study" : "studies"} it conducted</span>
        </div>
      </div>
      <dl className="sx-facts">
        {x.sources.map((s) => (
          <FactRow key={s.source} s={s} x={x} query={query} />
        ))}
      </dl>
      {got && "error" in got && <p className="small issue-warning">{got.error}</p>}
      {!got && <p className="small muted">Loading its records…</p>}
      {list && list.length > 0 && <Latest title={list.length > LATEST ? `Its first ${LATEST} records` : "Its records"} list={list.slice(0, LATEST).map((r) => ({ ...r, note: [r.links[0]?.label, r.note].filter(Boolean).join(", ") }))} />}
      {on && on.length > 0 && (
        <p className="small">
          On shortlist:{" "}
          {on.map((l, k) => (
            <span key={l.id}>
              {k > 0 && ", "}
              <Link href={`/sites/shortlists/${l.id}`}>{l.name}</Link>
            </span>
          ))}
        </p>
      )}
      {keeping ? (
        !keeping.readonly && <KeepOne study={keeping.study} search={query} name="inst" value={x.key} kept={keeping.kept.includes(x.key)} />
      ) : (
        <form action={addRwdToShortlist} className="sx-add" data-testid="sx-add">
          <input type="hidden" name="page" value={page} />
          <input type="hidden" name="inst" value={x.key} />
          <div>
            <select name="shortlist" defaultValue={shortlists[0]?.id ?? "new"} aria-label="Shortlist">
              <option value="new">a new shortlist named…</option>
              {shortlists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
            <input name="newName" maxLength={120} placeholder="or name a new one" aria-label="Name of a new shortlist" title="A name here creates a new shortlist" />
          </div>
          <button type="submit">Add to shortlist</button>
        </form>
      )}
    </section>
  );
}

function FactRow({ s, x, query }: { s: HeldIn; x: DataItem; query: string }) {
  return (
    <>
      <dt>{s.label}</dt>
      <dd>
        <SourceCount s={s} name={x.name} inst={x.key} query={query} />
      </dd>
    </>
  );
}
