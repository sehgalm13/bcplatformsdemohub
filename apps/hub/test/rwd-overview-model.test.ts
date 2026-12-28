import assert from "node:assert/strict";
import { test } from "node:test";
import type { BbmriRow } from "../src/lib/bbmri-model";
import type { StudyRow } from "../src/lib/ema-studies-model";
import type { ErdriRow } from "../src/lib/erdri-model";
import type { HriRow } from "../src/lib/hri-model";
import type { RwdRow } from "../src/lib/rwd-model";
import {
  fromBbmriRows,
  fromEmaRows,
  fromErdriRows,
  fromHriRows,
  fromStudyRows,
  inScope,
  overviewCsv,
  overviewInstitutions,
  overviewSummary,
  OverviewQueryError,
  parseOverviewQuery,
  sourceCard,
  sourceDef,
  tabParams,
  type OverviewQuery,
} from "../src/lib/rwd-overview-model";

const UH = { id: "https://ror.org/0exampl01", name: "University Hospital Example (fictional)", city: "Exampleburg", score: 1 };
const q = (o: Partial<OverviewQuery> = {}): OverviewQuery => ({ condition: "lung cancer", countries: ["Germany"], weak: false, holdersOnly: false, ...o });

/** Fictional rows in the shape each source's search returns (only the fields the overview reads). */
const EMA = [
  { id: "1", name: "Example Lung Registry (fictional)", acronym: "ELR", holder: "Uniklinik Example", holderId: "h:uniklinik-example", holderRor: UH, countries: ["Germany"], match: "disease", population: 5000, populationIsMin: false },
  { id: "2", name: "Example EHR database (fictional)", acronym: "", holder: "Example Data GmbH", holderId: "h:example-data", holderRor: null, countries: ["Germany", "France"], match: "general", population: null, populationIsMin: false },
] as unknown as RwdRow[];
const STUDIES = [
  { id: "s1", title: "Lung cancer outcomes (fictional)", institutions: ["Uniklinik Example", "Example CRO (fictional)"], match: "named", subjects: 300 },
  { id: "s2", title: "Mentions lung cancer (fictional)", institutions: ["Uniklinik Example"], match: "description", subjects: null },
] as unknown as StudyRow[];
const BBMRI = [
  { id: "c1", name: "Lung tumour collection (fictional)", biobank: "Example Biobank", biobankId: "bbmri-eric:ID:DE_X", ror: UH, country: "Germany", match: "named", samples: 1200, donors: null },
  { id: "c2", name: "All diseases (fictional)", biobank: "Example Biobank", biobankId: "bbmri-eric:ID:DE_X", ror: UH, country: "Germany", match: "broad", samples: null, donors: 50 },
] as unknown as BbmriRow[];
const ERDRI = [{ id: "r1", name: "Rare lung registry (fictional)", acronym: "RLR", institution: "", facility: "", holderId: "", holderRor: null, country: "Germany", match: "orpha", cases: 40 }] as unknown as ErdriRow[];
const HRI = [
  { id: "d1", title: "Dutch cohort (fictional)", holder: "", holderSite: "", holderId: "", holderRor: null, match: "named", individuals: null },
  { id: "d2", title: "Dutch registry (fictional)", holder: "Example UMC (fictional)", holderSite: "", holderId: "n:example-umc", holderRor: null, match: "named", individuals: 900 },
] as unknown as HriRow[];

test("the query: condition, countries from the known list, weaker matches switch", () => {
  assert.deepEqual(parseOverviewQuery({ condition: " lung cancer ", countries: ["Germany", "France"], weak: "1" }), { condition: "lung cancer", countries: ["Germany", "France"], weak: true, holdersOnly: false });
  assert.deepEqual(parseOverviewQuery({ holders: "1" }), { condition: "", countries: [], weak: false, holdersOnly: true });
  assert.throws(() => parseOverviewQuery({ countries: "Atlantis" }), OverviewQueryError);
  assert.throws(() => parseOverviewQuery({ condition: "<b>" }), OverviewQueryError);
});

test("each source's tab link carries the same search; national catalogues have no countries; ERN and EHDEN no condition", () => {
  const query = q({ countries: ["Germany", "France"] });
  assert.equal(tabParams("ema", query), "mode=rwd&go=1&condition=lung+cancer&countries=Germany&countries=France");
  assert.equal(tabParams("emaStudies", query, { inst: "i:x" }), "mode=rwd&view=studies&go=1&condition=lung+cancer&countries=Germany&countries=France&inst=i%3Ax");
  assert.equal(tabParams("hdhfr", query), "mode=rwd&cat=hdhfr&go=1&condition=lung+cancer&countries=Germany&countries=France");
  assert.equal(tabParams("bbmri", query, { biobank: "bbmri-eric:ID:DE_X" }), "mode=rwd&cat=bbmri&go=1&condition=lung+cancer&countries=Germany&countries=France&biobank=bbmri-eric%3AID%3ADE_X");
  assert.equal(tabParams("ern", query), "mode=rwd&cat=ern&go=1&condition=lung+cancer&countries=Germany&countries=France", "a list without a condition carries the search back to the other tabs");
  // A national catalogue is searched only when its country is chosen, or none is.
  assert.equal(inScope(sourceDef("hdhfr"), query), true);
  assert.equal(inScope(sourceDef("hri"), query), false);
  assert.equal(inScope(sourceDef("hri"), q({ countries: [] })), true);
  assert.equal(inScope(sourceDef("bbmri"), query), true);
});

test("records keep each source's match wording; strong and weaker apart; cards count and order them", () => {
  const ema = fromEmaRows(EMA);
  assert.deepEqual(ema.records.map((r) => [r.title, r.kind.strong, r.size]), [["Example Lung Registry (fictional) (ELR)", true, "5,000 people"], ["Example EHR database (fictional)", false, ""]]);
  assert.equal(ema.links[1].country, "", "a source covering two countries does not say where its holder is");
  const card = sourceCard(sourceDef("ema"), q(), { status: "ok", records: ema.records, asOf: "2026-12-01T00:00:00Z" });
  assert.deepEqual([card.strong, card.weak, card.kinds.map((k) => [k.kind.key, k.n])], [1, 1, [["disease", 1], ["general", 1]]]);
  assert.deepEqual(card.top.map((r) => r.id), ["1"], "strong records first");
  assert.equal(card.href, "/sites?mode=rwd&go=1&condition=lung+cancer&countries=Germany");
  assert.equal(card.asOfWord, "uploaded");
  // BBMRI's own wording; broad is weaker.
  const b = sourceCard(sourceDef("bbmri"), q(), { status: "ok", records: fromBbmriRows(BBMRI).records });
  assert.deepEqual(b.kinds.map((k) => [k.kind.label, k.n]), [["Name or list it (name, diagnosis or ICD-10 category)", 1], ["Broad collections (over 50 diagnoses)", 1]]);
  // Without a condition every record counts, as on the tabs.
  assert.equal(sourceCard(sourceDef("hri"), q({ condition: "" }), { status: "ok", records: fromHriRows(HRI.map((r) => ({ ...r, match: "any" }))).records }).strong, 2);
  // ERN and EHDEN: a total, never evidence.
  const ern = sourceCard(sourceDef("ern"), q(), { status: "ok", total: 7 });
  assert.deepEqual([ern.total, ern.strong, ern.kinds.length], [7, 0, 0]);
});

test("studies: one record per study, one holder link per institution conducting it, matched through the studies' ROR map", () => {
  const s = fromStudyRows(STUDIES, { "i:uniklinik-example": UH, "i:example-cro-fictional": null });
  assert.equal(s.records.length, 2);
  assert.deepEqual(s.links.map((l) => [l.recordId, l.holderKey, l.ror?.id ?? null, l.strong]), [
    ["s1", "i:uniklinik-example", UH.id, true],
    ["s1", "i:example-cro-fictional", null, true],
    ["s2", "i:uniklinik-example", UH.id, false],
  ]);
});

test("institutions: combined across sources only through ROR; each record once; weaker matches counted only when asked; ranked by sources", () => {
  const links = [
    ...fromEmaRows(EMA).links,
    ...fromStudyRows(STUDIES, { "i:uniklinik-example": UH }).links,
    ...fromBbmriRows(BBMRI).links,
    ...fromErdriRows(ERDRI).links,
    ...fromHriRows(HRI).links,
  ];
  const ern = new Map([[UH.id, { hospital: "Example UH", hospitalId: "n:1", members: [{ network: "EURACAN", type: "Full Member", coordinator: false, since: "2017-01-01" }] }]]);
  const rows = overviewInstitutions(links, q(), { ern });
  // The ROR-matched hospital combines EMA, studies and BBMRI; the CRO and the Dutch UMC stay apart; the ERDRI
  // registry without a holder and the EHR database (general source only) are not rows.
  assert.deepEqual(rows.map((r) => [r.name, r.sourceCount, r.strong, r.weak]), [
    ["University Hospital Example (fictional)", 3, 3, 2],
    ["Example CRO (fictional)", 1, 1, 0],
    ["Example UMC (fictional)", 1, 1, 0],
  ]);
  const uh = rows[0];
  assert.deepEqual(uh.listedAs, ["Uniklinik Example", "Example Biobank"]);
  assert.deepEqual(uh.countries, ["Germany"]);
  assert.equal(uh.ern?.members[0].network, "EURACAN");
  const bb = uh.sources.find((s) => s.source === "bbmri")!;
  assert.deepEqual([bb.strong, bb.weak, bb.holders[0].n, bb.holders[0].href], [1, 1, 2, "/sites?mode=rwd&cat=bbmri&go=1&condition=lung+cancer&countries=Germany&biobank=bbmri-eric%3AID%3ADE_X"]);
  const st = uh.sources.find((s) => s.source === "emaStudies")!;
  assert.deepEqual([st.strong, st.weak], [1, 1]);
  assert.equal(rows[1].ror, null);
  assert.deepEqual(rows.map((r) => r.studiesOnly), [false, true, false]);
  // Data holders only: the CRO, which only conducted a study, is left out.
  assert.deepEqual(overviewInstitutions(links, q({ holdersOnly: true })).map((r) => r.name), ["University Hospital Example (fictional)", "Example UMC (fictional)"]);
  // Counting weaker matches adds the EHR database's holder.
  const all = overviewInstitutions(links, q({ weak: true }));
  assert.ok(all.some((r) => r.name === "Example Data GmbH" && r.sourceCount === 1));
});

test("the summary is a fixed template over the numbers: strong per kind, institutions, weaker apart, sources not searched or missing", () => {
  const ema = fromEmaRows(EMA);
  const cards = [
    sourceCard(sourceDef("ema"), q(), { status: "ok", records: ema.records }),
    sourceCard(sourceDef("emaStudies"), q(), { status: "ok", records: fromStudyRows(STUDIES, {}).records }),
    sourceCard(sourceDef("hdruk"), q(), { status: "out-of-scope" }),
    sourceCard(sourceDef("hdhfr"), q(), { status: "out-of-scope" }),
    sourceCard(sourceDef("hri"), q(), { status: "out-of-scope" }),
    sourceCard(sourceDef("bbmri"), q(), { status: "loading", note: "Being read" }),
    sourceCard(sourceDef("erdri"), q(), { status: "ok", records: fromErdriRows(ERDRI).records }),
    sourceCard(sourceDef("ern"), q(), { status: "ok", total: 7 }),
  ];
  const inst = overviewInstitutions([...ema.links, ...fromStudyRows(STUDIES, { "i:uniklinik-example": UH }).links], q());
  const s = overviewSummary(q(), cards, inst);
  assert.equal(s.headline, "For lung cancer in Germany: 1 data source or dataset, 1 real-world study and 1 rare disease registry name or list it.");
  assert.deepEqual(s.points, [
    "2 institutions hold or conducted at least one of them; 1 appears in two or more sources.",
    "2 weaker matches (general sources, description only, broad or a related ICD-10 block) are not counted above.",
    "7 member hospitals (ERN) in Germany: shown as badges on institutions, as they say nothing about lung cancer.",
    "Not searched because their country is not chosen: HDR UK, French catalogue and Health-RI.",
    "Not available right now: BBMRI-ERIC (see the source cards).",
  ]);
  const none = overviewSummary(q({ condition: "" }), cards, inst);
  assert.match(none.headline, /^In Germany, the hub's copies hold /);
  // Beside the source cards, what the cards say is not said again.
  const beside = overviewSummary(q(), cards, inst, { withCards: true });
  // The page's title line names the condition and the countries.
  assert.equal(beside.headline, "1 data source or dataset, 1 real-world study and 1 rare disease registry name or list it.");
  assert.deepEqual(beside.points, ["1 institution appears in two or more sources.", s.points[1]], "their number stands in the line above");
});

test("beside the source cards, the per-source figures are left out of the headline", () => {
  const two = [
    sourceCard(sourceDef("ema"), q(), { status: "ok", records: fromEmaRows(EMA).records }),
    sourceCard(sourceDef("hdruk"), q({ countries: [] }), { status: "ok", records: fromEmaRows(EMA).records }),
  ];
  assert.match(overviewSummary(q(), two, []).headline, /\(EMA data sources \d+, HDR UK \d+\)/);
  assert.doesNotMatch(overviewSummary(q(), two, [], { withCards: true }).headline, /\(EMA data sources/);
});

test("the CSV: one row per institution with strong and weaker counts per source, badges, and source lines", () => {
  const ern = new Map([[UH.id, { hospital: "Example UH", hospitalId: "n:1", members: [{ network: "EURACAN", type: "Full Member", coordinator: false, since: "" }] }]]);
  const inst = overviewInstitutions([...fromEmaRows(EMA).links, ...fromBbmriRows(BBMRI).links], q(), { ern, ehden: new Map([[UH.id, ["=Example partner"]]]) });
  const csv = overviewCsv(q(), [sourceCard(sourceDef("ema"), q(), { status: "ok", records: fromEmaRows(EMA).records })], inst, { sourceLines: ["Test source line"] });
  assert.match(csv, /^Real public catalogue and directory metadata/);
  assert.match(csv, /Source: Test source line/);
  assert.match(csv, /Institution,ROR ID,City,/);
  assert.match(csv, /University Hospital Example \(fictional\),https:\/\/ror\.org\/0exampl01,Exampleburg,Germany,Example Biobank; Uniklinik Example,2,,2,1,1,0,(,){8}1,1,,,EURACAN \(Full Member\)/);
  assert.match(csv, /EURACAN \(Full Member\)/);
  assert.match(csv, /,'=Example partner\n/, "formula-like text is neutralised");
});

test("the table's own filters: sources (all of them), name words, sort, one institution", async () => {
  const { filterInstitutions, parseTableFilter } = await import("../src/lib/rwd-overview-model");
  const links = [...fromEmaRows(EMA).links, ...fromStudyRows(STUDIES, { "i:uniklinik-example": UH }).links, ...fromBbmriRows(BBMRI).links, ...fromHriRows(HRI).links];
  const rows = overviewInstitutions(links, q());
  const names = (f: Record<string, string | string[]>) => filterInstitutions(rows, parseTableFilter(f), q()).map((r) => r.name);
  assert.deepEqual(names({}), ["University Hospital Example (fictional)", "Example CRO (fictional)", "Example UMC (fictional)"]);
  assert.deepEqual(names({ src: ["bbmri", "emaStudies"] }), ["University Hospital Example (fictional)"]);
  assert.deepEqual(names({ src: "emaStudies" }), ["University Hospital Example (fictional)", "Example CRO (fictional)"]);
  assert.deepEqual(names({ find: "uniklinik" }), ["University Hospital Example (fictional)"], "the names the sources use count");
  assert.deepEqual(names({ find: "netherlands" }), ["Example UMC (fictional)"]);
  assert.deepEqual(names({ sort: "name" }), ["Example CRO (fictional)", "Example UMC (fictional)", "University Hospital Example (fictional)"]);
  assert.deepEqual(names({ country: "Netherlands" }), ["Example UMC (fictional)"]);
  assert.equal(names({ sort: "studies" })[2], "Example UMC (fictional)", "it conducted none");
  assert.deepEqual(parseTableFilter({ src: ["bbmri", "nonsense"], sort: "bogus" }), { sources: ["bbmri"], find: "", country: "", sort: "sources" });
});


test("on the map: data held and studies conducted apart, places never guessed, one filter for map, table and CSV", async () => {
  const { chosenInstitutions, dataItems, DATA_LOOK } = await import("../src/lib/rwd-map-model");
  const links = [...fromEmaRows(EMA).links, ...fromStudyRows(STUDIES, { "i:uniklinik-example": UH }).links, ...fromBbmriRows(BBMRI).links, ...fromHriRows(HRI).links];
  const rows = overviewInstitutions(links, q()).map((i) => (i.ror ? { ...i, place: { lat: 50, lon: 9 } } : i));
  const c = chosenInstitutions(rows, {}, q());
  assert.equal(c.filtered, false);
  const { items, withoutPlace } = dataItems(c.rows, 10, false, () => [], c.regions);
  const uni = items.find((x) => x.name.startsWith("University Hospital"))!;
  const cro = items.find((x) => x.name.startsWith("Example CRO"))!;
  assert.equal(uni.held, uni.kinds.dataset + uni.kinds.biobank + uni.kinds.registry);
  assert.equal(uni.held + uni.conducted, uni.sources.reduce((a, s) => a + s.n, 0));
  assert.ok(uni.conducted > 0 && uni.held > 0);
  assert.deepEqual(DATA_LOOK.told!(uni).map((x) => x.n), [uni.held, uni.conducted], "never one number");
  assert.equal(DATA_LOOK.of(uni, "evidence"), "both");
  assert.equal(DATA_LOOK.of(uni, "kind"), "several");
  assert.equal(DATA_LOOK.of(cro, "evidence"), "conducted");
  assert.equal(cro.held, 0);
  assert.equal(cro.placed, false);
  assert.equal(cro.region, "");
  assert.equal(withoutPlace, items.filter((x) => !x.placed).length);
  // Every category an institution can get is in the legend.
  for (const [by, lens] of Object.entries(DATA_LOOK.lenses)) for (const x of items) assert.ok(lens.cats.some((k) => k.id === DATA_LOOK.of(x, by)), by);
  // A region keeps only what lies in it; one without a place is in the world view only.
  const europe = chosenInstitutions(rows, { region: "europe" }, q());
  assert.deepEqual(europe.rows.map((r) => r.key), rows.filter((r) => c.regions.get(r.key) === "europe").map((r) => r.key));
  assert.equal(europe.filtered, true);
  assert.equal(chosenInstitutions(rows, { partners: "1" }, q()).rows.length, rows.length, "without partner lists nothing is filtered");
  assert.deepEqual(chosenInstitutions(rows, { partners: "1" }, q(), (i) => i.key === cro.key).rows.map((r) => r.key), [cro.key]);
});
