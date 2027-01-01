import Link from "next/link";
import { AutoRefresh } from "@/components/feasibility/AutoRefresh";
import { Info, InfoTip } from "@/components/sites/Info";
import { StudyLinks } from "@/components/sites/StudyLinks";
import { PartnerBadges } from "@/components/partners/PartnerBadges";
import { SNAP_INSTITUTIONS, SNAP_STUDIES_PER_SITE, WEAK_LISTED, changeCount, institutionsOf, rorUrl, runChanges, studiesFor, type PublicSnapshot, type RunChanges, type SnapInstitution, type SnapRecord, type SnapStudy, type StudyFilter } from "@/lib/feasibility-public-model";
import type { NetworkMeta, PartnerList } from "@/lib/partner-import-model";
import { onLists, partnerMarks, sortMarks, type MembersMeta, type PartnerIndex, type PartnerMark } from "@/lib/partner-match-model";
import { firstSearch, queryIn, sameSearch } from "@/lib/study-search-model";
import { periodWords, statedWords } from "@/lib/study-records-model";
import { NetworkList } from "./NetworkList";

const nf = (n: number) => n.toLocaleString("en-GB");
const day = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const many = (n: number, one: string, more = `${one}s`) => `${nf(n)} ${n === 1 ? one : more}`;

export interface RunHead {
  id: string;
  ranAt: Date;
  ranBy: string;
  params: PublicSnapshot["params"];
}

const FILTER_WORDS: Record<StudyFilter, string> = {
  all: "studies",
  observational: "observational studies",
  recruiting: "studies recruiting here now",
  recent: "studies with a recent start",
};

/**
 * A count in the institutions table that opens the studies behind it, each with its registry links.
 * Runs saved before the studies were kept show the number only.
 */
function StudyCount({ id, n, inst, index, filter, recentFrom }: { id: string; n: number; inst: SnapInstitution; index?: Record<string, SnapStudy>; filter: StudyFilter; recentFrom: number }) {
  if (!n || !index || !inst.studyRefs) return <>{n}</>;
  const list = studiesFor(inst, index, filter, recentFrom);
  if (!list.length) return <>{n}</>;
  return (
    <>
      <button type="button" className="fz-countbtn" popoverTarget={id} title={`Open the ${FILTER_WORDS[filter]}`} data-testid={`fz-studies-${filter}`}>
        {n}
      </button>
      <div id={id} popover="auto" className="fz-studypop" data-testid="fz-studypop">
        <div className="fz-studypop-head">
          <strong>
            {inst.name}: {nf(n)} {FILTER_WORDS[filter]}
          </strong>
          <button type="button" className="secondary small" popoverTarget={id} popoverTargetAction="hide">
            Close
          </button>
        </div>
        {list.length < n && (
          <p className="small muted">
            {list.length} listed: the search keeps the {SNAP_STUDIES_PER_SITE} latest studies of each institution.
          </p>
        )}
        <ul>
          {list.map(({ key, study }) => (
            <li key={key}>
              <StudyLinks links={study.links} />{" "}
              {study.title}{" "}
              <span className="muted small">
                ({study.type}; start {study.start || "not given"}
                {study.sponsor ? `; ${study.sponsor}` : ""})
              </span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

/**
 * The study's search as it was kept: the search itself is Site Intelligence working for this study, one click away. Here is what
 * was found on that day (the assessment and the report rest on it), what changed since the time before, and what is kept of it.
 */
export function SearchTab({
  study,
  runs,
  current,
  before,
  kept,
  partners,
}: {
  study: { id: string; sample: boolean; search: string; startSearch: string; condition: string; countries: string[] };
  /** Every kept run, the latest first. */
  runs: RunHead[];
  current: (RunHead & { snapshot: PublicSnapshot }) | null;
  /** The run before the one shown, when it was the same search. */
  before: (RunHead & { snapshot: PublicSnapshot }) | null;
  kept: Set<string>;
  partners: { index: PartnerIndex | null; meta: Record<PartnerList, NetworkMeta | null>; members: MembersMeta | null };
}) {
  const own = firstSearch(study, current?.snapshot.params ?? null);
  const open = `/sites?study=${study.id}${study.search ? `&${study.search}` : ""}`;
  const q = queryIn(own);
  const place = new URLSearchParams([...new URLSearchParams(own)].filter(([k]) => k === "condition" || k === "countries")).toString();
  const rwd = `/sites?study=${study.id}&mode=rwd&cat=all${place ? `&go=1&view=records&${place}` : ""}`;
  if (!current)
    return (
      <section className="sx-panel fs-start" data-testid="fz-no-run">
        <h2>Nothing searched yet</h2>
        <p>Search every trial registry, publication database and data catalogue for this study, in Site Intelligence.</p>
        <Link className="btn" href={open} data-testid="fz-open-search">
          Search for this study
        </Link>
      </section>
    );
  const snap = current.snapshot;
  const p = snap.params;
  const { list, cut } = institutionsOf(snap);
  const strong = snap.rwd.records.filter((r) => r.strong);
  const weak = snap.rwd.records.filter((r) => !r.strong);
  const [data, studies] = [strong.filter((r) => r.source !== "emaStudies"), strong.filter((r) => r.source === "emaStudies")];
  // Marks against our partner lists, from the lists as they are now (earlier runs get them too)
  const recMarks = new Map(snap.rwd.records.map((r) => [r.key, sortMarks(partnerMarks(partners.index, { names: [r.title, r.holder], countries: r.meta.countries }))]));
  const instMarks = new Map(snap.registries.institutions.map((i) => [i.key, sortMarks(partnerMarks(partners.index, { names: [i.name], city: i.city, countries: i.country ? [i.country] : [] }))]));
  const ours = [...snap.registries.institutions.filter((i) => onLists(instMarks.get(i.key)!)), ...strong.filter((r) => onLists(recMarks.get(r.key)!))].length;
  const changes = before ? runChanges(before.snapshot, snap) : null;
  const latest = runs[0]?.id === current.id;
  const least = cut ? "at least " : "";
  return (
    <>
      <section className="sx-panel fs-found" data-testid="fz-run-result">
        <div className="fs-found-head">
          <div>
            <h2>
              {p.condition.charAt(0).toUpperCase() + p.condition.slice(1)} <small>{p.countries.length ? (p.countries.length > 4 ? <span title={p.countries.join(", ")}>{p.countries.length} countries</span> : p.countries.join(", ")) : "all countries"}</small>
            </h2>
            <p className="small muted" data-testid="fz-searched-with">
              {latest ? "Searched" : "An earlier search, of"} {day(current.ranAt)} by {current.ranBy}
              {p.narrowed?.length ? `; registered studies ${p.narrowed.join(", ")}` : ""}
              {!p.search && p.since ? `; registered studies started in ${p.since} or later` : ""}
            </p>
          </div>
          <Info title="About this step" testid="fz-search-about">
            <p>The search is Site Intelligence itself, working for this study: the four trial registries, the publication databases and every public data catalogue. What you tick there becomes a candidate of the study.</p>
            <p>The study keeps what its own search found as a dated copy; the assessment and the report use the latest one. Other settings can be tried freely: they change nothing here until you make them the study&apos;s search.</p>
            <p>Everything is as holders and registries declare it. Nothing here counts patients who meet the criteria. What is marked as our partner is internal and never in the customer report.</p>
            <h3>Our partner lists</h3>
            <NetworkList meta={partners.meta} members={partners.members} />
            <h3>Sources of this search</h3>
            <ul className="small" data-testid="fz-source-lines">
              {[...new Set([...snap.registries.sourceLines, ...snap.rwd.sourceLines])].map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </Info>
        </div>
        {study.sample && (
          <p className="small" data-testid="fz-sample-search">
            Fictional results. In a real study this step opens Site Intelligence, already filled in from the protocol.
          </p>
        )}
        <div className="fs-tiles">
          <Tile href={study.sample ? undefined : open} testid="fz-tile-hospitals" n={`${least}${nf(list.length)}`} label={list.length === 1 && !cut ? "hospital or institution" : "hospitals and institutions"} open="Hospitals, studies and papers">
            {least}
            {many(list.filter((i) => i[4] > 0).length, "recruiting now", "recruiting now")}, from {many(snap.registries.studies, "registered study", "registered studies")}
          </Tile>
          <Tile href={study.sample ? undefined : rwd} testid="fz-tile-data" n={nf(data.length)} label={data.length === 1 ? "data source names the disease" : "data sources name the disease"} open="Real-world data">
            {[data.filter((r) => /omop/i.test(r.meta.dataModel ?? "")).length && `${data.filter((r) => /omop/i.test(r.meta.dataModel ?? "")).length} declaring OMOP`, weak.length && many(weak.length, "weaker match", "weaker matches"), studies.length && many(studies.length, "earlier real-world study", "earlier real-world studies")].filter(Boolean).join(", ") || "None declares OMOP"}
          </Tile>
          <Tile href={`/feasibility/${study.id}?tab=candidates`} testid="fz-tile-kept" n={nf(kept.size)} label={kept.size === 1 ? "candidate kept" : "candidates kept"} open="Candidates">
            {partners.index ? `${many(ours, "row")} of this search on our partner lists` : "No partner lists are uploaded"}
          </Tile>
        </div>
        {!study.sample && latest && q && !sameSearch(study.search, p.search ?? "") && (
          <p className="small issue-warning" data-testid="fz-search-older">
            {study.search
              ? "The study's search was changed after this. Open the hospitals once, and what it finds is kept here."
              : "Searched before Feasibility used the full Site Intelligence search. Search again for every hospital, paper and filter; what is kept stays."}
          </p>
        )}
        {snap.rwd.error && <p className="issue-error">Real-world data sources: {snap.rwd.error}</p>}
        {snap.registries.error && <p className="issue-error">Trial registries: {snap.registries.error}</p>}
        {snap.registries.notes.map((n) => (
          <p key={n} className="issue-warning small">
            {n}
          </p>
        ))}
        {snap.rwd.cards.some((c) => c.status !== "ok" && c.status !== "out-of-scope") && (
          <p className="issue-warning small">
            Not read that day:{" "}
            {snap.rwd.cards
              .filter((c) => c.status !== "ok" && c.status !== "out-of-scope")
              .map((c) => `${c.label}${c.note ? ` (${c.note})` : ""}`)
              .join("; ")}
          </p>
        )}
        {changes && before && <Changes c={changes} since={day(before.ranAt)} />}
        {!study.sample && (
          <div className="fs-actions">
            <Link className="btn" href={open} data-testid="fz-open-search">
              {study.search ? "Open the search" : "Search again"}
            </Link>
            {runs.length > 1 && (
              <details className="fs-runs">
                <summary className="small">Earlier searches ({runs.length - 1})</summary>
                <ul className="small" data-testid="fz-runs">
                  {runs.map((r, i) => (
                    <li key={r.id}>
                      {r.id === current.id ? <strong>{day(r.ranAt)}</strong> : <Link href={`/feasibility/${study.id}?tab=public${i ? `&run=${r.id}` : ""}`}>{day(r.ranAt)}</Link>}{" "}
                      <span className="muted">
                        {r.params.condition}, {r.params.countries.length ? r.params.countries.join(", ") : "all countries"}, by {r.ranBy}
                        {i === 0 ? " (the one the report uses)" : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        )}
      </section>

      <details className="card fs-fold" open={study.sample} data-testid="fz-kept-records">
        <summary>
          <h2>Data sources as found that day ({nf(strong.length)})</h2>
        </summary>
        {strong.length ? <RecordRows rows={strong} marks={recMarks} kept={kept} /> : <p className="muted">No data source names the disease in the chosen countries.</p>}
        {weak.length > 0 && (
          <details className="fz-weak">
            <summary className="small">
              {many(weak.length, "weaker match", "weaker matches")} (the disease only in the description, general sources, broad registries or collections)
            </summary>
            {weak.length > WEAK_LISTED && <p className="small muted">The first {WEAK_LISTED} are listed.</p>}
            <RecordRows rows={weak.slice(0, WEAK_LISTED)} marks={recMarks} kept={kept} />
          </details>
        )}
      </details>

      <details className="card fs-fold" open={study.sample} data-testid="fz-kept-institutions">
        <summary>
          <h2>
            Hospitals and institutions as found that day (
            {list.length > snap.registries.institutions.length ? `the ${SNAP_INSTITUTIONS} with the most studies, of ${nf(list.length)}` : `${least}${nf(list.length)}`})
          </h2>
        </summary>
        {snap.registries.institutions.length ? <InstitutionRows snap={snap} marks={instMarks} kept={kept} /> : <p className="muted">No institution was found in the trial registries.</p>}
      </details>
    </>
  );
}

function Tile({ href, n, label, open, testid, children }: { href?: string; n: string; label: string; /** Where it leads. */ open: string; testid: string; children: React.ReactNode }) {
  const inside = (
    <>
      <strong>{n}</strong>
      <span>{label}</span>
      <small>{children}</small>
    </>
  );
  return href ? (
    <Link href={href} className="fs-tile" data-testid={testid} title={`Open: ${open}`}>
      {inside}
    </Link>
  ) : (
    <div className="fs-tile" data-testid={testid}>
      {inside}
    </div>
  );
}

/** What is new and what is gone since the search before, by name. */
function Changes({ c, since }: { c: RunChanges; since: string }) {
  const lists: [string, string[]][] = [
    ["New data sources", c.newRecords.map((r) => r.title)],
    ["Data sources no longer listed", c.goneRecords.map((r) => r.title)],
    ["New institutions", c.newInstitutions.map((i) => `${i.name} (${i.country})`)],
    ["Institutions no longer listed", c.goneInstitutions.map((i) => `${i.name} (${i.country})`)],
    ["Institutions with other numbers", c.changedInstitutions.map((i) => `${i.name}: ${i.studies[0] === i.studies[1] ? "" : `studies ${i.studies[0]} to ${i.studies[1]}`}${i.studies[0] !== i.studies[1] && i.recruiting[0] !== i.recruiting[1] ? ", " : ""}${i.recruiting[0] === i.recruiting[1] ? "" : `recruiting ${i.recruiting[0]} to ${i.recruiting[1]}`}`)],
  ];
  const some = lists.filter(([, l]) => l.length);
  const not = c.notCompared.length > 0 && <span className="muted"> Not compared, because not read in full in one of the two: {c.notCompared.join(", ")}.</span>;
  if (!changeCount(c))
    return (
      <p className="small" data-testid="fz-run-changes">
        No changes since the search of {since}.{not}
      </p>
    );
  return (
    <details className="fs-changes" data-testid="fz-run-changes">
      <summary className="small">
        Since the search of {since}: {some.map(([label, l]) => `${nf(l.length)} ${label.charAt(0).toLowerCase()}${label.slice(1)}`).join(", ")}.
      </summary>
      {some.map(([label, l]) => (
        <p key={label} className="small">
          <strong>{label}:</strong> {l.slice(0, 40).join("; ")}
          {l.length > 40 ? ` and ${nf(l.length - 40)} more` : ""}
        </p>
      ))}
      <p className="small">{not}</p>
    </details>
  );
}

const Kept = ({ on }: { on: boolean }) =>
  on ? (
    <span className="fk-mark" role="img" aria-label="Kept" title="Kept as a candidate">
      ✓
    </span>
  ) : null;

function RecordRows({ rows, marks, kept }: { rows: SnapRecord[]; marks: Map<string, PartnerMark[]>; kept: Set<string> }) {
  return (
    <div className="table-scroll">
      <table className="si-table fr-table" data-testid="fz-records">
        <thead>
          <tr>
            <th scope="col">Kept</th>
            <th scope="col">Data source</th>
            <th scope="col">Catalogue</th>
            <th scope="col">Countries</th>
            <th scope="col">Declared size</th>
            <th scope="col">Data model</th>
            <th scope="col">Genetic or biomarker data</th>
            <th scope="col">Data period</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} data-testid="fz-record">
              <td className="fr-tick">
                <Kept on={kept.has(r.key)} />
              </td>
              <td className="si-name">
                {r.url ? (
                  <a href={r.url} target="_blank" rel="noreferrer">
                    {r.title}
                  </a>
                ) : (
                  r.title
                )}
                {r.holder && <span className="si-place">{r.holder}</span>}
                <PartnerBadges marks={marks.get(r.key)} block short />
              </td>
              <td className="small">
                {r.sourceLabel}
                {!r.strong && <span className="si-place si-flush">{r.matchLabel}</span>}
              </td>
              <td className="small">{r.meta.countries.join(", ") || "not stated"}</td>
              <td className="small">{r.size || "not stated"}</td>
              <td className="small">{r.meta.dataModel ?? "not stated"}</td>
              <td className="small">{statedWords(r.meta.genomic, "yes", "no")}</td>
              <td className="small">{periodWords(r.meta)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function InstitutionRows({ snap, marks, kept }: { snap: PublicSnapshot; marks: Map<string, PartnerMark[]>; kept: Set<string> }) {
  const recentFrom = snap.registries.recentFrom ?? Number(snap.ranAt.slice(0, 4)) - 4;
  const index = snap.registries.studyIndex;
  const count = (i: SnapInstitution, row: number, filter: StudyFilter, n: number) => <StudyCount id={`fz-sp-${row}-${filter}`} n={n} inst={i} index={index} filter={filter} recentFrom={recentFrom} />;
  return (
    <div className="table-scroll">
      <table className="si-table fr-table" data-testid="fz-institutions">
        <thead>
          <tr>
            <th scope="col">Kept</th>
            <th scope="col">
              Institution{" "}
              <InfoTip
                title="What the numbers count"
                text={`${index ? "Click a number for the studies behind it, with links to each registry entry." : "This search was kept before the studies behind each number were: search again to open them."} Recent starts: from ${recentFrom} on (planned dates count). Real-world papers open in OpenAlex; "–" means not counted.`}
              />
            </th>
            <th scope="col">Studies</th>
            <th scope="col">Observational</th>
            <th scope="col">Recruiting now</th>
            <th scope="col">Recent starts</th>
            <th scope="col">Real-world papers</th>
            <th scope="col">Lead sponsors (internal)</th>
          </tr>
        </thead>
        <tbody>
          {snap.registries.institutions.map((i, row) => (
            <tr key={i.key}>
              <td className="fr-tick">
                <Kept on={kept.has(`inst:${i.key}`)} />
              </td>
              <td className="si-name">
                {i.ror ? (
                  <a href={rorUrl(i.ror)} target="_blank" rel="noreferrer" title="Open this institution in the Research Organization Registry (ROR)">
                    {i.name}
                  </a>
                ) : (
                  i.name
                )}
                <span className="si-place">{[i.city, i.country].filter(Boolean).join(", ")}</span>
                <PartnerBadges marks={marks.get(i.key)} block short />
              </td>
              <td>{count(i, row, "all", i.studies)}</td>
              <td>{count(i, row, "observational", i.observational)}</td>
              <td>{count(i, row, "recruiting", i.recruiting)}</td>
              <td>{count(i, row, "recent", i.recent)}</td>
              <td>
                {i.papers != null && i.papersUrl ? (
                  <a href={i.papersUrl} target="_blank" rel="noreferrer" title="Open these papers in OpenAlex" data-testid="fz-papers-link">
                    {i.papers}
                  </a>
                ) : (
                  (i.papers ?? "–")
                )}
              </td>
              <td className="small muted">{i.sponsors.join("; ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The study's search has answered and its dated copy is being written, or could not be. */
export function Keeping({ state, studyId, search }: { state: "keeping" | "failed"; studyId: string; search: string }) {
  const open = (
    <Link href={`/sites?study=${studyId}&${search}`} data-testid="fz-keeping-open">
      Open the search
    </Link>
  );
  if (state === "failed")
    return (
      <p className="issue-warning" data-testid="fz-keeping" data-state={state}>
        The results of the search could not be kept with the study. It is tried again in a few minutes. {open}
      </p>
    );
  return (
    <p className="card fs-keeping" role="status" data-testid="fz-keeping" data-state={state}>
      <AutoRefresh seconds={3} />
      <span className="dx-dot" aria-hidden="true" />
      The results of the search are being kept with the study. This page updates by itself. {open}
    </p>
  );
}
