import { siteHref } from "@/lib/site-href";
import Link from "next/link";
import { Info } from "@/components/sites/Info";
import { ViewTransition, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/brand/Icon";
import { ViewTabs } from "@/components/sites/ViewTabs";
import { SubmitButton } from "@/components/sites/SubmitButton";
import { StepsBar } from "@/components/sites/StepsBar";
import { stepsAhead } from "@/lib/progress";
import { OVERVIEW_STEPS } from "@/lib/rwd-overview";
import { openRun, type Run } from "@/lib/search-run";
import { firstMissing, nextStep, resultsQuery, stepLabel, stepQuery, STEPS, type StepId } from "@/lib/search-steps";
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
/** Sources whose countries come from their own copy, whatever they are called there. */
const OWN_COUNTRIES: Cat[] = ["hdruk", "bbmri", "erdri", "ern", "ehden"];
/** The same search in another source or view: the disease and countries go along, also through the lists that have no disease. */
function sourceHref(sp: Params, change: Params): string {
  const list = (Array.isArray(sp.countries) ? sp.countries : (sp.countries ?? "").split(",")).filter(Boolean);
  // Some catalogues name places the other sources do not know ("European Union").
  const countries = OWN_COUNTRIES.includes(change.cat as Cat) || change.view === "studies" ? list : list.filter((c) => ALL_COUNTRIES.includes(c));
  const keep = { mode: "rwd", condition: sp.condition, countries, weak: sp.weak, holders: sp.holders };
  return siteHref(`/sites?${withParams({ ...keep, ...change }, { go: "1" })}`);
}

/**
 * What a form does not ask, because it is the same on every page of the search: the disease, the countries, and how the other
 * sources count. `own` are the fields the form has.
 */
export function Carried({ sp, own = [] }: { sp: Params; own?: string[] }) {
  return ["go", "condition", "countries", "whole", "weak", "holders"]
    .filter((k) => !own.includes(k))
    .flatMap((k) => (Array.isArray(sp[k]) ? sp[k] : [sp[k]]).filter((v): v is string => !!v).map((v) => <input key={`${k}:${v}`} type="hidden" name={k} value={v} />));
}
const toSource = (sp: Params, t: SourceTab) => sourceHref(sp, { ...(t.cat === "ema" ? {} : { cat: t.cat }), ...(t.studies ? { view: "studies" } : {}) });

type Mode = StepId | "results" | "saved" | "feasibility";
const isPage = (m?: Mode | null): m is StepId | "results" => m === "results" || STEPS.some((s) => s.id === m);

/**
 * The top of every page: where one can begin and what is kept, in the order of the work (a search, the saved ones, the
 * feasibility studies planned from them, shortlists), and under it the pages of the search in order (`StepsBar`; the user's
 * decision, January 2027: every page is searched, none is skipped, and Results brings them together).
 */
/** `mode`: the page's own; null for the shortlists, left out while it is not known yet (the waiting screen). `about`: the page's "i". */
export function ModeTabs({ mode, about }: { mode?: Mode | null; about?: ReactNode }) {
  const places: { on: boolean; href: string; icon: IconName; label: string }[] = [
    { on: isPage(mode), href: "/sites", icon: "sites", label: "Search" },
    { on: mode === "saved", href: "/sites/saved", icon: "checklist", label: "Saved searches" },
    { on: mode === "feasibility", href: "/feasibility", icon: "hospital", label: "Feasibility studies" },
    { on: mode === null, href: "/sites/shortlists", icon: "accounts", label: "Shortlists" },
  ];
  return (
    <ViewTransition name="sx-modes" share="sx-modes" default="none">
      <div className="sx-top">
        <div className="sx-modes">
          <nav aria-label="Site Intelligence" data-testid="si-modes">
            {places.map((t) => (
              <Link key={t.href} href={t.href} aria-current={t.on ? "page" : undefined} title={t.href === "/sites" ? "Begin a new search" : undefined}>
                <Icon name={t.icon} size={16} />
                {t.label}
              </Link>
            ))}
          </nav>
          {about}
        </div>
        {isPage(mode) && <Path at={mode} />}
      </div>
    </ViewTransition>
  );
}

const shownLabel = (id: StepId | "results") => (id === "results" ? "Results" : stepLabel(id));
/** The address of a page of this search: as it was searched, else with its settings to begin with. */
const pageHref = (run: Run, id: StepId | "results") => siteHref(id === "results" ? resultsQuery(run.scope) : (run.done[id] ?? run.hints[id] ?? stepQuery(id, run.scope)));

function Path({ at }: { at: StepId | "results" }) {
  const run = openRun();
  const done = run ? (Object.keys(run.done) as StepId[]) : [];
  const steps = [...STEPS.map((s) => s.id), "results" as const].map((id) => ({ id, label: shownLabel(id), done: id === "results" ? !!run?.savedId : done.includes(id), href: run && !firstMissing(done, id) ? pageHref(run, id) : null }));
  return (
    <div className="sp-bar">
      <StepsBar search={run?.key ?? ""} steps={steps} current={at} />
      {run && at !== "results" && <Onward run={run} at={at} testid="sp-next" />}
    </div>
  );
}
/** On to the next page, which is searched at once for the same disease and countries; its steps show as with any search. */
function Onward({ run, at, testid }: { run: Run; at: StepId; testid: string }) {
  const to = nextStep(at);
  const q = new URLSearchParams(pageHref(run, to).split("?")[1]);
  return (
    <form method="get" action="/sites" data-follow="" data-quiet={to === "rwd" ? undefined : ""} data-steps={to === "rwd" ? stepsAhead(OVERVIEW_STEPS) : undefined} className="sp-onward">
      {[...q].map(([k, v]) => (
        <input key={`${k}:${v}`} type="hidden" name={k} value={v} />
      ))}
      <SubmitButton label={to === "results" ? "See the results →" : `Next: ${shownLabel(to)} →`} busyLabel={to === "results" ? "Opening…" : "Searching…"} testid={testid} />
    </form>
  );
}

/** The views of a real-world data search: the same tabs as in "Studies and sites", in the same place. */
function RwdTabs({ sp, cat }: { sp: Params; cat: Cat }) {
  const group = GROUPS.find((g) => g.sources.some((t) => t.cat === cat));
  const all = { cat: "all" };
  return (
    <ViewTransition name="sx-tabs" share="sx-tabs" default="none">
      <div className="rw-tabs">
        <ViewTabs
          current={cat === "all" ? (sp.view === "sources" ? "sources" : "institutions") : (group?.id ?? "")}
          tabs={[
            { id: "institutions", label: "Institutions", href: sourceHref(sp, all) },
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

/**
 * The frame of every Site Intelligence page: the top with the pages of the search, and in the real-world data page its views and
 * sources, as "Studies and sites" has its own. No page title (the user's decision, December 2026: the space belongs to the
 * results); only a single shortlist shows its name. The empty search stands over a map. Under a page's results, the way on.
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
  /** The page of the search, "saved", "feasibility" (the list of studies), or null on shortlist pages. */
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
  const run = openRun();
  const about = !title && intro && (
    <Info title="About this page" testid={testid}>
      {intro}
    </Info>
  );
  return (
    <div className="si-app si-atlas" data-mode={mode === "sites" ? "registries" : (mode ?? "shortlists")} data-layout={start ? "start" : "page"}>
      <ModeTabs mode={mode} about={about} />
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
        {mode === "rwd" && cat ? (
          <div className="rw">
            <RwdTabs sp={sp} cat={cat} />
            <SourceChips sp={sp} cat={cat} />
            {children}
          </div>
        ) : (
          children
        )}
        {run && isPage(mode) && mode !== "results" && !start && (
          <div className="sp-end">
            <Onward run={run} at={mode} testid="sp-next-end" />
          </div>
        )}
      </div>
    </div>
  );
}
