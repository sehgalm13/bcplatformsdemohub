import { plain } from "./pubmed-model";
export const PMC_BATCH = 20;

export interface PmcArticle {
  /** Digits only. */
  pmcid: string;
  /** "CC BY", "CC BY-NC", "Public domain" ... or "" when the article states none. */
  licence: string;
  /** The Results section's paragraphs; empty when the article has none or PMC may not give its text. */
  results: string[];
}

function licenceOf(front: string): string {
  const cc = /creativecommons\.org\/(licenses\/(by(?:-(?:nc|nd|sa))*)|publicdomain\/)/i.exec(front);
  if (cc) return cc[2] ? `CC ${cc[2].toUpperCase()}` : "Public domain";
  return "";
}
/** Licences that allow commercial reuse of the article (quotes are never altered, so "no derivatives" is fine). */
export const reusable = (licence: string): boolean => licence === "Public domain" || (/^CC BY/.test(licence) && !/NC/.test(licence));

/** The sections directly inside a piece of XML (nested ones stay within their parent). */
function sections(xml: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (const m of xml.matchAll(/<sec(?=[\s>])[^>]*>|<\/sec>/g)) {
    if (m[0] === "</sec>") {
      if (--depth === 0) out.push(xml.slice(from, m.index));
      if (depth < 0) depth = 0;
    } else if (!m[0].endsWith("/>") && depth++ === 0) from = m.index;
  }
  return out;
}

const isResults = (sec: string): boolean => {
  const title = plain(/^<sec[^>]*>\s*(?:<label>[\s\S]*?<\/label>\s*)?<title>([\s\S]*?)<\/title>/.exec(sec)?.[1] ?? "");
  return /^<sec[^>]*sec-type="[^"]*\bresults/i.test(sec) || /^(?:\d[\d.]*\s*)?(?:results?|findings)\b(?! in context)/i.test(title);
};

/** An article's body without tables, figures, formulas and citation marks: what is left are its headings and sentences. */
function sentencesOnly(raw: string): string {
  return (/<body[^>]*>([\s\S]*?)<\/body>/.exec(raw)?.[1] ?? "")
    .replace(/<(table-wrap|fig|fig-group|disp-formula|inline-formula|supplementary-material|fn|boxed-text)(?=[\s>])[^>]*>[\s\S]*?<\/\1>/g, " ")
    .replace(/<sup>(?:\s|,|–|-|<xref[^>]*ref-type="bibr"[\s\S]*?<\/xref>)*<\/sup>/g, "")
    .replace(/\s?[[(](?:\s|,|;|–|-|<xref[^>]*ref-type="bibr"[^>]*>[\s\S]*?<\/xref>)+[\])]/g, "")
    .replace(/\s*<xref[^>]*ref-type="bibr"[^>]*>[\s\S]*?<\/xref>/g, "");
}

/** PubMed Central's XML answer, only the fields above. */
export function parsePmcXml(xml: string): PmcArticle[] {
  return xml.split(/<article(?=[\s>])/).slice(1).flatMap((raw) => {
    const front = /<front>[\s\S]*?<\/front>/.exec(raw)?.[0] ?? "";
    const pmcid = /<article-id pub-id-type="pmc(?:aid|id)?">(?:PMC)?(\d+)</.exec(front)?.[1];
    if (!pmcid) return [];
    const body = sentencesOnly(raw);
    const results = sections(body).filter(isResults).flatMap((s) => [...s.matchAll(/<p(?=[\s>])[^>]*>([\s\S]*?)<\/p>/g)].map((m) => plain(m[1])).filter(Boolean));
    return [{ pmcid, licence: licenceOf(/<permissions>[\s\S]*?<\/permissions>/.exec(front)?.[0] ?? ""), results }];
  });
}

/** A full article as text, for the disease overview: the first paragraphs of every section, so no section is lost to the limit. "" without a licence that allows reuse. */
export function pmcText(xml: string, max: number): { pmcid: string; licence: string; text: string }[] {
  return xml.split(/<article(?=[\s>])/).slice(1).flatMap((raw) => {
    const front = /<front>[\s\S]*?<\/front>/.exec(raw)?.[0] ?? "";
    const pmcid = /<article-id pub-id-type="pmc(?:aid|id)?">(?:PMC)?(\d+)</.exec(front)?.[1];
    if (!pmcid) return [];
    const licence = licenceOf(/<permissions>[\s\S]*?<\/permissions>/.exec(front)?.[0] ?? "");
    const parts = sections(sentencesOnly(raw)).map((sec) => [...sec.matchAll(/<(p|title)(?=[\s>])[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => plain(m[2])).filter(Boolean)).filter((l) => l.length > 1);
    const each = Math.floor(max / Math.max(1, parts.length));
    const text = parts.map((l) => l.reduce((t, p) => (t.length + p.length > each && t ? t : `${t}${t ? "\n" : ""}${p}`), "")).join("\n\n");
    return [{ pmcid, licence, text: reusable(licence) ? text.slice(0, max * 2) : "" }];
  });
}
