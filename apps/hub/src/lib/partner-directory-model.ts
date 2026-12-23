/**
 * The Data partners page (`/partners`): BC Platforms' direct data partners and data networks (uploaded from the
 * Unify data partner app) and the networks' members (a file the team builds from each network's public pages),
 * to look at on their own, outside a feasibility study. Pure and unit-tested; internal only.
 */
import { csvCell } from "./site-intel-model";
import { FIELD_LABEL, type PartnerField } from "./partner-import-model";
import { countriesOf, countryKey, looseSame, nameKey, type NetworkMember } from "./partner-match-model";

export interface DirectoryPartner {
  id: string;
  name: string;
  country: string;
  setting: string;
  dataModel: string;
  dataPeriod: string;
  refresh: string;
  accessRoute: string;
  /** "direct" | "network" | "" (added by hand in a study, or no longer in its list). */
  list: string;
  /** Feasibility studies that ask this partner (titles), never the sample. */
  studies: { id: string; title: string }[];
}

export const SHOWS = ["all", "direct", "networks", "hand"] as const;
export type Show = (typeof SHOWS)[number];
export const SHOW_LABEL: Record<Show, string> = { all: "Everything", direct: "Direct data partners", networks: "Data networks and members", hand: "In studies, not in the lists" };

export interface DirectoryQuery {
  q: string;
  country: string;
  show: Show;
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export function parseDirectoryQuery(sp: Record<string, string | string[] | undefined>): DirectoryQuery {
  const show = one(sp.show);
  return { q: one(sp.q).trim().slice(0, 120), country: one(sp.country).trim().slice(0, 80), show: (SHOWS as readonly string[]).includes(show) ? (show as Show) : "all" };
}

/** Text to search: every word typed must be in the name (spelling evened out), or in another field as typed. */
// "Universitätsklinikum" is normalised as "universitaetsklinikum": typed "universitat" or "universitaet" both find it.
const fold = (s: string) => nameKey(s).replace(/ae/g, "a").replace(/oe/g, "o").replace(/ue/g, "u");

function matchesText(q: string, name: string, other: string[]): boolean {
  if (!q) return true;
  const hay = ` ${fold(name)} ${fold(other.join(" "))} `;
  return fold(q)
    .split(" ")
    .filter(Boolean)
    .every((w) => hay.includes(` ${w}`));
}

const inCountry = (country: string, c: string) => !country || countriesOf(c).includes(countryKey(country));

export interface NetworkGroup {
  /** The network's name as Unify gives it, else as the members file does. */
  name: string;
  /** The network's row in the Unify list, when it is there. */
  partner: DirectoryPartner | null;
  /** Other spellings of the name (the members file's, when it differs). */
  alsoNamed: string[];
  members: NetworkMember[];
  /** Rows of the members file without a member name: what the source says instead (no list, a town only). */
  notes: { kind: string; town: string; country: string; source: string; readOn: string }[];
  countries: string[];
  /** Where the members were read (hosts with dates). */
  sources: { url: string; readOn: string }[];
}

/** The data networks: the Unify list's rows with the members file's rows under the same network (name evened out, one letter's difference allowed). */
export function networkGroups(partners: DirectoryPartner[], members: NetworkMember[]): NetworkGroup[] {
  const groups: (NetworkGroup & { key: string })[] = partners
    .filter((p) => p.list === "network")
    .map((p) => ({ key: nameKey(p.name), name: p.name, partner: p, alsoNamed: [], members: [], notes: [], countries: [], sources: [] }));
  for (const m of members) {
    const key = nameKey(m.network);
    let g = groups.find((x) => x.key === key || looseSame(x.key, key));
    if (!g) {
      g = { key, name: m.network, partner: null, alsoNamed: [], members: [], notes: [], countries: [], sources: [] };
      groups.push(g);
    }
    if (m.network !== g.name && !g.alsoNamed.includes(m.network)) g.alsoNamed.push(m.network);
    if (m.name) g.members.push(m);
    else g.notes.push({ kind: m.kind, town: m.town, country: m.country, source: m.source, readOn: m.readOn });
    if (m.source && !g.sources.some((s) => s.url === m.source)) g.sources.push({ url: m.source, readOn: m.readOn });
  }
  for (const g of groups) {
    const cs = new Set<string>();
    for (const c of [g.partner?.country ?? "", ...g.members.map((m) => m.country), ...g.notes.map((n) => n.country)])
      for (const part of c.split(/[,;/|]/).map((x) => x.trim()).filter((x) => x && !/^not stated$/i.test(x))) cs.add(part);
    g.countries = [...cs].sort();
    g.members.sort((a, b) => a.country.localeCompare(b.country) || a.town.localeCompare(b.town) || a.name.localeCompare(b.name));
  }
  return groups.map(({ key: _k, ...g }) => g).sort((a, b) => b.members.length - a.members.length || a.name.localeCompare(b.name));
}

export interface Directory {
  direct: DirectoryPartner[];
  networks: (NetworkGroup & { shownMembers: NetworkMember[]; matchedNetwork: boolean })[];
  hand: DirectoryPartner[];
  /** Totals before filtering. */
  totals: { direct: number; directCountries: number; networks: number; members: number; hand: number };
  /** Every country named anywhere, for the filter. */
  countries: string[];
  /** The chosen country as the dropdown spells it ("" for any). */
  country: string;
  /** Fields of the Unify lists that at least one partner fills (so empty columns are left out). */
  fields: PartnerField[];
}

const FIELDS: PartnerField[] = ["setting", "dataModel", "dataPeriod", "refresh", "accessRoute"];
const splitCountries = (c: string) => c.split(/[,;/|]/).map((x) => x.trim()).filter((x) => x && !/^not stated$/i.test(x));

/** One spelling per country: files spell it differently ("GERMANY", "Germany"); a spelling not all in capitals wins, else title case. */
export function countryNames(spellings: string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const s of spellings) {
    const k = countryKey(s);
    if (!k) continue;
    const had = out.get(k);
    const caps = (x: string) => x === x.toUpperCase();
    if (!had || (caps(had) && !caps(s))) out.set(k, s);
  }
  for (const [k, v] of out) if (v === v.toUpperCase() && v.length > 3) out.set(k, v.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (x) => x.toUpperCase()));
  return out;
}

/** Everything the page shows, filtered by the query. */
export function buildDirectory(partners: DirectoryPartner[], members: NetworkMember[], q: DirectoryQuery): Directory {
  const byName = (a: DirectoryPartner, b: DirectoryPartner) => a.country.localeCompare(b.country) || a.name.localeCompare(b.name);
  const allDirect = partners.filter((p) => p.list === "direct").sort(byName);
  const allHand = partners.filter((p) => p.list === "").sort(byName);
  const groups = networkGroups(partners, members);
  const keep = (p: DirectoryPartner) => inCountry(q.country, p.country) && matchesText(q.q, p.name, FIELDS.map((f) => p[f]));
  const networks = groups
    .map((g) => {
      const matchedNetwork = matchesText(q.q, g.name, [...g.alsoNamed, g.partner ? FIELDS.map((f) => g.partner![f]).join(" ") : ""]);
      const shownMembers = g.members.filter((m) => inCountry(q.country, m.country) && (matchedNetwork || matchesText(q.q, m.name, [m.town, m.kind])));
      return { ...g, shownMembers, matchedNetwork };
    })
    .filter((g) => (q.country ? g.countries.some((c) => countryKey(c) === countryKey(q.country)) : true) && (g.matchedNetwork || g.shownMembers.length > 0));
  const names = countryNames([...partners.flatMap((p) => splitCountries(p.country)), ...members.flatMap((m) => splitCountries(m.country))]);
  const directCountries = new Set(allDirect.flatMap((p) => splitCountries(p.country).map(countryKey)));
  return {
    direct: q.show === "all" || q.show === "direct" ? allDirect.filter(keep) : [],
    networks: q.show === "all" || q.show === "networks" ? networks : [],
    hand: q.show === "all" || q.show === "hand" ? allHand.filter(keep) : [],
    totals: { direct: allDirect.length, directCountries: directCountries.size, networks: groups.length, members: groups.reduce((n, g) => n + g.members.length, 0), hand: allHand.length },
    countries: [...names.values()].sort((a, b) => a.localeCompare(b)),
    country: q.country ? (names.get(countryKey(q.country)) ?? q.country) : "",
    fields: FIELDS.filter((f) => partners.some((p) => p.list && p[f])),
  };
}

/** Partners per country, most first (direct partners only). */
export function byCountry(direct: DirectoryPartner[]): { country: string; n: number }[] {
  const names = countryNames(direct.flatMap((p) => splitCountries(p.country)));
  const m = new Map<string, number>();
  for (const p of direct) {
    const cs = splitCountries(p.country).map((c) => names.get(countryKey(c)) ?? c);
    for (const c of cs.length ? [...new Set(cs)] : ["Not stated"]) m.set(c, (m.get(c) ?? 0) + 1);
  }
  return [...m].map(([country, n]) => ({ country, n })).sort((a, b) => b.n - a.n || a.country.localeCompare(b.country));
}

/** The page's rows as CSV: one section per list, with where each came from. */
export function directoryCsv(d: Directory, meta: { query: string; lines: string[] }): string {
  const out: string[] = [];
  const row = (cells: (string | number)[]) => out.push(cells.map(csvCell).join(","));
  row(["BC Platforms data partners (internal)"]);
  row([`Search: ${meta.query}`]);
  for (const l of meta.lines) row([l]);
  out.push("");
  const fieldCols = d.fields.map((f) => FIELD_LABEL[f]);
  if (d.direct.length) {
    row(["Direct data partners"]);
    row(["Name", "Country", ...fieldCols, "Feasibility studies"]);
    for (const p of d.direct) row([p.name, p.country, ...d.fields.map((f) => p[f]), p.studies.map((s) => s.title).join("; ")]);
    out.push("");
  }
  if (d.networks.length) {
    row(["Data networks and their members"]);
    row(["Network", "In the Unify list", "Member", "Town", "Country", "Kind (as the source says)", "Source page", "Read on"]);
    for (const g of d.networks) {
      if (!g.shownMembers.length) row([g.name, g.partner ? "yes" : "no", "", "", g.countries.join(", "), g.notes.map((n) => n.kind).filter(Boolean).join("; ") || "No member list uploaded", "", ""]);
      for (const m of g.shownMembers) row([g.name, g.partner ? "yes" : "no", m.name, m.town, m.country, m.kind, m.source, m.readOn]);
    }
    out.push("");
  }
  if (d.hand.length) {
    row(["In feasibility studies, not in the lists"]);
    row(["Name", "Country", ...fieldCols, "Feasibility studies"]);
    for (const p of d.hand) row([p.name, p.country, ...d.fields.map((f) => p[f]), p.studies.map((s) => s.title).join("; ")]);
  }
  return out.join("\n") + "\n";
}

/** Query string for links that keep the search. */
export function directoryHref(q: DirectoryQuery, over: Partial<DirectoryQuery> = {}, path = "/partners"): string {
  const v = { ...q, ...over };
  const p = new URLSearchParams();
  if (v.q) p.set("q", v.q);
  if (v.country) p.set("country", v.country);
  if (v.show !== "all") p.set("show", v.show);
  const s = p.toString();
  return s ? `${path}?${s}` : path;
}
