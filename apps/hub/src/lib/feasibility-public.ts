import "server-only";
import { searchClaims } from "./claims";
import { parseClaimsQuery } from "./claims-model";
import { SNAP_INSTITUTIONS, SNAP_STUDIES_PER_SITE, type PublicSnapshot, type InstRef, type SnapCard, type SnapInstitution, type SnapRecord, type SnapStudy } from "./feasibility-public-model";
import type { Ranking } from "./ranking";
import { runOverview } from "./rwd-overview";
import { overviewSummary, sourceDef, type OverviewRecord } from "./rwd-overview-model";
import { incompleteReads, runSiteSearch, sourceLines } from "./site-intel";
import { RANKED_KEPT, RANKED_WITH_STUDIES, type RankedHospital, type StudyRanking } from "./study-ranking-model";
import { REGISTRIES, openalexWorksUrl, shownTitle, studyLinks, type Site, type SiteQuery, type SiteStudy } from "./site-intel-model";

/**
 * What a study keeps of its search: the trial registries (as Site Intelligence's "Studies and sites") and every real-world data
 * source (as its All sources overview), read with the settings of the saved search it rests on. A compact, dated snapshot, and
 * the ranking of the hospitals in it: what the study's pages and its report refer to, whatever the sources say later.
 */

export const toRecord = (r: OverviewRecord): SnapRecord | null =>
  r.meta
    ? {
        key: `${r.source}:${r.id}`,
        source: r.source,
        sourceLabel: sourceDef(r.source).short,
        id: r.id,
        title: r.title,
        holder: r.holder,
        url: r.url,
        size: r.size,
        strong: r.kind.strong,
        matchLabel: r.kind.label,
        meta: r.meta,
      }
    : null;

/** An institution's key in a study: its ROR organisation when it was matched, else the search's own grouping key. */
export const siteKey = (s: Pick<Site, "key" | "ror">) => (s.ror ? `ror:${s.ror.id}` : s.key);

/** A row of the hospitals table as a study keeps it. */
export const toInstitution = (s: Site, found: Pick<Awaited<ReturnType<typeof runSiteSearch>>, "names" | "papers">): SnapInstitution => ({
  key: siteKey(s),
  name: s.ror?.name ?? s.name,
  city: s.city,
  country: s.country,
  ror: s.ror?.id ?? null,
  studies: s.studies.length,
  observational: s.observational,
  interventional: s.interventional,
  recruiting: s.recruitingHere,
  recent: s.recentStarts,
  latestStart: s.latestStart,
  papers: s.papers ?? null,
  registries: s.registries.map((r) => REGISTRIES[r].short),
  sponsors: s.sponsors.slice(0, 5).map((x) => x.name),
  ...(s.papers != null && s.openalexId ? { papersUrl: openalexWorksUrl(found.names, found.papers.from, found.papers.to, s.openalexId) } : {}),
});

type Found = Awaited<ReturnType<typeof runSiteSearch>>;
const snapStudy = (st: SiteStudy): SnapStudy => ({
  title: shownTitle(st),
  observational: st.type === "OBSERVATIONAL",
  type: [st.type === "OBSERVATIONAL" ? (st.patientRegistry ? "observational, registry" : "observational") : st.type.toLowerCase() || "type not given", st.phase].filter(Boolean).join(", "),
  start: st.start,
  sponsor: st.sponsor,
  links: studyLinks(st),
});

/** A ranking as the study keeps it: the first hospitals with their reasons, and the studies behind the numbers of those on top. */
export function toRanking(found: Found, r: Ranking, by: string): StudyRanking {
  const index: Record<string, SnapStudy> = {};
  const keep = (st: SiteStudy) => void (index[st.key] ??= snapStudy(st));
  const order = [...found.result.sites].sort((a, b) => r.by.get(a.key)!.at - r.by.get(b.key)!.at);
  const rows = order.slice(0, RANKED_KEPT).map((s, i): RankedHospital => {
    const x = r.by.get(s.key)!;
    const why = x.reasons.flatMap((y) => {
      const st = s.studies.find((z) => z.key === y.key);
      if (st) keep(st);
      return st ? [{ key: y.key, words: y.words ?? null, own: y.own }] : [];
    });
    const refs = i < RANKED_WITH_STUDIES ? s.studies.slice(0, SNAP_STUDIES_PER_SITE) : null;
    refs?.forEach(keep);
    return { ...toInstitution(s, found), place: x.place, tied: x.tied, own: x.own, names: [...new Set([s.name, ...s.variants])].filter((n) => n !== (s.ror?.name ?? s.name)), why, ...(refs ? { studyRefs: refs.map((st) => ({ key: st.key, here: st.recruitingHere })) } : {}) };
  });
  return {
    at: new Date().toISOString(),
    by,
    of: order.length,
    recruiting: order.filter((s) => s.recruitingHere > 0).length,
    studies: found.result.studies,
    compared: r.compared,
    recentFrom: found.recentFrom,
    rows,
    index,
    notes: found.fetched.notes.map((n) => `${REGISTRIES[n.registry].label}: ${n.message}`),
    sourceLines: sourceLines(found.fetched),
  };
}

/** `found`: the registries' answer, when it is at hand already. */
export async function runPublicSearch(q: SiteQuery, about: { search: string; narrowed: string[] }, found?: Found): Promise<PublicSnapshot> {
  const condition = q.condition.trim();
  const p = { condition, countries: q.countries };
  // One after the other: the registries' answer and the catalogues' copies are the two largest things the server ever holds.
  const reg =
    found ??
    (condition.length >= 3
      ? await runSiteSearch(q).catch((e: unknown) => ({ error: e instanceof Error ? e.message : "The registries could not be searched." }))
      : { error: "No condition: the trial registries need one (3 characters or more)." });

  const registries: PublicSnapshot["registries"] =
    "error" in reg
      ? { studies: 0, institutions: [], shown: 0, notes: [], sourceLines: [], error: reg.error }
      : {
          studies: reg.result.studies,
          shown: Math.min(reg.result.sites.length, SNAP_INSTITUTIONS),
          recentFrom: reg.recentFrom,
          // The studies behind each number are kept with the ranking.
          institutions: reg.result.sites.slice(0, SNAP_INSTITUTIONS).map((s) => toInstitution(s, reg)),
          all: reg.result.sites.map((s): InstRef => [siteKey(s), s.ror?.name ?? s.name, s.country, s.studies.length, s.recruitingHere]),
          notes: reg.fetched.notes.map((n) => `${REGISTRIES[n.registry].label}: ${n.message}`),
          incomplete: incompleteReads(reg.fetched),
          sourceLines: sourceLines(reg.fetched),
        };

  const rwd = await runOverview({ condition, countries: p.countries, weak: true, holdersOnly: false }).catch((e: unknown) => ({ error: e instanceof Error ? e.message : "The real-world data sources could not be searched." }));
  const claims = await searchClaims(parseClaimsQuery({ countries: p.countries })).catch(() => null);
  const rwdPart: PublicSnapshot["rwd"] =
    "error" in rwd
      ? { cards: [], records: [], institutions: [], summary: { headline: "", points: [] }, sourceLines: [], error: rwd.error }
      : {
          cards: rwd.cards.map(
            (c): SnapCard => ({ source: c.def.id, label: c.def.label, status: c.status, note: c.note, strong: c.strong, weak: c.weak, total: c.total, asOf: c.asOf ?? "" }),
          ),
          records: rwd.records.map(toRecord).filter((r): r is SnapRecord => !!r),
          institutions: rwd.institutions.slice(0, SNAP_INSTITUTIONS).map((i) => ({
            key: i.key,
            name: i.name,
            countries: i.countries,
            sources: i.sources.filter((s) => s.strong > 0).map((s) => sourceDef(s.source).short),
            sourceCount: i.sourceCount,
            strong: i.strong,
            ern: i.ern ? i.ern.members.map((m) => m.network).join(", ") : "",
            ehden: !!i.ehden?.length,
          })),
          summary: overviewSummary({ condition, countries: p.countries, weak: true, holdersOnly: false }, rwd.cards, rwd.institutions),
          sourceLines: rwd.sourceLines,
        };

  return {
    ranAt: new Date().toISOString(),
    params: { ...p, since: q.since, sinceFrom: "", search: about.search, narrowed: about.narrowed, ...("error" in reg ? {} : { readAt: reg.fetched.retrievedAt }) },
    registries,
    rwd: rwdPart,
    claims: claims
      ? claims.rows.flatMap((r) => (p.countries.length ? r.countries.filter((c) => p.countries.includes(c)) : r.countries).map((country) => ({ title: r.name, country, holder: r.holder, url: r.url })))
      : [],
  } satisfies PublicSnapshot;
}
