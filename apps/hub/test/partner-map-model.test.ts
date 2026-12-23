import assert from "node:assert/strict";
import { test } from "node:test";
import { byMapCountry, featureKey, mapItems, networkOrder, sunflower } from "../src/lib/partner-map-model";
import type { DirectoryPartner } from "../src/lib/partner-directory-model";
import type { NetworkMember } from "../src/lib/partner-match-model";

// Fictional names only.
const p = (name: string, country: string, list: string): DirectoryPartner => ({
  id: name, name, country, setting: "hospital", dataModel: "", dataPeriod: "", refresh: "", accessRoute: "", list, studies: [],
});
const m = (network: string, name: string, town: string, country: string): NetworkMember => ({ network, name, town, country, kind: "Clinic", source: "", readOn: "" });

test("mapItems: direct partners, named members, networks without members; nothing from studies only", () => {
  const items = mapItems(
    [p("Exampla Klinik", "GERMANY", "direct"), p("Exampla Net", "Germany", "network"), p("Quietnet", "France", "network"), p("Hand Added", "Spain", "")],
    [m("Exampla Net", "Exampla Haus", "Musterburg", "Germany"), m("Exampla Net", "Exampla Haus", "Musterburg", "Germany"), m("Exampla Net", "", "Otherton", "Germany")],
  );
  assert.deepEqual(items.map((i) => [i.kind, i.name, i.ckey]), [
    ["direct", "Exampla Klinik", "germany"],
    ["member", "Exampla Haus", "germany"],
    ["network", "Quietnet", "france"],
  ]);
  assert.equal(items[1].network, "Exampla Net");
});

test("featureKey matches the files' spellings of the map's names", () => {
  assert.equal(featureKey("United States of America"), featureKey("United States"));
  assert.equal(featureKey("Czechia"), featureKey("Czech Republic"));
  assert.equal(featureKey("United Kingdom"), featureKey("UK"));
});

test("sunflower: first dot at the centre, the rest spread and never on top of each other", () => {
  const s = sunflower(60, 10);
  assert.deepEqual(s[0], [0, 0]);
  for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) assert.ok(Math.hypot(s[i][0] - s[j][0], s[i][1] - s[j][1]) > 5, `${i},${j}`);
});

test("byMapCountry and networkOrder", () => {
  const items = mapItems([p("B Klinik", "Germany", "direct"), p("A Klinik", "Germany", "direct")], [m("Big Net", "X", "", "Germany"), m("Big Net", "Y", "", "France"), m("Small Net", "Z", "", "Germany")]);
  assert.deepEqual(byMapCountry(items).get("germany")!.map((i) => i.name), ["A Klinik", "B Klinik", "X", "Z"]);
  assert.deepEqual(networkOrder(items), ["Big Net", "Small Net"]);
});

test("relax: overlapping circles move apart, a lone one stays", async () => {
  const { relax } = await import("../src/lib/partner-map-model");
  const out = relax([{ x: 100, y: 100, r: 10 }, { x: 104, y: 100, r: 10 }, { x: 400, y: 400, r: 5 }], 2);
  assert.ok(Math.hypot(out[0][0] - out[1][0], out[0][1] - out[1][1]) >= 21.5);
  assert.deepEqual(out[2].map(Math.round), [400, 400]);
});

test("regionOf: the region buttons' regions from a country's centre", async () => {
  const { regionOf } = await import("../src/lib/partner-map-model");
  assert.equal(regionOf([-98, 39]), "americas"); // United States
  assert.equal(regionOf([-53, -10]), "americas"); // Brazil
  assert.equal(regionOf([10, 51]), "europe"); // Germany
  assert.equal(regionOf([-8, 39.5]), "europe"); // Portugal
  assert.equal(regionOf([43.5, 42]), "europe"); // Georgia
  assert.equal(regionOf([138, 37]), "apac"); // Japan
  assert.equal(regionOf([134, -25]), "apac"); // Australia
  assert.equal(regionOf([79, 22]), "apac"); // India
  assert.equal(regionOf([35, 31]), ""); // Israel: world view only
});
