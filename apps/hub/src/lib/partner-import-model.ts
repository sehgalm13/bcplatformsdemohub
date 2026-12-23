/**
 * BC Platforms' two partner lists, each imported from its own CSV export of the Unify data partner app
 * (`PARTNER_NETWORK_URL`, behind a BC Platforms sign-in; the hub never contacts it): direct data partners and
 * data networks. Pure and unit-tested.
 *
 * Columns are recognised by their headers. Only partner facts are read (name, country, setting, data model,
 * data period, refresh, access route); columns about people (contacts, emails, phones, owners, leads) are
 * never read, and a cell that holds an email address or a phone number is dropped.
 */

export const PARTNER_NETWORK_URL = "https://unify-dpp.lovable.app/rwd-ops/data-partners";

export const PARTNER_LISTS = ["direct", "network"] as const;
export type PartnerList = (typeof PARTNER_LISTS)[number];
export const isPartnerList = (v: string): v is PartnerList => (PARTNER_LISTS as readonly string[]).includes(v);
export const LIST_LABEL: Record<PartnerList, string> = { direct: "Direct data partners", network: "Data networks" };
/** One partner in the singular, for messages. */
export const LIST_ONE: Record<PartnerList, string> = { direct: "direct data partner", network: "data network" };

export type PartnerField = "name" | "country" | "setting" | "dataModel" | "dataPeriod" | "refresh" | "accessRoute";

export const FIELD_LABEL: Record<PartnerField, string> = {
  name: "Name",
  country: "Country",
  setting: "Setting",
  dataModel: "Data model",
  dataPeriod: "Data period",
  refresh: "Refresh",
  accessRoute: "Access route",
};

const MAX: Record<PartnerField, number> = { name: 160, country: 80, setting: 120, dataModel: 120, dataPeriod: 120, refresh: 120, accessRoute: 300 };

/** Header spellings per field, compared after `headerKey` (lower case, letters and digits only). */
const SYNONYMS: Record<PartnerField, string[]> = {
  name: ["name", "partner", "partnername", "datapartner", "datapartnername", "directdatapartner", "directpartner", "network", "networkname", "datanetwork", "datanetworkname", "organisation", "organization", "organisationname", "organizationname", "institution", "institutionname", "site", "sitename", "datasource", "datasourcename"],
  country: ["country", "countryname", "countries", "location", "nation"],
  setting: ["setting", "type", "partnertype", "category", "organisationtype", "organizationtype", "institutiontype", "caresetting", "sourcetype", "datasourcetype"],
  dataModel: ["datamodel", "cdm", "commondatamodel", "standard", "datastandard", "omop", "omopstatus", "omopversion"],
  dataPeriod: ["dataperiod", "period", "coverageperiod", "timespan", "timeperiod", "datarange", "years", "datacoverage", "yearscovered"],
  refresh: ["refresh", "refreshrate", "refreshfrequency", "updatefrequency", "updatecadence", "datarefresh", "lastrefresh", "lastupdate", "lastupdated"],
  accessRoute: ["accessroute", "access", "accessmodel", "accesstype", "deployment", "deploymentmodel", "connection", "integration"],
};

/** Headers about people: never read. */
const PERSONAL = /contact|e-?mail|phone|mobile|telephone|\bfax\b|person|owner|manager|\blead\b|principal|investigator|\bpi\b|first ?name|last ?name|surname|full ?name|signatory|representative|champion|\bdpo\b|address|street|postcode|zip/i;

export const headerKey = (h: string) => h.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "");

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const PHONE = /(?:\+|00)\d[\d\s().-]{6,}\d|\b\d{3}[\s.-]\d{3,4}[\s.-]\d{3,4}\b/;

/**
 * Text saved as UTF-8 but read as Latin-1 somewhere on its way ("KOOPERATIVNÃ\u008d" for "KOOPERATIVNÍ"):
 * decoded again when every such pair decodes cleanly; other text is returned unchanged.
 */
export function repairMojibake(s: string): string {
  if (!/[\u00c2-\u00df][\u0080-\u00bf]/.test(s) || /[^\u0000-\u00ff]/.test(s)) return s;
  const fixed = new TextDecoder("utf-8").decode(Uint8Array.from(s, (c) => c.charCodeAt(0)));
  return fixed.includes("\ufffd") ? s : fixed;
}

/** A cell's text, or "" when it holds an email address or a phone number. */
export function cleanCell(v: string, field: PartnerField): string {
  const t = repairMojibake(v ?? "").replace(/\s+/g, " ").trim();
  if (!t || EMAIL.test(t) || PHONE.test(t)) return "";
  return t.slice(0, MAX[field]);
}

/** Rows of a CSV text (comma, semicolon or tab, whichever the header line uses most; quotes as in RFC 4180). */
export function parseDelimited(text: string): string[][] {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const first = src.split(/\r?\n/, 1)[0] ?? "";
  const count = (c: string) => first.split(c).length - 1;
  const sep = [",", ";", "\t"].sort((a, b) => count(b) - count(a))[0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

export type ImportedPartner = Record<PartnerField, string>;

export type PartnerImport = {
  partners: ImportedPartner[];
  /** The column each field was read from. */
  used: Partial<Record<PartnerField, string>>;
  /** Columns about people, never read. */
  personal: string[];
  /** Other columns, not used. */
  ignored: string[];
  /** Rows without a name, and names that appear twice (the first is kept). */
  skipped: number;
  duplicates: string[];
  noCountry: number;
};

export class PartnerImportError extends Error {}

/** Reads the network list from a sheet's rows (the header is the first of the first ten rows naming a partner column). */
export function importPartners(rows: string[][]): PartnerImport {
  const fields = Object.keys(SYNONYMS) as PartnerField[];
  const fieldOf = (h: string): PartnerField | null => {
    if (PERSONAL.test(h)) return null;
    const k = headerKey(h);
    return fields.find((f) => SYNONYMS[f].includes(k)) ?? null;
  };
  const headerAt = rows.slice(0, 10).findIndex((r) => r.some((h) => fieldOf(h) === "name"));
  if (headerAt < 0) throw new PartnerImportError(`No column for the partner's name was found. The first row should name the columns, e.g. "Name", "Partner" or "Organisation", and "Country".`);
  const header = rows[headerAt];
  const used: Partial<Record<PartnerField, string>> = {};
  const colOf: Partial<Record<PartnerField, number>> = {};
  const personal: string[] = [];
  const ignored: string[] = [];
  header.forEach((h, i) => {
    const label = h.trim();
    if (!label) return;
    if (PERSONAL.test(label)) return void personal.push(label);
    const f = fieldOf(label);
    if (f && colOf[f] === undefined) {
      colOf[f] = i;
      used[f] = label;
    } else ignored.push(label);
  });
  const seen = new Set<string>();
  const partners: ImportedPartner[] = [];
  const duplicates: string[] = [];
  let skipped = 0;
  let noCountry = 0;
  for (const r of rows.slice(headerAt + 1)) {
    const p = Object.fromEntries(fields.map((f) => [f, colOf[f] === undefined ? "" : cleanCell(r[colOf[f]!] ?? "", f)])) as ImportedPartner;
    if (p.name.length < 2) {
      skipped++;
      continue;
    }
    const key = p.name.toLowerCase();
    if (seen.has(key)) {
      duplicates.push(p.name);
      continue;
    }
    seen.add(key);
    if (!p.country) noCountry++;
    partners.push(p);
  }
  if (!partners.length) throw new PartnerImportError("The file has a name column but no partners under it.");
  return { partners, used, personal, ignored, skipped, duplicates, noCountry };
}

/** One list's last upload, kept with the list and shown in the Partners step. */
export type NetworkMeta = { list: PartnerList; at: string; by: string; file: string; partners: number; added: number; updated: number; left: number; moved: number; used: Partial<Record<PartnerField, string>>; personal: string[]; ignored: string[] };

export function importMessage(m: NetworkMeta, imp: Pick<PartnerImport, "skipped" | "duplicates" | "noCountry">): string {
  const parts = [`${LIST_LABEL[m.list]} updated from ${m.file}: ${m.partners} in the list (${m.added} new, ${m.updated} updated).`];
  if (m.left) parts.push(`${m.left} earlier ${LIST_ONE[m.list]}${m.left === 1 ? " is" : "s are"} no longer in this list (kept in the hub, shown as added by hand).`);
  if (m.moved) parts.push(`${m.moved} ${m.moved === 1 ? "was" : "were"} in the ${m.list === "direct" ? "data networks" : "direct data partners"} list and ${m.moved === 1 ? "is" : "are"} now in this one.`);
  if (imp.noCountry) parts.push(`${imp.noCountry} without a country ("not stated").`);
  if (imp.skipped) parts.push(`${imp.skipped} row${imp.skipped === 1 ? "" : "s"} without a name skipped.`);
  if (imp.duplicates.length) parts.push(`Named twice, first kept: ${imp.duplicates.slice(0, 5).join(", ")}${imp.duplicates.length > 5 ? "…" : ""}.`);
  if (m.personal.length) parts.push(`Not read (about people): ${m.personal.join(", ")}.`);
  return parts.join(" ");
}
