/**
 * Does the ranking for a feasibility study find the hospitals that really take part? (`pnpm check:ranking`, live requests, about a
 * minute.) Real observational studies are hidden one after the other; hospitals are ranked with the hub's own code (its hospital list included) from what was
 * registered before each began, and compared with those it went to. Fails when the ranking is not better than counting studies.
 * `--seed=N` draws other diseases, `--all` takes all twenty.
 */
import { aggregateSites, CTGOV_FIELDS, fromCtgov, type CtStudy, type RegStudy } from "../src/lib/site-intel-model";
import { ctgovText, TEXT_FIELDS } from "../src/lib/ranking-text";
import { rankSites, WordIndex } from "../src/lib/ranking-model";
import { withRor } from "../src/lib/ror";
import { siteAliases } from "../src/lib/site-intel";

const DISEASES = ["non-small cell lung cancer", "breast cancer", "ulcerative colitis", "crohn disease", "rheumatoid arthritis", "multiple sclerosis", "heart failure", "atrial fibrillation", "type 2 diabetes", "multiple myeloma", "prostate cancer", "asthma", "psoriasis", "COPD", "hemophilia", "cystic fibrosis", "spinal muscular atrophy", "pulmonary arterial hypertension", "chronic lymphocytic leukemia", "melanoma"];
const COUNTRIES = ["Germany", "France", "Italy", "Spain", "United Kingdom"];
const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split("=")[1];
let seed = Number(arg("seed") ?? 1);
const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
for (let i = 0; i < 5; i++) random();

async function read(disease: string): Promise<{ studies: RegStudy[]; texts: Map<string, string> }> {
  const studies: RegStudy[] = [];
  const texts = new Map<string, string>();
  let token = "";
  do {
    const p = new URLSearchParams({ "query.cond": disease, "filter.advanced": `(${COUNTRIES.map((c) => `AREA[LocationCountry]"${c}"`).join(" OR ")})`, pageSize: "500", fields: [...new Set([...CTGOV_FIELDS, ...TEXT_FIELDS])].join(","), ...(token ? { pageToken: token } : {}) });
    let res: Response | null = null;
    for (let k = 0; k < 4 && !res?.ok; k++) {
      if (k) await new Promise((r) => setTimeout(r, 2000 * k));
      res = await fetch(`https://clinicaltrials.gov/api/v2/studies?${p}`).catch(() => null);
    }
    if (!res?.ok) throw new Error(`ClinicalTrials.gov did not answer for ${disease}`);
    const page = (await res.json()) as { studies: CtStudy[]; nextPageToken?: string };
    for (const s of page.studies) {
      const st = fromCtgov(s);
      if (!st.start) continue;
      studies.push({ ...st, sites: st.sites.filter((x) => COUNTRIES.includes(x.country ?? "")) });
      texts.set(st.key, ctgovText(s));
    }
    token = page.nextPageToken ?? "";
  } while (token);
  return { studies, texts };
}

const take = process.argv.includes("--all") ? DISEASES : [...DISEASES].sort(() => random() - 0.5).slice(0, 8);
const gains: number[] = [];
const sums = { count: 0, ranked: 0, chance: 0 };
const one = async (disease: string) => {
  const { studies, texts } = await read(disease);
  const index = new WordIndex();
  for (const [key, text] of texts) index.add({ key, text });
  const dated = studies.sort((a, b) => a.start.localeCompare(b.start));
  // Grouped once over all studies, so a hospital keeps one key whatever study is hidden.
  const { sites } = (await withRor(aggregateSites(dated, COUNTRIES, 2100, siteAliases()), 2100)).result;
  const own = { n: 0, count: 0, ranked: 0 };
  for (const hidden of dated) {
    if (hidden.type !== "OBSERVATIONAL" || hidden.start < "2018") continue;
    const close = index.closeness(texts.get(hidden.key)!);
    close.delete(hidden.key);
    for (const country of COUNTRIES) {
      const there = sites.filter((s) => s.country === country);
      const real = new Set(there.filter((s) => s.studies.some((x) => x.key === hidden.key)).map((s) => s.key));
      if (real.size < 5) continue;
      const before = there.map((s) => ({ key: s.key, studies: s.studies.filter((x) => x.start < hidden.start && x.key !== hidden.key) })).filter((s) => s.studies.length);
      if (before.length < 30) continue;
      const mixed = before.map((s) => ({ s, r: random() })).sort((a, b) => a.r - b.r).map((x) => x.s);
      const places = Math.min(15, real.size);
      const found = (keys: string[]) => keys.slice(0, 15).filter((k) => real.has(k)).length / places;
      const count = found([...mixed].sort((a, b) => b.studies.length - a.studies.length).map((s) => s.key));
      const place = rankSites(mixed, close, [hidden.sponsor], Number(hidden.start.slice(0, 4)));
      const ranked = found([...place].sort((a, b) => a[1].at - b[1].at).map(([k]) => k));
      sums.count += count;
      sums.ranked += ranked;
      sums.chance += (15 * before.filter((s) => real.has(s.key)).length) / before.length / places;
      gains.push(ranked - count);
      own.n++;
      own.count += count;
      own.ranked += ranked;
    }
  }
  console.log(`  ${disease}: ${studies.length} studies, ${own.n} hidden; counting ${((100 * own.count) / Math.max(1, own.n)).toFixed(0)}%, ranking ${((100 * own.ranked) / Math.max(1, own.n)).toFixed(0)}%`);
};
async function main() {
  console.log(`Ranking check, seed ${arg("seed") ?? 1}: the share of the first 15 places that went to hospitals which took part`);
  const queue = [...take];
  await Promise.all(Array.from({ length: 4 }, async () => { for (let d = queue.shift(); d; d = queue.shift()) await one(d); }));
  const n = gains.length;
  const pc = (x: number) => `${((100 * x) / n).toFixed(1)}%`;
  const mean = gains.reduce((a, b) => a + b, 0) / n;
  const err = (1.96 * Math.sqrt(gains.reduce((a, b) => a + (b - mean) ** 2, 0) / n)) / Math.sqrt(n);
  console.log(`\n${n} hidden studies (per country): at random ${pc(sums.chance)}, counting studies ${pc(sums.count)}, the hub's ranking ${pc(sums.ranked)}; gain ${(100 * mean).toFixed(1)} ± ${(100 * err).toFixed(1)} points`);
  if (mean <= 0) {
    console.error("The ranking is not better than counting studies.");
    process.exit(1);
  }
}
void main();
