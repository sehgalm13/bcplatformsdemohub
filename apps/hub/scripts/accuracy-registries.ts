/**
 * The accuracy check for CTIS, DRKS and ISRCTN (used by accuracy.ts). Each registry is asked and read here again, in the simplest
 * way and apart from the hub's own readers, and the two are compared: studies that name the disease and are missing, studies that name
 * only the opposite, and the facts shown (status, type, start, countries, institutes, numbers, hidden titles).
 */
import { execFile } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdir, rename, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { diseaseNames, isShortForm, spellings } from "../src/lib/disease-names";
import { epiFile } from "../src/lib/epi-fetch";

/** The disease's full names in all spellings, as the hub asks for them. */
const fullNames = (condition: string) => [...new Set(diseaseNames(condition, epiFile().title_names).filter((n) => !isShortForm(n)).flatMap(spellings))];
import { searchCtis } from "../src/lib/ctis";
import { searchDrks } from "../src/lib/drks";
import { searchIsrctn } from "../src/lib/isrctn";
import { countryCode, type RegStudy, type SiteQuery } from "../src/lib/site-intel-model";

export interface Report {
  expect: <T>(what: string, bad: T[], show?: (x: T) => string) => void;
  note: (line: string) => void;
  draw: <T>(list: T[], n: number) => T[];
  even: (s: string) => string;
}
/** Short forms that stand for a disease, as the texts of the registries use them. */
const SHORT: [RegExp, RegExp][] = [[/^small[- ]cell/i, / sclc /], [/^non[- ]small/i, / nsclc /], [/myeloid|myelogenous/i, / aml /], [/hepatocellular/i, / hcc /], [/lymphocytic/i, / cll /], [/pulmonary disease|^copd$/i, / copd /], [/type 1 diabetes/i, / t1dm? /], [/type 2 diabetes/i, / t2dm? /]];
const denied = (t: string) => t.replace(/\bnon (?=\w)/g, "non-");
/** The name as it stands in a text, and the text naming only its opposite. */
function reader(condition: string, even: Report["even"]) {
  const names = fullNames(condition).map((n) => even(n));
  // "(non-) small cell" names both.
  const text = (parts: (string | null | undefined)[]) => ` ${parts.map((x) => denied(even((x ?? "").replace(/\(non-?\)/gi, " ")))).join(" | ")} `;
  const short = SHORT.filter(([d]) => d.test(condition)).map(([, re]) => re);
  return {
    text,
    says: (t: string) => names.some((n) => t.includes(` ${n} `)),
    short: (t: string) => short.some((re) => re.test(t)),
    denies: (t: string) => names.some((n) => t.includes(`non-${n.split(" ")[0]}`) && !t.includes(` ${n.split(" ")[0]}`)) && !short.some((re) => re.test(t)),
  };
}
const place = (even: Report["even"], name?: string | null, city?: string | null) => `${even(name ?? "")}|${even(city ?? "")}`;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------- CTIS ----------

const CTIS = "https://euclinicaltrials.eu/ctis-public-api";
interface Row { ctNumber: string; ctTitle?: string; shortTitle?: string; conditions?: string; trialCountries?: string[] }
interface Rec {
  authorizedApplication?: { authorizedPartI?: { rowSubjectCount?: number }; memberStatesConcerned?: { mscName?: string; mscPublicStatusCode?: number }[]; authorizedPartsII?: { recruitmentSubjectCount?: number; trialSites?: { organisationAddressInfo?: { organisation?: { name?: string }; address?: { city?: string; countryName?: string } } }[] }[] };
  events?: { trialEvents?: { mscName?: string; events?: { notificationType?: string; date?: string }[] }[] };
}
const EEA = new Set("AT BE BG HR CY CZ DK EE FI FR DE GR HU IS IE IT LV LI LT LU MT NL NO PL PT RO SK SI ES SE".split(" "));
/** One request at a time over all diseases: CTIS refuses an address that asks too fast. */
let line: Promise<unknown> = Promise.resolve();
let ctisRefused = false;
function ctisAsk<T>(url: string, body?: unknown): Promise<T | null> {
  const next = line.then(async () => {
    if (ctisRefused) return null;
    for (let k = 0; k < 3; k++) {
      const res = await fetch(`${CTIS}${url}`, { method: body ? "POST" : "GET", headers: { accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(45_000) }).catch(() => null);
      if (res?.status === 403 || res?.status === 429) {
        ctisRefused = true;
        return null;
      }
      if (res?.ok) return (await res.json()) as T;
      await wait(1500);
    }
    return null;
  });
  line = next.catch(() => {});
  return next;
}
async function ctisRows(criteria: Record<string, string>): Promise<Row[] | null> {
  const out: Row[] = [];
  for (let page = 1; page <= 6; page++) {
    const j = await ctisAsk<{ data?: Row[]; pagination?: { nextPage?: boolean } }>("/search", { pagination: { page, size: 500 }, sort: { property: "ctNumber", direction: "ASC" }, searchCriteria: criteria });
    if (!j) return null;
    out.push(...(j.data ?? []));
    if (!j.pagination?.nextPage) break;
  }
  return out;
}

/** CTIS's status codes as its own search page words them. */
const WORDS = ["", "Under evaluation", "Authorised, recruitment pending", "Authorised, recruiting", "Ongoing, recruiting", "Ongoing, recruitment ended", "Temporarily halted", "Suspended", "Ended", "Expired", "Revoked", "Not authorised", "Cancelled"];
/** Where a country stands by the sponsor's dated notices, the evidence behind CTIS's status; null when a halt or an unknown notice makes it unclear. */
function noticed(types: string[]): string | null {
  if (types.some((x) => !["START_OF_TRIAL", "START_OF_RECRUITMENT", "END_OF_RECRUITMENT", "END_OF_TRIAL", "EARLY_TERMINATION"].includes(x))) return null;
  if (types.some((x) => x === "END_OF_TRIAL" || x === "EARLY_TERMINATION")) return "Ended";
  if (types.includes("END_OF_RECRUITMENT")) return "Ongoing, recruitment ended";
  return types.length ? "recruiting" : null;
}

export async function checkCtis(label: string, q: SiteQuery, merged: RegStudy[], r: Report) {
  const codes = new Set(q.countries.map(countryCode));
  if (q.countries.length && ![...codes].some((c) => EEA.has(c))) return;
  const { text, says, denies } = reader(q.condition, r.even);
  const hub = await searchCtis(q).catch((e: Error) => e);
  if (hub instanceof Error) return r.note(`  ${label}: CTIS NOT CHECKED: ${hub.message}`);
  // The disease in the condition field, and anywhere in the record.
  const rows = new Map<string, Row>();
  // Its short forms too: a title can say CLL only.
  const short = diseaseNames(q.condition, epiFile().title_names).filter(isShortForm);
  for (const n of new Set([...fullNames(q.condition), ...short].flatMap((x) => [x, x.replace(/'/g, "’")])))
    for (const field of ["medicalCondition", "containAll"]) {
      const got = await ctisRows({ [field]: n });
      if (!got) return r.note(`  ${label}: CTIS NOT CHECKED: it did not answer the check`);
      for (const x of got) rows.set(x.ctNumber, x);
    }
  const here = [...rows.values()].filter((x) => !q.countries.length || (x.trialCountries ?? []).some((c) => codes.has(countryCode(c.split(":")[0]))));
  const mine = new Map(hub.studies.map((s) => [s.euCt!, s]));
  const words = (x: Row) => text([x.ctTitle, x.shortTitle, x.conditions]);
  const missing = here.filter((x) => says(words(x)) && !mine.has(x.ctNumber));
  // Records CTIS has not let the hub read yet are said on the page; only then may that many be missing.
  if (hub.failed || hub.capped) r.note(`  ${label}: CTIS: ${hub.failed} records not read yet${hub.capped ? ", search cut" : ""}`);
  r.expect(`${label}: CTIS trials that name the disease and the hub does not list`, missing.length <= hub.failed || hub.capped ? [] : missing, (x) => x.ctNumber);
  r.expect(`${label}: CTIS trials listed that name only the opposite`, [...mine.keys()].filter((k) => rows.has(k) && denies(words(rows.get(k)!)) && !says(words(rows.get(k)!))));
  r.expect(`${label}: CTIS trials listed that CTIS does not return`, [...mine.keys()].filter((k) => !rows.has(k)));
  r.expect(`${label}: CTIS trials lost when the registries are joined`, hub.studies.filter((s) => !merged.some((m) => m.registries.includes("ctis") && (m.euCt === s.euCt || (!!s.nctId && m.nctId === s.nctId)))), (s) => s.key);
  // The facts of a few trials, from their own records.
  for (const s of r.draw([...mine.values()], 4)) {
    const t = await ctisAsk<Rec>(`/retrieve/${s.euCt}`);
    if (!t) {
      r.note(`  ${label}: CTIS record ${s.euCt} could not be read again`);
      continue;
    }
    const parts = t.authorizedApplication?.authorizedPartsII ?? [];
    const theirs = parts.flatMap((p) => (p.trialSites ?? []).map((x) => x.organisationAddressInfo)).map((x) => place(r.even, x?.organisation?.name, x?.address?.city)).sort();
    const ours = s.sites.map((x) => place(r.even, x.name, x.city)).sort();
    r.expect(`${label}: sites of ${s.euCt} differ from CTIS`, JSON.stringify(theirs) === JSON.stringify(ours) ? [] : [`${ours.length} shown, ${theirs.length} in CTIS`]);
    const eu = parts.reduce((n, p) => n + (p.recruitmentSubjectCount ?? 0), 0);
    const total = eu + (t.authorizedApplication?.authorizedPartI?.rowSubjectCount ?? 0);
    const shown = s.participants?.[0];
    r.expect(`${label}: participants of ${s.euCt} differ from CTIS`, shown ? (shown.n === (shown.euOnly ? eu : total) ? [] : [`${shown.n} shown, ${eu} in the EU and EEA, ${total} in all`]) : total ? [`none shown, ${total} in CTIS`] : []);
    r.expect(
      `${label}: status of ${s.euCt} differs from CTIS`,
      (t.authorizedApplication?.memberStatesConcerned ?? []).flatMap((m) => {
        const site = s.sites.find((x) => x.country === m.mscName);
        if (!site) return [];
        const status = WORDS[m.mscPublicStatusCode ?? 0] ?? "";
        // Recruiting on the page, though the sponsor's own notices say that it is over.
        const said = noticed((t.events?.trialEvents ?? []).filter((e) => e.mscName === m.mscName).flatMap((e) => (e.events ?? []).map((x) => x.notificationType ?? "")));
        return site.status !== status ? [`${m.mscName}: "${site.status}" shown, "${status}" in CTIS`] : site.recruiting !== /, recruiting$/.test(status) || (site.recruiting && !!said && said !== "recruiting") ? [`${m.mscName}: shown as ${site.recruiting ? "" : "not "}recruiting, its notices say ${said}`] : [];
      }),
    );
  }
  return `${mine.size} CTIS (${here.length} asked again)`;
}

// ---------- DRKS ----------

interface Raw {
  drksId: string;
  registrationDrks?: string | null;
  lastUpdate?: string | null;
  trialDescriptions?: { idLocale?: { locale?: string }; title?: string | null }[];
  studyCharacteristic?: { type?: string | null } | null;
  studiedHealthConditions?: { code?: string | null; studiedHealthConditionDescriptions?: { idLocale?: { locale?: string }; comment?: string | null }[] }[];
  recruitment?: { status?: string | null; actualStartDate?: string | null; scheduledStartDate?: string | null; institutes?: { name?: string | null; city?: string | null }[]; countries?: { idCountry?: { code?: string | null } }[] } | null;
  secondaryIds?: { otherPrimaryRegisterId?: string | null } | null;
  otherSecondaryIds?: { value?: string | null }[];
}
/** What the check keeps of a record (the whole export would not fit in memory). */
interface Drks { id: string; en: string[]; codes: string[]; type: string; status: string; start: string; ctry: string[]; inst: [string, string][]; nct: string[]; open: boolean; changed: string; planned: number | null; took: number | null }

/** DRKS's own full export, downloaded at most once a day (90 MB, about three minutes) and read by Python, not by the hub's reader. */
const READ = `
import zipfile,json,sys,re
z=zipfile.ZipFile(sys.argv[1]); d=json.load(z.open([n for n in z.namelist() if n.endswith(".json")][0])); o=[]
for r in d:
    en=[x.get("title") for x in r.get("trialDescriptions") or [] if (x.get("idLocale") or {}).get("locale")=="en"]
    en+=[y.get("comment") for h in r.get("studiedHealthConditions") or [] for y in h.get("studiedHealthConditionDescriptions") or [] if (y.get("idLocale") or {}).get("locale")=="en"]
    c=r.get("recruitment") or {}
    ids=" ".join([(r.get("secondaryIds") or {}).get("otherPrimaryRegisterId") or ""]+[x.get("value") or "" for x in r.get("otherSecondaryIds") or []]).upper()
    o.append({"planned":c.get("plannedParticipants"),"took":c.get("totalParticipants"),"id":r["drksId"],"en":[x for x in en if x],"codes":[h.get("code") or "" for h in r.get("studiedHealthConditions") or []],"type":(r.get("studyCharacteristic") or {}).get("type") or "","status":c.get("status") or "","start":c.get("actualStartDate") or c.get("scheduledStartDate") or "","ctry":sorted({(k.get("idCountry") or {}).get("code") or "" for k in c.get("countries") or []}-{""}),"inst":[[i.get("name") or "",i.get("city") or ""] for i in c.get("institutes") or []],"nct":sorted(set(re.findall(r"NCT\\d{8}",ids))),"open":max(r.get("registrationDrks") or "",r.get("lastUpdate") or "")>="2025-01-01","changed":r.get("lastUpdate") or ""})
json.dump(o,sys.stdout)
`;
let drksExport: Promise<Map<string, Drks>> | null = null;
const DAY = 24 * 60 * 60 * 1000;
export function readDrks(): Promise<Map<string, Drks>> {
  return (drksExport ??= (async () => {
    const dir = path.join(tmpdir(), "accuracy-check");
    await mkdir(dir, { recursive: true });
    const file = path.join(dir, "drks.zip");
    const age = await stat(file).then((s) => Date.now() - s.mtimeMs, () => Infinity);
    if (age > DAY) {
      const res = await fetch("https://drks.de/search/en/download/all-json", { headers: { "user-agent": "site-intelligence-tool/1.0 (internal research tool)" }, signal: AbortSignal.timeout(20 * 60 * 1000) });
      if (!res.ok || !res.body) throw new Error(`DRKS answered ${res.status}`);
      await pipeline(Readable.fromWeb(res.body as never), createWriteStream(`${file}.part`));
      await rename(`${file}.part`, file);
    }
    const out = await new Promise<string>((ok, no) => execFile("python3", ["-I", "-c", READ, file], { maxBuffer: 400 * 1024 * 1024 }, (e, so) => (e ? no(e) : ok(so))));
    return new Map((JSON.parse(out) as Drks[]).map((x) => [x.id, x]));
  })());
}
/** How DRKS's search page words its codes. */
const RECRUITS = new Set(["RECRUITING"]);
const TYPE: Record<string, string> = { INTERVENTIONAL: "INTERVENTIONAL", NON_INTERVENTIONAL: "OBSERVATIONAL" };

export async function checkDrks(label: string, q: SiteQuery, merged: RegStudy[], r: Report) {
  const { text, says, denies, short } = reader(q.condition, r.even);
  const [hub, all] = await Promise.all([searchDrks(q).catch((e: Error) => e), readDrks().catch((e: Error) => e)]);
  if (hub instanceof Error) return r.note(`  ${label}: DRKS NOT CHECKED: ${hub.message}`);
  if (all instanceof Error) return r.note(`  ${label}: DRKS NOT CHECKED: ${all.message}`);
  const codes = new Set(q.countries.map(countryCode));
  // Every word of the name somewhere in the text ("carcinoma of the breast").
  const parts = fullNames(q.condition).map((n) => r.even(n).split(" ").filter((w) => w.length > 3 && !/^(cancer|carcinoma|disease|syndrome)$/.test(w)).map((w) => w.slice(0, 5)));
  const loose = (t: string) => parts.some((l) => l.every((w) => t.includes(w)));
  const mine = new Map(hub.studies.map((s) => [s.drks!, s]));
  // Entries changed since the hub's copy can differ rightly.
  const copy = hub.retrievedAt.slice(0, 10);
  /** A name as the hub should show it, told word by word: without telephone, email or web address; a pointer to a website is none. */
  const bare = (name: string) => {
    const words = name.trim().split(/\s+/);
    const end = words.findIndex((w, i) => /@|www\.|https?:/.test(w) || /^(telefonische|(tel|fax|telefon)\.?:?\+?\d*)$/i.test(w) && /\d|hotline/i.test(words.slice(i, i + 3).join(" ")));
    const kept = end < 0 ? words : words.slice(0, end);
    return end >= 0 && /^(unter|see)$/i.test(kept.at(-1) ?? "") ? "" : kept.join(" ").replace(end < 0 ? /^$/ : /[\s,;]+$/, "");
  };
  const same = (x: Drks) => x.changed < copy;
  r.expect(`${label}: DRKS's export and the hub's copy differ in size`, Math.abs(hub.records - all.size) > 100 ? [`${hub.records} and ${all.size}`] : []);
  const here = [...all.values()].filter((x) => !codes.size || x.ctry.some((c) => codes.has(c)));
  r.expect(`${label}: DRKS studies that name the disease and the hub does not list`, here.filter((x) => same(x) && says(text(x.en)) && !mine.has(x.id)), (x) => x.id);
  const listed = [...mine].flatMap(([id, s]) => (all.has(id) && same(all.get(id)!) ? [{ s, x: all.get(id)! }] : []));
  const bad = (what: string, f: (s: RegStudy, x: Drks) => boolean) => r.expect(`${label}: DRKS: ${what}`, listed.filter(({ s, x }) => f(s, x)), ({ x }) => x.id);
  bad("listed though it names only the opposite", (_, x) => denies(text(x.en)) && !says(text(x.en)));
  bad("listed though neither its text nor a code of its own names the disease", (_, x) => {
    const own = x.codes.filter((c) => c && !c.includes("-"));
    return !says(text(x.en)) && !own.length && !loose(text(x.en)) && !short(text(x.en));
  });
  bad("not in a chosen country", (_, x) => codes.size > 0 && !x.ctry.some((c) => codes.has(c)));
  bad("another study type", (s, x) => (TYPE[x.type] ?? "") !== s.type);
  bad("recruiting shown wrongly", (s, x) => s.sites.some((i) => i.recruiting !== RECRUITS.has(x.status)));
  bad("another number of participants", (s, x) => {
    const real = (n: number | null) => typeof n === "number" && n >= 0 && !/^9{4,}$/.test(String(n));
    const want = real(x.took) ? [x.took, "actual"] : real(x.planned) && x.planned !== 0 ? [x.planned, "planned"] : [undefined, undefined];
    return s.participants?.[0]?.n !== want[0] || s.participants?.[0]?.as !== want[1];
  });
  bad("another start", (s, x) => s.start !== x.start);
  bad("its NCT number is not the registry's", (s, x) => (s.nctId ? !x.nct.includes(s.nctId) : x.nct.length > 0));
  bad("a title that must be hidden is shown, or the reverse", (s, x) => !!s.titleHidden === x.open);
  bad("institutes differ (one country)", (s, x) => x.ctry.length === 1 && JSON.stringify(s.sites.map((i) => place(r.even, i.name, i.city)).sort()) !== JSON.stringify(x.inst.filter(([n]) => bare(n)).map(([n, c]) => place(r.even, bare(n), c)).sort()));
  bad("an institute it does not have, or in a country that is not its own", (s, x) => s.sites.some((i) => !x.ctry.includes(countryCode(i.country ?? "")) || !x.inst.some(([n, c]) => place(r.even, bare(n), c) === place(r.even, i.name, i.city))));
  r.expect(`${label}: DRKS studies lost when the registries are joined`, hub.studies.filter((s) => !merged.some((m) => m.registries.includes("drks") && (m.drks === s.drks || (!!s.nctId && m.nctId === s.nctId)))), (s) => s.key);
  return `${mine.size} DRKS (${listed.filter(({ x }) => !says(text(x.en))).length} by ICD-10 code or wording)`;
}

// ---------- ISRCTN ----------

interface Isr { id: string; title: string; condition: string; countries: string[]; start: string; end: string; centres: string[]; nct: string; type: string }
const inner = (xml: string, name: string) => new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(xml)?.[1] ?? "";
const every = (xml: string, name: string) => [...xml.matchAll(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "g"))].map((m) => m[1]);
const plain = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
export function readIsrctn(xml: string): Isr[] {
  return every(xml, "fullTrial").map((f) => {
    const t = inner(f, "trial");
    return {
      id: `ISRCTN${plain(inner(t, "isrctn"))}`,
      title: `${plain(inner(t, "title"))} | ${plain(inner(t, "scientificTitle"))}`,
      condition: plain(inner(t, "conditions")),
      countries: every(inner(t, "recruitmentCountries"), "country").map(plain),
      start: plain(inner(t, "recruitmentStart")).slice(0, 10),
      end: plain(inner(t, "recruitmentEnd")).slice(0, 10),
      centres: every(inner(t, "trialCentres"), "trialCentre").map((c) => `${plain(inner(c, "name"))}|${plain(inner(c, "city"))}`),
      nct: plain(inner(t, "clinicalTrialsGovNumber")).toUpperCase(),
      type: plain(inner(t, "primaryStudyDesign")).toUpperCase(),
    };
  });
}
const UK = new Set(["England", "Scotland", "Wales", "Northern Ireland"]);
let isrctnDown = "";

export async function checkIsrctn(label: string, q: SiteQuery, merged: RegStudy[], r: Report) {
  if (isrctnDown) return;
  const { text, says, denies } = reader(q.condition, r.even);
  const theirs = new Map<string, Isr>();
  for (const n of fullNames(q.condition)) {
    // The name anywhere in the record, without the hub's field and country clauses.
    const res = await fetch(`https://www.isrctn.com/api/query/format/default?${new URLSearchParams({ q: `"${n}"`, limit: "2000" })}`, { signal: AbortSignal.timeout(90_000) }).catch(() => null);
    const xml = res?.ok ? await res.text() : "";
    if (!xml.includes("<allTrials")) {
      if (!isrctnDown) r.note(`  ISRCTN NOT CHECKED: ${res ? `its website answered ${res.status}` : "it could not be reached"}`);
      isrctnDown = "down";
      return;
    }
    for (const t of readIsrctn(xml)) theirs.set(t.id, t);
  }
  const hub = await searchIsrctn(q).catch((e: Error) => e);
  if (hub instanceof Error) {
    r.expect(`${label}: ISRCTN answers the check but not the hub`, [hub.message]);
    return;
  }
  const codes = new Set(q.countries.map(countryCode));
  const mine = new Map(hub.studies.map((s) => [s.isrctn!, s]));
  const today = new Date().toISOString().slice(0, 10);
  const here = [...theirs.values()].filter((t) => !codes.size || t.countries.some((c) => codes.has(countryCode(UK.has(c) ? "United Kingdom" : c))));
  if (hub.capped) r.note(`  ${label}: ISRCTN: search cut at ${hub.read}`);
  r.expect(`${label}: ISRCTN trials that name the disease and the hub does not list`, hub.capped ? [] : here.filter((t) => says(text([t.title, t.condition])) && !mine.has(t.id)), (t) => t.id);
  const listed = [...mine].flatMap(([id, s]) => (theirs.has(id) ? [{ s, t: theirs.get(id)! }] : []));
  const bad = (what: string, f: (s: RegStudy, t: Isr) => boolean) => r.expect(`${label}: ISRCTN: ${what}`, listed.filter(({ s, t }) => f(s, t)), ({ t }) => t.id);
  bad("listed though it names only the opposite", (_, t) => denies(text([t.title, t.condition])) && !says(text([t.title, t.condition])));
  bad("another study type", (s, t) => s.type !== (/OBSERVATIONAL/.test(t.type) ? "OBSERVATIONAL" : /INTERVENTIONAL/.test(t.type) ? "INTERVENTIONAL" : ""));
  bad("another start", (s, t) => s.start !== t.start);
  bad("recruiting shown wrongly", (s, t) => s.sites.some((i) => i.recruiting !== (!!t.start && t.start <= today && (!t.end || t.end >= today))));
  bad("its NCT number is not the registry's", (s, t) => (s.nctId ?? "") !== (/^NCT\d{8}$/.test(t.nct) ? t.nct : ""));
  bad("trial centres differ", (s, t) => JSON.stringify(s.sites.map((i) => place(r.even, i.name, i.city)).sort()) !== JSON.stringify(t.centres.map((c) => place(r.even, ...(c.split("|") as [string, string]))).sort()));
  r.expect(`${label}: ISRCTN trials lost when the registries are joined`, hub.studies.filter((s) => !merged.some((m) => m.registries.includes("isrctn") && (m.isrctn === s.isrctn || (!!s.nctId && m.nctId === s.nctId)))), (s) => s.key);
  return `${mine.size} ISRCTN`;
}
