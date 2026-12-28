import Link from "next/link";
import { Info } from "@/components/sites/Info";
import { ViewTransition, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/brand/Icon";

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

/** The sources in groups: the overview, data catalogues, biobanks and registries, networks and partners. */
const CAT_GROUPS: { label: string; tabs: { cat: Cat; name: string; hint: string; keepCondition: boolean }[] }[] = [
  { label: "Overview", tabs: [{ cat: "all", name: "All sources", hint: "one search", keepCondition: true }] },
  {
    label: "Data catalogues",
    tabs: [
      { cat: "ema", name: "HMA-EMA catalogue", hint: "Europe", keepCondition: true },
      { cat: "hdruk", name: "HDR UK Gateway", hint: "UK", keepCondition: true },
      { cat: "hdhfr", name: "French national catalogue", hint: "Health Data Hub", keepCondition: true },
      { cat: "hri", name: "Health-RI catalogue", hint: "Netherlands", keepCondition: true },
      { cat: "claims", name: "Claims and administrative data", hint: "by country", keepCondition: true },
    ],
  },
  {
    label: "Biobanks and registries",
    tabs: [
      { cat: "bbmri", name: "BBMRI-ERIC Directory", hint: "biobanks", keepCondition: true },
      { cat: "erdri", name: "ERDRI", hint: "rare disease registries", keepCondition: true },
    ],
  },
  {
    label: "Networks and partners",
    tabs: [
      { cat: "ern", name: "European Reference Networks", hint: "hospitals", keepCondition: false },
      { cat: "ehden", name: "EHDEN data partners", hint: "OMOP", keepCondition: false },
    ],
  },
];

type Mode = "registries" | "rwd" | "epi" | "studies" | "saved";

/**
 * The four modes, fully isolated (the user's decision, December 2026): each opens its own empty search; nothing is carried
 * over. Saved searches and shortlists stand beside them.
 */
/** `mode`: the page's own ("saved" for saved searches); null for the shortlists, left out while it is not known yet (the waiting screen). `about`: the page's "i". */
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
          <Icon name="requests" size={16} />
          Saved searches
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

/** The real-world data sources, searched one at a time on their own tabs (their fields differ), or all at once on the overview. */
function CatalogueTabs({ sp, cat }: { sp: Params; cat: Cat }) {
  return (
    <nav className="si-cat-groups" aria-label="Which source" data-testid="rwd-catalogues">
      {CAT_GROUPS.map((g) => (
        <div key={g.label} className="si-cat-group" role="group" aria-label={g.label}>
          <span className="si-cat-label">{g.label}</span>
          <div className="si-views si-wrap">
            {g.tabs.map((t) => (
              <Link
                key={t.cat}
                href={`/sites?${withParams(t.keepCondition ? { mode: "rwd", condition: sp.condition, countries: sp.countries } : { mode: "rwd", countries: sp.countries }, t.cat === "ema" ? {} : { cat: t.cat })}`}
                className={cat === t.cat ? "active" : ""}
                aria-current={cat === t.cat ? "page" : undefined}
              >
                {t.name} <span className="muted small">({t.hint})</span>
              </Link>
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
}

/**
 * The frame of every Site Intelligence page: the modes in a slim bar on top and, in real-world data mode, every source in
 * its group at the side. No page title (the user's decision, December 2026: the menu already says where you are, and the space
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
  /** The mode the page belongs to; null on shortlist pages, "saved" on saved searches. */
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
  return (
    <div className="si-app si-atlas" data-mode={mode ?? "shortlists"} data-layout={start ? "start" : "page"}>
      <ModeTabs
        mode={mode}
        about={
          !title &&
          intro && (
            <Info title="About this page" testid={testid}>
              {intro}
            </Info>
          )
        }
      />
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
          <div className="sx-cols">
            <aside className="sx-panel sx-sources" aria-label="Sources">
              <CatalogueTabs sp={sp} cat={cat} />
            </aside>
            <div className="sx-col">{children}</div>
          </div>
        ) : (
          children
        )}
      </div>
    </div>
  );
}
