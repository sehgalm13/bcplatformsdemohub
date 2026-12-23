import assert from "node:assert/strict";
import { test } from "node:test";
import { buildDirectory, byCountry, directoryCsv, directoryHref, networkGroups, parseDirectoryQuery, type DirectoryPartner } from "../src/lib/partner-directory-model";
import type { NetworkMember } from "../src/lib/partner-match-model";

// Fictional names only.
const p = (name: string, country: string, list: string, more: Partial<DirectoryPartner> = {}): DirectoryPartner => ({
  id: name, name, country, setting: "", dataModel: "", dataPeriod: "", refresh: "", accessRoute: "", list, studies: [], ...more,
});
const m = (network: string, name: string, town: string, country: string, kind = "Hospital"): NetworkMember => ({
  network, name, town, country, kind, source: "https://www.exampla.example/a", readOn: "2026-12-23",
});

const partners = [
  p("Nordstadt Universitätsklinikum", "Germany", "direct", { dataModel: "OMOP", setting: "Hospital" }),
  p("Lacville Cancer Centre", "France", "direct"),
  p("Second Nordstadt Clinic", "Germany", "direct", { studies: [{ id: "s1", title: "Study A (fictional)" }] }),
  p("EXAMPLA HEALTH GROUP", "Germany", "network"),
  p("Hand Added Registry", "Spain", "", { studies: [{ id: "s2", title: "Study B (fictional)" }] }),
];
const members = [
  m("Exampla Health Group", "Exampla Klinik Nordstadt", "Nordstadt", "Germany"),
  m("Exampla Health Group", "Clinique du Lac", "Lacville", "France", "Private hospital"),
  m("Exampla Health Groop", "Clinique Typo", "Montval", "France"),
  m("Unlisted Care Network", "", "", "Italy", "No member list published"),
];

test("networkGroups: the Unify row and the members file's rows join, a one-letter spelling included; unnamed rows are notes", () => {
  const g = networkGroups(partners, members);
  assert.equal(g.length, 2);
  const ex = g.find((x) => x.partner)!;
  assert.equal(ex.name, "EXAMPLA HEALTH GROUP");
  assert.equal(ex.members.length, 3);
  assert.deepEqual(ex.alsoNamed.sort(), ["Exampla Health Group", "Exampla Health Groop"].sort());
  assert.deepEqual(ex.countries, ["France", "Germany"]);
  const un = g.find((x) => !x.partner)!;
  assert.equal(un.members.length, 0);
  assert.equal(un.notes.length, 1);
  assert.deepEqual(un.countries, ["Italy"]);
});

test("buildDirectory: totals, filters by words (accents evened out), country and what to show", () => {
  const all = buildDirectory(partners, members, parseDirectoryQuery({}));
  assert.deepEqual(all.totals, { direct: 3, directCountries: 2, networks: 2, members: 3, hand: 1 });
  assert.deepEqual(all.fields, ["setting", "dataModel"]);
  assert.ok(all.countries.includes("Italy") && all.countries.includes("Spain"));

  const words = buildDirectory(partners, members, parseDirectoryQuery({ q: "universitatsklinikum" }));
  assert.deepEqual(words.direct.map((x) => x.name), ["Nordstadt Universitätsklinikum"]);
  assert.equal(words.networks.length, 0);

  const omop = buildDirectory(partners, members, parseDirectoryQuery({ q: "omop" }));
  assert.equal(omop.direct.length, 1);

  // A member's name brings its network, with only the matching members shown.
  const lac = buildDirectory(partners, members, parseDirectoryQuery({ q: "clinique du lac" }));
  assert.equal(lac.networks.length, 1);
  assert.equal(lac.networks[0].matchedNetwork, false);
  assert.deepEqual(lac.networks[0].shownMembers.map((x) => x.name), ["Clinique du Lac"]);

  // The network's own name shows every member.
  const net = buildDirectory(partners, members, parseDirectoryQuery({ q: "exampla" }));
  assert.equal(net.networks[0].shownMembers.length, 3);

  const fr = buildDirectory(partners, members, parseDirectoryQuery({ country: "France" }));
  assert.deepEqual(fr.direct.map((x) => x.name), ["Lacville Cancer Centre"]);
  assert.deepEqual(fr.networks[0].shownMembers.map((x) => x.town), ["Lacville", "Montval"]);

  const hand = buildDirectory(partners, members, parseDirectoryQuery({ show: "hand" }));
  assert.equal(hand.direct.length, 0);
  assert.equal(hand.networks.length, 0);
  assert.deepEqual(hand.hand.map((x) => x.name), ["Hand Added Registry"]);

  assert.equal(parseDirectoryQuery({ show: "bogus" }).show, "all");
});

test("byCountry: most first", () => {
  assert.deepEqual(byCountry(partners.filter((x) => x.list === "direct")), [
    { country: "Germany", n: 2 },
    { country: "France", n: 1 },
  ]);
});

test("directoryCsv: a section per list, sources stated, formula-safe", () => {
  const d = buildDirectory([...partners, p("=HYPERLINK(1)", "Germany", "direct")], members, parseDirectoryQuery({}));
  const csv = directoryCsv(d, { query: "Everything", lines: ["Direct data partners: uploaded on 2026-12-23."] });
  assert.match(csv, /^BC Platforms data partners \(internal\)/);
  assert.match(csv, /\nDirect data partners\nName,Country,Setting,Data model,Feasibility studies\n/);
  assert.match(csv, /Second Nordstadt Clinic,Germany,,,Study A \(fictional\)/);
  assert.match(csv, /EXAMPLA HEALTH GROUP,yes,Clinique du Lac,Lacville,France,Private hospital,https:\/\/www\.exampla\.example\/a,2026-12-23/);
  assert.match(csv, /Unlisted Care Network,no,,,Italy,No member list published/);
  assert.match(csv, /In feasibility studies, not in the lists/);
  assert.match(csv, /'=HYPERLINK\(1\)/);
});

test("directoryHref keeps the search", () => {
  assert.equal(directoryHref(parseDirectoryQuery({})), "/partners");
  assert.equal(directoryHref(parseDirectoryQuery({ q: "lac" }), { show: "direct" }, "/partners/export"), "/partners/export?q=lac&show=direct");
});

test("countryNames: one spelling per country, capitals only when nothing else", async () => {
  const { countryNames, buildDirectory } = await import("../src/lib/partner-directory-model");
  const n = countryNames(["GERMANY", "Germany", "CZECH REPUBLIC", "UK"]);
  assert.equal(n.size, 3);
  assert.ok([...n.values()].includes("Germany"));
  assert.ok([...n.values()].includes("Czech Republic"));
  assert.ok([...n.values()].includes("UK"));
  const p = (name: string, country: string) => ({ id: name, name, country, setting: "", dataModel: "", dataPeriod: "", refresh: "", accessRoute: "", notes: "", list: "direct", studies: [] });
  const d = buildDirectory([p("Exampla Klinik", "GERMANY")], [{ network: "Exampla Net", name: "Exampla Haus", town: "", country: "Germany", kind: "", source: "", readOn: "" }], { q: "", country: "GERMANY", show: "all" });
  assert.deepEqual(d.countries, ["Germany"]);
  assert.equal(d.country, "Germany");
  assert.equal(d.direct.length, 1);
});
