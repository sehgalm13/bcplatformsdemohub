import assert from "node:assert/strict";
import { test } from "node:test";
import { repairMojibake } from "../src/lib/partner-import-model";
import { MembersImportError, buildPartnerIndex, importMembers, looseSame, membersMessage, onLists, partnerMarks, siteMarks, sortMarks } from "../src/lib/partner-match-model";

// Fictional names only.
const membersCsv = [
  "Network,Member as named by the source,Town,Country,Kind (as the source says),Source page,Read on",
  "Exampla Health Group,Exampla Klinik Nordstadt,Nordstadt,Germany,Hospital,https://www.exampla.example/nordstadt,2026-12-23",
  "Exampla Health Group,Clinique du Lac,Lacville,France,Private hospital,https://www.exampla.example/lac,2026-12-23",
  "Exampla Health Group,Clinique du Lac,Montval,France,Private hospital,https://www.exampla.example/lac2,2026-12-23",
  "Exampla Health Group,Polyclinique Unique,,France,Clinic,https://www.exampla.example/unique,2026-12-23",
  "Kooperativní Lymfomová Skupina,,Ústí nad Labem,Czech Republic,Collaborating centre (town only),https://lymphoma.example/map,2026-12-23",
  "Kooperativní Lymfomová Skupina,Fakultní nemocnice Exampleov,Exampleov,Czech Republic,Centre,https://lymphoma.example/map,2026-12-23",
  "Quiet Network,,,France,No public member list,,2026-12-23",
  "Exampla Health Group,Contact jane@example.org,Nordstadt,Germany,Hospital,,2026-12-23",
].join("\n");

test("members file: columns by name, rows without a member kept but counted, a row whose member is an email dropped whole", () => {
  const imp = importMembers(membersCsv);
  assert.equal(imp.used.name, "Member as named by the source");
  assert.equal(imp.used.kind, "Kind (as the source says)");
  assert.equal(imp.members.length, 7);
  assert.equal(imp.unnamed, 2); // the town-only row and the network-only row; the email row is dropped
  assert.ok(!imp.members.some((m) => m.network === "Exampla Health Group" && !m.name));
  assert.ok(!JSON.stringify(imp.members).includes("jane@example.org"));
  const msg = membersMessage({ at: "2026-12-23T00:00:00Z", by: "admin", file: "m.csv", members: 8, unnamed: 3, networks: ["Exampla Health Group", "Kooperativní Lymfomová Skupina", "Quiet Network"], used: {}, ignored: [] });
  assert.match(msg, /5 named members of 3 networks/);
  assert.throws(() => importMembers("Name,Country\nX,Y\n"), MembersImportError);
});

test("mojibake repaired; ordinary accents untouched", () => {
  const broken = Buffer.from("KOOPERATIVNÍ LYMFOMOVÁ SKUPINA", "utf8").toString("latin1");
  assert.equal(repairMojibake(broken), "KOOPERATIVNÍ LYMFOMOVÁ SKUPINA");
  assert.equal(repairMojibake("Hôpital Exemple"), "Hôpital Exemple");
  assert.equal(repairMojibake("Plain"), "Plain");
  assert.ok(looseSame("kooperativna lymfomova skupina", "kooperativni lymfomova skupina"));
  assert.ok(!looseSame("lac", "lyc"));
});

const idx = buildPartnerIndex(
  [
    { list: "direct", name: "Example University Hospital (fictional)", country: "Finland" },
    { list: "network", name: "Exampla Health Group", country: "Germany, France" },
    { list: "network", name: "KOOPERATIVNÃ LYMFOMOVÃ SKUPINA", country: "Czechia" },
  ],
  importMembers(membersCsv).members,
);

test("direct partner: same name (spelling evened out) and country", () => {
  const m = partnerMarks(idx, { names: ["Example university hospital (Fictional)"], city: "Helsinki", countries: ["Finland"] });
  assert.deepEqual(m.map((x) => x.kind), ["direct"]);
  assert.equal(partnerMarks(idx, { names: ["Example University Hospital (fictional)"], countries: ["Sweden"] }).length, 0);
  // Part of a name never matches
  assert.equal(partnerMarks(idx, { names: ["Example University Hospital (fictional) Heart Centre"], countries: ["Finland"] }).filter((x) => x.kind === "direct").length, 0);
});

test("members: town must agree; namesakes without a city are not matched; unique names are", () => {
  assert.deepEqual(partnerMarks(idx, { names: ["Exampla Klinik Nordstadt"], city: "Nordstadt", countries: ["Germany"] }).map((x) => x.kind), ["member"]);
  assert.equal(partnerMarks(idx, { names: ["Exampla Klinik Nordstadt"], city: "Südstadt", countries: ["Germany"] }).filter((x) => x.kind === "member").length, 0);
  assert.equal(partnerMarks(idx, { names: ["Clinique du Lac"], city: "Montval", countries: ["France"] }).length, 1);
  assert.equal(partnerMarks(idx, { names: ["Clinique du Lac"], countries: ["France"] }).length, 0); // two towns: ambiguous
  assert.equal(partnerMarks(idx, { names: ["Polyclinique Unique"], countries: ["France"] }).length, 1);
  // City in the name ("Town - Name") is set aside
  assert.equal(partnerMarks(idx, { names: ["Lacville - Clinique du Lac"], city: "Lacville", countries: ["France"] }).length, 1);
  assert.equal(partnerMarks(idx, { names: ["Clinique du Lac, Lacville"], city: "Lacville", countries: ["France"] }).length, 1);
  // A longer name that starts with the city is not the city
  const trust = buildPartnerIndex([{ list: "direct", name: "Exampletown Women's Trust", country: "United Kingdom" }], []);
  assert.equal(partnerMarks(trust, { names: ["Exampletown Women's Trust - Exampletown Women's Hospital"], city: "Exampletown", countries: ["United Kingdom"] }).length, 0);
  const mark = partnerMarks(idx, { names: ["Fakultni nemocnice Exampleov"], city: "Exampleov", countries: ["Czechia"] })[0];
  assert.equal(mark.kind, "member");
  assert.match(mark.title, /per lymphoma\.example, read 2026-12-23/);
  assert.match(mark.title, /does not show that its data is in the network/);
});

test("town-only members never mark a row", () => {
  assert.equal(partnerMarks(idx, { names: ["Ústí nad Labem"], city: "Ústí nad Labem", countries: ["Czech Republic"] }).filter((x) => x.kind === "member").length, 0);
});

test("network named inside a row's name is a hint, said apart; same network not repeated", () => {
  const m = partnerMarks(idx, { names: ["Exampla Health Group Research Registry"], countries: ["Germany"] });
  assert.deepEqual(m.map((x) => x.kind), ["named"]);
  assert.match(m[0].text, /Name includes "Exampla Health Group"/);
  // The network itself as a row: a network mark, no "named"
  assert.deepEqual(partnerMarks(idx, { names: ["Exampla Health Group"], countries: ["France"] }).map((x) => x.kind), ["network"]);
  // A member of the network is not also told "Name includes"
  assert.deepEqual(partnerMarks(idx, { names: ["Exampla Klinik Nordstadt"], city: "Nordstadt", countries: ["Germany"] }).map((x) => x.kind), ["member"]);
  // Wrong country: no hint
  assert.equal(partnerMarks(idx, { names: ["Exampla Health Group Registry"], countries: ["Spain"] }).length, 0);
  // The broken network name from the export and the member file's name count as one network
  assert.equal(idx.networks.filter((n) => /lymfomov/.test(n.key)).length, 1);
});

test("no lists: no marks; order direct, network, member, named", () => {
  assert.deepEqual(partnerMarks(null, { names: ["Anything"], countries: [] }), []);
  const sorted = sortMarks([
    { kind: "named", text: "a", short: "a", title: "" },
    { kind: "direct", text: "b", short: "b", title: "" },
    { kind: "member", text: "c", short: "c", title: "" },
  ]);
  assert.deepEqual(sorted.map((x) => x.kind), ["direct", "member", "named"]);
});

test("Site Intelligence: an institution is matched by its name, another registry spelling or its ROR name", () => {
  const base = { city: "Helsinki", country: "Finland" };
  assert.deepEqual(siteMarks(idx, { ...base, name: "Example Univ. Hosp." }).length, 0);
  assert.deepEqual(siteMarks(idx, { ...base, name: "Example Univ. Hosp.", variants: ["Example University Hospital (fictional)"] }).map((m) => m.kind), ["direct"]);
  assert.deepEqual(siteMarks(idx, { ...base, name: "EUH", ror: { name: "Example University Hospital (fictional)" } }).map((m) => m.kind), ["direct"]);
  assert.equal(siteMarks(idx, { ...base, country: "Sweden", name: "Example University Hospital (fictional)" }).length, 0);
  assert.deepEqual(siteMarks(idx, { name: "Exampla Klinik Nordstadt", city: "Nordstadt", country: "Germany" }).map((m) => m.kind), ["member"]);
  assert.equal(siteMarks(null, { ...base, name: "Example University Hospital (fictional)" }).length, 0);
  const hint = siteMarks(idx, { name: "Exampla Health Group Klinik Südstadt", city: "Südstadt", country: "Germany" });
  assert.deepEqual(hint.map((m) => m.kind), ["named"]);
  assert.equal(onLists(hint), false);
  assert.equal(onLists(siteMarks(idx, { ...base, name: "Example University Hospital (fictional)" })), true);
});
