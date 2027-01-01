import { StudyTop } from "@/components/feasibility/StudyTop";
import { siteHref, studyHere, type StudyHere } from "@/lib/study-place";
import { naming } from "@/lib/disease-names";
import { allNamesOf } from "@/lib/epi-fetch";
import { firstSearch, otherScope, sameScope, sameSearch, searchIn } from "@/lib/study-search-model";
import { makeStudySearch } from "../feasibility/search-actions";
import Link from "next/link";
import { Info } from "@/components/sites/Info";
import { ViewTransition, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/brand/Icon";
import { ViewTabs } from "@/components/sites/ViewTabs";
import { orphaName } from "@/lib/erdri";
import { ALL_COUNTRIES } from "@/lib/site-intel-model";

type Params = Record<string, string | string[] | undefined>;

function withParams(base: Params, change: Params): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...base, ...change })) {
    if (v === undefined || k === "refresh") continue;
    for (const x of Array.isArray(v) ? v : [v]) if (x !== "") p.append(k, x);
  }
  return p.toString();
}

export type Cat = "all" | "ema" | "hdruk" | "ehden" | "hdhfr" | "bbmri" | "erdri" | "ern" | "hri" | "claims";
const CATS: Cat[] = ["all", "ema", "hdruk", "ehden", "hdhfr", "bbmri", "erdri", "ern", "hri", "claims"];
/** The real-world data source a request shows (the HMA-EMA catalogue when none or an unknown one is named). */
export const rwdCat = (sp: Params): Cat => (CATS.find((c) => c === sp.cat) ?? "ema");

/** A source as the tabs name it: its own page (`cat`), or the studies of the HMA-EMA catalogue. */
interface SourceTab {
  cat: Cat;
  studies?: true;
  name: string;
  hint: string;
}
/**
 * The views of a real-world data search, in the place where "Studies and sites" has its own (the user's request, 28 December
 * 2026: the two pages alike): the institutions, what each source found, then the sources themselves in their groups.
 */
const GROUPS: { id: string; label: string; sources: SourceTab[] }[] = [
  {
    id: "catalogues",
    label: "Data catalogues",
    sources: [
      { cat: "ema", name: "HMA-EMA catalogue", hint: "Europe" },
      { cat: "ema", studies: true, name: "HMA-EMA studies", hint: "Europe" },
      { cat: "hdruk", name: "HDR UK Gateway", hint: "UK" },
      { cat: "hdhfr", name: "French national catalogue", hint: "Health Data Hub" },
      { cat: "hri", name: "Health-RI catalogue", hint: "Netherlands" },
      { cat: "claims", name: "Claims and administrative data", hint: "by country" },
    ],
  },
  {
    id: "biobanks",
    label: "Biobanks and registries",
    sources: [
      { cat: "bbmri", name: "BBMRI-ERIC Directory", hint: "biobanks" },
      { cat: "erdri", name: "ERDRI", hint: "rare disease registries" },
    ],
  },
  {
    id: "networks",
    label: "Networks and partners",
    sources: [
      { cat: "ern", name: "European Reference Networks", hint: "hospitals" },
      { cat: "ehden", name: "EHDEN data partners", hint: "OMOP" },
    ],
  },
];
/** Lists without a condition: they show at once, whole, and can be narrowed. */
const LISTS: Cat[] = ["claims", "ern", "ehden"];
/** Sources whose countries come from their own copy, whatever they are called there. */
const OWN_COUNTRIES: Cat[] = ["hdruk", "bbmri", "erdri", "ern", "ehden"];
/** Whether a real-world data page shows results (else its form stands over the map). */
export const rwdSearched = (sp: Params) => sp.go === "1" || LISTS.includes(rwdCat(sp));

/**
 * The same search in another source or view: the condition and countries go along, also through the lists that have no
 * condition. A list opened on its own is no search yet: the other tabs then open their forms instead of searching everything.
 */
function sourceHref(sp: Params, change: Params): string {
  const list = (Array.isArray(sp.countries) ? sp.countries : (sp.countries ?? "").split(",")).filter(Boolean);
  // Some catalogues name places the other sources do not know ("European Union").
  const countries = OWN_COUNTRIES.includes(change.cat as Cat) || change.view === "studies" ? list : list.filter((c) => ALL_COUNTRIES.includes(c));
  const typed = typeof sp.condition === "string" ? sp.condition : "";
  const condition = (change.cat !== "erdri" && orphaName(typed)) || typed;
  const keep = { mode: "rwd", condition, countries, weak: sp.weak, holders: sp.holders };
  return siteHref(`/sites?${withParams({ ...keep, ...change }, sp.go === "1" ? { go: "1" } : {})}`);
}

/** What a source's own form does not ask, kept with it for the other tabs: `own` are the fields the form has. */
export function Carried({ sp, own }: { sp: Params; own: string[] }) {
  return ["go", "condition", "countries", "weak", "holders"]
    .filter((k) => !own.includes(k))
    .flatMap((k) => (Array.isArray(sp[k]) ? sp[k] : [sp[k]]).filter((v): v is string => !!v).map((v) => <input key={`${k}:${v}`} type="hidden" name={k} value={v} />));
}
const toSource = (sp: Params, t: SourceTab) => sourceHref(sp, { ...(t.cat === "ema" ? {} : { cat: t.cat }), ...(t.studies ? { view: "studies" } : {}) });

type Mode = "registries" | "rwd" | "epi" | "studies" | "saved" | "feasibility";

/**
 * The four modes, fully isolated (the user's decision, December 2026): each opens its own empty search; nothing is carried
 * over. What is kept stands beside them, in the order of the work: saved searches, the feasibility studies planned from them (the
 * user's decision, January 2027: they were a module of their own), and shortlists.
 */
/** `mode`: the page's own ("saved" for saved searches, "feasibility" for the list of studies); null for the shortlists, left out while it is not known yet (the waiting screen). `about`: the page's "i". */
export function ModeTabs({ mode, about }: { mode?: Mode | null; about?: ReactNode }) {
  const tabs: { mode: Mode; href: string; icon: IconName; label: string }[] = [
    { mode: "registries", href: "/sites", icon: "sites", label: "Studies and sites" },
    { mode: "rwd", href: "/sites?mode=rwd&cat=all", icon: "data", label: "Real-world data sources" },
    { mode: "epi", href: "/sites?mode=epi", icon: "research", label: "Disease epidemiology" },
    { mode: "studies", href: "/sites?mode=studies", icon: "storylines", label: "Published studies" },
  ];
  return (
    <ViewTransition name="sx-modes" share="sx-modes" default="none">
    <div className="sx-modes">
      <nav aria-label="What to search" data-testid="si-modes">
        {tabs.map((t) => (
          <Link key={t.mode} href={t.href} aria-current={mode === t.mode ? "page" : undefined}>
            <Icon name={t.icon} size={16} />
            {t.label}
          </Link>
        ))}
      </nav>
      {about}
      <nav aria-label="Saved" data-testid="si-saved">
        <Link href="/sites/saved" aria-current={mode === "saved" ? "page" : undefined}>
          <Icon name="checklist" size={16} />
          Saved searches
        </Link>
        <Link href="/feasibility" aria-current={mode === "feasibility" ? "page" : undefined}>
          <Icon name="hospital" size={16} />
          Feasibility studies
        </Link>
        <Link href="/sites/shortlists" aria-current={mode === null ? "page" : undefined}>
          <Icon name="accounts" size={16} />
          Shortlists
        </Link>
      </nav>
    </div>
    </ViewTransition>
  );
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const many = (v: string | string[] | undefined) => (Array.isArray(v) ? v : (v ?? "").split(",")).filter(Boolean);

/**
 * On top while the search works for a feasibility study: the study with its steps, and the four searches, each opening with the
 * study's disease and countries. Trying other settings is free; it is said when they are not the study's own search, which is
 * the one its assessment and report rest on.
 */
function StudySearch({ study, sp, mode, about }: { study: StudyHere; sp: Params; mode: Mode | null; about?: ReactNode }) {
  const own = firstSearch(study, study.last?.params ?? null);
  const scope = new URLSearchParams(own);
  const place = new URLSearchParams([...scope].filter(([k]) => k === "condition" || k === "countries")).toString();
  const tabs: { mode: Mode; href: string; icon: IconName; label: string }[] = [
    { mode: "registries", href: siteHref(study.search), icon: "sites", label: "Hospitals and studies" },
    { mode: "rwd", href: siteHref(`mode=rwd&cat=all${place ? `&go=1&view=records&${place}` : ""}`), icon: "data", label: "Real-world data" },
    { mode: "epi", href: siteHref(`mode=epi${place ? `&${place}` : ""}`), icon: "research", label: "Disease epidemiology" },
    { mode: "studies", href: siteHref(`mode=studies${place ? `&${place}` : ""}`), icon: "storylines", label: "Published studies" },
  ];
  const condition = one(sp.condition);
  const here = mode === "registries" ? searchIn(sp) : "";
  const isOwn = mode === "registries" ? !here || sameSearch(study.search, here) : !study.search || !condition || sameScope(study.search, condition, many(sp.countries));
  // Planned from a saved search: the protocol may ask for something else than was searched before it.
  const other = study.startSearch && mode === "registries" ? otherScope(here || own, study.protocol, sameDisease) : null;
  const day = study.last?.ranAt.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <>
      <StudyTop title={study.title} customer={study.customer} version={study.withPartners ? 2 : 1} sample={study.sample} steps={study.steps} current="search" />
      <div className="sx-modes fs-searches">
        <nav aria-label="What to search" data-testid="si-modes">
          {tabs.map((t) => (
            <Link key={t.mode} href={t.href} aria-current={mode === t.mode ? "page" : undefined}>
              <Icon name={t.icon} size={16} />
              {t.label}
            </Link>
          ))}
        </nav>
        {about}
        {isOwn ? (
          here && (
            <p className="fs-own" data-testid="fk-own">
              The study&apos;s own search{day ? `, last kept on ${day}` : ""}
            </p>
          )
        ) : (
          <div className="fs-own" data-testid="fk-other">
            <span>Not the study&apos;s own search.</span> <Link href={mode === "registries" ? tabs[0].href : tabs[1].href}>Back to it</Link>
            {here && !study.sample && (
              <form action={makeStudySearch}>
                <input type="hidden" name="study" value={study.id} />
                <input type="hidden" name="search" value={here} />
                <button type="submit" className="linklike" data-testid="fk-make-own">
                  Make this the study&apos;s search
                </button>
              </form>
            )}
          </div>
        )}
      </div>
      {other && (
        <p className="fs-differs" data-testid="fk-differs">
          <span>
            {here ? "This search" : "The saved search"} differs from the protocol: {differs(other, study.protocol.condition)}.
          </span>{" "}
          <Link href={siteHref(other.search)}>Search what the protocol names</Link>
        </p>
      )}
    </>
  );
}
/** By any of its names, and also when one is a form of the other ("severe asthma"): only another disease is worth a word. */
const sameDisease = (a: string, b: string) => [[a, b], [b, a]].some(([x, y]) => naming([x, ...allNamesOf(x)], y) === "named");
const listed = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);
const differs = (o: NonNullable<ReturnType<typeof otherScope>>, condition: string) =>
  [o.disease ? `the protocol is about ${condition}` : "", o.missing.length ? `it leaves out ${listed(o.missing)}` : "", o.extra.length ? `the protocol does not name ${listed(o.extra)}` : ""].filter(Boolean).join("; ");

/** The views of a real-world data search: the same tabs as in "Studies and sites", in the same place. */
function RwdTabs({ sp, cat }: { sp: Params; cat: Cat }) {
  const group = GROUPS.find((g) => g.sources.some((t) => t.cat === cat));
  const all = { cat: "all" };
  return (
    <ViewTransition name="sx-tabs" share="sx-tabs" default="none">
      <div className="rw-tabs">
        <ViewTabs
          current={cat === "all" ? (sp.view === "sources" ? "sources" : sp.view === "records" && studyHere() ? "records" : "institutions") : (group?.id ?? "")}
          tabs={[
            { id: "institutions", label: "Institutions", href: sourceHref(sp, all) },
            // Record by record, for a study: the coverage of its criteria is read from the entries themselves.
            ...(studyHere() ? [{ id: "records", label: "Data sources", href: sourceHref(sp, { ...all, view: "records" }) }] : []),
            { id: "sources", label: "By source", href: sourceHref(sp, { ...all, view: "sources" }) },
            ...GROUPS.map((g) => ({ id: g.id, label: g.label, href: toSource(sp, g.sources[0]) })),
          ]}
        />
      </div>
    </ViewTransition>
  );
}

const isOpen = (sp: Params, cat: Cat, t: SourceTab) => t.cat === cat && (cat !== "ema" || !!t.studies === (sp.view === "studies"));
function SourceLinks({ sp, cat, sources }: { sp: Params; cat: Cat; sources: SourceTab[] }) {
  return sources.map((t) => (
    <Link key={t.name} href={toSource(sp, t)} aria-current={isOpen(sp, cat, t) ? "page" : undefined}>
      {t.name} <span className="muted small">({t.hint})</span>
    </Link>
  ));
}

/** The sources of the group that is open, as the study types of the papers are in "Studies and sites". */
function SourceChips({ sp, cat }: { sp: Params; cat: Cat }) {
  const group = GROUPS.find((g) => g.sources.some((t) => t.cat === cat));
  if (!group) return null;
  return (
    <nav className="si-views rw-chips" aria-label={`Sources: ${group.label}`} data-testid="rwd-catalogues">
      <SourceLinks sp={sp} cat={cat} sources={group.sources} />
    </nav>
  );
}

const nameOf = (sp: Params, cat: Cat) => GROUPS.flatMap((g) => g.sources).find((t) => isOpen(sp, cat, t));

/** Under the first form: every source on its own, for who wants one of them only. */
function OneSource({ sp, cat }: { sp: Params; cat: Cat }) {
  return (
    <div className="sx-start-foot">
      <p className="small strong">{cat === "all" ? "Or search one source" : "Other sources"}</p>
      <nav aria-label="Which source" data-testid="rwd-catalogues">
        {cat !== "all" && (
          <div className="rw-group">
            <div>
              <Link href={sourceHref(sp, { cat: "all" })}>All sources at once</Link>
            </div>
          </div>
        )}
        {GROUPS.map((g) => (
          <div key={g.id} className="rw-group" role="group" aria-label={g.label}>
            <span className="muted small">{g.label}</span>
            <div>
              <SourceLinks sp={sp} cat={cat} sources={g.sources} />
            </div>
          </div>
        ))}
      </nav>
    </div>
  );
}

/**
 * The frame of every Site Intelligence page: the modes in a slim bar on top and, in real-world data mode, the views and
 * sources in the head, as "Studies and sites" has its own. No page title (the user's decision, December 2026: the menu already says where you are, and the space
 * belongs to the results); only a single shortlist shows its name. The empty search stands over a map.
 */
export function SiShell({
  sp = {},
  mode,
  cat,
  name,
  title,
  crumb,
  intro,
  actions,
  testid,
  start,
  children,
}: {
  sp?: Params;
  /** The mode the page belongs to; null on shortlist pages, "saved" on saved searches, "feasibility" on the list of studies. */
  mode: Mode | null;
  cat?: Cat;
  /** What the page is, for screen readers only. */
  name?: string;
  /** Shown on top: the name of one shortlist. */
  title?: ReactNode;
  crumb?: ReactNode;
  intro?: ReactNode;
  actions?: ReactNode;
  testid?: string;
  /** The empty search: its form stands over the map. */
  start?: boolean;
  children?: ReactNode;
}) {
  const study = studyHere();
  const about = !title && intro && (
    <Info title="About this page" testid={testid}>
      {intro}
    </Info>
  );
  return (
    <div className="si-app si-atlas" data-mode={mode ?? "shortlists"} data-study={study ? "" : undefined} data-layout={start ? "start" : "page"}>
      {study ? <StudySearch study={study} sp={sp} mode={mode} about={about} /> : <ModeTabs mode={mode} about={about} />}
      <div className="sx-doc">
        {name && <h1 className="sr-only">{name}</h1>}
        {title && (
          <header className="sx-title" data-testid={testid}>
            <div>
              {crumb && <p className="sx-crumb">{crumb}</p>}
              <h1>{title}</h1>
              {intro && <Info title="About this page">{intro}</Info>}
            </div>
            {actions && <div className="sx-actions">{actions}</div>}
          </header>
        )}
        {mode === "rwd" && cat && start ? (
          <section className="sx-panel sx-start rw-start">
            <h1>{cat === "all" ? "Who holds real-world data on this disease?" : nameOf(sp, cat)?.name}</h1>
            {children}
            <OneSource sp={sp} cat={cat} />
          </section>
        ) : mode === "rwd" && cat ? (
          <div className="rw">
            <RwdTabs sp={sp} cat={cat} />
            <SourceChips sp={sp} cat={cat} />
            {children}
          </div>
        ) : (
          children
        )}
      </div>
    </div>
  );
}
