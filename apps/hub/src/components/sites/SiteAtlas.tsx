"use client";

import { createContext, Fragment, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Dossier, DossierPapers } from "@/app/(presenter)/sites/dossier/route";
import { addToShortlist } from "@/app/(presenter)/sites/shortlists/actions";
import { PartnerBadges } from "@/components/partners/PartnerBadges";
import { SiteMap, type Preset } from "@/components/sites/SiteMap";
import { Info } from "@/components/sites/Info";
import { StudyCount } from "@/components/sites/StudyCount";
import type { PartnerMark } from "@/lib/partner-match-model";
import { openalexWorksUrl, STUDY_WHICH, type StudyListItem, type StudyWhich } from "@/lib/site-intel-model";
import type { AtlasItem } from "@/lib/site-map-model";

const nf = (n: number) => n.toLocaleString("en-GB");
const REGISTRY_NAME: Record<string, string> = { ctgov: "ClinicalTrials.gov", ctis: "EU CTIS", isrctn: "ISRCTN", drks: "DRKS" };

export interface AtlasLists {
  id: string;
  name: string;
}

const OnMap = createContext<(id: string) => void>(() => {});

const RegionPick = createContext<{ region: Preset; go: (id: Preset) => void }>({ region: "world", go: () => {} });

/**
 * The regions, part of the filter form above the map. A click zooms the map at once and sends the form as it is filled in (a
 * chosen country gives way to the region), so the table follows. A region without an institution of this search is greyed.
 */
export function RegionButtons({ given, regions }: { given: Preset; regions: { id: Preset; label: string; n: number }[] }) {
  const { region, go } = useContext(RegionPick);
  const field = useRef<HTMLInputElement>(null);
  return (
    <div className="pm-presets sx-regions" role="group" aria-label="Region">
      <input type="hidden" name="region" ref={field} defaultValue={given === "world" ? "" : given} />
      {regions.map((r) => (
        <button
          key={r.id}
          type="button"
          className={region === r.id ? "on" : ""}
          aria-pressed={region === r.id}
          disabled={r.n === 0}
          title={r.n === 0 ? `${r.label}: no institution in these results` : undefined}
          onClick={() => {
            const form = field.current?.form;
            if (!form || !field.current) return;
            field.current.value = r.id === "world" ? "" : r.id;
            const country = form.elements.namedItem("country");
            if (country instanceof HTMLSelectElement) country.value = "";
            go(r.id);
            form.requestSubmit();
          }}
          data-testid={`sm-preset-${r.id}`}
        >
          {r.label}
        </button>
      ))}
    </div>
  );
}

/** The institution chosen when the map was last left, so coming back from another view finds it again. Set in the browser only. */
let left: { query: string; picked: string } | null = null;

/**
 * The hospitals of a search on one page: a map with the chosen one beside it (its studies and papers), and under it the
 * table of all of them (`children`), which is the only list. One filter above both (`filters`) changes the map and the table.
 * A numbered bubble on the map lists its hospitals beside the map; a row of the table can be shown on the map, and the
 * chosen hospital's row is marked.
 */
export function SiteAtlas({
  items,
  withoutPlace,
  marks,
  total,
  query,
  condition,
  years,
  partnersKnown,
  shortlists,
  onShortlists,
  region: given,
  stamp,
  filters,
  children,
}: {
  items: AtlasItem[];
  withoutPlace: number;
  marks: Record<string, PartnerMark[]>;
  /** All rows of the table: the map holds the first 1,000. */
  total: number;
  /** The search as the page's address has it: every count opens its list from the same search. */
  query: string;
  condition: string;
  /** The years of the real-world papers. */
  years: [number, number];
  partnersKnown: boolean;
  shortlists: AtlasLists[];
  onShortlists: Record<string, AtlasLists[]>;
  /** The region the page was filtered to. */
  region: Preset;
  /** Changes with every answer of the page (its address). */
  stamp: string;
  /** The one filter of the map and the table, above both. */
  filters: ReactNode;
  /** The table under the map. */
  children: ReactNode;
}) {
  const [picked, setPicked] = useState<string | null>(() => (left?.query === query ? left.picked : null));
  /** The hospitals of the bubble last clicked, and whether they are listed (else the chosen one is shown). */
  const [group, setGroup] = useState<{ keys: Set<string>; name: string } | null>(null);
  const [bring, setBring] = useState<{ key: string; n: number } | null>(null);
  const [side, setSide] = useState<"one" | "group" | "closed">("one");
  // The region just clicked, until the page answers.
  const [asked, setAsked] = useState<{ id: Preset; stamp: string; n: number } | null>(null);
  const region = asked && asked.stamp === stamp ? asked.id : given;
  const box = useRef<HTMLDivElement>(null);
  const placed = useMemo(() => items.filter((x) => x.placed), [items]);
  const around = useMemo(() => (group ? items.filter((x) => group.keys.has(x.key)) : []), [items, group]);
  // None picked yet, or filtered away: the first of the table.
  const chosen = side === "closed" ? null : (items.find((x) => x.key === picked) ?? items[0] ?? null);
  const listing = side === "group" && around.length > 0;
  const groupName = `${nf(around.length)} ${around.length === 1 ? "institution" : "institutions"}${group?.name ? ` around ${group.name}` : " close together"}`;
  const top = Math.max(1, ...around.map((x) => x.studies));

  const pick = (key: string) => {
    left = { query, picked: key };
    setPicked(key);
    setSide("one");
  };
  // The chosen hospital's row is marked in the table, whichever page of it is shown.
  useEffect(() => {
    const root = box.current;
    if (!root) return;
    for (const tr of root.querySelectorAll("tr[data-on]")) if (tr.getAttribute("data-key") !== chosen?.key) tr.removeAttribute("data-on");
    if (chosen) root.querySelector(`tr[data-key="${CSS.escape(chosen.key)}"]`)?.setAttribute("data-on", "");
  });

  return (
    <OnMap.Provider
      value={(id) => {
        pick(id);
        setBring((b) => ({ key: id, n: (b?.n ?? 0) + 1 }));
        setGroup(null);
        box.current?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      }}
    >
      <RegionPick.Provider value={{ region, go: (id) => setAsked((a) => ({ id, stamp, n: (a?.n ?? 0) + 1 })) }}>
      <div className="sx-work" ref={box} data-testid="si-atlas">
          {filters}
          <section className="sx-panel sx-mapcard" aria-label="Map" data-side={chosen || listing ? "" : undefined} data-testid="si-map-section">
            <SiteMap
              points={placed}
              withoutPlace={withoutPlace}
              total={total}
              more={total - items.length}
              region={region}
              given={given}
              goes={asked?.n ?? 0}
              partnersKnown={partnersKnown}
              selected={chosen?.key ?? null}
              bring={bring}
              onSelect={pick}
              onGroup={(keys, name) => {
                setGroup({ keys: new Set(keys), name });
                setSide("group");
              }}
            />
            {(chosen || listing) && (
              <div className="sx-side">
                {listing ? (
                  <section className="sx-around" aria-label={groupName} data-testid="sx-around">
                    <header>
                      <h2>{groupName}</h2>
                      <button type="button" className="sx-close" aria-label="Close" onClick={() => (setGroup(null), setSide("one"))}>
                        ×
                      </button>
                    </header>
                    {around.map((x) => (
                      <button key={x.key} type="button" className="sx-row" aria-pressed={picked === x.key} onClick={() => pick(x.key)} data-testid="sx-row">
                        <span className="sx-row-name">{x.name}</span>
                        <span className="sx-row-n">{nf(x.studies)}</span>
                        <span className="sx-row-place">{[x.city, x.country].filter(Boolean).join(", ")}</span>
                        <span className="sx-row-unit">{x.studies === 1 ? "study" : "studies"}</span>
                        <span className="sx-row-bar" title={`${nf(x.recruiting)} of ${nf(x.studies)} recruiting now`}>
                          <i style={{ width: `${(x.studies / top) * 100}%` }} />
                          <b style={{ width: `${(x.recruiting / top) * 100}%` }} />
                        </span>
                        {(x.recruiting > 0 || x.partnerText || onShortlists[x.pick]) && (
                          <span className="sx-row-tags">
                            {x.recruiting > 0 && <span>{nf(x.recruiting)} recruiting now</span>}
                            {x.partnerText && <span className={`fz-pmark fz-pmark-${x.partner === "hint" ? "named" : x.partner}`}>{x.partnerText}</span>}
                            {onShortlists[x.pick]?.map((l) => (
                              <span key={l.id}>On shortlist: {l.name}</span>
                            ))}
                          </span>
                        )}
                      </button>
                    ))}
                  </section>
                ) : (
                  chosen && (
                    <Details
                      key={chosen.key}
                      x={chosen}
                      query={query}
                      condition={condition}
                      years={years}
                      marks={marks[chosen.key]}
                      shortlists={shortlists}
                      on={onShortlists[chosen.pick]}
                      back={
                        around.length > 1 && around.includes(chosen) ? (
                          <button type="button" className="linklike small sx-back" onClick={() => setSide("group")} data-testid="sx-back">
                            ← {groupName}
                          </button>
                        ) : null
                      }
                      onClose={() => setSide("closed")}
                    />
                  )
                )}
              </div>
            )}
          </section>
        {children}
      </div>
      </RegionPick.Provider>
    </OnMap.Provider>
  );
}

/** In a row of the table: chooses the row's institution on the map above and goes there. */
export function ShowOnMap({ id }: { id: string }) {
  const show = useContext(OnMap);
  return (
    <p className="small">
      <button
        type="button"
        className="linklike"
        onClick={(e) => {
          e.currentTarget.closest("dialog")?.close();
          show(id);
        }}
        data-testid="sx-show-on-map"
      >
        Show on the map
      </button>
    </p>
  );
}

type Got<T> = T | { error: string } | null;
/** The institutions' details already loaded in this window. */
const answers = new Map<string, unknown>();

function useDetails<T>(src: string): Got<T> {
  const [got, setGot] = useState<Got<T>>(() => (answers.get(src) as T | undefined) ?? null);
  useEffect(() => {
    if (answers.has(src)) return;
    const stop = new AbortController();
    let again: ReturnType<typeof setTimeout> | undefined;
    const ask = () =>
      fetch(src, { signal: stop.signal, headers: { accept: "application/json" } })
        .then(async (res) => {
          const x = (await res.json()) as T | { pending: true };
          // Still being read: ask again.
          if (typeof x === "object" && x && "pending" in x) again = setTimeout(ask, 1000);
          else {
            // Kept while the page is open, so coming back to the map or the institution shows it at once; a failure is asked again.
            if (res.ok && !(x as { failed?: string }).failed) {
              answers.set(src, x);
              if (answers.size > 100) answers.delete(answers.keys().next().value!);
            }
            setGot(x as T);
          }
        })
        .catch(() => !stop.signal.aborted && setGot({ error: "The details could not be loaded. Try again." }));
    ask();
    return () => {
      stop.abort();
      clearTimeout(again);
    };
  }, [src]);
  return got;
}

function Details({
  x,
  query,
  condition,
  years,
  marks,
  shortlists,
  on,
  back,
  onClose,
}: {
  x: AtlasItem;
  query: string;
  condition: string;
  years: [number, number];
  marks?: PartnerMark[];
  shortlists: AtlasLists[];
  on?: AtlasLists[];
  /** Back to the list of the bubble it was picked from. */
  back: ReactNode;
  onClose: () => void;
}) {
  const at = `/sites/dossier?${query}&site=${encodeURIComponent(x.key)}`;
  const info = useDetails<Dossier>(at);
  const papers = useDetails<DossierPapers>(`${at}&part=papers`);
  const studies = `/sites/studies?${query}&site=${encodeURIComponent(x.key)}`;
  const count = (n: number, which: StudyWhich) => (
    <StudyCount n={n} heading={`${x.name}: ${nf(n)} ${n === 1 ? STUDY_WHICH[which].replace("studies", "study") : STUDY_WHICH[which]}`} src={`${studies}&which=${which}`} testId={`sm-card-${which}`} />
  );
  const p = papers && !("error" in papers) ? papers : null;
  const mine = p?.papers;
  const paperCount = (n: number, which: "confirmed" | "trials" | "observational" | "unclear", what: string) => (
    <StudyCount n={n} noun="paper" heading={`${x.name}: ${nf(n)} ${what}`} src={`/sites/publications?${query}&org=${encodeURIComponent(mine!.ror)}&which=${which}`} testId={`sx-papers-${which}`} />
  );
  const facts = [x.types.slice(0, 2).join(", "), x.beds].filter(Boolean).join(", ");
  const rw = x.papers !== null && x.openalexId ? openalexWorksUrl(condition, years[0], years[1], x.openalexId) : "";
  const d = info && !("error" in info) ? info : null;
  const more = (
    <>
      <dl className="si-facts-list" data-testid="sx-more">
        {facts && (
          <>
            <dt>Type and beds</dt>
            <dd data-testid="sx-facts">{facts}</dd>
          </>
        )}
        <dt>Registries</dt>
        <dd>{x.registries.map((r) => REGISTRY_NAME[r] ?? r).join(", ")}</dd>
        {d && d.topics.length > 0 && (
          <>
            <dt>Topics</dt>
            <dd data-testid="sx-topics">{d.topics.map((t) => `${t.label} (${nf(t.n)})`).join(", ")}</dd>
          </>
        )}
        {d && d.sponsors.length > 0 && (
          <>
            <dt>Lead sponsors</dt>
            <dd>{d.sponsors.map((s) => `${s.name} (${nf(s.n)})`).join("; ")}</dd>
          </>
        )}
        {d && d.variants.length > 0 && (
          <>
            <dt>Also registered as</dt>
            <dd>
              {d.variants.join("; ")}
              {d.alias ? " (combined by the team's alias list)" : ""}
            </dd>
          </>
        )}
        {d?.ror && (
          <>
            <dt>ROR</dt>
            <dd>
              <a href={d.ror.id} target="_blank" rel="noreferrer">
                {d.ror.name}
              </a>
              {d.ror.parent ? `, part of ${d.ror.parent}` : ""}
            </dd>
          </>
        )}
        {x.qid && (
          <>
            <dt>Wikidata</dt>
            <dd>
              <a href={`https://www.wikidata.org/wiki/${x.qid}`} target="_blank" rel="noreferrer">
                {x.qid}
              </a>
            </dd>
          </>
        )}
        {on?.map((l) => (
          <Fragment key={l.id}>
            <dt>On shortlist</dt>
            <dd>
              <a href={`/sites/shortlists/${l.id}`}>{l.name}</a>
            </dd>
          </Fragment>
        ))}
      </dl>
      <p>
        &quot;Recent&quot; studies started in the last five years. A paper shows that someone here co-wrote it, not that patients were recruited here. &quot;Real-world papers&quot; is another, wider count: papers in
        OpenAlex {years[0]}–{years[1]} with a word such as real-world or registry; &quot;–&quot; means not counted, not zero.
      </p>
    </>
  );
  return (
    <section className="sx-details" aria-label={x.name} data-testid="sm-card">
      <button type="button" className="sx-close" aria-label="Close" onClick={onClose}>
        ×
      </button>
      <header>
        {back}
        <h2>{x.name}</h2>
        <Info title={x.name} testid="sx-info">
          {more}
        </Info>
        <p>{[x.city, x.country].filter(Boolean).join(", ")}</p>
        <PartnerBadges marks={marks} block short />
      </header>

      <div className="sx-pair">
        <div>
          <strong>{count(x.studies, "all")}</strong>
          <span>{x.studies === 1 ? "study" : "studies"} as a trial site</span>
        </div>
        <div data-testid="sx-papers">
          {!papers ? (
            <>
              <strong className="muted">…</strong>
              <span>reading the papers</span>
            </>
          ) : mine ? (
            <>
              <strong>{paperCount(mine.n, "confirmed", mine.n === 1 ? "paper" : "papers")}</strong>
              <span>
                {mine.n === 1 ? "paper" : "papers"} co-written here{p?.partial ? " (not all were read)" : ""}
              </span>
            </>
          ) : (
            <>
              <strong className="muted">–</strong>
              <span>
                {p && !p.failed
                  ? `no paper whose author address names it was found${p.partial ? " (not all were read)" : ""}`
                  : p?.failed
                    ? `papers could not be read: ${p.failed}`
                    : "papers could not be read. Reload the page to try again."}
              </span>
            </>
          )}
        </div>
      </div>
      <dl className="sx-facts">
        <dt>Recruiting now</dt>
        <dd>{count(x.recruiting, "recruiting")}</dd>
        <dt>Observational</dt>
        <dd>{count(x.observational, "observational")}</dd>
        <dt>Interventional</dt>
        <dd>{count(x.interventional, "interventional")}</dd>
        <dt>Recent</dt>
        <dd>{count(x.recent, "recent")}</dd>
        {mine && (
          <>
            <dt>Interventional papers</dt>
            <dd>{paperCount(mine.trials, "trials", "interventional")}</dd>
            <dt>Observational papers</dt>
            <dd>{paperCount(mine.observational, "observational", "observational")}</dd>
            <dt>Papers, design not stated</dt>
            <dd>{paperCount(mine.unclear, "unclear", "with no stated design")}</dd>
          </>
        )}
        <dt>Real-world papers</dt>
        <dd>
          {rw ? (
            <a href={rw} target="_blank" rel="noreferrer" title="Open these papers in OpenAlex">
              {nf(x.papers!)}
            </a>
          ) : (
            <span title="Not counted, not zero">–</span>
          )}
        </dd>
      </dl>

      {info && "error" in info && <p className="small issue-warning">{info.error}</p>}
      {!info && <p className="small muted">Loading the latest studies…</p>}
      {info && !("error" in info) && <Latest title="Latest studies" list={info.latest} />}
      {mine && mine.latest.length > 0 && <Latest title="Latest papers" list={mine.latest} />}
      <form action={addToShortlist} className="sx-add" data-testid="sx-add">
        <input type="hidden" name="search" value={query} />
        <input type="hidden" name="site" value={x.pick} />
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
    </section>
  );
}

function Latest({ title, list }: { title: string; list: StudyListItem[] }) {
  return (
    <div className="sx-latest">
      <h3>{title}</h3>
      <ul>
        {list.map((s) => {
          const link = s.links.find((l) => l.href);
          const text = s.title || link?.label || s.key;
          return (
            <li key={s.key}>
              {link ? (
                <a href={link.href} target="_blank" rel="noreferrer" title={text}>
                  {text}
                </a>
              ) : (
                <span>{text}</span>
              )}
              <small>{s.note ?? [s.phase || s.type, s.status.replace(/^status[^:]*: /, ""), s.start ? `start ${s.start.slice(0, 7)}` : "start not given"].filter(Boolean).join(", ")}</small>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
