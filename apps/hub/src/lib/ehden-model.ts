/**
 * Site Intelligence, real-world data mode: the EHDEN Foundation's list of data partners
 * (www.ehden.eu/datapartners/), institutions that EHDEN says are mapping their data to the OMOP common
 * data model. Pure functions, unit-tested. Public names only: the page gives each partner's name, country,
 * region and website, nothing about conditions, population or whether the mapping is finished. EHDEN's
 * legal notice restricts reuse (non-commercial use, no reproduction, no linking without consent); BC
 * Platforms decided to proceed (see CLAUDE.md).
 */
import { acceptRorForInstitution, emaCountry, sameSite } from "./rwd-model";
import { csvCell, normaliseName, type RorCandidate, type RorMatch } from "./site-intel-model";

export interface EhdenPartner {
  /** A key from the name and country ("e:..."), stable across reads. */
  id: string;
  name: string;
  country: string;
  region: string;
  website: string;
}

const decode = (s: string) =>
  s
    .replace(/<[^>]*>/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&rsquo;|&#8217;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();

/** Countries as EHDEN's page spells them, to the names Site Intelligence uses. */
const COUNTRY: Record<string, string> = {
  "The Netherlands": "Netherlands",
  "Czech Republic": "Czechia",
  "Bosnia Herzegovina": "Bosnia and Herzegovina",
  UK: "United Kingdom",
  "Great Britain": "United Kingdom",
};
export const ehdenCountry = (c: string) => COUNTRY[c] ?? emaCountry(c);

/** A web address only when it is one: a host with a dot and no spaces. */
function validSite(u: string): string {
  if (!u || /\s/.test(u)) return "";
  try {
    return new URL(u).hostname.includes(".") ? u : "";
  } catch {
    return "";
  }
}

export const partnerId = (name: string, country: string) => `e:${normaliseName(`${name} ${country}`).replace(/ /g, "-").slice(0, 100)}`;

/**
 * The partners on EHDEN's data partner page: each country heading ("Belgium (14)") is followed by
 * regions (paragraphs) and partners (list items, often linked to their website). Headings without a
 * count ("BENELUX") are groups and are skipped. A country whose listed partners differ from its count is
 * reported in `problems`.
 */
export function parseEhdenPartners(html: string): { partners: EhdenPartner[]; declared: number; problems: string[] } {
  const partners: EhdenPartner[] = [];
  const problems: string[] = [];
  let country = "";
  let region = "";
  let declared = 0;
  const counts = new Map<string, { want: number; got: number }>();
  const re = /<(h[1-6])[^>]*>([\s\S]*?)<\/\1>|<p[^>]*>([\s\S]*?)<\/p>|<li[^>]*>([\s\S]*?)<\/li>/gi;
  for (let m; (m = re.exec(html)); ) {
    if (m[1]) {
      const t = decode(m[2]);
      const c = t.match(/^(.+?)\s*\((\d+)\)$/);
      if (c) {
        country = ehdenCountry(c[1].trim());
        region = "";
        declared += Number(c[2]);
        counts.set(country, { want: Number(c[2]), got: 0 });
      } else country = "";
      continue;
    }
    if (!country) continue;
    if (m[3] !== undefined) {
      const t = decode(m[3]);
      // A region line is short plain text; longer paragraphs are prose and end the country's list.
      if (t && t.length <= 60 && !/[.:]$/.test(t)) region = t;
      else if (t) country = "";
      continue;
    }
    const inner = m[4];
    const name = decode(inner);
    if (!name || name.length > 160) continue;
    const href = validSite(inner.match(/<a[^>]*href="(https?:\/\/[^"]+)"/i)?.[1] ?? "");
    partners.push({ id: partnerId(name, country), name, country, region, website: href });
    counts.get(country)!.got++;
  }
  for (const [c, n] of counts) if (n.got !== n.want) problems.push(`${c}: the page counts ${n.want}, ${n.got} listed`);
  return { partners, declared, problems };
}

const NAME_STOP = new Set(["the", "of", "and", "for", "in", "at", "de", "del", "la", "le", "du", "der", "die", "s"]);

/**
 * Accepts a ROR candidate for a partner: the organisation's website is the partner's (same country, and
 * no other candidate shares that website, as clinics of a hospital group do), or
 * the catalogue rule (`acceptRorForInstitution`) and every word of the partner's name among the
 * organisation's names, so a joint entry ("IN2 d.o.o. & Clinical Hospital Center Osijek") or a
 * department is not taken for a namesake.
 */
export function acceptRorForPartner(p: Pick<EhdenPartner, "name" | "country" | "website">, items: RorCandidate[]): RorMatch | null {
  // A website several candidates share (a hospital group's domain) does not tell them apart.
  const onSite = (o: RorCandidate["organization"]) => !!p.website && (o.links ?? []).some((l) => l.type === "website" && sameSite(l.value, p.website));
  const website = items.slice(0, 5).filter((c) => onSite(c.organization)).length > 1 ? "" : p.website;
  const m = acceptRorForInstitution({ name: p.name, countries: [p.country], website }, items);
  if (!m) return null;
  const o = items.find((c) => c.organization.id === m.id)?.organization;
  if (!o) return null;
  if (website && onSite(o)) return m;
  const pool = new Set(o.names.flatMap((n) => normaliseName(n.value).split(" ")));
  const want = normaliseName(p.name.replace(/\(.*?\)/g, " "))
    .split(" ")
    .filter((w) => w && !NAME_STOP.has(w));
  const has = (w: string) => pool.has(w) || [...pool].some((x) => w.length >= 4 && x.length >= 4 && (x.startsWith(w) || w.startsWith(x)));
  return want.length && want.every(has) ? m : null;
}

// ---------- the search ----------

export interface EhdenQuery {
  /** Words in the partner's name, region or country (optional). */
  text: string;
  countries: string[];
}

export class EhdenQueryError extends Error {}
const TEXT_RE = /^[\p{L}\p{N} .,'()\-/+&]*$/u;

export function parseEhdenQuery(q: Record<string, string | string[] | undefined>): EhdenQuery {
  const one = (k: string) => (Array.isArray(q[k]) ? (q[k] as string[])[0] : (q[k] as string | undefined)) ?? "";
  const many = (k: string) => (Array.isArray(q[k]) ? (q[k] as string[]) : q[k] ? String(q[k]).split(",") : []).map((s) => s.trim()).filter(Boolean);
  const text = one("q").trim();
  if (text.length > 120 || !TEXT_RE.test(text)) throw new EhdenQueryError("Name can use letters, digits, spaces and . , ' ( ) - / + & only (120 characters at most).");
  const countries = [...new Set(many("countries"))];
  for (const c of countries) if (c.length > 80 || !TEXT_RE.test(c)) throw new EhdenQueryError("Unknown country.");
  return { text, countries };
}

export interface EhdenRow extends EhdenPartner {
  ror: RorMatch | null;
}

/** Partners that match, by country then name. */
export function ehdenRows(partners: EhdenPartner[], ror: Record<string, RorMatch | null | undefined>, q: EhdenQuery): EhdenRow[] {
  const words = normaliseName(q.text).split(" ").filter(Boolean);
  return partners
    .filter((p) => !q.countries.length || q.countries.includes(p.country))
    .filter((p) => {
      if (!words.length) return true;
      const hay = normaliseName(`${p.name} ${p.region} ${p.country} ${ror[p.id]?.name ?? ""}`);
      return words.every((w) => hay.split(" ").some((h) => h.startsWith(w)));
    })
    .map((p) => ({ ...p, ror: ror[p.id] ?? null }))
    .sort((a, b) => a.country.localeCompare(b.country) || a.name.localeCompare(b.name));
}

/** Countries with their number of partners, most first (the form's choices). */
export function ehdenCountries(partners: EhdenPartner[]): { v: string; n: number }[] {
  const c = new Map<string, number>();
  for (const p of partners) c.set(p.country, (c.get(p.country) ?? 0) + 1);
  return [...c.entries()].map(([v, n]) => ({ v, n })).sort((a, b) => b.n - a.n || a.v.localeCompare(b.v));
}

/** Partner names per ROR organisation, for the badges in the other views. */
export function ehdenByRor(partners: EhdenPartner[], ror: Record<string, RorMatch | null | undefined>): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const p of partners) {
    const id = ror[p.id]?.id;
    if (id) out.set(id, [...(out.get(id) ?? []), p.name]);
  }
  return out;
}

export function ehdenCsv(rows: EhdenRow[], meta: { query: string; source: string }): string {
  const lines: (string | number)[][] = [
    [`Source: ${meta.source}`],
    ["Real public information (names only): institutions EHDEN lists as data partners mapping their data to the OMOP CDM. Not the BC Platforms partner network. Internal use only."],
    [`Search: ${meta.query}`],
    [],
    ["Data partner", "Country", "Region", "Website", "ROR ID", "ROR name"],
    ...rows.map((r) => [r.name, r.country, r.region, r.website, r.ror?.id ?? "", r.ror?.name ?? ""]),
  ];
  return lines.map((row) => (row.length === 1 ? String(row[0]) : row.map(csvCell).join(","))).join("\n") + "\n";
}
