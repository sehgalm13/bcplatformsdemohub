import "server-only";
import { storedReads, type PaperReads } from "./paper-reading";
import { publishedStudiesCsv } from "./pmc-model";
import { runStudiesSearch, studiesSourceLine } from "./pubmed";
import { parseStudiesQuery } from "./pubmed-model";
import { publicationSources, PublicationsError, runPublications } from "./publications";
import { chosenNames, DATABASES, papersBySite, countryName, PAPERS_READ, publicationsCsv, trialsOfPapers, withRead, withTrialSites } from "./publications-model";
import { MORE_READ } from "./more-papers-model";
import { EMA_SOURCE_LINE, searchRwd } from "./ema-rwd";
import { parseRwdQuery, rwdCsv, RwdQueryError } from "./rwd-model";
import { HDR_SOURCE_LINE, searchHdr } from "./hdruk";
import { hdrCsv, HdrQueryError, parseHdrQuery } from "./hdruk-model";
import { EHDEN_SOURCE_LINE, searchEhden } from "./ehden";
import { HDH_SOURCE_LINE, searchHdh } from "./hdhfr";
import { BBMRI_SOURCE_LINE, searchBbmri } from "./bbmri";
import { EMA_STUDIES_SOURCE_LINE, searchEmaStudies } from "./ema-studies";
import { parseStudyQuery, studiesCsv, StudyQueryError } from "./ema-studies-model";
import { bbmriCsv, BbmriQueryError, parseBbmriQuery } from "./bbmri-model";
import { collectionIcd } from "./disease-names";
import { allNamesOf } from "./epi-fetch";
import { hdhCsv, HdhQueryError, parseHdhQuery, frenchTerms } from "./hdhfr-model";
import { ehdenCsv, EhdenQueryError, parseEhdenQuery } from "./ehden-model";
import { ERN_SOURCE_LINE, searchErn } from "./ern";
import { claimsSourceLines, searchClaims } from "./claims";
import { claimsCsv, ClaimsQueryError, parseClaimsQuery } from "./claims-model";
import { expertSources, runExperts } from "./experts";
import { expertsCsv, filterExperts, parseExpertFilter } from "./experts-model";
import { RANK_NOTE, rankHospitals, whyOf } from "./ranking";
import { enterStudy } from "./study-place";
import { runOverview } from "./rwd-overview";
import { epiSourceLines, runEpiSearch } from "./epi";
import { EPI_SOURCE_NAME, epiCsv, EpiQueryError, parseEpiQuery } from "./epi-model";
import { overviewCsv, OverviewQueryError, parseOverviewQuery, sourceDef } from "./rwd-overview-model";
import { chosenInstitutions } from "./rwd-map-model";
import { HRI_SOURCE_LINE, searchHri } from "./hri";
import { dutchTerms, hriCsv, HriQueryError, parseHriQuery } from "./hri-model";
import { ernCsv, ErnQueryError, parseErnQuery } from "./ern-model";
import { ERDRI_SOURCE_LINE, searchErdri } from "./erdri";
import { erdriCsv, ErdriQueryError, parseErdriQuery } from "./erdri-model";
import { runSiteSearch, siteTopicGroups, siteTopicList, sourceLines } from "./site-intel";
import { loadPartnerIndex } from "./partner-network";
import { rwdMarks, siteMarks } from "./partner-match-model";
import { askedRegion, REGIONS, siteRegions } from "./site-map-model";
import { siteTopicsByGroup, filterSites, STUDY_DESIGNS, parseSiteTableFilter, sponsorRows, studyRows, topicMatcher, viewCsv, RWE_TERMS, parseSiteQuery, REGISTRIES, SiteQueryError, SORTS, sortSites, sitesCsv, type Site, type SiteSort } from "./site-intel-model";

/** A Site Intelligence search of any mode and source as CSV, with the sources and our changes stated. The caller checks who asks. */
export async function siteExport(sp: Record<string, string[]>): Promise<Response> {
  if (sp.mode?.[0] === "epi") return epiExport(sp);
  if (sp.mode?.[0] === "studies") return publishedStudiesExport(sp);
  if (sp.mode?.[0] === "rwd") return sp.cat?.[0] === "all" ? overviewExport(sp) : sp.cat?.[0] === "claims" ? claimsExport(sp) : sp.cat?.[0] === "hri" ? hriExport(sp) : sp.cat?.[0] === "ern" ? ernExport(sp) : sp.cat?.[0] === "erdri" ? erdriExport(sp) : sp.cat?.[0] === "hdruk" ? hdrExport(sp) : sp.cat?.[0] === "ehden" ? ehdenExport(sp) : sp.cat?.[0] === "hdhfr" ? hdhExport(sp) : sp.cat?.[0] === "bbmri" ? bbmriExport(sp) : sp.view?.[0] === "studies" ? studiesExport(sp) : rwdExport(sp);
  try {
    const q = parseSiteQuery(sp);
    if (!q) return new Response("A condition is required", { status: 400 });
    const { fetched: f, result: r, ror, papers, recentFrom, toYear, topic, names } = await runSiteSearch(q);
    const topics = siteTopicList();
    const matchAll = topicMatcher(topics);
    const label = new Map(topics.map((t) => [t.id, t.label]));
    if (!f.ctgov && !f.ctis && !f.isrctn && !f.drks) return new Response(f.notes.map((n) => n.message).join(" ") || "No registry could be searched", { status: 502 });
    const sort = (sp.sort?.[0] && sp.sort[0] in SORTS ? sp.sort[0] : "studies") as SiteSort;
    const study = await enterStudy(sp.study?.[0]);
    const counts = [
      f.ctgov && (f.ctgov.capped ? `ClinicalTrials.gov: first ${f.ctgov.studies.length} of ${f.ctgov.total} studies` : `ClinicalTrials.gov: ${f.ctgov.total} studies`),
      f.ctis && (f.ctis.capped ? `CTIS: latest ${f.ctis.read} of ${f.ctis.matched} trials` : `CTIS: ${f.ctis.studies.length} trials`),
      f.isrctn && (f.isrctn.capped ? `ISRCTN: first ${f.isrctn.read} of ${f.isrctn.total} studies` : `ISRCTN: ${f.isrctn.studies.length} studies`),
      f.drks && `DRKS: ${f.drks.studies.length} studies`,
      ...f.notes.map((n) => `${REGISTRIES[n.registry].label}: ${n.message}`),
      ror.error ?? `ROR: ${ror.matched} of ${ror.rows} rows recognised${ror.list ? ` (${ror.fromList} in its list of ${ror.list.hospitals} healthcare organisations, read ${ror.list.readAt.slice(0, 10)})` : ` (only the ${ror.checked} rows with the most studies checked)`}, ${ror.combined} rows combined`,
      papers.error ? `OpenAlex: ${papers.error}` : `OpenAlex: real-world papers counted for ${papers.counted} rows matched to ROR`,
    ];
    const queryText = [
        `condition "${q.condition}"${names.length > 1 ? ` (looked for: ${names.join("; ")})` : ""}`,
        q.terms && `terms "${q.terms}"`,
        `countries ${q.countries.length ? q.countries.join("; ") : "all"}`,
        q.types.length ? `type ${q.types.join("; ").toLowerCase()}` : "",
        `status ${q.status}`,
        q.since ? `started ${q.since} or later` : "",
        topic ? `topic "${topic.def.label}" in the study title (${f.studies.length} of ${topic.before} studies)` : "",
        ...counts,
      ]
        .filter(Boolean)
        .join(", ");
    const sources = [
        ...sourceLines(f),
        "ROR (Research Organization Registry), ror.org, institution identifiers; data CC0.",
        "Data from Wikidata (wikidata.org), CC0: institution type and beds (bed counts dated before 2010 left out).",
        `Data from OpenAlex (openalex.org), CC0: papers ${recentFrom}-${toYear} with the condition and one of ${RWE_TERMS.join(", ")} in the title or abstract, by author institution.`,
      ];
    const view = sp.view?.[0] === "sponsors" || sp.view?.[0] === "studies" ? sp.view[0] : null;
    const studies = studyRows(f.studies, q.countries);
    const papersView = sp.view?.[0] === "publications";
    const expertsView = sp.view?.[0] === "experts";
    const csv = expertsView
      ? await (async () => {
          const { p, x } = await runExperts(q, chosenNames(sp.names));
          const filter = parseExpertFilter(sp);
          return expertsCsv(filterExperts(x.rows, filter, countryName), countryName, {
            query: `KOLs for "${q.condition}" in ${q.countries.length ? q.countries.join("; ") : "any country"}${filter.who ? `; "${filter.who}"` : ""}${filter.country ? `; ${filter.country}` : ""}`,
            sources: expertSources(p, x),
            partial: [p.complete ? "" : `Only ${p.papers.length} of ${p.total} papers were read, so somebody can be missing`, x.guidelines.failed ? "The guidelines could not be read" : "", x.leads.failed ? "The leaders of the studies could not be read" : ""].filter(Boolean).join(". "),
            thisYear: new Date().getUTCFullYear(),
          });
        })()
      : papersView
      ? await (async () => {
          const p = await runPublications(q, chosenNames(sp.names));
          // Participants as Claude read them, where a page has shown the paper before; the file itself asks for nothing.
          const reads = await storedReads(p.papers.map((x) => x.id)).catch(() => new Map() as PaperReads);
          const papers = p.papers.map((x) => withRead(x, reads.get(x.id)));
          const idx = await loadPartnerIndex();
          const rows = withTrialSites(p.rows, r.sites).map((x) => ({ ...x, ...(idx ? { partners: siteMarks(idx, { name: x.name, city: x.city, country: countryName(x.cc) }).map((m) => m.text).join("; ") } : {}) }));
          return publicationsCsv(
            {
              query: `Papers naming ${p.names.map((n) => `"${n}"`).join(", ")}${q.terms ? ` and "${q.terms}"` : ""}; author address in ${q.countries.length ? q.countries.join("; ") : "any country"}`,
              sources: [...publicationSources(p), ...sourceLines(f)],
              read: `Read: ${p.readAt.slice(0, 10)}`,
              partial: [p.complete ? "" : `Only ${PAPERS_READ} of ${p.total} papers were read: the organisations are examples, not a ranking or a total`, p.orgsFailed ? `The organisations could not be read: ${p.orgsFailed}` : "", ...p.databases.map((d) => (d.failed ? `${DATABASES[d.id]} could not be read: ${d.failed}` : d.capped ? `${DATABASES[d.id]}: only the ${MORE_READ} most relevant of ${d.capped} records were read` : ""))].filter(Boolean).join(". "),
            },
            papers,
            trialsOfPapers(f.studies, papers),
            rows,
          );
        })()
      : view
      ? viewCsv(view, view === "studies" ? studies : sponsorRows(studies, r.sites), { query: queryText, sources: sourceLines(f), retrieved: f.retrievedAt })
      : await (async () => {
          // BC Platforms' partner lists (internal), as on the page; partners=1 keeps the marked rows only.
          const idx = await loadPartnerIndex();
          const only = sp.partners?.[0] === "1" && !!idx;
          const tf = parseSiteTableFilter(Object.fromEntries(Object.entries(sp).map(([k, v]) => [k, v[0]])));
          // The papers each institution co-wrote, as the table shows them on its right-hand side.
          const p = await runPublications(q, chosenNames(sp.names)).catch((e: unknown) => (e instanceof Error ? e.message : String(e)));
          const by = typeof p === "string" || p.orgsFailed ? null : papersBySite(withTrialSites(p.rows, r.sites), p.papers);
          const whole = typeof p !== "string" && p.complete;
          const ordered = sortSites(r.sites, sort);
          if (sort === "cowrote" && by && whole) ordered.sort((a, b) => (by.get(b.key)?.n ?? 0) - (by.get(a.key)?.n ?? 0));
          // For a feasibility study: the order to ask them in, as on the page.
          const ranking = study?.question ? await rankHospitals(q, ordered, study).catch(() => null) : null;
          if (ranking && (!sp.sort?.[0] || sp.sort[0] === "match")) ordered.sort((a, b) => ranking.by.get(a.key)!.at - ranking.by.get(b.key)!.at);
          const regions = siteRegions(r.sites);
          const region = askedRegion(sp.region?.[0], tf.country, regions);
          const rows = filterSites(
            ordered.filter((s) => (!only || siteMarks(idx, s).length > 0) && (region === "world" || regions.get(s.country) === region)),
            tf,
          );
          const filters = [
            region !== "world" && REGIONS[region],
            tf.find && `name or city "${tf.find}"`,
            tf.country && `country ${tf.country}`,
            tf.recruiting && "recruiting now",
            tf.design && `study design: ${STUDY_DESIGNS[tf.design].toLowerCase()}`,
          ].filter(Boolean);
          return sitesCsv(rows, {
            ...(idx
              ? {
                  partnersOf: (s) => siteMarks(idx, s).map((m) => m.text).join("; "),
                  partnersNote: `BC partner lists (internal): matched by name and country (network members also by town) against the files uploaded on the Data partners page; "Name includes" is a hint only.${only ? " Only institutions with a mark are listed." : ""}`,
                }
              : {}),
            query: filters.length ? `${queryText}; table filtered to ${filters.join(", ")} (${rows.length} of ${r.sites.length} institutions)` : queryText,
            sources: [...sources, ...(typeof p === "string" ? [] : publicationSources(p))],
            ...(by ? { papersOf: (s) => by.get(s.key) ?? null } : {}),
            papersNote: by
              ? `Papers co-written: papers with an author whose own address names the institution; they do not show that patients were recruited there.${whole ? "" : " Not every paper found was read, so these numbers are too low and not a ranking."}`
              : `The papers co-written by the institutions could not be read: ${typeof p === "string" ? p : p.orgsFailed}`,
            ...(papers.error ? {} : { papersLabel: `Real-world papers ${recentFrom}-${toYear} (OpenAlex)` }),
            ...(ranking
              ? {
                  placeOf: (s: Site): [number, string, number] => {
                    const w = whyOf(ranking, s)!;
                    return [w.place, w.studies.map((x) => `${x.links[0]?.label ?? x.key}${x.words?.length ? ` (${x.words.join(", ")})` : ""}`).join("; "), w.own];
                  },
                  placeNote: RANK_NOTE,
                }
              : {}),
            topicsOf: (s) => siteTopicsByGroup(s, siteTopicGroups(), matchAll).map((t) => `${label.get(t.id)} (${t.n})`).join("; "),
            retrieved: f.retrievedAt,
          });
        })();
    const slug = q.condition.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
    return new Response("﻿" + csv, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="${expertsView ? "kols" : papersView ? "publications" : (view ?? "sites")}-${slug || "search"}-${f.retrievedAt.slice(0, 10)}.csv"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof SiteQueryError) return new Response(e.message, { status: 400 });
    if (e instanceof PublicationsError) return new Response(`PubMed could not be read: ${e.message}`, { status: 502 });
    throw e;
  }
}

/** The other names a search looked for, for its line in a CSV. */
function alsoNamed(condition: string): string {
  const names = allNamesOf(condition);
  return names.length > 1 ? ` (looked for: ${names.join("; ")})` : "";
}

/** The real-world data sources of an RWD-mode search as CSV (HMA-EMA catalogue metadata). */
async function rwdExport(sp: Record<string, string[]>): Promise<Response> {
  try {
    const q = parseRwdQuery(sp);
    const f = await searchRwd(q);
    const query = [
      q.condition ? `condition "${q.condition}"${alsoNamed(q.condition)}` : "any condition",
      `countries ${q.countries.length ? q.countries.join("; ") : "all"}`,
      q.types.length ? `types ${q.types.join("; ")}` : "",
      q.cdm === "omop" ? "mapped to OMOP" : q.cdm === "cdm" ? "mapped to a common data model" : "",
      q.genetic ? "genetic data captured" : "",
      q.biomarker ? "biomarker data captured" : "",
      q.minPopulation !== null ? `population at least ${q.minPopulation}` : "",
      q.general ? "sources without a disease focus included" : "sources without a disease focus left out",
      q.outdated ? "" : "outdated records left out",
      q.holder ? `data holder ${q.holder}` : "",
      f.importedAt ? `from the catalogue export uploaded on ${f.importedAt.slice(0, 10)} (${f.read} human data sources)` : "no catalogue export uploaded yet",
    ]
      .filter(Boolean)
      .join(", ");
    const csv = rwdCsv(f.rows, { query, source: EMA_SOURCE_LINE(f.importedAt, f.fixture) });
    const slug = (q.condition || "all").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
    return new Response("\ufeff" + csv, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="rwd-sources-${slug || "all"}.csv"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof RwdQueryError) return new Response(e.message, { status: 400 });
    throw e;
  }
}

/** The HDR UK Gateway datasets of an RWD-mode search as CSV. */
async function hdrExport(sp: Record<string, string[]>): Promise<Response> {
  try {
    const q = parseHdrQuery(sp);
    const f = await searchHdr(q);
    if (!f.readAt) return new Response(f.loading ?? "The HDR UK Gateway has not been read yet", { status: 503 });
    const query = [
      q.condition ? `condition "${q.condition}"${alsoNamed(q.condition)}` : "any condition",
      q.condition ? (q.description ? "datasets that mention it only in their description included" : "named in title, keywords or disease area only") : "",
      `countries ${q.countries.length ? `${q.countries.join("; ")} (datasets that name only a region kept)` : "all"}`,
      q.types.length ? `types ${q.types.join("; ")}` : "",
      q.standard === "omop" ? "conforms to OMOP" : "",
      q.access.length ? `access ${q.access.join("; ")}` : "",
      q.minPopulation !== null ? `population at least ${q.minPopulation}` : "",
      q.holder ? `data custodian ${q.holder}` : "",
      `from the copy read on ${f.readAt.slice(0, 10)} (${f.read} active datasets)`,
    ]
      .filter(Boolean)
      .join(", ");
    const csv = hdrCsv(f.rows, { query, source: HDR_SOURCE_LINE(f.readAt, f.fixture) });
    const slug = (q.condition || "all").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
    return new Response("\ufeff" + csv, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="hdruk-datasets-${slug || "all"}.csv"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof HdrQueryError) return new Response(e.message, { status: 400 });
    throw e;
  }
}

/** Claims and administrative databases as CSV (EMA catalogue claims-type sources and the curated list, with its quoted statements). */
/** Disease epidemiology as CSV: every year each source gives for the chosen countries and totals, with the source lines. */
async function epiExport(sp: Record<string, string[]>): Promise<Response> {
  try {
    const q = parseEpiQuery(sp);
    if (!q) return new Response("A condition is required", { status: 400 });
    const r = await runEpiSearch(q);
    const figs = [r.sources.eurostat, r.sources.who].flatMap((x) => x.figs);
    const failed = [r.sources.eurostat, r.sources.who].filter((x) => x.status === "failed").map((x) => `${EPI_SOURCE_NAME[x.source]} could not be read (${x.message})`);
    if (r.orpha.status === "failed") failed.push(`Orphadata could not be read (${r.orpha.message})`);
    const query = [`condition "${q.condition}"`, `countries ${q.countries.join("; ")}`, `sources ${q.sources.map((s) => EPI_SOURCE_NAME[s]).join("; ")}`, ...failed].join(", ");
    const condition = r.condition?.name ?? (r.orpha.disease ? `${r.orpha.disease.term} (ORPHA:${r.orpha.disease.code})` : q.condition);
    const covers = r.condition?.covers ?? (r.orpha.disease ? "Orphanet's epidemiological data for this rare disease." : "No national statistic here covers this condition.");
    return new Response("\ufeff" + epiCsv({ query, condition, covers, sourceLines: epiSourceLines(r) }, figs, r.orpha.rows), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="epidemiology.csv"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof EpiQueryError) return new Response(e.message, { status: 400 });
    throw e;
  }
}

/** Published studies as CSV: every study found, its quotes and links, with the source line. */
async function publishedStudiesExport(sp: Record<string, string[]>): Promise<Response> {
  try {
    const q = parseStudiesQuery(sp);
    if (!q) return new Response("A condition is required", { status: 400 });
    const r = await runStudiesSearch(q);
    const failed = [r.status === "failed" ? `PubMed could not be read (${r.message})` : "", r.articlesFailed ? `PubMed Central could not be read (${r.articlesFailed})` : ""];
    const query = [`condition "${q.condition}"`, `countries ${q.countries.join("; ")}`, ...failed].filter(Boolean).join(", ");
    return new Response("\ufeff" + publishedStudiesCsv({ query, sourceLine: studiesSourceLine(r) }, r), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="published-studies.csv"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof EpiQueryError) return new Response(e.message, { status: 400 });
    throw e;
  }
}

async function claimsExport(sp: Record<string, string[]>): Promise<Response> {
  try {
    const q = parseClaimsQuery(sp);
    const f = await searchClaims(q);
    const query = [
      `countries ${q.countries.length ? q.countries.join("; ") : "all"}`,
      q.src === "all" ? "the curated list and the EMA catalogue" : q.src === "curated" ? "the curated list only" : "the EMA catalogue only",
      f.emaImportedAt ? `EMA catalogue export uploaded on ${f.emaImportedAt.slice(0, 10)}` : "no EMA catalogue export uploaded yet",
    ].join(", ");
    return new Response("\ufeff" + claimsCsv(f.rows, { query, sourceLines: claimsSourceLines(f) }), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="claims-databases.csv"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof ClaimsQueryError) return new Response(e.message, { status: 400 });
    throw e;
  }
}

/** EHDEN's data partners as CSV (names, countries, regions, websites, ROR). */
async function ehdenExport(sp: Record<string, string[]>): Promise<Response> {
  try {
    const q = parseEhdenQuery(sp);
    const f = await searchEhden(q);
    if (!f.readAt) return new Response(f.error ?? "EHDEN's list has not been read yet", { status: 503 });
    const query = [q.text ? `name or region "${q.text}"` : "all partners", `countries ${q.countries.length ? q.countries.join("; ") : "all"}`, `from the copy read on ${f.readAt.slice(0, 10)} (${f.read} partners)`].join(", ");
    return new Response("\ufeff" + ehdenCsv(f.rows, { query, source: EHDEN_SOURCE_LINE(f.readAt, f.fixture) }), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="ehden-data-partners.csv"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof EhdenQueryError) return new Response(e.message, { status: 400 });
    throw e;
  }
}

/** The French national catalogue's datasets of an RWD-mode search as CSV. */
async function hdhExport(sp: Record<string, string[]>): Promise<Response> {
  try {
    const q = parseHdhQuery(sp);
    const f = await searchHdh(q);
    if (!f.readAt) return new Response(f.loading ?? "The French national catalogue has not been read yet", { status: 503 });
    const fr = q.condition ? frenchTerms(allNamesOf(q.condition)).map((t) => t.join(" ")) : [];
    const query = [
      q.condition ? `condition "${q.condition}"${alsoNamed(q.condition)}${fr.length ? ` (also in French: ${fr.join("; ")})` : " (no French spellings known)"}` : "any condition",
      q.condition ? (q.description ? "datasets that mention it only in their description included" : "named in title, acronym or keywords only") : "",
      q.minIndividuals !== null ? `individuals at least ${q.minIndividuals}` : "",
      q.pds ? "made available via the Health Data Hub only" : "",
      q.holder ? `data holder ${q.holder}` : "",
      `from the copy read on ${f.readAt.slice(0, 10)} (${f.read} datasets)`,
    ]
      .filter(Boolean)
      .join(", ");
    const slug = (q.condition || "all").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
    return new Response("\ufeff" + hdhCsv(f.rows, { query, source: HDH_SOURCE_LINE(f.readAt, f.fixture) }), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="hdh-fr-datasets-${slug || "all"}.csv"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof HdhQueryError) return new Response(e.message, { status: 400 });
    throw e;
  }
}

/** The BBMRI-ERIC Directory's collections of an RWD-mode search as CSV. */
async function bbmriExport(sp: Record<string, string[]>): Promise<Response> {
  try {
    const q = parseBbmriQuery(sp);
    const f = await searchBbmri(q);
    if (!f.readAt) return new Response(f.loading ?? "The BBMRI-ERIC Directory has not been read yet", { status: 503 });
    const icd = q.condition ? collectionIcd(allNamesOf(q.condition)) : [];
    const query = [
      q.condition ? `condition "${q.condition}"${alsoNamed(q.condition)}${icd.length ? ` (also ICD-10 ${icd.join(", ")})` : ""}` : "any condition",
      q.condition ? (q.broad ? "broad collections and description-only matches included" : "broad collections and description-only matches left out") : "",
      `countries ${q.countries.length ? q.countries.join("; ") : "all"}`,
      q.materials.length ? `materials ${q.materials.join("; ")}` : "",
      q.dataCategories.length ? `data ${q.dataCategories.join("; ")}` : "",
      q.minSamples !== null ? `samples at least ${q.minSamples}` : "",
      q.minDonors !== null ? `donors at least ${q.minDonors}` : "",
      q.commercial ? "open to commercial collaboration only" : "",
      q.biobank ? `biobank ${q.biobank}` : "",
      `from the copy read on ${f.readAt.slice(0, 10)} (${f.read} active collections)`,
    ]
      .filter(Boolean)
      .join(", ");
    const slug = (q.condition || "all").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
    return new Response("\ufeff" + bbmriCsv(f.rows, { query, source: BBMRI_SOURCE_LINE(f.readAt, f.fixture) }), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="bbmri-collections-${slug || "all"}.csv"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof BbmriQueryError) return new Response(e.message, { status: 400 });
    throw e;
  }
}

/** The HMA-EMA catalogue's studies of an RWD-mode search as CSV (from the last uploaded study export). */
async function studiesExport(sp: Record<string, string[]>): Promise<Response> {
  try {
    const q = parseStudyQuery(sp);
    const f = await searchEmaStudies(q);
    if (!f.importedAt) return new Response("No study export of the HMA-EMA catalogue has been uploaded yet", { status: 503 });
    const query = [
      q.condition ? `condition "${q.condition}"${alsoNamed(q.condition)}` : "any condition",
      q.condition ? (q.description ? "description-only matches included" : "description-only matches left out") : "",
      `countries ${q.countries.length ? q.countries.join("; ") : "all"}`,
      q.status !== "any" ? `status ${q.status}` : "",
      q.cdm === "omop" ? "used OMOP" : q.cdm === "cdm" ? "used a common data model" : "",
      q.darwin ? "DARWIN EU studies only" : "",
      q.since !== null ? `started ${q.since} or later` : "",
      q.inst ? `institution ${q.inst}` : "",
      q.ds ? `data source ${q.ds}` : "",
      `from the study export uploaded on ${f.importedAt.slice(0, 10)} (${f.read} studies)`,
    ]
      .filter(Boolean)
      .join(", ");
    const slug = (q.condition || "all").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
    return new Response("\ufeff" + studiesCsv(f.rows, { query, source: EMA_STUDIES_SOURCE_LINE(f.importedAt, f.fixture) }), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="ema-studies-${slug || "all"}.csv"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof StudyQueryError) return new Response(e.message, { status: 400 });
    throw e;
  }
}

/** The ERN member hospitals as CSV (hospital, networks and membership, ROR). */
async function ernExport(sp: Record<string, string[]>): Promise<Response> {
  try {
    const q = parseErnQuery(sp);
    const f = await searchErn(q);
    if (!f.readAt) return new Response(f.error ?? "The ERN member list has not been read yet", { status: 503 });
    const query = [
      q.networks.length ? `networks: ${q.networks.join(", ")}` : "all networks",
      q.countries.length ? `countries: ${q.countries.join(", ")}` : "all countries",
      q.fullOnly ? "full members only" : "",
      q.text ? `name: ${q.text}` : "",
      q.hospital ? `hospital: ${q.hospital}` : "",
    ]
      .filter(Boolean)
      .join("; ");
    return new Response("\ufeff" + ernCsv(f.rows, f.networks, { query, source: ERN_SOURCE_LINE(f.readAt, f.fixture) }), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="ern-member-hospitals.csv"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof ErnQueryError) return new Response(e.message, { status: 400 });
    throw e;
  }
}

/** ERDRI's rare disease registries as CSV (registry, holder, cases, ERN, Orphacodes, ROR). */
async function erdriExport(sp: Record<string, string[]>): Promise<Response> {
  try {
    const q = parseErdriQuery(sp);
    const f = await searchErdri(q);
    if (!f.readAt) return new Response(f.loading ?? "ERDRI has not been read yet", { status: 503 });
    const query = [
      q.condition ? `condition: ${q.condition}${alsoNamed(q.condition)}` : "any condition",
      q.countries.length ? `countries: ${q.countries.join(", ")}` : "all countries",
      q.types.length ? `types: ${q.types.join(", ")}` : "",
      q.description ? "" : "description matches left out",
      q.broad ? "" : "broad registries left out",
      q.ernOnly ? "ERN members only" : "",
      q.biobank ? "with a biobank only" : "",
      q.minCases ? `at least ${q.minCases} cases` : "",
      q.holder ? `holder: ${q.holder}` : "",
    ]
      .filter(Boolean)
      .join("; ");
    const slug = q.condition.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    return new Response("\ufeff" + erdriCsv(f.rows, { query, source: ERDRI_SOURCE_LINE(f.readAt, f.fixture) }), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="erdri-registries-${slug || "all"}.csv"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof ErdriQueryError) return new Response(e.message, { status: 400 });
    throw e;
  }
}

/** The Health-RI catalogue's datasets as CSV (people named as publishers are never included). */
async function hriExport(sp: Record<string, string[]>): Promise<Response> {
  try {
    const q = parseHriQuery(sp);
    const f = await searchHri(q);
    if (!f.readAt) return new Response(f.error ?? "The Health-RI catalogue has not been read yet", { status: 503 });
    const nl = q.condition ? dutchTerms(allNamesOf(q.condition)) : [];
    const query = [
      q.condition ? `condition: ${q.condition}${alsoNamed(q.condition)}` : "any condition",
      nl.length ? `also in Dutch: ${nl.map((t) => t.join(" ")).join(", ")}` : "",
      q.description ? "" : "description matches left out",
      q.minIndividuals !== null ? `at least ${q.minIndividuals} individuals` : "",
      q.access.length ? `access: ${q.access.join(", ")}` : "",
      q.holder ? `holder: ${q.holder}` : "",
    ]
      .filter(Boolean)
      .join("; ");
    const slug = q.condition.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    return new Response("\ufeff" + hriCsv(f.rows, { query, source: HRI_SOURCE_LINE(f.readAt, f.fixture) }), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="health-ri-datasets-${slug || "all"}.csv"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof HriQueryError) return new Response(e.message, { status: 400 });
    throw e;
  }
}

/** The "All sources" overview's institution table as CSV, with every source's status and source line. */
async function overviewExport(sp: Record<string, string[]>): Promise<Response> {
  try {
    const q = parseOverviewQuery(sp);
    const [o, idx] = await Promise.all([runOverview(q), loadPartnerIndex()]);
    // The same rows as in the table under the map, its filter included.
    const c = chosenInstitutions(o.institutions, sp, q, idx ? (i) => rwdMarks(idx, i).length > 0 : undefined);
    const filters = [
      c.region !== "world" && REGIONS[c.region],
      c.filter.find && `name, city or country "${c.filter.find}"`,
      c.filter.country && `country ${c.filter.country}`,
      c.filter.sources.length && `evidence in ${c.filter.sources.map((x) => sourceDef(x).short).join(" and ")}`,
      sp.partners?.[0] === "1" && idx && "our partners",
    ].filter(Boolean);
    const slug = q.condition.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    return new Response("\ufeff" + overviewCsv({ ...q, names: allNamesOf(q.condition) }, o.cards, c.rows, {
        sourceLines: o.sourceLines,
        ...(filters.length ? { filtered: `${filters.join(", ")} (${c.rows.length} of ${o.institutions.length} institutions)` } : {}),
        ...(idx ? { partnersOf: (i) => rwdMarks(idx, i).map((m) => m.text).join("; ") } : {}),
      }), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="rwd-overview-${slug || "all"}.csv"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    if (e instanceof OverviewQueryError) return new Response(e.message, { status: 400 });
    throw e;
  }
}
