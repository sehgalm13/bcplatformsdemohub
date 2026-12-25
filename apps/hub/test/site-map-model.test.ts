import assert from "node:assert/strict";
import { test } from "node:test";
import {
  askedRegion,
  COLOUR_BY,
  countryRegions,
  categoryCounts,
  categoryOf,
  countryTotals,
  institutionType,
  pointRegion,
  radiusFor,
  atlasItems, clusterCity, clusterPoints, fitLabels,
  spreadShared,
  strongestMark,
  type SiteMapPoint,
} from "../src/lib/site-map-model";
import type { Site } from "../src/lib/site-intel-model";

// Fictional institutions only.
const pt = (o: Partial<SiteMapPoint>): SiteMapPoint => ({
  key: o.name ?? "x",
  rank: 1,
  name: "Fictional Hospital",
  city: "Exampleville",
  country: "Germany",
  lat: 50,
  lon: 10,
  precision: "site",
  studies: 4,
  recruiting: 0,
  observational: 0,
  interventional: 0,
  recent: 0,
  papers: null,
  registries: ["ctgov"],
  partner: "",
  partnerText: "",
  types: [],
  ...o,
});

test("each colour lens puts an institution in one category", () => {
  assert.equal(categoryOf(pt({ partner: "member" }), "partners"), "member");
  assert.equal(categoryOf(pt({}), "partners"), "none");
  assert.equal(categoryOf(pt({ observational: 2, interventional: 0 }), "design"), "observational");
  assert.equal(categoryOf(pt({ observational: 0, interventional: 3 }), "design"), "interventional");
  assert.equal(categoryOf(pt({ observational: 1, interventional: 1 }), "design"), "both");
  // Studies whose type the registry does not give are not counted.
  assert.equal(categoryOf(pt({ observational: 0, interventional: 0, studies: 2 }), "design"), "unknown");
  assert.equal(categoryOf(pt({}), "none"), "all");
  // The user's choice of lenses, December 2026: no registries, recruiting or recent activity.
  assert.deepEqual(Object.keys(COLOUR_BY), ["partners", "design", "type", "none"]);
});

test("a region holds whole countries; a country picked outside it goes first", () => {
  const regions = countryRegions([
    { country: "Spain", lat: 40, lon: -4 },
    { country: "Spain", lat: 41, lon: 2 },
    { country: "Spain", lat: 28, lon: -16 }, // the Canary Islands
    { country: "Japan", lat: 35, lon: 139 },
    { country: "Israel", lat: 32, lon: 35 },
  ]);
  assert.deepEqual([...regions], [["Spain", "europe"], ["Japan", "apac"], ["Israel", ""]]);
  assert.equal(askedRegion("europe", "", regions), "europe");
  assert.equal(askedRegion("europe", "Spain", regions), "europe");
  assert.equal(askedRegion("europe", "Japan", regions), "world");
  assert.equal(askedRegion("nonsense", "", regions), "world");
  assert.equal(askedRegion("toString", "", regions), "world");
  assert.equal(askedRegion(undefined, "", regions), "world");
});

test("Wikidata types are read as a kind of institution; a university hospital is a hospital", () => {
  assert.equal(institutionType(["university hospital"]), "hospital");
  assert.equal(institutionType(["public university"]), "university");
  assert.equal(institutionType(["research institute"]), "research");
  assert.equal(institutionType(["foundation"]), "other");
  assert.equal(institutionType([]), "unknown");
});

test("counts per category in legend order, and regions", () => {
  const list = [pt({ name: "a", observational: 1, interventional: 0 }), pt({ name: "b", observational: 0, interventional: 2 }), pt({ name: "c", observational: 3, interventional: 0 })];
  // Every group stays in the legend, with 0 where no institution falls in it.
  assert.deepEqual(categoryCounts(list, "design").map((c) => [c.id, c.muted, c.n]), [["observational", false, 2], ["interventional", false, 1], ["both", false, 0], ["unknown", true, 0]]);
  assert.equal(categoryCounts([], "design").length, 4);
  assert.equal(pointRegion({ lat: 52, lon: 5 }), "europe");
  assert.equal(pointRegion({ lat: 40, lon: -75 }), "americas");
  assert.equal(pointRegion({ lat: 35, lon: 139 }), "apac");
  assert.equal(pointRegion({ lat: 0, lon: 20 }), "");
});

test("country totals count institutions and count the colour lens's categories", () => {
  const list = [
    pt({ name: "a", country: "Belgium", studies: 10, observational: 10, interventional: 0, lat: 50, lon: 4 }),
    pt({ name: "b", country: "Belgium", studies: 5, observational: 0, interventional: 5, lat: 51, lon: 5 }),
    pt({ name: "c", country: "Netherlands", studies: 30, recruiting: 2 }),
  ];
  const t = countryTotals(list, "design");
  assert.deepEqual(
    t.map((x) => [x.country, x.institutions]),
    [
      ["Belgium", 2],
      ["Netherlands", 1],
    ],
  );
  assert.deepEqual(t[0].cats, [
    { id: "observational", n: 1 },
    { id: "interventional", n: 1 },
  ]);
  assert.equal(t[0].lat, 50.5);
});

test("institutions that share a place are spread around it; others stay put", () => {
  const list = [pt({ lat: 52.37, lon: 4.9 }), pt({ lat: 52.37, lon: 4.9 }), pt({ lat: 52.37, lon: 4.9 }), pt({ lat: 51, lon: 4 })];
  const offs = spreadShared(list, [10, 4, 4, 4]);
  assert.deepEqual(offs[0], [0, 0], "the largest stays in the middle");
  assert.notDeepEqual(offs[1], offs[2]);
  assert.ok(Math.hypot(...offs[1]) > 0);
  assert.deepEqual(offs[3], [0, 0]);
  assert.equal(radiusFor(0, 0), 3);
  assert.equal(radiusFor(100, 100, 3, 16), 16);
  assert.equal(radiusFor(25, 100, 3, 16), 8);
});

test("sites become map points in table order; rows without a place are counted", () => {
  const site = (o: Partial<Site>): Site =>
    ({
      key: "k",
      name: "Fictional Clinic",
      variants: [],
      city: "Exampleville",
      country: "France",
      registries: ["ctgov", "isrctn"],
      geo: null,
      studies: [{}, {}],
      observational: 1,
      interventional: 1,
      recruitingHere: 1,
      recentStarts: 2,
      latestStart: "2025-01",
      sponsors: [],
      industry: 0,
      ...o,
    }) as unknown as Site;
  const r = atlasItems(
    [
      site({ key: "a", geo: { lat: 48, lon: 2 } }),
      site({ key: "b", variants: ["Klinik B"] }),
      site({ key: "c", ror: { id: "https://ror.org/0c", name: "C (ROR)", lat: 45, lon: 4 } as Site["ror"], wikidata: { qid: "Q1", types: ["hospital"], beds: { n: 1234, year: 2022 }, parents: [] } }),
    ],
    10,
    () => ({ partner: "direct", partnerText: "BC direct data partner" }),
  );
  // A row without a place stays in the list; only the map leaves it out.
  assert.equal(r.withoutPlace, 1);
  assert.deepEqual(
    r.items.map((p) => [p.key, p.rank, p.placed, p.precision, p.studies, p.recent]),
    [
      ["a", 1, true, "site", 2, 2],
      ["b", 2, false, "city", 2, 2],
      ["c", 3, true, "city", 2, 2],
    ],
  );
  assert.deepEqual([r.items[2].types, r.items[2].beds, r.items[2].qid, r.items[2].pick], [["hospital"], "1,234 beds (2022)", "Q1", "https://ror.org/0c"]);
  assert.deepEqual(r.items.map((p) => p.also.includes("ROR") || p.also === "Klinik B"), [false, true, true]);
  assert.equal(r.items[0].partner, "direct");
  assert.equal(atlasItems([site({ geo: { lat: 1, lon: 1 } })], 0, () => ({ partner: "", partnerText: "" })).items.length, 0);
});

test("institutions close together share a bubble, at the one with the most studies; every one is in exactly one", () => {
  const xy: [number, number][] = [[0, 0], [5, 0], [30, 0], [34, 0], [100, 100]];
  const c = clusterPoints(xy, [1, 9, 2, 1, 1], 10);
  assert.deepEqual(c.map((x) => [x.members, x.x]), [[[1, 0], 5], [[2, 3], 30], [[4], 100]]);
  // Zoomed in, they come apart; those at one place never do.
  assert.equal(clusterPoints(xy, [1, 9, 2, 1, 1], 2).length, 5);
  assert.equal(clusterPoints([[7, 7], [7, 7]], [1, 1], 0.001).length, 1);
  const many = Array.from({ length: 900 }, (_, i): [number, number] => [(i * 37) % 211, (i * 53) % 97]);
  const all = clusterPoints(many, many.map((_, i) => i % 7), 12).flatMap((x) => x.members).sort((a, b) => a - b);
  assert.deepEqual(all, many.map((_, i) => i));
  assert.equal(clusterCity(["Bern", "Zurich", "", "Zurich"]), "Zurich");
  assert.equal(clusterCity([""]), "");
});

test("map labels never cover a bubble or each other", () => {
  const b = (x: number, y: number, text: string) => ({ x, y, r: 10, text });
  // The second bubble stands where the first label would go to the right: it goes to the left.
  assert.deepEqual(fitLabels([b(100, 100, "Zurich"), b(140, 100, "Chur")], 9), [{ i: 0, side: "left" }, { i: 1, side: "right" }]);
  assert.deepEqual(fitLabels([b(100, 100, "Zurich"), b(140, 100, "Chur"), b(60, 100, "Bern")], 9).map((x) => x.i), [1, 2]);
  assert.equal(fitLabels([b(0, 0, "A"), b(500, 0, "B")], 1).length, 1);
  assert.equal(fitLabels([b(0, 0, "")], 5).length, 0);
});

test("the strongest partner mark wins; a network name inside a name is only a hint", () => {
  assert.deepEqual(
    strongestMark([
      { kind: "named", short: "Name includes" },
      { kind: "member", short: "Member of X" },
    ]),
    { partner: "member", partnerText: "Member of X" },
  );
  assert.deepEqual(strongestMark([{ kind: "named", short: "Name includes" }]), { partner: "hint", partnerText: "Name includes" });
  assert.deepEqual(strongestMark([]), { partner: "", partnerText: "" });
});
