/**
 * Site Intelligence, real-world data mode: the member hospitals of the European Reference Networks (ERNs)
 * for rare and complex diseases, from the European Commission's public ERN search tool
 * (webgate.ec.europa.eu/ernsd). Pure functions, unit-tested. One row per hospital: its networks with the
 * membership type. Only organisations are kept: the networks' coordinators (people) and every email
 * address are never read. Commission content is CC BY 4.0 (credit given, changes indicated).
 */
import { acceptRorForPartner } from "./ehden-model";
import { emaCountry, sameSite } from "./rwd-model";
import { acceptRorMatch, csvCell, distanceKm, normaliseName, ROR_NEAR_KM, sameCity, type RorCandidate, type RorMatch } from "./site-intel-model";

export interface ErnNetwork {
  code: string;
  /** "Adult Cancers" */
  area: string;
  url: string;
}

export type ErnMemberType = "Full Member" | "Associated National Centre" | "National Coordination Hub" | string;

export interface ErnMembership {
  network: string;
  type: ErnMemberType;
  coordinator: boolean;
  since: string;
}

export interface ErnHospital {
  /** "n:<hospId>" */
  id: string;
  name: string;
  country: string;
  city: string;
  website: string;
  consortium: boolean;
  lat?: number;
  lon?: number;
  members: ErnMembership[];
}

const str = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const num = (v: unknown) => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : undefined;
};

/** Network records: code, area and website only (never the coordinator or emails). */
export function compactErnNetworks(data: unknown[]): ErnNetwork[] {
  return data
    .map((x) => x as Record<string, unknown>)
    .filter((x) => x.active === 1 || x.active === "1" || x.active === undefined)
    .map((x) => ({ code: str(x.networkCode), area: str(x.networkShortName), url: webAddress(str(x.networkUrl)) }))
    .filter((n) => n.code)
    .sort((a, b) => a.area.localeCompare(b.area));
}

/** A web address only when it is one (a host with a dot, no spaces, no "@"). */
export function webAddress(u: string): string {
  if (!u || /\s|@/.test(u)) return "";
  try {
    const url = new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`);
    return url.hostname.includes(".") ? url.toString() : "";
  } catch {
    return "";
  }
}

/** "ERN-SKIN unit" style suffixes and the "Consortium:" prefix off a hospital name. */
export const hospitalName = (s: string) => str(s).replace(/^consortium\s*:\s*/i, "");

/**
 * The city from the address lines: the text after a postcode ("91054 Erlangen", "907 46 Umeå",
 * "1081 HV Amsterdam") or a line of letters after a postcode-only line ("3000", "Leuven"). Nothing is
 * guessed: "" when no line looks like one.
 */
export function ernCity(lines: string[], country: string): string {
  const l = lines.map(str).filter(Boolean);
  // A house number before a street ("808 Route de Lennik") is not a postcode before a city.
  const clean = (s: string) =>
    s
      .replace(/\s*\([^)]*\)\s*$/, "")
      .replace(/\s+cedex(\s+\d+)?$/i, "")
      // The letters of a Dutch postcode on the city's line ("3015" then "BH Rotterdam").
      .replace(/^[A-Z]{2}\s+(?=\p{Lu}\p{Ll})/u, "")
      // A Danish postal district ("5000 Odense C", "2100 København Ø").
      .replace(/(?<=\p{Ll})\s+(?:C|V|N|S|K|Ø|SV|NV|SØ|NØ)$/u, "")
      .trim();
  // Cities start with a capital, are not a short all-capital code (Finnish "OYS", "KYS" are hospitals),
  // not the country and not a street ("808 Route de Lennik": a house number, not a postcode).
  const ok = (s: string) =>
    s.length >= 3 && /^\p{Lu}/u.test(s) && !/^[A-Z]{2,4}$/.test(s) && normaliseName(s) !== normaliseName(country) && !STREET.test(normaliseName(s));
  for (let i = 0; i < l.length; i++) {
    const m = l[i].match(/^(?:[A-Z]{1,2}-)?\d{2,5}(?:[ -]?\d{2,3})?(?:\s*[A-Z]{2}(?=\s))?\s+([\p{L}][\p{L} .'’()-]*)$/u);
    if (m && ok(clean(m[1]))) return titleCity(clean(m[1]));
    if (/^(?:[A-Z]{1,2}-)?\d{3,5}(?:[ -]?\d{2,3})?$/.test(l[i]) && l[i + 1] && /^[\p{L}][\p{L} .'’-]*$/u.test(l[i + 1]) && ok(clean(l[i + 1]))) return titleCity(clean(l[i + 1]));
  }
  return "";
}
const STREET =
  /\b(route|rue|cours|avenue|ave|av|avenida|avda|boulevard|bd|blvd|street|strret|st|road|rd|lane|via|viale|piazza|piazzale|corso|calle|carrer|passeig|paseo|plaza|praca|rua|strasse|str|weg|platz|allee|laan|straat|plein|gade|vej|vagen|gatan|katu|tie|ulica|ul|utca|odos|leoforos|acropoleos|square|place|hospital|hopital|ospedale|building|floor)\b/;
/** "BRUSSELS" as "Brussels"; mixed case is kept as given. */
const titleCity = (c: string) => (c === c.toUpperCase() ? c.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()) : c);

/** Country names as the ERN tool spells them, to Site Intelligence's. */
export const ernCountry = (c: string) => emaCountry(str(c));

/**
 * The member hospitals from the ERN tool's clinical centre list (one record per hospital and network):
 * grouped by hospital. Kept: hospital name, country, city (from the address), website, coordinates,
 * consortium flag, and per network the membership type, coordinator flag and start. Never kept: emails,
 * functional mailboxes, street addresses.
 */
export function compactErnCentres(data: unknown[]): ErnHospital[] {
  const out = new Map<string, ErnHospital>();
  for (const raw of data) {
    const x = raw as Record<string, unknown>;
    if (x.active !== undefined && x.active !== 1 && x.active !== "1") continue;
    if (str(x.centreDateTo) || str(x.dateTo)) continue;
    const hosp = x.hospId ?? x.mainHcpCode;
    const name = hospitalName(str(x.mainHospitalEn) || str(x.mainHospital));
    const network = str(x.networkCode);
    if (hosp === undefined || hosp === null || !name || !network) continue;
    const id = `n:${hosp}`;
    const country = ernCountry(str(x.countryName));
    let h = out.get(id);
    if (!h) {
      const lat = num(x.latitude);
      const lon = num(x.longitude);
      h = {
        id,
        name,
        country,
        city: ernCity([x.address1, x.address2, x.address3, x.address4, x.address5].map(str), country),
        website: webAddress(str(x.hcpUrl)),
        consortium: /^consortium\s*:/i.test(str(x.mainHospitalEn)) || x.isConsortium === 1,
        ...(lat !== undefined && lon !== undefined && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat !== 0 || lon !== 0) ? { lat, lon } : {}),
        members: [],
      };
      out.set(id, h);
    }
    if (!h.website) h.website = webAddress(str(x.hcpUrl));
    if (!h.city) h.city = ernCity([x.address1, x.address2, x.address3, x.address4, x.address5].map(str), country);
    if (h.members.some((m) => m.network === network)) continue;
    h.members.push({ network, type: str(x.centreType) || "Member", coordinator: x.isCoordinator === 1, since: ernDate(str(x.centreDateFrom) || str(x.dateFrom)) });
  }
  for (const h of out.values()) h.members.sort((a, b) => a.network.localeCompare(b.network));
  return [...out.values()].sort((a, b) => a.country.localeCompare(b.country) || a.name.localeCompare(b.name));
}

/**
 * The tool's dates are DD-MM-YY ("04-06-25" is a modification on 4 June 2025, as YY-MM-DD it would be
 * 2004, before the ERNs existed): "20-11-17" becomes "2017-11-20". Other shapes are left out.
 */
export function ernDate(s: string): string {
  const m = s.match(/^(\d{2})-(\d{2})-(\d{2})$/);
  if (m) return `20${m[3]}-${m[2]}-${m[1]}`;
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : "";
}

/** A ROR organisation that is a department or ward, not a hospital. */
const DEPARTMENT = /^(klinik und poliklinik|klinik f(ü|ue)r|department|dept|division|abteilung|servizio|service de|unit[eé]? )/i;
/** Words that say a name is a hospital, and words that say it is a medical university. */
const HOSPITAL = /(hospit|krankenh|\baoup?\b|\basst\b|\basl\b|\bausl\b|h(ô|o)pit|klinik|clinic|ziekenh|ospedal|ospital|sjukhus|sygehus|sykehus|szpital|nemocnice|bolnic|bolnišn|kórház|korhaz|universit(ä|ae|a)tsmedizin|\bchu\b|\bchr\b|\bumc\b|azienda|policlinic|kliinik|ligonin|slimnīc|ziekenhuis|medical cent(er|re)|klinikum|\bhus\b)/i;
const MEDICAL_SCHOOL = /(medical university|medizinische universit|universit(y|é|à|at|ät) of medicine|medical school|meduni)/i;

const UNIVERSITY = /(universit|college|hochschule|faculty|fakult|school of|universidad|universidade|egyetem|uniwersytet|univerzit|ülikool|yliopisto)/i;
/** A university, college or school that does not say it is a hospital. */
const pureUniversity = (names: string[]) => names.some((n) => UNIVERSITY.test(n)) && !names.some((n) => HOSPITAL.test(n));

/**
 * The same kind of organisation: a hospital is never taken for a university that does not say it is a
 * hospital, nor the reverse ("University Hospital RWTH Aachen" is not RWTH Aachen University; "Umea
 * University Hospital" is not Umeå University); a medical university is not taken for a general one
 * ("Medical University Innsbruck" is not Universität Innsbruck); and a department or ward in ROR is never
 * taken for a hospital.
 */
export function sameKind(name: string, rorNames: string[], display = rorNames[0] ?? ""): boolean {
  if (DEPARTMENT.test(display) && !DEPARTMENT.test(name)) return false;
  const oursHospital = HOSPITAL.test(name);
  const theirsHospital = rorNames.some((n) => HOSPITAL.test(n));
  if (oursHospital && !theirsHospital && pureUniversity(rorNames)) return false;
  if (!oursHospital && pureUniversity([name]) && theirsHospital) return false;
  if (MEDICAL_SCHOOL.test(name) && !oursHospital && !theirsHospital && !rorNames.some((n) => MEDICAL_SCHOOL.test(n))) return false;
  return true;
}

/**
 * Accepts a ROR candidate for an ERN hospital: with a city or coordinates, the registry rule
 * (`acceptRorMatch`: same country, identifying words, same city or within 25 km); without either, the
 * catalogue rule with the hospital's website (`acceptRorForPartner`). Then `sameKind`, because ERN names
 * are often only type words and a city ("Umea University Hospital"): a university is not taken for its
 * hospital, nor a department for a hospital. When the place speaks against the name, only the hospital's own website can
 * still decide, and only for an organisation in the same city or within 25 km (regional health services
 * share one website). Consortia of several hospitals ("A; B; C") are never matched.
 */
export function acceptRorForErn(h: Pick<ErnHospital, "name" | "country" | "city" | "website" | "lat" | "lon">, items: RorCandidate[]): RorMatch | null {
  if (/;/.test(h.name)) return null;
  const name = h.name.replace(/\(.*?\)/g, " ");
  const geo = h.lat !== undefined && h.lon !== undefined ? { lat: h.lat, lon: h.lon } : null;
  const org = (id: string) => items.find((c) => c.organization.id === id)?.organization;
  const ok = (m: RorMatch | null): RorMatch | null => {
    const o = m && org(m.id);
    if (!m || !o) return null;
    return sameKind(name, o.names.map((n) => n.value), m.name) ? m : null;
  };
  if (!h.city && !geo) return ok(acceptRorForPartner({ name: h.name, country: h.country, website: h.website }, items));
  const m = ok(acceptRorMatch({ name, city: h.city, country: h.country, geo }, items));
  if (m) return m;
  const w = h.website ? acceptRorForPartner({ name: h.name, country: h.country, website: h.website }, items) : null;
  const o = w && org(w.id);
  if (!w || !o || !(o.links ?? []).some((l) => l.type === "website" && sameSite(l.value, h.website))) return null;
  const loc = o.locations?.[0]?.geonames_details;
  const near = (!!h.city && !!loc?.name && sameCity(h.city, loc.name)) || (!!geo && loc?.lat !== undefined && loc?.lng !== undefined && distanceKm(geo, { lat: loc.lat, lon: loc.lng }) <= ROR_NEAR_KM);
  return near ? ok(w) : null;
}

// ---------- the search ----------

export interface ErnQuery {
  /** Words in the hospital's name or city (optional). */
  text: string;
  countries: string[];
  /** Network codes; a hospital qualifies with any of them. */
  networks: string[];
  /** Full members only (not associated national centres or coordination hubs). */
  fullOnly: boolean;
  /** One hospital, from a badge's link. */
  hospital: string;
}

export class ErnQueryError extends Error {}
const TEXT_RE = /^[\p{L}\p{N} .,'()\-/+&]*$/u;

export function parseErnQuery(q: Record<string, string | string[] | undefined>): ErnQuery {
  const one = (k: string) => (Array.isArray(q[k]) ? (q[k] as string[])[0] : (q[k] as string | undefined)) ?? "";
  const many = (k: string) => (Array.isArray(q[k]) ? (q[k] as string[]) : q[k] ? String(q[k]).split(",") : []).map((s) => s.trim()).filter(Boolean);
  const text = one("q").trim();
  if (text.length > 120 || !TEXT_RE.test(text)) throw new ErnQueryError("Name can use letters, digits, spaces and . , ' ( ) - / + & only (120 characters at most).");
  const countries = [...new Set(many("countries"))];
  for (const c of countries) if (c.length > 80 || !TEXT_RE.test(c)) throw new ErnQueryError("Unknown country.");
  const networks = [...new Set(many("networks"))];
  for (const n of networks) if (!/^[A-Za-z][A-Za-z0-9-]{1,30}$/.test(n)) throw new ErnQueryError("Unknown network.");
  const hospital = one("hospital").trim();
  if (hospital && !/^n:[A-Za-z0-9-]{1,20}$/.test(hospital)) throw new ErnQueryError("Unknown hospital.");
  return { text, countries, networks, fullOnly: one("full") === "1", hospital };
}

export interface ErnRow extends ErnHospital {
  ror: RorMatch | null;
  /** The memberships that answer the query (all of them when no network is chosen). */
  shown: ErnMembership[];
}

/** Hospitals that match: most chosen networks first, then by country and name. */
export function ernRows(hospitals: ErnHospital[], ror: Record<string, RorMatch | null | undefined>, q: ErnQuery): ErnRow[] {
  const words = normaliseName(q.text).split(" ").filter(Boolean);
  const nets = new Set(q.networks);
  const rows: ErnRow[] = [];
  for (const h of hospitals) {
    if (q.hospital && h.id !== q.hospital) continue;
    if (q.countries.length && !q.countries.includes(h.country)) continue;
    if (words.length) {
      const hay = normaliseName(`${h.name} ${h.city} ${ror[h.id]?.name ?? ""}`).split(" ");
      if (!words.every((w) => hay.some((x) => x.startsWith(w)))) continue;
    }
    const shown = h.members.filter((m) => (!nets.size || nets.has(m.network)) && (!q.fullOnly || m.type === "Full Member"));
    if (!shown.length) continue;
    rows.push({ ...h, ror: ror[h.id] ?? null, shown });
  }
  return rows.sort((a, b) => b.shown.length - a.shown.length || a.country.localeCompare(b.country) || a.name.localeCompare(b.name));
}

/** Countries with their number of member hospitals, most first. */
export function ernCountries(hospitals: ErnHospital[]): { v: string; n: number }[] {
  const c = new Map<string, number>();
  for (const h of hospitals) c.set(h.country, (c.get(h.country) ?? 0) + 1);
  return [...c.entries()].map(([v, n]) => ({ v, n })).sort((a, b) => b.n - a.n || a.v.localeCompare(b.v));
}

/** Networks with their number of member hospitals (any membership type). */
export function ernNetworkCounts(hospitals: ErnHospital[]): Map<string, number> {
  const c = new Map<string, number>();
  for (const h of hospitals) for (const m of h.members) c.set(m.network, (c.get(m.network) ?? 0) + 1);
  return c;
}

export interface ErnBadgeInfo {
  hospital: string;
  hospitalId: string;
  members: ErnMembership[];
}

/** Per ROR organisation, its ERN hospital(s) and memberships, for the badge in the other views. */
export function ernByRor(hospitals: ErnHospital[], ror: Record<string, RorMatch | null | undefined>): Map<string, ErnBadgeInfo> {
  const out = new Map<string, ErnBadgeInfo>();
  for (const h of hospitals) {
    const id = ror[h.id]?.id;
    if (!id) continue;
    const ex = out.get(id);
    if (!ex) out.set(id, { hospital: h.name, hospitalId: h.id, members: [...h.members] });
    else for (const m of h.members) if (!ex.members.some((x) => x.network === m.network)) ex.members.push(m);
  }
  return out;
}

/** "Full member", "Associated national centre", "National coordination hub". */
export const memberLabel = (t: string) => (t ? t.charAt(0) + t.slice(1).toLowerCase() : "");

export const ERN_TOOL_URL = "https://webgate.ec.europa.eu/ernsd/cgi-bin/ern_public.cgi?npage=ern_portal.html";

export function ernCsv(rows: ErnRow[], networks: ErnNetwork[], meta: { query: string; source: string }): string {
  const area = new Map(networks.map((n) => [n.code, n.area]));
  const lines: (string | number)[][] = [
    [`Source: ${meta.source}`],
    ["Real public information (organisations only): hospitals that are members of the European Reference Networks. Not the BC Platforms partner network. Internal use only."],
    [`Search: ${meta.query}`],
    [],
    ["Hospital", "Country", "City", "Website", "Networks", "Membership", "Coordinates the network", "Consortium", "ROR ID", "ROR name"],
    ...rows.map((r) => [
      r.name,
      r.country,
      r.city,
      r.website,
      r.shown.map((m) => `${m.network}${area.get(m.network) ? ` (${area.get(m.network)})` : ""}`).join("; "),
      r.shown.map((m) => `${m.network}: ${memberLabel(m.type)}`).join("; "),
      r.shown.filter((m) => m.coordinator).map((m) => m.network).join("; "),
      r.consortium ? "yes" : "",
      r.ror?.id ?? "",
      r.ror?.name ?? "",
    ]),
  ];
  return lines.map((row) => (row.length === 1 ? String(row[0]) : row.map(csvCell).join(","))).join("\n") + "\n";
}
