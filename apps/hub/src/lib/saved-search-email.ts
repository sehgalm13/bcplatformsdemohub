import { longDate } from "./leave-behind-email";
import type { DiseaseOverviewAnswer } from "./disease-overview";
import { practiceNames, pipelineNames } from "./treatments-model";
import { forIt } from "./disease-overview-model";
import { STATUS_WORDS, type Background } from "./project-background-model";
import { cut, emailHtml, LEVELS, rowsOf, shown, type Level } from "./saved-search-email-html";
import { shownCell, type SearchSnapshot, type SearchSummary } from "./saved-search-model";

/**
 * A saved search as an email the sender sends from their own mail app (no email service): the whole page as it is in the hub
 * (`saved-search-email-html.ts`), a plain-text version, and an Outlook draft through `emlDraft`. Pure; unit-tested. The first
 * rows of each list are in the email (Gmail hides the end of emails over about 100 KB); the link opens the rest.
 */
export interface SearchEmailInput {
  /** The person written to, as typed; "" for a neutral greeting. */
  to: string;
  customer: string;
  snapshot: SearchSnapshot;
  summary: SearchSummary | null;
  overview: DiseaseOverviewAnswer | null;
  background?: Background | null;
  comments: { author: string; at: string; body: string }[];
  link: { url: string; expiresAt: string };
  /** Pictures that travel inside the email; without the map, or where it could not be drawn, the lists say where they are. */
  pictures?: { logo?: boolean; map?: { placed: number; unit: string } };
}
export interface SearchEmail {
  subject: string;
  html: string;
  text: string;
}

/** The user's request (December 2026): every shared-search email says that it is confidential. */
export const CONFIDENTIAL =
  "Confidential. This email and the linked search are intended only for the person they were sent to and may contain confidential information of BC Platforms. Please do not forward, copy or share them without the sender's agreement. If you received this email by mistake, please tell the sender and delete it.";
export const BACKGROUND_BY = "Written by Claude (AI) from the comments, public sources on the disease and the searches; every number and name was checked against them.";
export const BY_CLAUDE = "Written by Claude (AI) from the results of this search.";

/** The disease overview in short: the plain-language summary and the treatments by name; the link has all of it with its sources. */
export function overviewInShort(o: DiseaseOverviewAnswer | null): { plain: string; treatments: string[]; note: string } | null {
  if (!o) return null;
  const plain = o.text.state === "ready" ? o.text.data.plain.map((s) => s.text).join(" ") : "";
  const m = o.medicines.state === "ready" ? o.medicines.data : null;
  const count = (a: "eu" | "us", name: string, place: string) => (m![a].failed ? `${name}'s list could not be read` : `${m!.treats.filter((x) => forIt(x[a])).length} in the ${place} (${name})`);
  const care = o.care?.state === "ready" ? o.care.data : null;
  const practice = care ? practiceNames(care) : [];
  const developing = care ? pipelineNames(care) : [];
  const treatments = [
    m?.treats.length ? `${m.sorted ? "Approved for it" : "Medicines whose official indication names the disease"} (${m.treats.length}: ${count("eu", "EMA", "EU")}, ${count("us", "FDA", "US")}): ${m.treats.map((x) => x.name).join(", ")}.` : "",
    m && !m.treats.length && !m.eu.failed && !m.us.failed && (plain || care) ? "No medicine on EMA's or FDA's list is approved specifically for this disease." : "",
    practice.length ? `${m?.treats.length ? "Also used" : "Used"} in practice: ${practice.join("; ")}.` : "",
    developing.length ? `In development: ${developing.join(", ")}.` : "",
  ].filter(Boolean);
  if (!plain && !treatments.length) return null;
  const from = [plain && "written by Claude (AI) from reviews and guidelines in PubMed", m && "approved medicines from EMA's and FDA's own lists", (practice.length || developing.length) && "other treatments found by Claude in papers, on ClinicalTrials.gov and on web pages"].filter(Boolean).join("; ");
  return { plain, treatments, note: `For orientation, not medical advice: ${from}. The clinical summary, the details of the treatments and all sources are behind the link.` };
}

/** Gmail hides what stands after about 102 KB, the confidentiality statement at the end first: a longer email gets shorter lists. Browsers and mail editors add a few thousand bytes of their own. */
export const EMAIL_BYTES = 92_000;
const greeting = (to: string) => (to.trim() ? `Dear ${to.trim()},` : "Hello,");
const INTRO = "I have shared the search with you on Demo Hub. It is all below; the button opens the interactive version with the full lists.";
export const subjectOf = (i: Pick<SearchEmailInput, "customer" | "snapshot">) => `Shared search: ${i.snapshot.title} for ${i.customer}`;

export function searchEmail(i: SearchEmailInput): SearchEmail {
  const subject = subjectOf(i);
  const words = { subject, greeting: greeting(i.to), intro: INTRO, backgroundBy: BACKGROUND_BY, summaryBy: BY_CLAUDE, confidential: CONFIDENTIAL };
  let level = LEVELS[0];
  let html = "";
  for (level of LEVELS) {
    html = emailHtml(i, level, words);
    if (Buffer.byteLength(html) <= EMAIL_BYTES) break;
  }
  return { subject, html, text: searchText(i, level) };
}

/** The same email as plain text, for mail apps that show text only. */
function searchText(i: SearchEmailInput, level: Level): string {
  const s = i.snapshot;
  const out = [greeting(i.to), "", INTRO, "", `Open the search: ${i.link.url}`, `No account is needed. The link works until ${longDate(i.link.expiresAt)}.`, "", s.title.toUpperCase(), `For ${i.customer}. Searched on ${longDate(s.at.slice(0, 10))}.`, ""];
  if (i.comments.length) out.push("COMMENTS", ...i.comments.flatMap((c) => [c.body, `(${c.author}, ${longDate(c.at.slice(0, 10))})`, ""]));
  const about = overviewInShort(i.overview);
  if (about) out.push("DISEASE OVERVIEW", ...[about.plain, ...about.treatments, about.note].filter(Boolean).flatMap((x) => [x, ""]));
  const b = i.background;
  if (b) {
    out.push("PROJECT BACKGROUND", ...(b.headline ? [b.headline, ""] : []));
    if (b.disease.length && !about?.plain) out.push("The disease", b.disease.join(" "), "");
    if (b.customer.length) out.push(`What ${i.customer} wants`, b.customer.join(" "), "");
    b.needs.forEach((n, k) => out.push(`${k + 1}. ${n.need} (${STATUS_WORDS[n.status].toLowerCase()})`, ...n.found.map((x) => `- ${x}`), ...(n.open ? [`Still open: ${n.open}`] : []), ""));
    for (const r of b.research) out.push(r.heading, ...r.points.map((x) => `- ${x}`), "");
    if (b.clarify.length) out.push(`To settle with ${i.customer}`, ...b.clarify.map((x) => `- ${x}`), "");
    out.push(BACKGROUND_BY, "");
  }
  if (i.summary && !b) {
    out.push("SUMMARY", ...[i.summary.headline, i.summary.overview].filter(Boolean).flatMap((x) => [x, ""]));
    for (const x of i.summary.sections) out.push(x.heading, ...x.points.map((y) => `- ${y}`), "");
    out.push(BY_CLAUDE, "");
  }
  if (s.gaps.length) out.push("NOT READ IN FULL, SO NUMBERS MAY BE TOO LOW", ...s.gaps.map((g) => `- ${g}`), "");
  out.push("WHAT WAS SEARCHED", ...s.settings.map((x) => `${x.label}: ${x.value}`), "", "RESULTS", ...s.figures.map((x) => `${x.label}: ${x.value}`), "");
  const lists = [...s.tables.map((t, n) => ({ t, n: rowsOf(level, n) })), ...(s.beside?.snapshots ?? []).flatMap((x) => x.tables.map((t) => ({ t, n: level.beside })))];
  for (const { t, n } of lists.filter((x) => x.n)) {
    const cols = t.columns.flatMap((c, j) => (c.email ? [{ ...c, j }] : []));
    out.push(`${t.title.toUpperCase()} (${shown(t, n)})`);
    for (const r of t.rows.slice(0, n)) {
      const [first, ...rest] = cols.map((c) => ({ label: c.label, t: cut(shownCell(c.label, r[c.j] ?? "").t) }));
      out.push(`- ${[first.t, ...rest.filter((x) => x.t && x.t !== "0").map((x) => `${x.label}: ${x.t}`)].join("; ")}`);
    }
    out.push("");
  }
  out.push("HOW TO READ THE RESULTS", ...s.notes.map((x) => `- ${x}`), "", `Sources: ${s.sources.join(" ")}`, "", CONFIDENTIAL);
  return out.join("\n");
}
