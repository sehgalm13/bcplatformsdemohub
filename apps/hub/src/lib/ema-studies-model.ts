/**
 * Site Intelligence, real-world data mode: studies from the HMA-EMA Catalogue of real-world data studies
 * (catalogues.ema.europa.eu, formerly the EU PAS Register), read from the catalogue's own CSV export
 * uploaded by an admin. Pure functions, unit-tested. Public study metadata (no patient data), not the BC
 * Platforms partner network. `fromStudiesExport` reads only `STUDY_COLUMNS`: never the main or alternate
 * contact, and free-text institution and funding fields keep organisations only (`orgOnly`).
 */
import { textWords } from "./hdruk-model";
import { dmyToIso, emaCountry } from "./rwd-model";
import { allWordsIn, namedInWords, naming, queryNames } from "./disease-names";
import { ALL_COUNTRIES, csvCell, normaliseName, type RorCandidate, type RorMatch } from "./site-intel-model";

/**
 * RFC 4180 CSV rows, one at a time (quotes, doubled quotes, newlines inside quotes, CRLF, a BOM). Cells
 * are cut from the text in one piece rather than built character by character, and rows are not
 * collected, so a 14 MB export fits in a small server's memory.
 */
export function* csvRows(text: string): Generator<string[]> {
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const n = text.length;
  let row: string[] = [];
  while (i < n) {
    let cell = "";
    if (text[i] === '"') {
      let j = i + 1;
      let parts: string[] | null = null;
      for (;;) {
        const q = text.indexOf('"', j);
        if (q < 0) {
          cell = (parts ? parts.join("") : "") + text.slice(j);
          i = n;
          break;
        }
        if (text[q + 1] === '"') {
          (parts ??= []).push(text.slice(j, q + 1));
          j = q + 2;
          continue;
        }
        cell = (parts ? parts.join("") : "") + text.slice(j, q);
        i = q + 1;
        break;
      }
    } else {
      let j = i;
      while (j < n && text[j] !== "," && text[j] !== "\n" && text[j] !== "\r") j++;
      cell = text.slice(i, j);
      i = j;
    }
    row.push(cell);
    const ch = text[i];
    if (ch === ",") {
      i++;
      if (i === n) row.push("");
      continue;
    }
    if (ch === "\r" && text[i + 1] === "\n") i++;
    i++;
    if (row.some((c) => c.trim())) yield row;
    row = [];
  }
  if (row.length && row.some((c) => c.trim())) yield row;
}

/** All rows at once (small files and tests). */
export const parseCsv = (text: string): string[][] => [...csvRows(text)];

/** Columns of the export the tool reads; the contact columns are never read. */
export const STUDY_COLUMNS = [
  "Title",
  "URL LINK",
  "EU PAS number",
  "Study ID",
  "DARWIN EU® study",
  "Study countries",
  "Study description",
  "Study status",
  "Institutions conducting the study",
  "Institution conducting the study if not in the list",
  "Additional institutions",
  "Additional institutions if not in the list",
  "Networks conducting the study",
  "Study start date (Planned)",
  "Study start date (Actual)",
  "Date of final study report (Planned)",
  "Date of final study report (Actual)",
  "Source of funding",
  "More details on source of funding",
  "Study type",
  "Scope of the study",
  "Non-interventional study design",
  "Medicinal condition to be studied",
  "Additional medical condition(s)",
  "Short description of the study population",
  "Estimated number of subjects",
  "Data source(s)",
  "Other linked data sources",
  "CDM mapping",
  "CDM name",
  "Updated",
] as const;

/** One study, the fields the tool keeps. */
export interface EmaStudy {
  /** Catalogue study ID (the /study/<id> address). */
  id: string;
  euPas: string;
  title: string;
  status: string;
  darwin: boolean;
  countries: string[];
  /** Institutions conducting the study (the catalogue's list, then organisations named in free text). */
  institutions: string[];
  /** Other institutions (the catalogue's list and organisations named in free text). */
  otherInstitutions: string[];
  /** "Multiple centres: N centres are involved" as a number, else null. */
  centres: number | null;
  networks: string[];
  funding: string[];
  /** The funder named in short form ("Amgen"), else "". */
  funder: string;
  type: string;
  scope: string[];
  design: string[];
  conditions: string[];
  /** Words of the title, conditions and population text: for matching. */
  matchWords: string;
  /** Words of the description: for matching only, never shown. */
  descWords: string;
  subjects: number | null;
  dataSources: string[];
  /** Linked data sources named in free text (shown). */
  otherDataSources: string[];
  /** Common data model the study used ("OMOP" ...), "" when none. */
  cdm: string;
  start: string;
  startPlanned: boolean;
  finalReport: string;
  updated: string;
}

const split = (v: string | undefined) =>
  (v ?? "")
    .replace(/ /g, " ")
    .split(/\s*;\s*/)
    .map((x) => x.trim())
    .filter(Boolean);

const PERSON = /(^|[\s(,.-])(prof|dr|pd|mr|mrs|ms|md|phd|professor|docteur|doctor)\.?(\s|,|$)/i;
const ORG_STEMS = /\b(univ|hospit|hôpit|hopit|ospedal|klinik|clinic|ziekenh|krankenh|institu|istitut|centr|cent(er|re)|fakult|facult|foundat|fondazi|fundaci|fundaci|stichting|stiftung|irccs|azienda|research|ricerc|registr|regist|council|minist|societ|network|department|departament|departement|pharma|therapeut|biotech|health|salud|sanit|santé|medic|medizin|oncolog|cancer|laborator|servic|consult|analytic|epidemiolog|school|college|academ|authorit|associa|agen[cz])/i;
const ORG_WORDS = /\b(chu|umc|nhs|trust|gmbh|ggmbh|inc|ltd|llc|limited|corp|ag|sa|sas|srl|bv|nv|ab|a\/s|plc|group|groupe)\b/i;
/** Country names given where an institution was asked for. */
const COUNTRY_NAMES = new Set([...ALL_COUNTRIES, "Russia", "Russian Federation", "Korea", "Ukraine", "Serbia", "Mexico", "Argentina", "Colombia", "Saudi Arabia", "Egypt", "South Africa", "Singapore", "Hong Kong", "New Zealand"].map((c) => c.toLowerCase()));
const NOT_A_NAME = /^(na|n\/a|none|not applicable|other|-|\/|tbd|tbc|unknown)\.?$/i;

/**
 * A name kept only as an organisation: never a person ("Prof. Kreuter", "Dr David Strain"), an email,
 * "NA"; an organisation word or a single word (a company such as "Optum") is required, so two or three
 * plain capitalised words (a person's name) are left out.
 */
export function orgOnly(raw: string): string {
  const s = raw.replace(/ /g, " ").replace(/\s+/g, " ").replace(/^[-•*–\s]+/, "").replace(/[.,;:\s]+$/, "").trim();
  if (!s || s.length > 160 || NOT_A_NAME.test(s) || /^mult\w* centres?:/i.test(s) || COUNTRY_NAMES.has(s.toLowerCase()) || s.includes("@") || /https?:|www\./i.test(s) || PERSON.test(` ${s} `)) return "";
  if (ORG_STEMS.test(s) || ORG_WORDS.test(s)) return s;
  const words = s.split(" ");
  if (words.length === 1 && /^[\p{L}][\p{L}\p{N}&'.-]{1,40}$/u.test(s)) return s;
  return "";
}

/** Organisations named in a free-text list (lines, semicolons, bullets). */
export function orgsInText(text: string | undefined): string[] {
  return [
    ...new Set(
      (text ?? "")
        .split(/\r?\n|;|•/)
        .map(orgOnly)
        .filter(Boolean),
    ),
  ];
}

const centresOf = (text: string | undefined) => {
  const m = (text ?? "").match(/mult\w* centres:\s*(\d+)\s*centres?/i);
  return m ? Number(m[1]) : null;
};
const count = (v: string | undefined) => {
  const t = (v ?? "").replace(/[\s., ]/g, "");
  return /^\d+$/.test(t) && Number(t) > 0 ? Number(t) : null;
};
const iso = (v: string | undefined) => {
  const d = dmyToIso((v ?? "").trim()).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : "";
};

/**
 * Studies from the catalogue's CSV export. Reads only STUDY_COLUMNS (the header must have them; contact
 * columns are never read). Free-text institutions keep organisations only (`orgsInText`), the funder only
 * a short organisation name, the description only its words.
 */
export function fromStudiesExport(input: Iterable<string[]>): { studies: EmaStudy[]; problems: string[] } {
  const it = input[Symbol.iterator]();
  const first = it.next();
  if (first.done) return { studies: [], problems: ["The file has no rows: is this the HMA-EMA catalogue's study export (CSV)?"] };
  const head = first.value.map((h) => h.replace(/ /g, " ").trim());
  const missing = STUDY_COLUMNS.filter((c) => !head.includes(c));
  if (missing.length) return { studies: [], problems: [`The file lacks these columns of the catalogue's study export: ${missing.slice(0, 6).join(", ")}${missing.length > 6 ? " ..." : ""}.`] };
  const idx = new Map(STUDY_COLUMNS.map((c) => [c, head.indexOf(c)]));
  const studies: EmaStudy[] = [];
  for (let next = it.next(); !next.done; next = it.next()) {
    const r = next.value;
    const col = (c: (typeof STUDY_COLUMNS)[number]) => (r[idx.get(c)!] ?? "").replace(/ /g, " ").trim();
    const id = col("Study ID") || (col("URL LINK").match(/\/study\/(\d+)/)?.[1] ?? "");
    const title = col("Title");
    if (!id || !title) continue;
    const listed = split(col("Institutions conducting the study"));
    const added = split(col("Additional institutions"));
    const conditions = [...new Set([...split(col("Medicinal condition to be studied")), ...split(col("Additional medical condition(s)"))])];
    const actual = iso(col("Study start date (Actual)"));
    const planned = iso(col("Study start date (Planned)"));
    const details = col("More details on source of funding");
    const cdm = /^yes$/i.test(col("CDM mapping")) ? col("CDM name").replace(/other cdm,?\s*/i, "").trim() || "Yes (name not given)" : "";
    studies.push({
      id,
      euPas: col("EU PAS number"),
      title,
      status: col("Study status"),
      darwin: /^yes$/i.test(col("DARWIN EU® study")),
      countries: [...new Set(split(col("Study countries")).map(emaCountry))],
      institutions: [...new Set([...listed, ...orgsInText(col("Institution conducting the study if not in the list"))])],
      otherInstitutions: [...new Set([...added, ...orgsInText(col("Additional institutions if not in the list"))])].filter((x) => !listed.includes(x)),
      centres: centresOf(col("Additional institutions if not in the list")),
      networks: split(col("Networks conducting the study")),
      funding: split(col("Source of funding")),
      funder: details.length <= 80 ? orgOnly(details) : "",
      type: col("Study type"),
      scope: split(col("Scope of the study")),
      design: split(col("Non-interventional study design")),
      conditions,
      matchWords: textWords([title, ...conditions, col("Short description of the study population")].join(" ; ")),
      descWords: textWords(col("Study description")),
      subjects: count(col("Estimated number of subjects")),
      dataSources: split(col("Data source(s)")),
      otherDataSources: orgsInText(col("Other linked data sources")).slice(0, 12),
      cdm,
      start: actual || planned,
      startPlanned: !actual && !!planned,
      finalReport: iso(col("Date of final study report (Actual)")) || iso(col("Date of final study report (Planned)")),
      updated: iso(col("Updated").slice(0, 10)),
    });
  }
  // Copy the kept strings so they do not hold on to the whole file's text.
  const own: EmaStudy[] = studies.length ? JSON.parse(JSON.stringify(studies)) : [];
  return { studies: own, problems: own.length ? [] : ["No studies were found in the export."] };
}

// ---------- the search ----------

/** Key for an institution or data source name (case, accents and punctuation folded). */
export const nameKey = (name: string) => `i:${normaliseName(name).replace(/ /g, "-").slice(0, 100)}`;

export type StudyStatusChoice = "any" | "ongoing" | "finalised";
export interface StudyQuery {
  condition: string;
  /** All names of the disease (`withAllNames`). */
  names?: string[];
  countries: string[];
  status: StudyStatusChoice;
  /** Only studies that used a common data model; "omop" only OMOP. */
  cdm: "any" | "cdm" | "omop";
  darwin: boolean;
  /** Keep studies that mention the condition only in their description. */
  description: boolean;
  since: number | null;
  /** One institution's studies (its `nameKey`). */
  inst: string;
  /** Studies that used one data source (its `nameKey`). */
  ds: string;
}

export class StudyQueryError extends Error {}
const TEXT_RE = /^[\p{L}\p{N} .,'()\-/+&]*$/u;

export function parseStudyQuery(q: Record<string, string | string[] | undefined>): StudyQuery {
  const one = (k: string) => (Array.isArray(q[k]) ? (q[k] as string[])[0] : (q[k] as string | undefined)) ?? "";
  const many = (k: string) => (Array.isArray(q[k]) ? (q[k] as string[]) : q[k] ? String(q[k]).split(",") : []).map((s) => s.trim()).filter(Boolean);
  const condition = one("condition").trim();
  if (condition.length > 120 || !TEXT_RE.test(condition)) throw new StudyQueryError("Condition can use letters, digits, spaces and . , ' ( ) - / + & only (120 characters at most).");
  const countries = [...new Set(many("countries"))];
  for (const c of countries) if (c.length > 80 || !TEXT_RE.test(c)) throw new StudyQueryError("Unknown country.");
  const status = (one("sstatus") || "any") as StudyStatusChoice;
  if (!["any", "ongoing", "finalised"].includes(status)) throw new StudyQueryError("Unknown status choice.");
  const cdm = (one("scdm") || "any") as StudyQuery["cdm"];
  if (!["any", "cdm", "omop"].includes(cdm)) throw new StudyQueryError("Unknown data model choice.");
  const sinceRaw = one("since");
  const since = sinceRaw ? Number(sinceRaw) : null;
  if (since !== null && (!Number.isInteger(since) || since < 1990 || since > 2100)) throw new StudyQueryError("Start year must be a year.");
  const key = (k: string) => {
    const v = one(k).trim();
    if (v && !/^i:[a-z0-9-]{1,100}$/.test(v)) throw new StudyQueryError("Unknown institution or data source.");
    return v;
  };
  return { condition, countries, status, cdm, darwin: one("darwin") === "1", description: one("desc") !== "0", since, inst: key("inst"), ds: key("ds") };
}

export type StudyMatchKind = "named" | "description" | "any";

export function studyMatch(s: EmaStudy, q: StudyQuery): StudyMatchKind | null {
  // The studies it conducted, as every link here counts them; being named as an additional institution is not that.
  if (q.inst && !s.institutions.some((i) => nameKey(i) === q.inst)) return null;
  if (q.ds && !s.dataSources.some((d) => nameKey(d) === q.ds)) return null;
  if (q.countries.length && !s.countries.some((c) => q.countries.includes(c))) return null;
  if (q.status === "ongoing" && !/^(ongoing|planned)$/i.test(s.status)) return null;
  if (q.status === "finalised" && !/^finalised$/i.test(s.status)) return null;
  if (q.cdm === "cdm" && !s.cdm) return null;
  if (q.cdm === "omop" && !/omop/i.test(s.cdm)) return null;
  if (q.darwin && !s.darwin) return null;
  if (q.since !== null && !(s.start && Number(s.start.slice(0, 4)) >= q.since)) return null;
  if (!q.condition) return "any";
  const names = queryNames(q);
  const own = naming(names, [s.title, ...s.conditions].join(" | "));
  if (own === "named") return "named";
  // Only the opposite, or another type of it.
  if (own === "other") return null;
  // The population text is kept as words in their order: side by side they are the name, apart they may belong to different things.
  if (namedInWords(names, s.matchWords)) return "named";
  if (q.description && (allWordsIn(names, s.matchWords) || allWordsIn(names, s.descWords))) return "description";
  return null;
}

export interface StudyRow extends EmaStudy {
  match: StudyMatchKind;
}

/** Named first, then description only; then the latest start first. */
export function studyRowsOf(studies: EmaStudy[], q: StudyQuery): StudyRow[] {
  const rank: Record<StudyMatchKind, number> = { named: 0, any: 0, description: 1 };
  return studies
    .map((s) => ({ s, m: studyMatch(s, q) }))
    .filter((x): x is { s: EmaStudy; m: StudyMatchKind } => !!x.m)
    .map(({ s, m }) => ({ ...s, match: m }))
    .sort((a, b) => rank[a.match] - rank[b.match] || b.start.localeCompare(a.start) || a.title.localeCompare(b.title));
}

/** Institutions and data sources across the matching studies, most studies first. */
export function studyLeaders(rows: EmaStudy[]): { institutions: { key: string; name: string; n: number }[]; dataSources: { key: string; name: string; n: number }[] } {
  const tally = (f: (s: EmaStudy) => string[]) => {
    const m = new Map<string, { key: string; name: string; n: number }>();
    for (const s of rows)
      // Two spellings of one name on a study are one institution.
      for (const [key, name] of new Map(f(s).map((n) => [nameKey(n), n]))) {
        const e = m.get(key) ?? { key, name, n: 0 };
        e.n++;
        m.set(key, e);
      }
    return [...m.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  };
  return { institutions: tally((s) => s.institutions), dataSources: tally((s) => s.dataSources) };
}

export function studyCountries(studies: EmaStudy[]): { v: string; n: number }[] {
  const m = new Map<string, number>();
  for (const s of studies) for (const c of s.countries) m.set(c, (m.get(c) ?? 0) + 1);
  return [...m.entries()].map(([v, n]) => ({ v, n })).sort((a, b) => b.n - a.n || a.v.localeCompare(b.v));
}

/** Every institution named on studies (conducting or additional), for ROR matching. */
export function studyInstitutions(studies: EmaStudy[]): { key: string; name: string }[] {
  const m = new Map<string, string>();
  for (const s of studies) for (const name of [...s.institutions, ...s.otherInstitutions]) if (!m.has(nameKey(name))) m.set(nameKey(name), name);
  return [...m.entries()].map(([key, name]) => ({ key, name }));
}

const STOP = new Set(["the", "of", "and", "for", "in", "at", "de", "del", "la", "le", "du", "der", "die", "s"]);
/**
 * Accepts a ROR candidate for an institution named on a study. The export gives no country per
 * institution, so ROR must have chosen it with a score of at least 0.95 and every word of the name
 * (brackets aside) must be among the organisation's names.
 */
export function acceptRorForStudyInstitution(name: string, items: RorCandidate[]): RorMatch | null {
  const c = items.find((x) => x.chosen);
  if (!c || c.score < 0.95) return null;
  const o = c.organization;
  const pool = new Set(o.names.flatMap((n) => normaliseName(n.value).split(" ")));
  const want = normaliseName(name.replace(/\(.*?\)/g, " ")).split(" ").filter((w) => w && !STOP.has(w));
  const has = (w: string) => pool.has(w) || [...pool].some((p) => w.length >= 4 && p.length >= 4 && (p.startsWith(w) || w.startsWith(p)));
  if (!want.length || !want.every(has)) return null;
  const loc = o.locations?.[0]?.geonames_details;
  const display = o.names.find((n) => n.types.includes("ror_display"))?.value ?? o.names[0]?.value ?? name;
  return { id: o.id, name: display, city: loc?.name ?? "", score: c.score };
}

/** Studies per ROR organisation of the institutions conducting them, for registry mode's cross-reference. */
export function studiesByRor(studies: EmaStudy[], ror: Record<string, RorMatch | null | undefined>): Map<string, { key: string; n: number }> {
  const out = new Map<string, { key: string; n: number; seen: Set<string> }>();
  for (const s of studies)
    for (const name of s.institutions) {
      const key = nameKey(name);
      const id = ror[key]?.id;
      if (!id) continue;
      const e = out.get(id) ?? { key, n: 0, seen: new Set<string>() };
      if (!e.seen.has(s.id)) {
        e.seen.add(s.id);
        e.n++;
      }
      out.set(id, e);
    }
  return new Map([...out.entries()].map(([k, v]) => [k, { key: v.key, n: v.n }]));
}

/** Studies per data source name (its `nameKey`), for the data-source rows. */
export function studiesByDataSource(studies: EmaStudy[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const s of studies) for (const d of new Set(s.dataSources.map(nameKey))) m.set(d, (m.get(d) ?? 0) + 1);
  return m;
}

export const emaStudyUrl = (id: string) => `https://catalogues.ema.europa.eu/study/${encodeURIComponent(id)}`;

export function studiesCsv(rows: StudyRow[], meta: { query: string; source: string }): string {
  const lines: (string | number)[][] = [
    [`Source: ${meta.source}`],
    ["Real public catalogue metadata (declared by study registrants), not patient data and not the BC Platforms partner network. Internal use only."],
    [`Search: ${meta.query}`],
    [],
    ["Study", "EU PAS number", "Link", "Matches the condition", "Status", "Start", "Start is", "Final report", "Countries", "Conditions", "Institutions conducting", "Other institutions", "Centres (count only)", "Networks", "Funding", "Funder", "Type", "Scope", "Design", "Estimated subjects", "Data sources", "Other linked data sources", "Common data model", "DARWIN EU study", "Last updated"],
    ...rows.map((r) => [
      r.title,
      r.euPas,
      emaStudyUrl(r.id),
      r.match === "named" ? "Names it (title, conditions or population)" : r.match === "description" ? "Mentioned in its description, or its words apart" : "",
      r.status,
      r.start,
      r.start ? (r.startPlanned ? "planned" : "actual") : "",
      r.finalReport,
      r.countries.join("; "),
      r.conditions.join("; "),
      r.institutions.join("; "),
      r.otherInstitutions.join("; "),
      r.centres ?? "",
      r.networks.join("; "),
      r.funding.join("; "),
      r.funder,
      r.type,
      r.scope.join("; "),
      r.design.join("; "),
      r.subjects ?? "",
      r.dataSources.join("; "),
      r.otherDataSources.join("; "),
      r.cdm,
      r.darwin ? "Yes" : "No",
      r.updated,
    ]),
  ];
  return lines.map((row) => (row.length === 1 ? String(row[0]) : row.map(csvCell).join(","))).join("\n") + "\n";
}
