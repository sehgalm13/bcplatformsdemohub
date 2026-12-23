import assert from "node:assert/strict";
import { test } from "node:test";
import {
  categoryCounts,
  categoryOf,
  countryTotals,
  institutionType,
  pointRegion,
  radiusFor,
  siteMapPoints,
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
  rwd: [],
  ...o,
});

test("each colour lens puts an institution in one category", () => {
  assert.equal(categoryOf(pt({ partner: "member" }), "partners"), "member");
  assert.equal(categoryOf(pt({}), "partners"), "none");
  assert.equal(categoryOf(pt({ recruiting: 2 }), "recruiting"), "yes");
  assert.equal(categoryOf(pt({ observational: 2, interventional: 0 }), "design"), "observational");
  assert.equal(categoryOf(pt({ observational: 0, interventional: 3 }), "design"), "interventional");
  assert.equal(categoryOf(pt({ observational: 1, interventional: 1 }), "design"), "both");
  // Studies whose type the registry does not give are not counted.
  assert.equal(categoryOf(pt({ observational: 0, interventional: 0, studies: 2 }), "design"), "unknown");
  assert.equal(categoryOf(pt({ recent: 1 }), "activity"), "recent");
  assert.equal(categoryOf(pt({ registries: ["ctgov", "ctis"] }), "registries"), "multi");
  assert.equal(categoryOf(pt({ registries: ["drks"] }), "registries"), "drks");
  assert.equal(categoryOf(pt({ rwd: ["ERN", "BBMRI-ERIC"] }), "rwd"), "holds");
  assert.equal(categoryOf(pt({ rwd: ["EMA studies", "EHDEN"] }), "rwd"), "studies");
  assert.equal(categoryOf(pt({ rwd: ["ERN"] }), "rwd"), "badge");
  assert.equal(categoryOf(pt({}), "rwd"), "none");
  assert.equal(categoryOf(pt({}), "none"), "all");
});

test("Wikidata types are read as a kind of institution; a university hospital is a hospital", () => {
  assert.equal(institutionType(["university hospital"]), "hospital");
  assert.equal(institutionType(["public university"]), "university");
  assert.equal(institutionType(["research institute"]), "research");
  assert.equal(institutionType(["foundation"]), "other");
  assert.equal(institutionType([]), "unknown");
});

test("counts per category in legend order, and regions", () => {
  const list = [pt({ name: "a", recruiting: 1 }), pt({ name: "b" }), pt({ name: "c", recruiting: 3 })];
  assert.deepEqual(categoryCounts(list, "recruiting"), [
    { id: "yes", label: "Recruiting now", muted: false, n: 2 },
    { id: "no", label: "Not recruiting now", muted: true, n: 1 },
  ]);
  // Every group stays in the legend, with 0 where no institution falls in it.
  assert.deepEqual(
    categoryCounts([pt({ name: "a", recruiting: 1 })], "recruiting").map((c) => [c.id, c.n]),
    [["yes", 1], ["no", 0]],
  );
  assert.equal(categoryCounts([], "design").length, 4);
  assert.equal(pointRegion({ lat: 52, lon: 5 }), "europe");
  assert.equal(pointRegion({ lat: 40, lon: -75 }), "americas");
  assert.equal(pointRegion({ lat: 35, lon: 139 }), "apac");
  assert.equal(pointRegion({ lat: 0, lon: 20 }), "");
});

test("country totals count institutions and count the colour lens's categories", () => {
  const list = [
    pt({ name: "a", country: "Belgium", studies: 10, recruiting: 1, lat: 50, lon: 4 }),
    pt({ name: "b", country: "Belgium", studies: 5, lat: 51, lon: 5 }),
    pt({ name: "c", country: "Netherlands", studies: 30, recruiting: 2 }),
  ];
  const t = countryTotals(list, "recruiting");
  assert.deepEqual(
    t.map((x) => [x.country, x.institutions]),
    [
      ["Belgium", 2],
      ["Netherlands", 1],
    ],
  );
  assert.deepEqual(t[0].cats, [
    { id: "yes", n: 1 },
    { id: "no", n: 1 },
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
  const r = siteMapPoints(
    [site({ key: "a", geo: { lat: 48, lon: 2 } }), site({ key: "b" }), site({ key: "c", ror: { lat: 45, lon: 4 } as Site["ror"], wikidata: { qid: "Q1", types: ["hospital"], beds: null, parents: [] } })],
    10,
    () => ({ partner: "direct", partnerText: "BC direct data partner", rwd: ["ERN"] }),
  );
  assert.equal(r.withoutPlace, 1);
  assert.deepEqual(
    r.points.map((p) => [p.key, p.rank, p.precision, p.studies, p.recent]),
    [
      ["a", 1, "site", 2, 2],
      ["c", 3, "city", 2, 2],
    ],
  );
  assert.deepEqual(r.points[1].types, ["hospital"]);
  assert.equal(r.points[0].partner, "direct");
  assert.equal(siteMapPoints([site({ geo: { lat: 1, lon: 1 } })], 0, () => ({ partner: "", partnerText: "", rwd: [] })).points.length, 0);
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
