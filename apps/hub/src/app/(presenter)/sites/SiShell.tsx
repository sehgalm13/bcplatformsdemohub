import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/brand/Icon";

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

type Mode = "registries" | "rwd" | "epi" | "studies";

/** The four modes, fully isolated (the user's decision, December 2026): each opens its own empty search; nothing is carried over. */
function ModeTabs({ mode }: { mode: Mode | null }) {
  return (
    <nav className="si-views si-modes" aria-label="What to search" data-testid="si-modes">
      <Link href="/sites" className={mode === "registries" ? "active" : ""} aria-current={mode === "registries" ? "page" : undefined}>
        <Icon name="sites" size={16} />
        Clinical trial registries
      </Link>
      <Link href="/sites?mode=rwd&cat=all" className={mode === "rwd" ? "active" : ""} aria-current={mode === "rwd" ? "page" : undefined}>
        <Icon name="data" size={16} />
        Real-world data sources
      </Link>
      <Link href="/sites?mode=epi" className={mode === "epi" ? "active" : ""} aria-current={mode === "epi" ? "page" : undefined}>
        <Icon name="research" size={16} />
        Disease epidemiology
      </Link>
      <Link href="/sites?mode=studies" className={mode === "studies" ? "active" : ""} aria-current={mode === "studies" ? "page" : undefined}>
        <Icon name="storylines" size={16} />
        Published studies
      </Link>
    </nav>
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
 * The frame of every Site Intelligence page: a compact title bar across the full width, a sidebar with
 * the modes and (in real-world data mode) every source in its group, and the page's content in the
 * remaining width. Navigation only: the links, labels and test hooks are those the pages had before.
 */
export function SiShell({
  sp = {},
  mode,
  cat,
  title,
  crumb,
  intro,
  actions,
  testid,
  children,
}: {
  sp?: Params;
  /** The mode the page belongs to; null on shortlist pages. */
  mode: Mode | null;
  cat?: Cat;
  title: ReactNode;
  crumb?: ReactNode;
  intro?: ReactNode;
  actions?: ReactNode;
  testid?: string;
  children: ReactNode;
}) {
  return (
    <div className="si-app" data-mode={mode ?? "shortlists"}>
      <header className="si-top" data-testid={testid}>
        <div className="si-top-text">
          <p className="si-top-eyebrow">
            <Icon name="sites" size={16} />
            {crumb ?? "Prepare · Site Intelligence"}
          </p>
          <h1>{title}</h1>
          {intro && <div className="si-top-intro">{intro}</div>}
        </div>
        {actions && <div className="si-top-actions">{actions}</div>}
      </header>
      <div className="si-body">
        <aside className="si-side" aria-label="Site Intelligence">
          <p className="si-side-label">Search</p>
          <ModeTabs mode={mode} />
          {mode === "rwd" && cat && <CatalogueTabs sp={sp} cat={cat} />}
          <p className="si-side-label">Saved</p>
          <nav className="si-views si-side-saved" aria-label="Saved">
            <Link href="/sites/shortlists" className={mode === null ? "active" : ""} aria-current={mode === null ? "page" : undefined}>
              <Icon name="accounts" size={16} />
              Shortlists
            </Link>
          </nav>
        </aside>
        <div className="si-main">{children}</div>
      </div>
    </div>
  );
}
