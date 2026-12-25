"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useOptimistic, useRef, useState, useTransition, ViewTransition, type ReactNode } from "react";
import type { Dossier, DossierPapers } from "@/app/(presenter)/sites/dossier/route";
import { addToShortlist } from "@/app/(presenter)/sites/shortlists/actions";
import { PartnerBadges } from "@/components/partners/PartnerBadges";
import { SiteMap, type Insets } from "@/components/sites/SiteMap";
import { StudyCount } from "@/components/sites/StudyCount";
import type { PartnerMark } from "@/lib/partner-match-model";
import { openalexWorksUrl, STUDY_WHICH, type StudyListItem, type StudyWhich } from "@/lib/site-intel-model";
import type { AtlasItem } from "@/lib/site-map-model";

const nf = (n: number) => n.toLocaleString("en-GB");
const PAGE = 60;
const REGISTRY_NAME: Record<string, string> = { ctgov: "ClinicalTrials.gov", ctis: "EU CTIS", isrctn: "ISRCTN", drks: "DRKS" };
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export interface AtlasLists {
  id: string;
  name: string;
}

export interface AtlasMap {
  items: AtlasItem[];
  withoutPlace: number;
  marks: Record<string, PartnerMark[]>;
  /** All institutions of the search under its filter: the list holds the first of them. */
  total: number;
}
const NOTHING: AtlasMap = { items: [], withoutPlace: 0, marks: {}, total: 0 };

const OnMap = createContext<(id: string) => void>(() => {});

/** An address without one of its parts. */
function without(href: string, name: string) {
  const [path, query = ""] = href.split("?");
  const p = new URLSearchParams(query);
  p.delete(name);
  return `${path}?${p}`;
}

/** The institution chosen when the map was last left, so coming back from another view finds it again. Set in the browser only. */
let left: { query: string; picked: string } | null = null;

/**
 * The results of a search as a workspace that fills the screen: the institutions as a list, all of them on the map, and
 * the chosen one with its studies and papers. The list, the map and the chosen institution always belong together: the map
 * shows what the list shows. The list opens out over the map into the full table (`table`, `view=table` in the address: the
 * same institutions, order and filter, all of them) and folds back; what was chosen, found and ticked stays.
 */
export function SiteAtlas({
  head,
  notes,
  modes,
  filter,
  empty,
  map,
  table,
  tableId,
  open,
  openHref,
  foldHref,
  order,
  narrowed,
  query,
  condition,
  years,
  partnersKnown,
  shortlists,
  onShortlists,
  initialFind,
  shortlistError,
}: {
  /** The search and its numbers, above the list. */
  head: ReactNode;
  /** What was searched, warnings and downloads: at the top of the list, so they scroll away with it. */
  notes: ReactNode;
  modes: ReactNode;
  filter: ReactNode;
  empty: ReactNode;
  /** The list and what the map needs; null when the page sent the table instead. */
  map: AtlasMap | null;
  table: ReactNode;
  /** Changes with the table's page, filter and order. */
  tableId: string;
  /** The list is opened out into the table. */
  open: boolean;
  openHref: string;
  foldHref: string;
  /** How the list is ordered, in words. */
  order: string;
  /** "2 of 4 institutions" when the table is filtered. */
  narrowed: string;
  /** The search as the page's address has it: every count opens its list from the same search. */
  query: string;
  condition: string;
  /** The years of the real-world papers. */
  years: [number, number];
  partnersKnown: boolean;
  shortlists: AtlasLists[];
  onShortlists: Record<string, AtlasLists[]>;
  initialFind: string;
  shortlistError?: string;
}) {
  const router = useRouter();
  // The list stays with the browser while the table is read, so folding back shows it at once.
  const [kept, setKept] = useState(map);
  if (map && map !== kept) setKept(map);
  const { items, withoutPlace, total, marks } = map ?? kept ?? NOTHING;
  const [moving, start] = useTransition();
  // Pointed at, the full list is fetched ahead.
  const [near, setNear] = useState(false);
  const [wideOpen, setWideOpen] = useOptimistic(open);
  const [find, setFind] = useState(initialFind);
  // The words found in the table are the words found beside the map.
  const [given, setGiven] = useState(initialFind);
  if (given !== initialFind) {
    setGiven(initialFind);
    setFind(initialFind);
  }
  const [group, setGroup] = useState<{ keys: Set<string>; name: string } | null>(null);
  const [picked, setPicked] = useState<string | null>(() => (left?.query === query ? left.picked : null));
  const [closed, setClosed] = useState(false);
  const [rows, setRows] = useState(PAGE);
  const wide = useWide();
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const full = useRef<HTMLDivElement>(null);
  // The next page of the table starts at its top.
  useEffect(() => {
    if (full.current) full.current.scrollTop = 0;
  }, [tableId]);
  // The workspace takes what the hub's header leaves of the window, whatever the header's height.
  useLayoutEffect(() => {
    const fit = () => root.current?.style.setProperty("--sx-top", `${Math.round(root.current.getBoundingClientRect().top + window.scrollY)}px`);
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  const shown = useMemo(() => {
    const words = fold(find).split(/\s+/).filter(Boolean);
    return items.filter((x) => {
      if (group && !group.keys.has(x.key)) return false;
      const text = words.length ? fold(`${x.name} ${x.city} ${x.also}`) : "";
      return words.every((w) => text.includes(w));
    });
  }, [items, find, group]);
  const placed = useMemo(() => shown.filter((x) => x.placed), [shown]);
  const allPlaced = useMemo(() => items.filter((x) => x.placed).length, [items]);
  // None picked yet: the first of the list.
  const chosen = closed ? null : (items.find((x) => x.key === picked) ?? items[0] ?? null);
  const top = Math.max(1, ...items.map((x) => x.studies));
  const insets: Insets = useMemo(() => (wide ? { l: 440, r: chosen ? 404 : 24, t: 84, b: 168 } : { l: 16, r: 16, t: 16, b: 16 }), [wide, chosen]);

  const pick = (key: string) => {
    left = { query, picked: key };
    setPicked(key);
    setClosed(false);
  };
  /** From the map: the institution's row comes into view too. */
  const pickOnMap = (key: string) => {
    pick(key);
    const at = shown.findIndex((x) => x.key === key);
    if (at >= rows) setRows(at + 1);
    requestAnimationFrame(() => list.current?.querySelector(`[data-key="${CSS.escape(key)}"]`)?.scrollIntoView({ block: "nearest" }));
  };
  const turn = (to: boolean) => {
    const words = find.trim();
    start(() => {
      setWideOpen(to);
      router.push(`${without(to ? openHref : foldHref, "find")}${words ? `&find=${encodeURIComponent(words)}` : ""}`, { scroll: false });
    });
  };
  const narrow = !!group || !!find.trim();
  const found = `${query}&find=${encodeURIComponent(find.trim())}`;

  return (
    <OnMap.Provider value={(id) => {
      pick(id);
      turn(false);
    }}>
    <div className="sx-work" ref={root} data-testid="si-atlas" data-open={wideOpen || undefined}>
      <div className="sx-stage" data-testid="si-map-section" inert={wideOpen}>
        <SiteMap
          points={placed}
          total={allPlaced}
          withoutPlace={withoutPlace}
          partnersKnown={partnersKnown}
          insets={insets}
          selected={chosen?.key ?? null}
          onSelect={pickOnMap}
          onGroup={(keys, name) => {
            setGroup({ keys: new Set(keys), name });
            setFind("");
            setRows(PAGE);
          }}
        />
      </div>

      <ViewTransition name="sx-card" share={{ "sx-map": "sx-card-grow", default: "sx-card" }} default="none">
      <section className="sx-panel sx-left" aria-label="Institutions">
        {head}
        {wideOpen ? (
          <div className="sx-full" key="full" ref={full} data-testid="sx-full" aria-busy={moving}>
            <div className="sx-fullbar">
              <h2 id="si-sites-h">
                Trials on the left, papers on the right
                {narrowed && !moving && <span className="muted si-h-count"> {narrowed}</span>}
              </h2>
              <Link
                className="btn sx-turn"
                href={foldHref}
                prefetch={false}
                onNavigate={(e) => {
                  e.preventDefault();
                  turn(false);
                }}
                data-testid="sx-fold"
              >
                Show map
              </Link>
            </div>
            {open && table ? (
              <div>{table}</div>
            ) : (
              <div className="si-loading" role="status">
                <span className="small muted">Opening the full list…</span>
                {[92, 80, 88, 64, 76].map((w, i) => (
                  <div key={i} className="bar" style={{ width: `${w}%` }} />
                ))}
              </div>
            )}
          </div>
        ) : (
        <div className="sx-short" key="short">
        <div className="sx-find">
          <input
            type="search"
            value={find}
            maxLength={80}
            onChange={(e) => {
              setFind(e.target.value);
              setRows(PAGE);
            }}
            placeholder="Find a hospital or city"
            aria-label="Find a hospital or city in these results"
            data-testid="sx-find"
          />
          {filter}
        </div>
        <div className="sx-listbar">
          <span className="small muted">{order}</span>
          <Link
            className="btn sx-turn"
            href={openHref}
            prefetch={near}
            onMouseEnter={() => setNear(true)}
            onFocus={() => setNear(true)}
            onNavigate={(e) => {
              e.preventDefault();
              turn(true);
            }}
            title="Open the list out into the full table: every institution with its trials and papers side by side"
            data-testid="sx-expand"
          >
            Expand list
          </Link>
        </div>
        {narrow && (
          <p className="sx-narrow small" data-testid="sx-narrow">
            <span>
              {nf(shown.length)} of {nf(items.length)}
              {group ? ` around ${group.name || "this place"}` : ""}
            </span>
            {!group && shown.length > 0 && (
              <a href={`/sites/export?${found}`} data-testid="sx-csv">
                CSV of these
              </a>
            )}
            <button
              type="button"
              className="linklike"
              onClick={() => {
                setGroup(null);
                setFind("");
              }}
              data-testid="sx-all"
            >
              Show all
            </button>
          </p>
        )}
        {find.trim() && total > items.length && (
          <p className="sx-narrow small">
            <a href={`/sites?${found}&view=table`} data-testid="sx-find-all">
              Find it in all {nf(total)} institutions
            </a>
          </p>
        )}
        <div className="sx-list" ref={list} data-testid="sx-list">
          {notes}
          {shown.length === 0 && (narrow && items.length > 0 ? <p className="sx-empty">No institution here has these words in its name or city.</p> : map || kept ? empty : <p className="sx-empty muted">Loading the list and the map…</p>)}
          {shown.slice(0, rows).map((x) => (
            <button key={x.key} type="button" className="sx-row" data-key={x.key} aria-pressed={chosen?.key === x.key} onClick={() => pick(x.key)} data-testid="sx-row">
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
          {shown.length > rows && (
            <button type="button" className="sx-more-rows" onClick={() => setRows(rows + PAGE)}>
              Show {nf(Math.min(PAGE, shown.length - rows))} more of {nf(shown.length)}
            </button>
          )}
        </div>
        </div>
        )}
      </section>
      </ViewTransition>

      <div className="sx-right">
        {modes}
        {chosen && !wideOpen && (
          <Details
            key={chosen.key}
            x={chosen}
            query={query}
            condition={condition}
            years={years}
            marks={marks[chosen.key]}
            shortlists={shortlists}
            on={onShortlists[chosen.pick]}
            error={shortlistError}
            onClose={() => setClosed(true)}
          />
        )}
      </div>
    </div>
    </OnMap.Provider>
  );
}

/** In a row of the table: folds the list back and chooses the row's institution on the map. */
export function ShowOnMap({ id }: { id: string }) {
  const show = useContext(OnMap);
  return (
    <p className="small">
      <button type="button" className="linklike" onClick={() => show(id)} data-testid="sx-show-on-map">
        Show on the map
      </button>
    </p>
  );
}

/** Whether the panels lie over the map (else they stand under it). */
function useWide() {
  const [wide, setWide] = useState(true);
  useLayoutEffect(() => {
    const m = window.matchMedia("(min-width: 1101px)");
    const set = () => setWide(m.matches);
    set();
    m.addEventListener("change", set);
    return () => m.removeEventListener("change", set);
  }, []);
  return wide;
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
  error,
  onClose,
}: {
  x: AtlasItem;
  query: string;
  condition: string;
  years: [number, number];
  marks?: PartnerMark[];
  shortlists: AtlasLists[];
  on?: AtlasLists[];
  error?: string;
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
  const paperCount = (n: number, which: "confirmed" | "trials" | "observational", what: string) => (
    <StudyCount n={n} noun="paper" heading={`${x.name}: ${nf(n)} ${what}`} src={`/sites/publications?${query}&org=${encodeURIComponent(mine!.ror)}&which=${which}`} testId={`sx-papers-${which}`} />
  );
  const facts = [x.types.slice(0, 2).join(", "), x.beds].filter(Boolean).join(", ");
  const rw = x.papers !== null && x.openalexId ? openalexWorksUrl(condition, years[0], years[1], x.openalexId) : "";
  return (
    <section className="sx-panel sx-details" aria-label={x.name} data-testid="sm-card">
      <button type="button" className="sx-close" aria-label="Close" onClick={onClose}>
        ×
      </button>
      <header>
        <h2>{x.name}</h2>
        <p>
          {[x.city, x.country].filter(Boolean).join(", ")}
          {facts && (
            <>
              <br />
              <span data-testid="sx-facts">{facts}</span>
            </>
          )}
        </p>
        <PartnerBadges marks={marks} block short />
        {on?.map((l) => (
          <p key={l.id} className="small">
            On shortlist: <a href={`/sites/shortlists/${l.id}`}>{l.name}</a>
          </p>
        ))}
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
        <dt title="Started in the last five years">Recent</dt>
        <dd>{count(x.recent, "recent")}</dd>
        {mine && (
          <>
            <dt>Papers on clinical trials</dt>
            <dd>{paperCount(mine.trials, "trials", "on clinical trials")}</dd>
            <dt>Observational papers</dt>
            <dd>{paperCount(mine.observational, "observational", "observational")}</dd>
          </>
        )}
        <dt title={`Another, wider count: papers in OpenAlex ${years[0]}–${years[1]} with a word such as real-world or registry`}>Real-world papers</dt>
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
      {mine && <p className="small muted">A paper shows that someone here co-wrote it, not that patients were recruited here.</p>}

      {info && !("error" in info) && (
        <div className="sx-more small">
          {info.topics.length > 0 && <p data-testid="sx-topics">Topics: {info.topics.map((t) => `${t.label} (${nf(t.n)})`).join(", ")}</p>}
          {info.sponsors.length > 0 && <p>Lead sponsors: {info.sponsors.map((s) => `${s.name} (${nf(s.n)})`).join("; ")}</p>}
          <p>In {x.registries.map((r) => REGISTRY_NAME[r] ?? r).join(", ")}</p>
          {info.variants.length > 0 && (
            <p className="muted">
              Also registered as: {info.variants.join("; ")}
              {info.alias ? " (combined by the team's alias list)" : ""}
            </p>
          )}
          {(info.ror || x.qid) && (
            <p>
              {info.ror && (
                <>
                  ROR:{" "}
                  <a href={info.ror.id} target="_blank" rel="noreferrer">
                    {info.ror.name}
                  </a>
                  {info.ror.parent ? `, part of ${info.ror.parent}` : ""}
                </>
              )}
              {x.qid && (
                <>
                  {info.ror ? "; " : ""}
                  <a href={`https://www.wikidata.org/wiki/${x.qid}`} target="_blank" rel="noreferrer">
                    Wikidata
                  </a>
                </>
              )}
            </p>
          )}
        </div>
      )}

      <form action={addToShortlist} className="sx-add" data-testid="sx-add">
        <input type="hidden" name="search" value={query} />
        <input type="hidden" name="site" value={x.pick} />
        {error && <p className="issue-error small">{error}</p>}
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
