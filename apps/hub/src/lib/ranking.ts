import "server-only";
import { readFile } from "node:fs/promises";
import { loadSiteSponsors } from "@demo-hub/content";
import { STUDY_CAP } from "./ctgov";
import { nf, say, sharedWork, type Planned, type Track, joinWork } from "./progress";
import { customerNames, rankSites, WordIndex, type Closeness, type Ranked } from "./ranking-model";
import { ctgovText, TEXT_FIELDS } from "./ranking-text";
import { breather, readOnce, shared } from "./shared";
import { allNames } from "./site-intel";
import { ctgovParams, shownTitle, sortSites, studyLinks, type Site, type SiteQuery, type StudyLink } from "./site-intel-model";

/**
 * The hospitals of a feasibility study's search in the order to ask them (`ranking-model.ts`): each study registered on
 * ClinicalTrials.gov is compared with the criteria, treatments and outcomes read from the protocol. Only public records are
 * asked for; the study's own words stay on this server.
 */
export const RANK_STEP: Planned = { id: "rank", label: "Comparing each registered study with the protocol's criteria", weight: 2 };

const PAGE = 250;
const KEEP_MS = 12 * 60 * 60 * 1000;
const KEEP_MAX = 6;
/** What came out of a comparison, about 0.5 MB for the largest search; the studies' texts and words are dropped with it. */
interface Compared {
  close: Map<string, Closeness>;
  studies: number;
}
const kept = shared("ranking.compared", () => new Map<string, { at: number; value: Promise<Compared>; track: Track }>());

async function read(params: URLSearchParams, question: string): Promise<Compared> {
  const index = new WordIndex();
  const breathe = breather();
  type Page = { studies?: { protocolSection: { identificationModule: { nctId: string } } }[]; nextPageToken?: string };
  const add = (s: NonNullable<Page["studies"]>[number]) => index.add({ key: s.protocolSection.identificationModule.nctId, text: ctgovText(s) });
  if (process.env.CTGOV_FIXTURE) (JSON.parse(await readFile(process.env.CTGOV_FIXTURE, "utf8")) as Page).studies?.forEach(add);
  else
    for (let token: string | undefined = ""; token !== undefined && index.size < STUDY_CAP; ) {
      if (token) params.set("pageToken", token);
      const res = await fetch(`https://clinicaltrials.gov/api/v2/studies?${params}`, { signal: AbortSignal.timeout(30_000), headers: { accept: "application/json" }, cache: "no-store" });
      if (!res.ok) throw new Error(`ClinicalTrials.gov answered ${res.status}`);
      const page = (await res.json()) as Page;
      for (const s of page.studies ?? []) {
        add(s);
        await breathe();
      }
      token = page.nextPageToken;
      say("rank", `${nf(index.size)} studies' criteria read`);
    }
  return { close: index.closeness(question), studies: index.size };
}

/** A search's studies compared with a study's criteria, once in twelve hours (and again when the criteria change). */
function compared(typed: SiteQuery, question: string): Promise<Compared> {
  const params = ctgovParams(allNames(typed));
  params.set("fields", TEXT_FIELDS.join(","));
  params.set("pageSize", String(PAGE));
  params.set("format", "json");
  const key = `${params}|${question}`;
  const hit = kept.get(key);
  if (hit && Date.now() - hit.at < KEEP_MS) {
    joinWork(hit.track);
    return hit.value;
  }
  const { value, track } = sharedWork(() => read(params, question));
  const mine = { at: Date.now(), value, track };
  kept.delete(key);
  if (!process.env.CTGOV_FIXTURE) kept.set(key, mine);
  while (kept.size > KEEP_MAX) kept.delete(kept.keys().next().value!);
  value.catch(() => kept.get(key) === mine && kept.delete(key));
  return value;
}

export interface Ranking {
  by: Map<string, Ranked>;
  /** Studies that were compared; the others are in other registries only. */
  compared: number;
  /** The names the customer's own trials were looked for under. */
  customer: string[];
}

/** `question`: the protocol's criteria, treatments and outcomes in words (`questionOf`). */
export async function rankHospitals(q: SiteQuery, sites: Site[], study: { question: string; customer: string }): Promise<Ranking> {
  const { close, studies } = await compared(q, study.question);
  const customer = customerNames(study.customer, readOnce("sponsors", () => loadSiteSponsors()).companies);
  // Always from the same order, so that hospitals sharing a rank stand alike on the page, in its card and in the file.
  return { by: rankSites(sortSites(sites, "studies"), close, customer, new Date().getUTCFullYear()), compared: studies, customer };
}

/** Why a hospital stands where it does, for the page, the card beside the map and the CSV. */
export interface Why {
  place: number;
  /** How many others share the place: their studies are equally close. */
  tied: number;
  of: number;
  /** How many of its studies were the customer's. */
  own: number;
  studies: { key: string; title: string; links: StudyLink[]; start: string; words: string[] | null; own: boolean }[];
}
export function whyOf(r: Ranking, s: Site): Why | null {
  const x = r.by.get(s.key);
  if (!x) return null;
  return {
    place: x.place,
    tied: x.tied,
    of: r.by.size,
    own: x.own,
    studies: x.reasons.flatMap((y) => {
      const st = s.studies.find((z) => z.key === y.key);
      return st ? [{ key: y.key, title: shownTitle(st), links: studyLinks(st), start: st.start, words: y.words ?? null, own: y.own }] : [];
    }),
  };
}
/** "alloantibodies, nipocalimab": the words of its closest study, or "" when none could be compared. */
export const sharedWords = (w: Why): string => (w.studies.find((s) => s.words?.length)?.words ?? []).slice(0, 4).join(", ");
/** Under the list as a file. */
export const RANK_NOTE =
  "Rank for this study: each study registered on ClinicalTrials.gov is compared with the protocol's criteria, treatments and outcomes by the words both use; a hospital's rank comes from the sum over its studies, less with every year since they started and twice for the customer's own. It shows relevant experience, not patient numbers or willingness to take part.";
