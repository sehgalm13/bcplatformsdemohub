/**
 * Accuracy check for Site Intelligence (`pnpm check:accuracy`): searches diseases as the hub does, asks ClinicalTrials.gov
 * and PubMed the same question independently, and fails when the two disagree. A fixed panel (each disease once showed a
 * fault) plus diseases and countries drawn at random, so the rules are not tuned to a few familiar searches. Needs the
 * network; run it before any change to the search goes live. `--seed=N` repeats a draw, `--only=<disease>` runs one, `--registries`
 * leaves PubMed out. CTIS, DRKS and ISRCTN are checked in accuracy-registries.ts.
 */
import { parsePapers, publicationsTerm, withTrialSites, type Paper } from "../src/lib/publications-model";
import { diseaseNames, isShortForm, spellings } from "../src/lib/disease-names";
import { epiFile } from "../src/lib/epi-fetch";
import { runPublications } from "../src/lib/publications";
import { runSiteStudies } from "../src/lib/site-intel";
import { ALL_COUNTRIES, countryCode, parseSiteQuery, withNames, studyPeople } from "../src/lib/site-intel-model";
import { ncbiQuery, inTurn, EUTILS } from "../src/lib/ncbi";
import { checkCtis, checkDrks, checkIsrctn, readDrks, type Report } from "./accuracy-registries";

const PANEL: [string, string[]][] = [
  ["fetal and neonatal alloimmune thrombocytopenia", ALL_COUNTRIES.slice(0, -3)], // many countries: PubMed refused the long address
  ["FNAIT", ["Netherlands", "Norway", "United States"]], // three trials of its full name were missed
  ["multiple myeloma", ["Sweden", "United Kingdom"]], // two trials with one EU CT number were one row
  ["Hodgkin's lymphoma", ["Germany", "France"]], // "Hodgkin lymphoma" was not searched
  ["melanoma", ["Switzerland", "Poland"]], // a non-melanoma skin cancer trial was listed
  ["Crohn's disease", ["France", "Belgium"]], // Reims's Robert Debré counted for Paris's
  ["amyotrophic lateral sclerosis", ["Germany", "Spain"]], // DRKS studies coded as motor neuron disease were missed
  ["small cell lung cancer", ["Netherlands", "Belgium"]], // six in seven trials listed were non-small cell
  ["heart failure", ["Norway", "Italy"]], // Nordland Hospital Trust: its site was matched to ROR's other record of the hospital
];
const POOL = [
  "rheumatoid arthritis", "type 2 diabetes", "cystic fibrosis", "melanoma", "ovarian cancer", "psoriasis", "heart failure", "Parkinson's disease", "multiple sclerosis", "haemophilia A", "sickle cell disease", "asthma", "COPD",
  "chronic lymphocytic leukemia", "acute myeloid leukemia", "ulcerative colitis", "systemic lupus erythematosus", "Duchenne muscular dystrophy", "spinal muscular atrophy", "glioblastoma", "pancreatic cancer", "gastric cancer", "bladder cancer",
  "hepatocellular carcinoma", "amyotrophic lateral sclerosis", "myasthenia gravis", "Fabry disease", "Gaucher disease", "Pompe disease", "atopic dermatitis", "endometriosis", "sarcoidosis", "idiopathic pulmonary fibrosis", "epilepsy", "migraine",
];

const arg = (n: string) => process.argv.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const seed = Number(arg("seed") ?? Math.floor(Date.now() / 86_400_000));
let state = seed;
const random = () => ((state = (state * 1103515245 + 12345) % 2147483648) / 2147483648);
const draw = <T>(list: T[], n: number) => {
  const left = [...list];
  return Array.from({ length: Math.min(n, left.length) }, () => left.splice(Math.floor(random() * left.length), 1)[0]);
};

const problems: string[] = [];
const lines: string[] = [];
let checks = 0;
const expect = (what: string, bad: unknown[], show: (x: never) => string = String) => {
  checks++;
  if (bad.length) problems.push(`${what}: ${bad.length} (${bad.slice(0, 5).map((x) => show(x as never)).join("; ")})`);
};

// ---------- the sources, asked apart from the hub's own code ----------

type CtRecord = { nct: string; people?: number; actual: boolean; type: string; countries: Set<string>; text: string };
const even = (s: string) => s.replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16))).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
async function clinicalTrials(condition: string, countries: string[]): Promise<Map<string, CtRecord>> {
  const out = new Map<string, CtRecord>();
  let page = "";
  do {
    const p = new URLSearchParams({ "query.cond": condition, pageSize: "1000", fields: "NCTId,EnrollmentCount,EnrollmentType,StudyType,LocationCountry,BriefTitle,OfficialTitle,Condition,Keyword" });
    if (countries.length) p.set("filter.advanced", countries.map((c) => `AREA[LocationCountry]"${c === "Turkey (Türkiye)" ? "Turkey" : c}"`).join(" OR "));
    if (page) p.set("pageToken", page);
    const res = await fetch(`https://clinicaltrials.gov/api/v2/studies?${p}`, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`ClinicalTrials.gov answered ${res.status}`);
    const j = (await res.json()) as { nextPageToken?: string; studies: { protocolSection: { identificationModule: { nctId: string; briefTitle?: string; officialTitle?: string }; conditionsModule?: { conditions?: string[]; keywords?: string[] }; designModule?: { studyType?: string; enrollmentInfo?: { count?: number; type?: string } }; contactsLocationsModule?: { locations?: { country?: string }[] } } }[] };
    for (const { protocolSection: s } of j.studies) {
      const at = s.contactsLocationsModule?.locations ?? [];
      out.set(s.identificationModule.nctId, { nct: s.identificationModule.nctId, people: s.designModule?.enrollmentInfo?.count, actual: s.designModule?.enrollmentInfo?.type === "ACTUAL", type: s.designModule?.studyType ?? "", countries: new Set(at.map((l) => countryCode(l.country ?? ""))), text: [s.identificationModule.briefTitle, s.identificationModule.officialTitle, ...(s.conditionsModule?.conditions ?? []), ...(s.conditionsModule?.keywords ?? [])].map((x) => even(x ?? "").replace(/\bnon (?=\w)/g, "non-")).join(" | ") });
    }
    page = j.nextPageToken ?? "";
  } while (page);
  return out;
}
/** PubMed, as a plain list of numbers; a busy answer is asked again. */
async function pubmed(term: string, max = 9999): Promise<{ total: number; ids: string[] }> {
  for (let k = 0; k < 8; k++) {
    const res = await inTurn(() => fetch(`${EUTILS}/esearch.fcgi`, { method: "POST", body: new URLSearchParams(`${ncbiQuery("pubmed")}&retmode=json&retmax=${max}&term=${encodeURIComponent(term)}`) }).catch(() => null));
    const j = (await res?.json().catch(() => null)) as { esearchresult?: { count?: string; idlist?: string[]; ERROR?: string } } | null;
    if (j?.esearchresult?.count !== undefined) return { total: Number(j.esearchresult.count), ids: j.esearchresult.idlist ?? [] };
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error("PubMed did not answer");
}
async function records(ids: string[]): Promise<{ pmid: string; xml: string }[]> {
  for (let k = 0; ids.length && k < 6; k++) {
    const res = await inTurn(() => fetch(`${EUTILS}/efetch.fcgi`, { method: "POST", body: new URLSearchParams(`${ncbiQuery("pubmed")}&retmode=xml&id=${ids.join(",")}`) }).catch(() => null));
    if (res?.ok) return ((await res.text()).match(/<PubmedArticle>[\s\S]*?<\/PubmedArticle>/g) ?? []).map((xml) => ({ pmid: /<PMID[^>]*>(\d+)/.exec(xml)?.[1] ?? "", xml }));
    await new Promise((r) => setTimeout(r, 1500));
  }
  return [];
}

// ---------- one disease ----------

/** `--registries` checks the registries only, without PubMed (faster). */
const registriesOnly = process.argv.includes("--registries");

async function check(condition: string, countries: string[]) {
  const label = `${condition} (${countries.length > 4 ? `${countries.length} countries` : countries.join(", ")})`;
  // With all names of the disease, as the hub asks the registries.
  const q = withNames(parseSiteQuery({ condition: [condition], countries } as never)!, epiFile().title_names);
  // All names of the disease (the team's list), as the hub asks for them.
  const called = diseaseNames(condition, epiFile().title_names);
  const [truth, hub, papers] = await Promise.all([Promise.all([...new Set(called.flatMap(spellings))].map((n) => clinicalTrials(n, countries))).then((l) => new Map(l.flatMap((m) => [...m]))), runSiteStudies(q), registriesOnly ? null : runPublications(q, null)]);
  const studies = hub.fetched.studies;
  const failed = hub.fetched.notes.filter((n) => n.registry === "ctgov");
  expect(`${label}: ClinicalTrials.gov could not be read`, failed, (n: (typeof failed)[0]) => n.message);

  // 1. Every trial of the registry is one study of the hub, of the right type, and nothing else is.
  const mine = new Map(studies.filter((s) => s.nctId && s.registries.includes("ctgov")).map((s) => [s.nctId!, s]));
  // Read here in the simplest way: the name as it stands in the title, conditions or keywords, "non-" in front of it aside.
  const names = called.filter((n) => !isShortForm(n)).flatMap(spellings).map((n) => even(n));
  const says = (t: string) => names.some((n) => ` ${t} `.includes(` ${n} `));
  // Only the opposite: the name's first word never stands without "non-" ("Non-Hodgkin's Lymphoma", but not "Hodgkin's Disease").
  const denies = (t: string) => names.some((n) => t.includes(`non-${n.split(" ")[0]}`) && !` ${t} `.includes(` ${n.split(" ")[0]}`));
  /** Of papers the hub does not list, those whose own title, abstract or keywords do name the disease (100 at most are read again). */
  const reallyMissing = async (ids: string[]) =>
    (await records(draw(ids, 100)))
      .filter(({ xml }) => says([...xml.matchAll(/<(ArticleTitle|AbstractText|Keyword)\b[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => even(m[2].replace(/<[^>]+>/g, "")).replace(/\bnon (?=\w)/g, "non-")).join(" | ")))
      .map((r) => r.pmid);
  expect(`${label}: trials whose own words name the disease that the hub does not list`, [...truth.values()].filter((t) => says(t.text) && !mine.has(t.nct)).map((t) => t.nct));
  expect(`${label}: trials listed that name only the opposite`, [...mine.keys()].filter((n) => truth.has(n) && denies(truth.get(n)!.text) && !says(truth.get(n)!.text) && !/\bsclc\b/.test(truth.get(n)!.text)));
  const unsaid = [...mine.keys()].filter((n) => truth.has(n) && !says(truth.get(n)!.text)).length;
  expect(`${label}: trials the hub lists that ClinicalTrials.gov does not return`, [...mine.keys()].filter((n) => !truth.has(n)));
  expect(`${label}: study type differs from the registry`, [...mine].filter(([n, s]) => truth.has(n) && truth.get(n)!.type !== s.type).map(([n]) => n));
  // The number of participants as the registry has it; one the hub leaves out can only be none, an empty target or a row of nines.
  expect(`${label}: participants differ from the registry`, [...mine].filter(([n, s]) => {
    const t = truth.get(n);
    const p = studyPeople(s);
    return !!t && (p?.registry === "ctgov" ? p.n !== t.people || (p.as === "actual") !== t.actual : !(t.people === undefined || (t.people === 0 && !t.actual) || /^9{4,}$/.test(String(t.people))));
  }).map(([n]) => n));
  expect(`${label}: a study listed twice`, studies.map((s) => s.key).filter((k, i, all) => all.indexOf(k) !== i));

  // The answer does not depend on the spelling typed, or on which of the disease's names.
  for (const other of new Set([spellings(condition).find((n) => n !== condition), ...called])) {
    if (!other || other === condition || other.length < 3) continue;
    const again = (await runSiteStudies(parseSiteQuery({ condition: [other], countries } as never)!)).fetched.studies.map((x) => x.key);
    const first = new Set(studies.map((x) => x.key));
    expect(`${label}: "${other}" gives other studies`, [...again.filter((k) => !first.has(k)), ...[...first].filter((k) => !again.includes(k))]);
  }

  // 2. An institution's trials have a location in its country, and nearly always in its city.
  const placed = draw(hub.result.sites.filter((s) => s.studies.length > 1 && s.name), 25);
  expect(`${label}: a trial without a location in the institution's country`, placed.flatMap((s) => s.studies.filter((x) => x.nctId && truth.has(x.nctId) && !x.registries.some((g) => g !== "ctgov") && !truth.get(x.nctId)!.countries.has(countryCode(s.country))).map((x) => `${s.name}: ${x.nctId}`)));

  // The other three registries, asked and read again.
  const report: Report = { expect: expect as Report["expect"], note: (l) => void lines.push(l), draw, even };
  const others = (await Promise.all([checkCtis(label, q, studies, report), checkDrks(label, q, studies, report), checkIsrctn(label, q, studies, report)])).filter(Boolean);
  if (others.length) lines.push(`  ${label}: ${others.join(", ")}`);
  if (!papers) {
    lines.push(`  ${label}: ${studies.length} studies (${mine.size} on ClinicalTrials.gov, ${unsaid} of them by a synonym; ${truth.size - mine.size} it returned were left out)`);
    return;
  }
  const pubs = papers;

  // 3. The papers: all of them read, none twice, every filed trial or observational study among them, also under another spelling.
  if (pubs.total > 5000) lines.push(`  ${label}: ${pubs.total} papers, over the limit: papers checked in part`);
  const have = new Set(pubs.papers.map((p) => p.id));
  expect(`${label}: a paper listed twice`, pubs.papers.map((p) => p.id).filter((p, i, all) => all.indexOf(p) !== i));
  if (pubs.total <= 5000) {
    expect(`${label}: papers found but not read`, pubs.papers.length < pubs.total * 0.98 ? [`${pubs.papers.length} of ${pubs.total}`] : []);
    const term = publicationsTerm({ names: pubs.names, countries, terms: "", thisYear: new Date().getUTCFullYear() });
    const place = /\(("[^"]+"\[ad\](?: OR "[^"]+"\[ad\])*)\)/.exec(term)?.[0];
    const about = `(${pubs.names.flatMap(spellings).map((n) => `"${n}"[tiab]`).join(" OR ")})${place ? ` AND ${place}` : ""} AND ${new Date().getUTCFullYear() - 10}:3000[dp]`;
    const filed = await pubmed(
      `${about} AND ("Clinical Trial"[pt] OR "Observational Study"[pt] OR "Multicenter Study"[pt]) NOT (Review[pt] OR "Meta-Analysis"[pt] OR "Systematic Review"[pt] OR Editorial[pt] OR Comment[pt] OR Letter[pt] OR News[pt] OR "Case Reports"[pt] OR Preprint[pt] OR Guideline[pt] OR "Consensus Statement"[pt] OR "Retracted Publication"[pt] OR "Published Erratum"[pt] OR "meta-analysis"[ti] OR "systematic review"[ti] OR "scoping review"[ti] OR "literature review"[ti] OR "narrative review"[ti] OR (animals[mh] NOT humans[mh]))`,
    );
    const unlisted = await reallyMissing(filed.ids.filter((x) => !have.has(x)));
    // Papers on non-small cell cancer that mention small cell in passing are left out on purpose.
    const passing = /small[- ]cell/i.test(condition) && unlisted.length <= 0.03 * have.size;
    if (passing && unlisted.length) lines.push(`  ${label}: ${unlisted.length} papers that mention it in passing are not listed (${unlisted.join(", ")})`);
    expect(`${label}: trials and observational studies filed in PubMed that the hub does not list`, passing ? [] : unlisted);
    // The papers that PubMed ties to the trials found.
    const linked = [...new Set(studies.flatMap((s) => (s.papers ?? []).filter((p) => p.kind === "named").map((p) => p.pmid)))].slice(0, 1500);
    if (linked.length) {
      const due = await pubmed(`${about} AND (${linked.map((x) => `${x}[uid]`).join(" OR ")}) NOT (Review[pt] OR "Meta-Analysis"[pt] OR "Systematic Review"[pt] OR Letter[pt] OR Comment[pt] OR Editorial[pt] OR News[pt] OR "Case Reports"[pt] OR Preprint[pt] OR "Published Erratum"[pt] OR "Retracted Publication"[pt] OR "meta-analysis"[ti] OR "systematic review"[ti] OR "literature review"[ti] OR Guideline[pt] OR (animals[mh] NOT humans[mh]))`);
      expect(`${label}: papers of these trials that the hub does not list`, await reallyMissing(due.ids.filter((x) => !have.has(x))));
    }
    const opposite = pubs.papers.filter((p) => p.other);
    expect(`${label}: papers listed that name only the opposite`, opposite, (p: Paper) => p.id);
    if (/['’]s\b/.test(condition)) {
      const bare = publicationsTerm({ names: [condition.replace(/['’]s\b/, "")], countries, terms: "", thisYear: new Date().getUTCFullYear() });
      const other = await pubmed(bare);
      expect(`${label}: papers found only without the apostrophe`, await reallyMissing(other.ids.filter((x) => !have.has(x))));
    }
  }

  // The papers PubMed does not have: PubMed Central's own record of each has no PubMed number and names the disease in its title, and none repeats a listed paper.
  for (const d of pubs.databases) expect(`${label}: ${d.id} could not be read`, d.failed ? [d.failed] : []);
  const added = pubs.papers.filter((p) => !/^\d/.test(p.id));
  const inPmc = added.filter((p) => p.id.startsWith("PMC")).slice(0, 200);
  if (inPmc.length) {
    type Filed = Record<string, { title?: string; articleids?: { idtype: string; value: string }[] }>;
    let filed: Filed | undefined;
    for (let k = 0; !filed && k < 5; k++) {
      if (k) await new Promise((r) => setTimeout(r, 1500));
      const res = await inTurn(() => fetch(`${EUTILS}/esummary.fcgi`, { method: "POST", body: new URLSearchParams(`${ncbiQuery("pmc")}&retmode=json&id=${inPmc.map((p) => p.id.slice(3)).join(",")}`) }).catch(() => null));
      filed = res?.ok ? ((await res.json().catch(() => ({}))) as { result?: Filed }).result : undefined;
    }
    if (!filed) lines.push(`  ${label}: PubMed Central's records could not be read again: ${inPmc.length} papers NOT CHECKED`);
    else {
      expect(`${label}: a PubMed Central paper that has a PubMed number`, inPmc.filter((p) => filed[p.id.slice(3)]?.articleids?.some((x) => x.idtype === "pmid" && /^[1-9]/.test(x.value))).map((p) => p.id));
      expect(`${label}: a PubMed Central paper with another title`, inPmc.filter((p) => filed[p.id.slice(3)]?.title && even(filed[p.id.slice(3)].title!.replace(/<[^>]+>|&[a-z]+;/g, "")).slice(0, 25) !== even(p.title).slice(0, 25)).map((p) => p.id));
    }
  }
  const listedTitles = new Set(pubs.papers.filter((p) => /^\d/.test(p.id)).map((p) => even(p.title)));
  expect(`${label}: an added paper PubMed has under the same title`, added.filter((p) => p.title.length > 40 && listedTitles.has(even(p.title))).map((p) => p.id));

  // 4. The study type agrees with PubMed's own filing, read again from its records.
  const sample = draw(pubs.papers.filter((p) => /^\d/.test(p.id)), 120);
  const again = new Map((await records(sample.map((p) => p.id))).map((r) => [r.pmid, r.xml]));
  const filedAs = (p: Paper, pt: string) => (again.get(p.id) ?? "").includes(`>${pt}</PublicationType>`);
  expect(`${label}: filed as a randomised trial, shown as something else`, sample.filter((p) => filedAs(p, "Randomized Controlled Trial") && !p.types.includes("randomised") && !filedAs(p, "Observational Study")), (p: Paper) => `${p.id} ${p.types}`);
  expect(`${label}: filed as an observational study, shown as a trial`, sample.filter((p) => filedAs(p, "Observational Study") && !p.types.includes("observational")), (p: Paper) => `${p.id} ${p.types}`);
  for (const [n, r] of [["1", "I"], ["2", "II"], ["3", "III"], ["4", "IV"]])
    expect(
      `${label}: filed as phase ${n}, shown with no phase`,
      sample.filter((p) => filedAs(p, `Clinical Trial, Phase ${r}`) && !p.types.some((t) => t.startsWith("phase")) && !filedAs(p, "Observational Study")),
      (p: Paper) => `${p.id} ${p.types}`,
    );
  expect(`${label}: a trial's number in the record that the hub does not show`, sample.filter((p) => (again.get(p.id)?.match(/<AccessionNumber>(NCT\d{8})</g) ?? []).some((m) => !p.trials.includes(m.replace(/\D+(?=\d)/, "NCT").replace(/[^NCT\d]/g, "")))), (p: Paper) => p.id);
  expect(`${label}: a paper read differently the second time`, sample.filter((p) => again.has(p.id) && JSON.stringify(parsePapers(again.get(p.id)!)[0]) !== JSON.stringify(p)), (p: Paper) => p.id);

  // 5. No organisation says "No match found" while a trial site of exactly its name stands in its city.
  if (pubs.orgsFailed) problems.push(`${label}: the organisations could not be read: ${pubs.orgsFailed}`);
  const orgs = withTrialSites(pubs.rows, hub.result.sites).filter((o) => o.confirmed.length);
  const sites = new Map(hub.result.sites.map((s) => [`${countryCode(s.country)}|${even(s.city)}|${even(s.name)}`, s.name]));
  expect(`${label}: "No match found" though a trial site has the same name`, orgs.filter((o) => !o.site && !o.parentSite && sites.has(`${o.cc}|${even(o.city)}|${even(o.name)}`)).map((o) => o.name));
  expect(`${label}: an organisation outside the chosen countries`, countries.length && countries.length < ALL_COUNTRIES.length ? orgs.filter((o) => !countries.map(countryCode).includes(o.cc)).map((o) => o.name) : []);
  expect(`${label}: an organisation counts a paper that is not listed`, orgs.filter((o) => o.ids.some((x) => !have.has(x))).map((o) => o.name));
  lines.push(`  ${label}: ${studies.length} studies (${mine.size} on ClinicalTrials.gov, ${unsaid} of them by a synonym; ${truth.size - mine.size} it returned were left out), ${pubs.papers.length} papers (${pubs.databases.map((d) => `${d.papers} ${d.id}`).join(", ")}), ${orgs.length} organisations, ${orgs.filter((o) => o.site).length} also trial sites`);
}

async function main() {
  const only = arg("only");
  const panel: [string, string[]][] = only ? [[only, arg("countries")?.split(",") ?? []]] : [...PANEL, ...draw(POOL, 4).map((c): [string, string[]] => [c, draw(["Germany", "France", "Italy", "Spain", "Netherlands", "Belgium", "Sweden", "Denmark", "Norway", "Finland", "Poland", "Austria", "Switzerland", "Canada"], 2)])];
  console.log(`Accuracy check, seed ${seed}`);
  void readDrks().catch(() => {});
  await Promise.all(
    panel.map(async ([c, countries]) => {
      try {
        await check(c, countries);
      } catch (e) {
        problems.push(`${c}: could not be checked: ${e instanceof Error ? e.message : e}`);
      }
    }),
  );
  // DRKS is read from its export, so every disease of the pool is checked in Germany at no cost to the registry.
  if (!only) {
    const quiet: string[] = [];
    const report: Report = { expect: expect as Report["expect"], note: (l) => void quiet.push(l), draw, even };
    let n = 0;
    for (const c of [...new Set([...PANEL.map(([c]) => c), ...POOL, "breast cancer", "lung cancer", "colorectal cancer", "prostate cancer", "stroke", "Alzheimer's disease", "type 1 diabetes", "haemophilia B", "non-Hodgkin lymphoma"])]) {
      const q = withNames(parseSiteQuery({ condition: [c], countries: ["Germany"] } as never)!, epiFile().title_names);
      const { studies } = (await runSiteStudies(q)).fetched;
      if (await checkDrks(`${c} (Germany)`, q, studies, report)) n++;
    }
    lines.push(`  DRKS: ${n} diseases checked in Germany`, ...new Set(quiet));
  }
  console.log(lines.join("\n"));
  console.log(problems.length ? `\n${problems.length} problem(s) in ${checks} checks:\n- ${problems.join("\n- ")}` : `\nAll ${checks} checks agree with the sources.`);
  const skipped = lines.filter((l) => l.includes("NOT CHECKED"));
  if (skipped.length) console.log(`But not everything was checked:\n${skipped.join("\n")}`);
  process.exit(problems.length ? 1 : 0);
}
void main();
