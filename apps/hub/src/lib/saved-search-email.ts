import tokens from "../../../../packages/tokens/tokens.json";
import { escapeHtml as esc, longDate } from "./leave-behind-email";
import type { DiseaseOverviewAnswer } from "./disease-overview";
import { practiceNames, pipelineNames } from "./treatments-model";
import { forIt } from "./disease-overview-model";
import { STATUS_WORDS, type Background } from "./project-background-model";
import { cellText, nf, shownCell, type Cell, type SearchSnapshot, type SearchSummary, type SnapTable } from "./saved-search-model";

/**
 * A saved search as an email the sender sends from their own mail app (no email service): the whole search and Claude's summary
 * with the same parts as in the hub (the sender's comments first), so nobody has to open it: the project background first. Formatted HTML (tables, inline styles repeated on an inner
 * span, which mail editors keep on paste), a plain-text version, and an Outlook draft through `emlDraft`. Pure; unit-tested.
 * The first rows of each table are in the email (Gmail cuts emails over about 100 KB); the link opens the rest.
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

/** Rows in the email: the first table is the main one. */
export const EMAIL_ROWS = [25, 8, 8, 5, 5];
/** Gmail hides what stands after about 102 KB, the confidentiality statement at the end first: a longer email gets shorter tables. */
export const EMAIL_BYTES = 95_000;
const SHARES = [1, 0.7, 0.45, 0.25, 0.1];
type Rows = (i: number) => number;
const rowsAt = (share: number): Rows => (i) => Math.max(1, Math.round((EMAIL_ROWS[i] ?? 5) * share));
/** A long quote or title is cut in the email only; the link has it whole. */
const cut = (s: string, n = 120) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const greeting = (to: string) => (to.trim() ? `Dear ${to.trim()},` : "Hello,");
const INTRO = "I have shared the search with you on Demo Hub. This email holds the search and its summary; the link opens the full lists.";
export const subjectOf = (i: Pick<SearchEmailInput, "customer" | "snapshot">) => `Shared search: ${i.snapshot.title} for ${i.customer}`;
const shown = (t: SnapTable, i: number, rowsIn: Rows) => (t.total > rowsIn(i) ? `First ${rowsIn(i)} of ${nf(t.total)}, ${t.order}` : `All ${nf(t.total)}, ${t.order}`);

const C = tokens.color;
const FONT = tokens.font.sans.replace(/"/g, "'");

export function searchEmail(i: SearchEmailInput): SearchEmail {
  let email = emailWith(i, rowsAt(1));
  for (const share of SHARES.slice(1)) {
    if (Buffer.byteLength(email.html) <= EMAIL_BYTES) break;
    email = emailWith(i, rowsAt(share));
  }
  return email;
}

function emailWith(i: SearchEmailInput, rowsIn: Rows): SearchEmail {
  const s = i.snapshot;
  const f = (size: number, color: string, extra = "") => `font-family:${FONT};font-size:${size}px;line-height:1.45;color:${color};${extra}`;
  const sp = (style: string, inner: string) => `<span style="${style}">${inner}</span>`;
  const BODY = f(15, C.ink);
  const SMALL = f(13, C.muted);
  const p = (inner: string, style = BODY, margin = "0 0 12px 0") => `<p style="margin:${margin};${style}">${sp(style, inner)}</p>`;
  const H2 = f(18, C.brand, "font-weight:700;");
  const H3 = f(15, C.ink, "font-weight:700;");
  const h2 = (t: string) => `<h2 style="margin:26px 0 10px 0;${H2}">${sp(H2, esc(t))}</h2>`;
  const h3 = (t: string) => `<h3 style="margin:14px 0 6px 0;${H3}">${sp(H3, esc(t))}</h3>`;
  const list = (items: string[]) => `<ul style="margin:0 0 10px 0;padding:0 0 0 20px;">${items.map((x) => `<li style="margin:0 0 5px 0;${BODY}">${sp(BODY, esc(x))}</li>`).join("")}</ul>`;
  const link = (c: Cell) => `<a href="${esc(c.href!)}" style="color:${C.accent};">${esc(cut(c.t))}</a>`;
  const pairs = (rows: { label: string; value: string }[]) =>
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;margin:0 0 6px 0;">${rows
      .map((r) => `<tr><td valign="top" style="padding:3px 18px 3px 0;${f(14, C.muted)}">${sp(f(14, C.muted), esc(r.label))}</td><td valign="top" style="padding:3px 0;${f(14, C.ink)}">${sp(f(14, C.ink), esc(r.value))}</td></tr>`)
      .join("")}</table>`;
  const table = (t: SnapTable, n: number) => {
    const cols = t.columns.map((c, j) => ({ ...c, j })).filter((c) => c.email);
    const TH = f(13, C["brand-700"], "font-weight:700;");
    // Said once per cell in as few words as mail editors need: a long list would make the email too big for Gmail.
    const TD = `font:13px/1.4 Inter,Arial,sans-serif;color:${C.ink};`;
    const cell = (label: string, c: string | number | Cell) => (typeof c === "object" && c.href ? link(c) : esc(cut(shownCell(label, c).t) || "–"));
    const at = (num?: true) => (num ? "right" : "left");
    return `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;"><tr>${cols
      .map((c) => `<th align="${at(c.num)}" valign="bottom" style="padding:7px 8px;background:${C["brand-50"]};border-bottom:1px solid ${C["brand-100"]};">${sp(TH, esc(c.label))}</th>`)
      .join("")}</tr>${t.rows
      .slice(0, n)
      .map((r) => `<tr>${cols.map((c) => `<td align="${at(c.num)}" valign="top" style="${/^\d{4}-\d{2}/.test(cellText(r[c.j])) ? "white-space:nowrap;" : ""}padding:7px 8px;border-bottom:1px solid ${C["border-soft"]};">${sp(TD, cell(c.label, r[c.j]))}</td>`).join("")}</tr>`)
      .join("")}</table>`;
  };

  const about = overviewInShort(i.overview);
  const b = i.background;
  /** What the disease is stands in the background already. */
  const said = !!b?.disease.length;
  const BUTTON = f(15, C["brand-ink"], "font-weight:700;text-decoration:none;");
  const parts = [
    p(esc(greeting(i.to))),
    p(esc(INTRO)),
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 6px 0;"><tr><td bgcolor="${C.brand}" style="background:${C.brand};border-radius:6px;"><a href="${esc(i.link.url)}" target="_blank" style="display:inline-block;padding:11px 20px;${BUTTON}">${sp(BUTTON, "Open the search")}</a></td></tr></table>`,
    p(esc(`No account is needed. The link works until ${longDate(i.link.expiresAt)}.`), SMALL),
    `<h1 style="margin:24px 0 2px 0;${f(23, C.ink, "font-weight:700;")}">${sp(f(23, C.ink, "font-weight:700;"), esc(s.title))}</h1>`,
    p(esc(`For ${i.customer}. Searched on ${longDate(s.at.slice(0, 10))}.`), f(14, C.muted)),
    ...(i.comments.length
      ? [h2("Comments"), ...i.comments.map((c) => p(`${esc(c.body).replace(/\r?\n/g, "<br>")}<br>${sp(SMALL, esc(`${c.author}, ${longDate(c.at.slice(0, 10))}`))}`))]
      : []),
    ...(b
      ? [
          h2("Project background"),
          ...(b.headline ? [p(esc(b.headline), f(16, C.ink, "font-weight:700;"))] : []),
          ...(b.disease.length ? [h3("The disease"), p(esc(b.disease.join(" ")))] : []),
          ...(b.customer.length ? [h3(`What ${i.customer} wants`), p(esc(b.customer.join(" ")))] : []),
          ...b.needs.flatMap((n, k) => [h3(`${k + 1}. ${n.need} (${STATUS_WORDS[n.status].toLowerCase()})`), ...(n.found.length ? [list(n.found)] : []), ...(n.open ? [p(`${esc("Still open: ")}${esc(n.open)}`)] : [])]),
          ...b.research.flatMap((r) => [h3(r.heading), list(r.points)]),
          ...(b.clarify.length ? [h3(`To settle with ${i.customer}`), list(b.clarify)] : []),
          p(esc(BACKGROUND_BY), SMALL),
        ]
      : []),
    // The background says the same for the customer's own questions: never both.
    ...(i.summary && !b
      ? [
          h2("Summary"),
          ...(i.summary.headline ? [p(esc(i.summary.headline), f(16, C.ink, "font-weight:700;"))] : []),
          ...(i.summary.overview ? [p(esc(i.summary.overview))] : []),
          ...i.summary.sections.flatMap((x) => [h3(x.heading), list(x.points)]),
          p(esc(BY_CLAUDE), SMALL),
        ]
      : []),
    ...(about ? [h2(said ? "How it is treated" : "About the disease"), ...(about.plain && !said ? [p(esc(about.plain))] : []), ...(about.treatments.length ? [...(said ? [] : [h3("Treatments")]), list(about.treatments)] : []), p(esc(about.note), SMALL)] : []),
    ...(s.gaps.length ? [h3("Not read in full, so numbers may be too low"), list(s.gaps)] : []),
    h2("What was searched"),
    pairs(s.settings),
    h2("Results"),
    pairs(s.figures),
    ...s.tables.flatMap((t, n) => [h3(t.title), p(esc(`${shown(t, n, rowsIn)}.`), SMALL, "0 0 6px 0"), table(t, rowsIn(n))]),
    h3("How to read the results"),
    list(s.notes),
    p(esc(`Sources: ${s.sources.join(" ")}`), f(11, C.muted), "18px 0 0 0"),
    `<hr style="border:0;border-top:1px solid ${C.border};margin:20px 0 12px 0;">`,
    p(esc(CONFIDENTIAL), f(12, C.muted), "0"),
  ];
  const subject = subjectOf(i);
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:16px;background:${C.paper};"><div style="max-width:860px;${BODY}">
${parts.join("\n")}
</div></body></html>`;
  return { subject, html, text: searchText(i, rowsIn) };
}

/** The same email as plain text, for mail apps that show text only. */
function searchText(i: SearchEmailInput, rowsIn: Rows): string {
  const s = i.snapshot;
  const out = [greeting(i.to), "", INTRO, "", `Open the search: ${i.link.url}`, `No account is needed. The link works until ${longDate(i.link.expiresAt)}.`, "", s.title.toUpperCase(), `For ${i.customer}. Searched on ${longDate(s.at.slice(0, 10))}.`, ""];
  if (i.comments.length) out.push("COMMENTS", ...i.comments.flatMap((c) => [c.body, `(${c.author}, ${longDate(c.at.slice(0, 10))})`, ""]));
  const b = i.background;
  if (b) {
    out.push("PROJECT BACKGROUND", ...(b.headline ? [b.headline, ""] : []));
    if (b.disease.length) out.push("The disease", b.disease.join(" "), "");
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
  const about = overviewInShort(i.overview);
  const said = !!b?.disease.length;
  if (about) out.push(said ? "HOW IT IS TREATED" : "ABOUT THE DISEASE", ...[said ? "" : about.plain, ...about.treatments, about.note].filter(Boolean).flatMap((x) => [x, ""]));
  if (s.gaps.length) out.push("NOT READ IN FULL, SO NUMBERS MAY BE TOO LOW", ...s.gaps.map((g) => `- ${g}`), "");
  out.push("WHAT WAS SEARCHED", ...s.settings.map((x) => `${x.label}: ${x.value}`), "", "RESULTS", ...s.figures.map((x) => `${x.label}: ${x.value}`), "");
  for (const [n, t] of s.tables.entries()) {
    const cols = t.columns.flatMap((c, j) => (c.email ? [{ ...c, j }] : []));
    out.push(`${t.title.toUpperCase()} (${shown(t, n, rowsIn)})`);
    for (const r of t.rows.slice(0, rowsIn(n))) {
      const [first, ...rest] = cols.map((c) => ({ label: c.label, t: cut(shownCell(c.label, r[c.j]).t) }));
      out.push(`- ${[first.t, ...rest.filter((x) => x.t && x.t !== "0").map((x) => `${x.label}: ${x.t}`)].join("; ")}`);
    }
    out.push("");
  }
  out.push("HOW TO READ THE RESULTS", ...s.notes.map((x) => `- ${x}`), "", `Sources: ${s.sources.join(" ")}`, "", CONFIDENTIAL);
  return out.join("\n");
}
