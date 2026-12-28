/**
 * Which rows of a feasibility study's public search are on BC Platforms' own lists: the direct data partners and
 * the data networks (both uploaded from Unify's exports), and the networks' member hospitals (a file the team
 * builds from each network's own public pages: network, member, town, country, kind, source page, read on).
 * Pure and unit-tested.
 *
 * A mark is internal: it is shown to presenters in the Public search and Candidate sources steps, never in the
 * customer report or on an account page. A match is never guessed from part of a name:
 * - a name matches when it is the same after spelling is evened out (`normaliseName`: accents, case, punctuation,
 *   legal suffixes), or the same without the row's own city before or after it ("Lyon - Clinique X", "Clinique X, Lyon");
 * - the country must agree when both sides give one;
 * - a member with a town matches a row with a city only in that town (namesakes such as "Clinique Pasteur" exist in
 *   several towns); a row without a city matches only when no other member in that country has the same name;
 * - a member listed without a name (the source shows only a town, or names no members) never marks a row;
 * - "Name includes <network>" is said apart: the row's name contains the network's name as whole words, which
 *   suggests, but does not show, that it belongs to the network.
 * Being a member of a network does not show that the member's data is in it; the marks say so.
 */
import { normaliseName, sameCity, withoutCityPrefix } from "./site-intel-model";
import { headerKey, parseDelimited, repairMojibake } from "./partner-import-model";

export type MarkKind = "direct" | "network" | "member" | "named";

export interface PartnerMark {
  kind: MarkKind;
  /** The badge's words. */
  text: string;
  /** Shorter words for table rows, where the row already names the institution. */
  short: string;
  /** What it is based on (the badge's tooltip). */
  title: string;
}

/** A partner on one of the two Unify lists. */
export interface ListedPartner {
  list: "direct" | "network";
  name: string;
  /** As uploaded; "not stated", empty or several countries ("Finland, Sweden") are allowed. */
  country: string;
}

/** One row of the network members file. */
export interface NetworkMember {
  network: string;
  /** "" when the source names no member (only a town, or only a count). */
  name: string;
  town: string;
  country: string;
  kind: string;
  source: string;
  readOn: string;
}

export interface MembersMeta {
  at: string;
  by: string;
  file: string;
  members: number;
  networks: string[];
  /** Rows without a member name (kept, never matched). */
  unnamed: number;
  used: Partial<Record<MemberField, string>>;
  ignored: string[];
}

export class MembersImportError extends Error {}

// ---------- the members file ----------

type MemberField = "network" | "name" | "town" | "country" | "kind" | "source" | "readOn";
const MEMBER_FIELDS: MemberField[] = ["network", "name", "town", "country", "kind", "source", "readOn"];
const MEMBER_SYNONYMS: Record<MemberField, string[]> = {
  network: ["network", "datanetwork", "networkname"],
  name: ["member", "membername", "hospital", "institution", "establishment", "site", "name", "organisation", "organization"],
  town: ["town", "city", "place", "locality"],
  country: ["country"],
  kind: ["kind", "type", "category"],
  source: ["sourcepage", "source", "url", "page", "link", "website"],
  readOn: ["readon", "read", "retrieved", "date", "asof"],
};
const MEMBER_LABEL: Record<MemberField, string> = { network: "Network", name: "Member", town: "Town", country: "Country", kind: "Kind", source: "Source page", readOn: "Read on" };
export { MEMBER_LABEL };
const MAX = 200;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const PHONE = /(?:\+|00)\d[\d\s().-]{6,}\d/;
const cell = (v: string | undefined) => {
  const t = repairMojibake(v ?? "").replace(/\s+/g, " ").trim();
  return !t || EMAIL.test(t) || PHONE.test(t) ? "" : t.slice(0, MAX);
};

/** A header's field: the header is a synonym, or starts with one ("Member as named by the source"). */
function memberField(h: string): MemberField | null {
  const k = headerKey(h);
  if (!k) return null;
  for (const f of MEMBER_FIELDS) if (MEMBER_SYNONYMS[f].includes(k)) return f;
  for (const f of MEMBER_FIELDS) if (MEMBER_SYNONYMS[f].some((s) => s.length >= 4 && k.startsWith(s))) return f;
  return null;
}

/** Reads the members file (CSV text or sheet rows). Needs a network column; a member column is expected. */
export function importMembers(input: string | string[][]): { members: NetworkMember[]; used: Partial<Record<MemberField, string>>; ignored: string[]; unnamed: number } {
  const rows = typeof input === "string" ? parseDelimited(input) : input;
  const headerAt = rows.slice(0, 10).findIndex((r) => r.some((h) => memberField(h) === "network") && r.some((h) => memberField(h) === "name"));
  if (headerAt < 0) throw new MembersImportError(`The first row should name the columns: "Network" and "Member" at least, then "Town", "Country", "Kind", "Source page" and "Read on".`);
  const col: Partial<Record<MemberField, number>> = {};
  const used: Partial<Record<MemberField, string>> = {};
  const ignored: string[] = [];
  rows[headerAt].forEach((h, i) => {
    const label = h.trim();
    if (!label) return;
    const f = memberField(label);
    if (f && col[f] === undefined) {
      col[f] = i;
      used[f] = label;
    } else ignored.push(label);
  });
  const members: NetworkMember[] = [];
  let unnamed = 0;
  const seen = new Set<string>();
  for (const r of rows.slice(headerAt + 1)) {
    const get = (f: MemberField) => (col[f] === undefined ? "" : cell(r[col[f]!]));
    const m: NetworkMember = { network: get("network"), name: get("name"), town: get("town"), country: get("country"), kind: get("kind"), source: get("source"), readOn: get("readOn") };
    if (!/^https?:\/\/\S+$/.test(m.source)) m.source = "";
    if (m.network.length < 2) continue;
    // A member cell left empty because it held an email address or a phone number is a row about a person: dropped whole.
    if (!m.name && col.name !== undefined && (r[col.name] ?? "").trim()) continue;
    const key = [m.network, m.name, m.town, m.country].map((x) => x.toLowerCase()).join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    if (!m.name) unnamed++;
    members.push(m);
  }
  if (!members.length) throw new MembersImportError("The file has the columns but no rows with a network under them.");
  return { members, used, ignored, unnamed };
}

export function membersMessage(m: MembersMeta): string {
  const parts = [`Network members updated from ${m.file}: ${m.members - m.unnamed} named members of ${m.networks.length} network${m.networks.length === 1 ? "" : "s"}.`];
  if (m.unnamed) parts.push(`${m.unnamed} row${m.unnamed === 1 ? "" : "s"} without a member name kept for the record (never matched).`);
  return parts.join(" ");
}

// ---------- matching ----------

const COUNTRY_ALIAS: Record<string, string> = {
  czechia: "czech republic",
  uk: "united kingdom",
  "great britain": "united kingdom",
  england: "united kingdom",
  scotland: "united kingdom",
  wales: "united kingdom",
  "northern ireland": "united kingdom",
  usa: "united states",
  us: "united states",
  "united states of america": "united states",
  "the netherlands": "netherlands",
  holland: "netherlands",
  deutschland: "germany",
  tuerkiye: "turkey",
};
export const countryKey = (c: string) => {
  const k = normaliseName(c);
  return COUNTRY_ALIAS[k] ?? k;
};
export const countriesOf = (c: string) =>
  c
    .split(/[,;/|]| and /)
    .map((x) => x.trim())
    .filter((x) => x && !/^not stated$|^unknown$|^n\/?a$|^-$/i.test(x))
    .map(countryKey);
/** No country on either side, or one in common. */
const countryOk = (theirs: string[], row: string[]) => !theirs.length || !row.length || theirs.some((c) => row.includes(c));

export const nameKey = (n: string) => normaliseName(repairMojibake(n));
/** Keys this short ("hus", "ntt" aside) are too common to decide a match on their own. */
const MIN_KEY = 4;

interface Entry {
  kind: "direct" | "network" | "member";
  name: string;
  countries: string[];
  town: string;
  member?: NetworkMember;
}

export interface PartnerIndex {
  byName: Map<string, Entry[]>;
  /** Networks by their name key, for "Name includes <network>". */
  networks: { key: string; name: string; countries: string[] }[];
  /** For the page: what the marks are based on. */
  counts: { direct: number; networks: number; members: number };
}

/** The match index from the two lists and the members file. */
export function buildPartnerIndex(partners: ListedPartner[], members: NetworkMember[]): PartnerIndex {
  const byName = new Map<string, Entry[]>();
  const add = (key: string, e: Entry) => {
    if (key.length < MIN_KEY) return;
    const list = byName.get(key) ?? [];
    list.push(e);
    byName.set(key, list);
  };
  for (const p of partners) add(nameKey(p.name), { kind: p.list, name: repairMojibake(p.name), countries: countriesOf(p.country), town: "" });
  for (const m of members) if (m.name) add(nameKey(m.name), { kind: "member", name: m.name, countries: countriesOf(m.country), town: m.town, member: m });
  const networks: PartnerIndex["networks"] = [];
  const addNetwork = (name: string, country: string) => {
    const key = nameKey(name);
    if (key.length < 3) return;
    const known = networks.find((n) => n.key === key || looseSame(n.key, key));
    if (known) {
      for (const c of countriesOf(country)) if (!known.countries.includes(c)) known.countries.push(c);
      return;
    }
    networks.push({ key, name: repairMojibake(name), countries: countriesOf(country) });
  };
  for (const p of partners) if (p.list === "network") addNetwork(p.name, p.country);
  for (const m of members) addNetwork(m.network, m.country);
  return {
    byName,
    networks,
    counts: { direct: partners.filter((p) => p.list === "direct").length, networks: networks.length, members: members.filter((m) => m.name).length },
  };
}

/**
 * Two network names that differ only by a letter in a long word, as when an export loses a letter to its
 * encoding ("kooperativna" for "kooperativni"): the same number of words, each equal or (5+ letters) one letter apart.
 */
export function looseSame(a: string, b: string): boolean {
  const x = a.split(" ");
  const y = b.split(" ");
  if (x.length !== y.length) return false;
  return x.every((w, i) => {
    const v = y[i];
    if (w === v) return true;
    if (w.length !== v.length || w.length < 5) return false;
    let diff = 0;
    for (let k = 0; k < w.length; k++) if (w[k] !== v[k]) diff++;
    return diff <= 1;
  });
}

/** The name, without the row's city before it ("Lyon - X") or after it ("X - Lyon", "X, Lyon", "X (Lyon)"). */
function nameVariants(name: string, city: string): string[] {
  const out = [name];
  if (city) {
    out.push(withoutCityPrefix(name, city));
    const m = name.match(/^(.+?)(?:\s*[-–,]\s*|\s*\()([^,()–-]+?)\)?\s*$/);
    // Only the city itself, not a longer name starting with it ("X - Liverpool Women's Hospital" in Liverpool)
    const words = (t: string) => normaliseName(t).split(" ").filter(Boolean).length;
    if (m && sameCity(m[2], city) && words(m[2]) <= words(city)) out.push(m[1]);
  }
  return [...new Set(out.map(nameKey))].filter((k) => k.length >= MIN_KEY);
}

const hostOf = (url: string) => {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return "";
  }
};

function memberMark(m: NetworkMember): PartnerMark {
  const host = hostOf(m.source);
  const where = host ? ` per ${host}${m.readOn ? `, read ${m.readOn}` : ""}` : "";
  return {
    kind: "member",
    text: `Member of ${m.network} (BC data network)`,
    short: `Member of ${m.network}`,
    title: `${m.name}${m.town ? `, ${m.town}` : ""}: ${m.kind || "member"}${where}. Membership of the network does not show that its data is in the network.`,
  };
}

/**
 * The marks for one row of the public search: a name (an institution, a data source's title or its holder),
 * its city when known and its countries.
 */
export function partnerMarks(idx: PartnerIndex | null, row: { names: string[]; city?: string; countries: string[] }): PartnerMark[] {
  if (!idx) return [];
  const rowCountries = row.countries.map(countryKey).filter(Boolean);
  const city = row.city ?? "";
  const marks: PartnerMark[] = [];
  const memberOf = new Set<string>();
  const push = (m: PartnerMark) => {
    if (!marks.some((x) => x.text === m.text)) marks.push(m);
  };
  for (const name of row.names.filter(Boolean)) {
    for (const key of nameVariants(name, city)) {
      for (const e of idx.byName.get(key) ?? []) {
        if (!countryOk(e.countries, rowCountries)) continue;
        if (e.kind === "direct") push({ kind: "direct", text: `BC direct data partner: ${e.name}`, short: "BC direct data partner", title: `On BC Platforms' direct data partners list (uploaded from Unify) as "${e.name}", matched by name and country.` });
        else if (e.kind === "network") {
          push({ kind: "network", text: `BC data network: ${e.name}`, short: "BC data network", title: `On BC Platforms' data networks list (uploaded from Unify) as "${e.name}", matched by name and country.` });
          memberOf.add(nameKey(e.name));
        } else if (e.member) {
          if (e.town && city) {
            if (!sameCity(e.town, city)) continue;
          } else if (e.town) {
            // No city on the row: only a name no other member in that country carries
            const same = (idx.byName.get(key) ?? []).filter((o) => o.kind === "member" && o.town && countryOk(o.countries, e.countries) && !sameCity(o.town, e.town));
            if (same.length) continue;
          }
          push(memberMark(e.member));
          memberOf.add(nameKey(e.member.network));
        }
      }
    }
  }
  // The network's name inside the row's name, as whole words
  for (const n of idx.networks) {
    if ([...memberOf].some((k) => k === n.key || looseSame(k, n.key))) continue;
    if (!countryOk(n.countries, rowCountries)) continue;
    const hit = row.names.some((name) => {
      const k = ` ${nameKey(name)} `;
      return k.includes(` ${n.key} `) && k.trim() !== n.key;
    });
    if (hit) push({ kind: "named", text: `Name includes "${n.name}" (BC data network)`, short: `Name includes "${n.name}"`, title: "The name contains the name of one of BC Platforms' data networks. That suggests, but does not show, that it belongs to the network: check." });
  }
  return marks;
}

/** The marks in a fixed order: direct partners, networks, members, names that include a network. */
export const MARK_ORDER: MarkKind[] = ["direct", "network", "member", "named"];
export const sortMarks = (m: PartnerMark[]) => [...m].sort((a, b) => MARK_ORDER.indexOf(a.kind) - MARK_ORDER.indexOf(b.kind));

/**
 * Site Intelligence: the marks for one institution of a registry search, from its name, the other spellings the
 * registries gave, the ROR organisation's name when it was matched, its city and country.
 */
export function siteMarks(
  idx: PartnerIndex | null,
  site: { name: string; variants?: string[]; city: string; country: string; countries?: string[]; ror?: { name: string } },
): PartnerMark[] {
  if (!idx) return [];
  return sortMarks(partnerMarks(idx, { names: [site.name, ...(site.variants ?? []), site.ror?.name ?? ""], city: site.city, countries: site.countries ?? [site.country].filter(Boolean) }));
}

/** The marks of an institution of the real-world data overview: by its names, its city and the countries it is in. */
export const rwdMarks = (idx: PartnerIndex | null, i: { name: string; listedAs: string[]; city: string; countries: string[]; ror: { name: string } | null }): PartnerMark[] =>
  siteMarks(idx, { name: i.name, variants: i.listedAs, city: i.city, country: "", countries: i.countries, ror: i.ror ?? undefined });

/** On one of the lists: a direct data partner, a data network or a named member (a network's name inside the name is a hint only). */
export const onLists = (marks: PartnerMark[]) => marks.some((m) => m.kind !== "named");
