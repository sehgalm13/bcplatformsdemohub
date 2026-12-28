import "server-only";
import { loadSiteClaims } from "@demo-hub/content";
import { readOnce } from "./shared";
import { EMA_SOURCE_LINE, searchRwd } from "./ema-rwd";
import { allClaimsRows, CLAIMS_TYPE, claimsCountries, claimsRows, type ClaimsQuery, type ClaimsRow, type CuratedClaims } from "./claims-model";
import { parseRwdQuery } from "./rwd-model";

/**
 * Claims and administrative databases: the curated list (content/sites/claims.yaml, read from the repo;
 * `SITE_CLAIMS_FILE` replaces it in the e2e tests) plus the HMA-EMA catalogue's claims-type sources from
 * the uploaded export. No external request: both are local.
 */
export interface ClaimsFetch {
  rows: ClaimsRow[];
  countries: { v: string; n: number }[];
  /** All rows before filters, per place. */
  curatedCount: number;
  emaCount: number;
  /** When the EMA export was uploaded (absent when none has been). */
  emaImportedAt?: string;
  emaFixture: boolean;
  /** The latest "read on" date of the curated list. */
  curatedRead: string;
}

export function curatedClaims(): CuratedClaims[] {
  return readOnce("claims", () => loadSiteClaims(undefined, process.env.SITE_CLAIMS_FILE || undefined).databases);
}

export const CLAIMS_SOURCE_LINE = (read: string) =>
  `Curated list of claims and administrative databases (BC Platforms, content/sites/claims.yaml): statements quoted verbatim from each holder's own public page, with its address; read ${read}. Translations are ours.`;

export async function searchClaims(q: ClaimsQuery): Promise<ClaimsFetch> {
  const curated = curatedClaims();
  const ema = await searchRwd(parseRwdQuery({ rtypes: [CLAIMS_TYPE] }));
  const all = allClaimsRows(curated, ema.read ? ema.rows : []);
  return {
    rows: claimsRows(all, q),
    countries: claimsCountries(all),
    curatedCount: all.filter((r) => r.curated).length,
    emaCount: all.filter((r) => r.ema).length,
    ...(ema.importedAt && ema.read ? { emaImportedAt: ema.importedAt } : {}),
    emaFixture: ema.fixture,
    curatedRead: curated.map((d) => d.retrieved).sort().at(-1) ?? "",
  };
}

export const claimsSourceLines = (f: ClaimsFetch) => [CLAIMS_SOURCE_LINE(f.curatedRead), ...(f.emaImportedAt ? [EMA_SOURCE_LINE(f.emaImportedAt, f.emaFixture)] : [])];
