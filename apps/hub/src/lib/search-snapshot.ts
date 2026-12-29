import { searchClaims } from "./claims";
import { emaPopulation, KIND_LABEL, parseClaimsQuery } from "./claims-model";
import "server-only";
import { overviewSummary, parseOverviewQuery, EVIDENCE_SOURCES, sourceDef, TABLE_SORTS } from "./rwd-overview-model";
import { runOverview } from "./rwd-overview";
import { chosenInstitutions } from "./rwd-map-model";
import { rwdMarks, siteMarks, onLists } from "./partner-match-model";
import { loadPartnerIndex } from "./partner-network";
import { storedReads, type PaperReads } from "./paper-reading";
import { chosenNames, countryName, isTrial, PAPER_KIND, PAPER_TYPES, paperPeople, papersBySite, PAPERS_READ, paperUrl, withRead, withTrialSites } from "./publications-model";
import { publicationSources, runPublications } from "./publications";
import { kindOf, nf, paramsOf, PARTNER_COLUMN, ROWS_KEPT, settingsOf, tablesFromCsv, titleOf, whereOf, type Pair, type SearchSnapshot, type SnapTable } from "./saved-search-model";
import { incompleteReads, runSiteSearch, siteTopicList, sourceLines } from "./site-intel";
import { filterSites, parseSiteQuery, parseSiteTableFilter, peopleKind, SORTS, sortSites, sponsorRows, STATUS_SETS, studyRows, type SiteSort } from "./site-intel-model";
import { siteExport } from "./site-export";
import { askedRegion, siteGeo, siteRegions } from "./site-map-model";

/** The search cannot be put together, with the reason in words for the person who saves it. */
export class SnapshotError extends Error {}

type Column = SnapTable["columns"][number];
const col = (label: string, ...f: ("num" | "email")[]): Column => ({ label, ...(f.includes("num") ? { num: true as const } : {}), ...(f.includes("email") ? { email: true as const } : {}) });

/** A search as its page shows it now (the answers of the last hours are at hand, so what was on the screen is what is kept). */
export async function takeSnapshot(query: string): Promise<SearchSnapshot> {
  const p = paramsOf(query);
  const kind = kindOf(p);
  if (kind === "sites") return sitesSnapshot(query);
  if (kind === "all") return overviewSnapshot(query);
  const res = await siteExport(p);
  const body = await res.text();
  if (!res.ok) throw new SnapshotError(body.slice(0, 300) || "This source could not be searched.");
  const { tables, sources, matches } = tablesFromCsv(kind, body);
  const failed = [...body.matchAll(/(?:^|, )((?:Eurostat|WHO|Orphadata|PubMed|PubMed Central)[^,()\n]* could not be read \([^)]*\))/gm)].map((m) => m[1]);
  return {
    ...base(query),
    figures: tables.length ? [...tables.map((t) => ({ label: t.title, value: nf(t.total) })), ...matches] : [{ label: "Results", value: "0" }],
    gaps: [...new Set(failed)],
    tables,
    notes:
      kind === "epi"
        ? ["Definitions, years, age standardisation and populations differ by source: do not add up or compare figures across sources."]
        : kind === "studies"
          ? ["Sentences are quoted word for word from the papers. Studies differ in population, years and definitions: open a study before using its figure."]
          : ["Public descriptions, declared by the holders and not checked. They say nothing about access, costs or willingness to take part."],
    sources,
  };
}

function base(query: string): Pick<SearchSnapshot, "v" | "where" | "title" | "at" | "settings"> {
  const p = paramsOf(query);
  const topics = new Map(siteTopicList().map((t) => [t.id, t.label]));
  return {
    v: 1,
    where: whereOf(kindOf(p)),
    title: titleOf(p),
    at: new Date().toISOString(),
    settings: settingsOf(p, { status: Object.fromEntries(Object.entries(STATUS_SETS).map(([k, v]) => [k, v.label])), topic: (id) => topics.get(id) }),
  };
}

async function sitesSnapshot(query: string): Promise<SearchSnapshot> {
  const sp = paramsOf(query);
  const q = parseSiteQuery(sp);
  if (!q) throw new SnapshotError("The search names no condition.");
  const { fetched: f, result: r, ror, papers: rwp, recentFrom, toYear } = await runSiteSearch(q);
  if (!f.ctgov && !f.ctis && !f.isrctn && !f.drks) throw new SnapshotError(`No registry could be searched. ${f.notes.map((n) => n.message).join(" ")}`.trim());
  const [read, idx] = await Promise.all([runPublications(q, chosenNames(sp.names)).catch((e: unknown) => (e instanceof Error ? e.message : String(e))), loadPartnerIndex()]);
  const pubs = typeof read === "string" ? null : read;
  const orgs = pubs && !pubs.orgsFailed ? withTrialSites(pubs.rows, r.sites) : null;
  const by = orgs ? papersBySite(orgs, pubs!.papers) : null;

  // The same rows in the same order as the table under the map, its filter included.
  const marks = new Map(r.sites.map((s) => [s.key, siteMarks(idx, s)]));
  const tf = parseSiteTableFilter(sp);
  const regions = siteRegions(r.sites);
  const region = askedRegion(sp.region?.[0], tf.country, regions);
  const only = sp.partners?.[0] === "1" && !!idx;
  const sort = (sp.sort?.[0] && sp.sort[0] in SORTS ? sp.sort[0] : "studies") as SiteSort;
  const ordered = sortSites(r.sites, sort);
  if (sort === "cowrote" && by && pubs!.complete) ordered.sort((a, b) => (by.get(b.key)?.n ?? 0) - (by.get(a.key)?.n ?? 0));
  const sites = filterSites(ordered.filter((s) => (!only || marks.get(s.key)!.length > 0) && (region === "world" || regions.get(s.country) === region)), tf);

  const studies = studyRows(f.studies, q.countries);
  const sponsors = sponsorRows(studies, r.sites);
  const top = [...(pubs?.papers ?? [])].sort((a, b) => Number(b.year) - Number(a.year)).slice(0, ROWS_KEPT);
  const reads = await storedReads(top.map((x) => x.id)).catch(() => new Map() as PaperReads);
  const papers = top.map((x) => withRead(x, reads.get(x.id)));

  // Which kept studies and papers belong to which row, so that one leads to the other.
  const at = <T,>(l: T[], key: (x: T) => string) => new Map(l.slice(0, ROWS_KEPT).map((x, i) => [key(x), i]));
  const studyAt = at(studies, (s) => s.key);
  const paperAt = at(top, (x) => x.id);
  const rowsAt = (m: Map<string, number>, keys: string[]) => keys.flatMap((k) => m.get(k) ?? []).sort((a, b) => a - b);
  const papersOf = new Map<string, string[]>();
  for (const o of orgs ?? []) for (const k of o.site?.keys ?? []) if (o.confirmed.length > (papersOf.get(k)?.length ?? 0)) papersOf.set(k, o.confirmed);

  const figures: Pair[] = [
    { label: "Institutions", value: sites.length === r.sites.length ? nf(sites.length) : `${nf(sites.length)} of ${nf(r.sites.length)} (filtered)` },
    { label: "Institutions recruiting now", value: nf(sites.filter((s) => s.recruitingHere > 0).length) },
    ...(idx ? [{ label: "On BC Platforms' partner lists", value: nf(sites.filter((s) => onLists(marks.get(s.key)!)).length) }] : []),
    { label: "Registered studies", value: nf(f.studies.length) },
    ...(pubs ? [{ label: "Study papers", value: pubs.complete ? nf(pubs.papers.length) : `${nf(pubs.papers.length)} of ${nf(pubs.total)} read` }] : []),
    { label: "Lead sponsors", value: nf(sponsors.length) },
  ];
  const tables: SnapTable[] = [
    {
      id: "hospitals",
      title: "Institutions",
      total: sites.length,
      order: SORTS[sort].toLowerCase() + " first",
      columns: [col("Institution", "email"), col("City", "email"), col("Country", "email"), col("Studies", "num", "email"), col("Observational", "num"), col("Interventional", "num"), col("Recruiting now", "num", "email"), col("Papers co-written", "num", "email"), ...(rwp.error ? [] : [col(`Real-world papers ${recentFrom}-${toYear}`, "num")]), col(PARTNER_COLUMN, "email")],
      rows: sites.slice(0, ROWS_KEPT).map((s) => [
        s.ror ? { t: s.name, href: s.ror.id } : s.name,
        s.city,
        s.country,
        s.studies.length,
        s.observational,
        s.interventional,
        s.recruitingHere,
        by ? (by.get(s.key)?.n ?? 0) : "not read",
        ...(rwp.error ? [] : [s.papers ?? "not counted"]),
        marks.get(s.key)!.map((m) => m.text).join("; "),
      ]),
      geo: sites.slice(0, ROWS_KEPT).map((s) => {
        const g = siteGeo(s);
        return g && [place(g.lat), place(g.lon), s.geo ? "site" : "city"];
      }),
      linked: [
        { table: "studies", rows: sites.slice(0, ROWS_KEPT).map((s) => rowsAt(studyAt, s.studies.map((x) => x.key))) },
        { table: "papers", rows: sites.slice(0, ROWS_KEPT).map((s) => rowsAt(paperAt, papersOf.get(s.key) ?? [])) },
      ],
    },
    {
      id: "studies",
      title: "Registered studies",
      total: studies.length,
      order: "the latest start first",
      columns: [col("Title", "email"), col("Study"), col("Type", "email"), col("Phase"), col("Status", "email"), col("Start", "email"), col("Participants, whole study"), col("Lead sponsor", "email"), col("Sites here", "num"), col("Countries")],
      rows: studies.slice(0, ROWS_KEPT).map((s) => {
        const href = s.links.find((l) => l.href)?.href;
        return [href ? { t: s.title, href } : s.title, s.links.map((l) => l.label).join(", "), sentence(s.type), s.phase, sentence(s.status), s.start, s.people ? `${nf(s.people.n)}${peopleKind(s.people) ? ` ${peopleKind(s.people)}` : ""}` : "", s.sponsor, s.sites, s.countries.join(", ")];
      }),
    },
  ];
  if (pubs?.papers.length)
    tables.push({
      id: "papers",
      title: "Study papers",
      total: pubs.papers.length,
      order: "the newest first",
      columns: [col("Title", "email"), col("Journal", "email"), col("Year", "email"), col("Study type", "email"), col("Participants, as the abstract says")],
      rows: papers.map((x) => [{ t: x.title, href: paperUrl(x.id) }, x.journal + (x.kind ? ` (${PAPER_KIND[x.kind].toLowerCase()})` : ""), x.year, x.types.map((t) => PAPER_TYPES[t]).join(", "), x.people ? paperPeople(x.people, nf) + (x.people.planned ? " (planned)" : "") : ""]),
    });
  tables.push({
    id: "sponsors",
    title: "Lead sponsors",
    total: sponsors.length,
    order: "most studies first",
    columns: [col("Sponsor", "email"), col("Studies", "num", "email"), col("Observational", "num"), col("Interventional", "num"), col("Recruiting", "num", "email"), col("Countries")],
    rows: sponsors.slice(0, ROWS_KEPT).map((s) => [s.name, s.studies, s.observational, s.interventional, s.recruiting, s.countries.join(", ")]),
    linked: [{ table: "studies", rows: sponsors.slice(0, ROWS_KEPT).map((s) => rowsAt(studyAt, s.studyKeys)) }],
  });
  if (orgs?.length) {
    const byId = new Map(pubs!.papers.map((x) => [x.id, x]));
    const known = orgs.filter((o) => o.confirmed.length > 0);
    tables.push({
      id: "organisations",
      title: "Organisations of the papers' authors",
      total: known.length,
      order: pubs!.complete ? "most papers first" : "by country (not every paper was read)",
      columns: [col("Organisation", "email"), col("City", "email"), col("Country", "email"), col("Papers", "num", "email"), col("Interventional", "num"), col("Also a trial site in this search")],
      rows: known.slice(0, ROWS_KEPT).map((o) => [{ t: o.name, href: o.ror }, o.city, countryName(o.cc), o.confirmed.length, o.confirmed.filter((x) => byId.has(x) && isTrial(byId.get(x)!)).length, o.site ? `Yes, ${nf(o.site.studies)} ${o.site.studies === 1 ? "study" : "studies"}` : o.parentSite ? `Part of ${o.parentSite.name}` : "No match found"]),
      linked: [{ table: "papers", rows: known.slice(0, ROWS_KEPT).map((o) => rowsAt(paperAt, o.confirmed)) }],
    });
  }
  const gaps = [
    ...incompleteReads(f),
    ...(f.ctgov?.capped ? [`ClinicalTrials.gov: the first ${nf(f.ctgov.studies.length)} of ${nf(f.ctgov.total)} studies were read.`] : []),
    ...(f.ctis?.capped ? [`CTIS: the latest ${nf(f.ctis.read)} of ${nf(f.ctis.matched)} trials were read.`] : []),
    ...(f.isrctn?.capped ? [`ISRCTN: the first ${nf(f.isrctn.read)} of ${nf(f.isrctn.total)} studies were read.`] : []),
    ...(ror.error ? [ror.error] : []),
    ...(typeof read === "string" ? [`Study papers could not be read: ${read}`] : []),
    ...(pubs && !pubs.complete ? [`Papers: ${nf(PAPERS_READ)} of ${nf(pubs.total)} were read, so the numbers of papers are too low and not a ranking.`] : []),
    ...(pubs?.orgsFailed ? [`The organisations of the papers' authors could not be read: ${pubs.orgsFailed}`] : []),
    ...(pubs?.databases ?? []).filter((d) => d.failed).map((d) => `${{ pubmed: "PubMed", pmc: "PubMed Central", epmc: "Europe PMC" }[d.id]} could not be read: ${d.failed}`),
  ];
  return {
    ...base(query),
    figures,
    gaps: [...new Set(gaps)],
    tables,
    notes: [
      "Registered studies show experience with the disease, not numbers of patients, data held or willingness to take part.",
      "A co-written paper does not show that patients were recruited at that institution. Studies and papers are never added together.",
      ...(idx ? ["Partners are matched by name, country and town. \"Name includes\" a network's name is a hint only, and membership of a network does not show that a member's data is in it."] : []),
    ],
    sources: [...sourceLines(f), ...(pubs ? publicationSources(pubs) : []), "ROR (Research Organization Registry), ror.org, institution identifiers; data CC0.", ...(rwp.error || pubs ? [] : ["Data from OpenAlex (openalex.org), CC0."])],
  };
}
const place = (deg: number) => Math.round(deg * 1000) / 1000;
/** "OBSERVATIONAL", "ACTIVE_NOT_RECRUITING" as words. */
const sentence = (s: string) => (/^[A-Z_0-9]+$/.test(s) ? s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ") : s);

async function overviewSnapshot(query: string): Promise<SearchSnapshot> {
  const sp = paramsOf(query);
  const q = parseOverviewQuery(sp);
  const [o, idx] = await Promise.all([runOverview(q), loadPartnerIndex()]);
  if (!o.cards.some((c) => c.status === "ok")) throw new SnapshotError("No source could be searched just now. Try again in a few minutes.");
  const marks = new Map(o.institutions.map((i) => [i.key, rwdMarks(idx, i)]));
  const { rows, filter } = chosenInstitutions(o.institutions, sp, q, idx ? (i) => marks.get(i.key)!.length > 0 : undefined);
  const ok = o.cards.filter((c) => c.status === "ok");
  /** The records of a source its list keeps. */
  const kept = (id: (typeof EVIDENCE_SOURCES)[number]) => o.records.filter((r) => r.source === id && (r.kind.strong || q.weak)).slice(0, ROWS_KEPT);
  const tables: SnapTable[] = [
    {
      id: "institutions",
      title: "Institutions",
      total: rows.length,
      order: `${TABLE_SORTS[filter.sort].toLowerCase()}${filter.sort === "name" ? "" : " first"}`,
      columns: [col("Institution", "email"), col("City"), col("Countries", "email"), col("Sources", "num", "email"), col("Records", "num", "email"), col("Found in"), col("Networks"), col(PARTNER_COLUMN, "email")],
      rows: rows.slice(0, ROWS_KEPT).map((i) => [
        i.ror ? { t: i.name, href: i.ror.id } : i.name,
        i.city,
        i.countries.join(", "),
        i.sourceCount,
        i.strong + (q.weak ? i.weak : 0),
        i.sources.filter((s) => s.strong || (q.weak && s.weak)).map((s) => `${sourceDef(s.source).short} (${nf(s.strong + (q.weak ? s.weak : 0))})`).join(", "),
        [...(i.ern ? [`ERN: ${i.ern.members.map((m) => m.network).join(", ")}`] : []), ...(i.ehden ? ["EHDEN data partner"] : [])].join("; "),
        marks.get(i.key)!.map((m) => m.text).join("; "),
      ]),
      linked: EVIDENCE_SOURCES.flatMap((id) => {
        const list = kept(id);
        return list.length ? [{ table: id, rows: rows.slice(0, ROWS_KEPT).map((i) => (((names) => list.flatMap((r, k) => (names.has(r.holder) ? [k] : [])))(new Set(i.sources.find((s) => s.source === id)?.holders.map((h) => h.name) ?? [])))) }] : [];
      }),
      geo: rows.slice(0, ROWS_KEPT).map((i) => (i.place ? [place(i.place.lat), place(i.place.lon), "city"] : null)),
    },
    ...EVIDENCE_SOURCES.flatMap((id): SnapTable[] => {
      const records = o.records.filter((r) => r.source === id && (r.kind.strong || q.weak));
      if (!records.length) return [];
      const def = sourceDef(id);
      // Only where the source states it for some record: a column of dashes says nothing.
      const where = records.some((r) => r.meta?.countries.length);
      const model = records.some((r) => r.meta?.dataModel);
      return [
        {
          id,
          title: def.label,
          total: records.length,
          order: "in the source's own order",
          columns: [col("Record", "email"), col("Holder", "email"), ...(where ? [col("Countries")] : []), col("Match", "email"), ...(model ? [col("Data model")] : []), col("Size, as declared")],
          rows: kept(id).map((r) => [{ t: r.title, href: r.url }, r.holder, ...(where ? [r.meta?.countries.join(", ") ?? ""] : []), r.kind.label, ...(model ? [r.meta?.dataModel ?? ""] : []), r.size]),
        },
      ];
    }),
  ];
  // The card names three of them; here all are kept.
  const claims = await searchClaims(parseClaimsQuery({ countries: q.countries }));
  if (claims.rows.length)
    tables.push({
      id: "claims",
      title: sourceDef("claims").label,
      total: claims.rows.length,
      order: "chosen by country: these lists do not describe the disease",
      columns: [col("Database", "email"), col("Holder", "email"), col("Countries", "email"), col("Kind"), col("Data model"), col("Size, as declared")],
      rows: claims.rows.slice(0, ROWS_KEPT).map((r) => [r.url ? { t: r.name, href: r.url } : r.name, r.holder, r.countries.join(", "), r.kind ? KIND_LABEL[r.kind] : "EMA catalogue", r.ema?.dataModel ?? "", r.ema ? emaPopulation(r.ema) : ""]),
    });
  return {
    ...base(query),
    figures: [{ label: "Institutions", value: nf(rows.length) }, ...(idx ? [{ label: "On BC Platforms' partner lists", value: nf(rows.filter((i) => onLists(marks.get(i.key)!)).length) }] : []), ...ok.map((c) => ({ label: c.def.label, value: c.def.attribute ? nf(c.total) : `${nf(c.strong)}${c.weak ? ` (and ${nf(c.weak)} weaker)` : ""}` }))],
    gaps: o.cards.filter((c) => c.status === "error" || c.status === "loading" || c.status === "no-upload").map((c) => `${c.def.label}: ${c.note}`),
    tables,
    notes: [...overviewSummary(q, o.cards, o.institutions, { withCards: true }).points, "Public descriptions, declared by the holders and not checked. They say nothing about access, costs or willingness to take part."],
    sources: o.sourceLines,
  };
}
