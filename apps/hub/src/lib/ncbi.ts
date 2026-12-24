import "server-only";
import { shared } from "./shared";

/**
 * NCBI's E-utilities (PubMed, PubMed Central, the MeSH dictionary; eutils.ncbi.nlm.nih.gov, no key needed), shared by
 * the published studies mode and the publications of a registry search.
 */
export const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";

// Without a key NCBI allows three requests a second: ours leave one after the other, 400 ms apart.
const queue = shared("ncbi", () => ({ turn: Promise.resolve() as Promise<unknown> }));
export function inTurn<T>(ask: () => Promise<T>): Promise<T> {
  const mine = queue.turn.then(ask, ask);
  const rest = () => new Promise((r) => setTimeout(r, 400));
  queue.turn = mine.then(rest, rest);
  return mine;
}

/** The query every NCBI request starts with. Only the tool's generic name goes along: no email address or project name. */
export function ncbiQuery(db: "pubmed" | "pmc" | "mesh"): string {
  // An NCBI key (optional, a server secret) gives the hub its own allowance instead of one shared per address.
  const key = process.env.NCBI_API_KEY ? `&api_key=${encodeURIComponent(process.env.NCBI_API_KEY)}` : "";
  return `db=${db}&tool=site-intelligence-tool${key}`;
}
