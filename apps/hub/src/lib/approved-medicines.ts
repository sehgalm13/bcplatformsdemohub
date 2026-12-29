import "server-only";
import { db } from "./db";
import { emaProduct, fdaProduct, fdaSearch, substanceKey, type FdaLabel, type Product } from "./disease-overview-model";
import { getJson, NotFound } from "./epi-fetch";
import { foldText } from "./pubmed-model";
import { breather, shared } from "./shared";
import { JsonArraySplitter } from "./site-intel-model";
import { readJsonArrayGz, RETRY_AFTER_FAILURE_MS, writeJsonArrayGz } from "./snapshot-io";

/**
 * Which medicines the agencies have approved, from their own files (the user's decision, 29 December 2026: "Use FDA and EMA
 * website for approved drugs"). EMA: its published list of medicines (one JSON file of about 7 MB, read once a week, kept in
 * Postgres as "ema-medicines" without anything but the fields of `Product`; reuse with acknowledgement). FDA: openFDA's current
 * prescription labels (CC0), asked per disease. Texts are kept word for word.
 */
const SOURCE = "ema-medicines";
const EMA_FILE = "https://www.ema.europa.eu/en/documents/report/medicines-output-medicines_json-report_en.json";
const REFRESH_MS = 7 * 24 * 60 * 60 * 1000;
/** Far fewer than EMA lists (1,575 in December 2026): an incomplete file, the copy before it stays. */
const LEAST = 1200;
const UA = "site-intelligence-tool/1.0 (internal research tool)";
const mem = shared("ema-medicines", () => ({ reading: null as Promise<Date> | null, failedAt: 0, message: "" }));

async function readEma(): Promise<Date> {
  const res = await fetch(EMA_FILE, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(120_000) });
  if (!res.ok || !res.body) throw new Error(`the source answered ${res.status}`);
  const splitter = new JsonArraySplitter();
  const products: Product[] = [];
  const rest = breather();
  const decoder = new TextDecoder();
  let head: string | null = "";
  const reader = res.body.getReader();
  for (let c = await reader.read(); !c.done; c = await reader.read()) {
    let t = decoder.decode(c.value, { stream: true });
    if (head !== null) {
      // The records follow a short "meta" object.
      head += t;
      const at = /"data"\s*:\s*\[/.exec(head);
      if (!at) continue;
      t = head.slice(at.index + at[0].length - 1);
      head = null;
    }
    for (const item of splitter.push(t)) {
      const p = emaProduct(JSON.parse(item) as Record<string, string>);
      if (p) products.push(p);
    }
    await rest();
  }
  if (products.length < LEAST) throw new Error(`only ${products.length} medicines were read`);
  const fetchedAt = new Date();
  const data = await writeJsonArrayGz(products);
  await db.registrySnapshot.upsert({ where: { source: SOURCE }, create: { source: SOURCE, fetchedAt, records: products.length, data }, update: { fetchedAt, records: products.length, data } });
  console.log(`[medicines] EMA's list read: ${products.length} authorised human medicines, ${Math.round(data.length / 1024)} KB`);
  return fetchedAt;
}

/** EMA's list; the very first call waits for it (about 5 s), later ones refresh a week-old copy first and fall back on it. */
export async function emaMedicines(): Promise<{ products: Product[]; read: string }> {
  const old = await db.registrySnapshot.findUnique({ where: { source: SOURCE }, select: { fetchedAt: true } });
  if (!old || Date.now() - old.fetchedAt.getTime() > REFRESH_MS) {
    if (mem.failedAt && Date.now() - mem.failedAt < (old ? RETRY_AFTER_FAILURE_MS : 10 * 60 * 1000)) {
      if (!old) throw new Error(mem.message);
    } else
      try {
        await (mem.reading ??= readEma().finally(() => (mem.reading = null)));
        mem.failedAt = 0;
      } catch (e) {
        mem.failedAt = Date.now();
        mem.message = e instanceof Error ? e.message : String(e);
        console.warn(`[medicines] EMA's list could not be read: ${mem.message}`);
        if (!old) throw e;
      }
  }
  const row = await db.registrySnapshot.findUniqueOrThrow({ where: { source: SOURCE } });
  return { products: await readJsonArrayGz<Product>(row.data), read: row.fetchedAt.toISOString() };
}

const PAGE = 15;
/** Labels read page by page at most (non-small cell lung cancer 86, hypertension about 190). */
const LABELS = 210;
/** Brands and substances the pages miss, asked for one by one. */
const SINGLES = 20;

async function ask<T>(params: Record<string, string>): Promise<T[]> {
  try {
    // Only the few fields used are kept of each page (a label is about 0.25 MB). openFDA allows 240 requests a minute.
    return await getJson<T[]>("fda", `https://api.fda.gov/drug/label.json?${new URLSearchParams(params)}`, "application/json", async (res) => ((await res.json()) as { results?: T[] }).results ?? [], false);
  } catch (e) {
    if (e instanceof NotFound) return []; // openFDA answers 404 when nothing matches
    throw e;
  }
}

/** What both agencies list for these substances, whatever for; an agency that cannot be read adds nothing. */
export async function productsOf(substances: string[]): Promise<Product[]> {
  const keys = new Set(substances.map(substanceKey).filter((k) => k.length > 3));
  const eu = keys.size ? await emaMedicines().then((r) => r.products.filter((p) => keys.has(substanceKey(p.substance)))).catch(() => []) : [];
  const us: Product[] = [];
  for (const k of keys) {
    const words = k.replace(/ \+ /g, " ");
    const l = await ask<FdaLabel>({ search: `openfda.generic_name:"${words}" AND openfda.product_type.exact:"HUMAN PRESCRIPTION DRUG" AND openfda.application_number:(NDA* BLA*)`, limit: "3" }).catch(() => []);
    us.push(...l.flatMap((r) => fdaProduct(r) ?? []));
  }
  return [...eu, ...us];
}

/** The FDA's current labels whose indication names the disease. */
export async function fdaMedicines(names: string[]): Promise<{ products: Product[]; read: string }> {
  const labels = async (search: string, limit: number, skip = 0) => {
    const l = await ask<FdaLabel>({ search, limit: String(limit), skip: String(skip) });
    return { n: l.length, products: l.flatMap((r) => fdaProduct(r) ?? []), brands: l.flatMap((r) => r.openfda?.brand_name ?? []) };
  };
  const counts = (search: string, field: string) => ask<{ term: string }>({ search, count: field, limit: "1000" });
  const products: Product[] = [];
  const brands = new Set<string>();
  const add = (l: Awaited<ReturnType<typeof labels>>) => {
    products.push(...l.products);
    l.brands.forEach((b) => brands.add(foldText(b)));
    return l.n;
  };
  const approved = "NDA* BLA*";
  for (let skip = 0; skip < LABELS; skip += PAGE) if (add(await labels(fdaSearch(names, approved, "openfda.is_original_packager:true"), PAGE, skip)) < PAGE) break;
  // The maker's own label is not always marked as such (Ozempic, Mounjaro and Humira in December 2026): the brands still missing, one label each.
  const missing = (await counts(fdaSearch(names, approved), "openfda.brand_name.exact")).filter((b) => !brands.has(foldText(b.term)) && !/["\\]/.test(b.term));
  for (const b of missing.slice(0, SINGLES)) add(await labels(fdaSearch(names, approved, `openfda.brand_name.exact:"${b.term}"`), 1));
  // Old medicines sold only as generics.
  const keys = new Set(products.map((p) => substanceKey(p.substance)));
  let singles = 0;
  for (const g of await counts(fdaSearch(names, "ANDA*"), "openfda.generic_name.exact")) {
    const key = substanceKey(g.term.replace(/,\s*(?=[A-Z])/g, "; "));
    if (!key || keys.has(key) || /["\\]/.test(g.term)) continue;
    keys.add(key);
    if (++singles > SINGLES) break;
    add(await labels(fdaSearch(names, "ANDA*", `openfda.generic_name.exact:"${g.term}"`), 1));
  }
  return { products, read: new Date().toISOString() };
}
