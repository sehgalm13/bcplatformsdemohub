import assert from "node:assert/strict";
import { test } from "node:test";
import {
  acceptRorForErn,
  compactErnCentres,
  compactErnNetworks,
  ernByRor,
  ernCity,
  ernCountries,
  ernCsv,
  ernDate,
  ernNetworkCounts,
  ernRows,
  ErnQueryError,
  parseErnQuery,
  webAddress,
} from "../src/lib/ern-model";
import type { RorCandidate } from "../src/lib/site-intel-model";

/** Fictional records in the shape of the ERN search tool's public lists. */
const NETWORKS = [
  { networkCode: "EURACAN", networkShortName: "Adult Cancers ", networkFullName: "Adult Cancers (ERN EURACAN)", networkUrl: "http://euracan.example/", networkCoordinator: "Dr. Fictional Person", networkEmail: "info@euracan.example", active: 1 },
  { networkCode: "PaedCAN", networkShortName: "Paediatric Cancer", networkUrl: "not a url", networkCoordinator: "Prof. Another Person", active: 1 },
];
const centre = (o: Record<string, unknown>) => ({
  active: 1,
  centreDateTo: null,
  isCoordinator: 0,
  centreType: "Full Member",
  centreDateFrom: "20-11-17",
  email: "unit@hospital.example",
  dcpFunctionalEmail: "dcp@hospital.example",
  ...o,
});
const CENTRES = [
  centre({ hospId: 1, mainHospitalEn: "Example University Hospital (fictional)", countryName: "Germany", networkCode: "EURACAN", address1: "Examplestr. 1", address2: "12345 Exampleburg", latitude: "50.1", longitude: "8.6", hcpUrl: "www.example-uh.de", isCoordinator: 1 }),
  centre({ hospId: 1, mainHospitalEn: "Example University Hospital (fictional)", countryName: "Germany", networkCode: "PaedCAN", address1: "Examplestr. 1", address2: "12345 Exampleburg", centreType: "Associated National Centre", centreDateFrom: "18-12-19" }),
  centre({ hospId: 2, mainHospitalEn: "Consortium: Sample Hospital A; Sample Hospital B (fictional)", countryName: "Czech Republic", networkCode: "EURACAN", address1: "808 Route de Sample", address2: null, latitude: null }),
  centre({ hospId: 3, mainHospitalEn: "Left Hospital (fictional)", countryName: "Belgium", networkCode: "EURACAN", centreDateTo: "01-01-24" }),
  centre({ hospId: 4, mainHospitalEn: "Leuven Example Clinic (fictional)", countryName: "Belgium", networkCode: "PaedCAN", address1: "Sample street 4", address2: "3000", address3: "LEUVEN" }),
];

test("networks: code, area and website only; coordinators and emails never kept", () => {
  const n = compactErnNetworks(NETWORKS);
  assert.deepEqual(n, [
    { code: "EURACAN", area: "Adult Cancers", url: "http://euracan.example/" },
    { code: "PaedCAN", area: "Paediatric Cancer", url: "" },
  ]);
  assert.doesNotMatch(JSON.stringify(n), /Person|@/);
});

test("centres become hospitals with their memberships; ended memberships, emails and streets are left out", () => {
  const h = compactErnCentres(CENTRES);
  assert.deepEqual(
    h.map((x) => [x.id, x.name, x.country, x.city, x.consortium, x.members.map((m) => `${m.network}:${m.type}:${m.coordinator}:${m.since}`).join(",")]),
    [
      ["n:4", "Leuven Example Clinic (fictional)", "Belgium", "Leuven", false, "PaedCAN:Full Member:false:2017-11-20"],
      ["n:2", "Sample Hospital A; Sample Hospital B (fictional)", "Czechia", "", true, "EURACAN:Full Member:false:2017-11-20"],
      ["n:1", "Example University Hospital (fictional)", "Germany", "Exampleburg", false, "EURACAN:Full Member:true:2017-11-20,PaedCAN:Associated National Centre:false:2019-12-18"],
    ],
  );
  assert.equal(h.find((x) => x.id === "n:1")?.website, "https://www.example-uh.de/");
  assert.deepEqual([h.find((x) => x.id === "n:1")?.lat, h.find((x) => x.id === "n:2")?.lat], [50.1, undefined]);
  const json = JSON.stringify(h);
  assert.doesNotMatch(json, /@|Examplestr|Route de Sample/);
});

test("cities: after a postcode, or the line after a postcode; never a street or a code", () => {
  assert.equal(ernCity(["Maximiliansplatz 2", "91054 Erlangen", "Germany"], "Germany"), "Erlangen");
  assert.equal(ernCity(["Daniel Naezéns väg", "907 46 Umeå"], "Sweden"), "Umeå");
  assert.equal(ernCity(["Herestraat 49", "3000", "Leuven"], "Belgium"), "Leuven");
  assert.equal(ernCity(["Dr. Molewaterplein 40", "3015", "BH Rotterdam"], "Netherlands"), "Rotterdam");
  assert.equal(ernCity(["J.B. Winsløws Vej 4", "5000 Odense C"], "Denmark"), "Odense");
  assert.equal(ernCity(["2 rue Martin Luther King", "87042 Limoges Cedex"], "France"), "Limoges");
  assert.equal(ernCity(["Via Gambuli 1", "06129 Perugia (PG)"], "Italy"), "Perugia");
  assert.equal(ernCity(["", "08035 BARCELONA"], "Spain"), "Barcelona");
  assert.equal(ernCity(["808 Route de Lennik"], "Belgium"), "");
  assert.equal(ernCity(["90029 OYS"], "Finland"), "");
  assert.equal(ernCity(["1000", "Belgium"], "Belgium"), "");
  assert.equal(ernCity([], "Belgium"), "");
});

test("dates are DD-MM-YY; web addresses only when they are", () => {
  assert.equal(ernDate("20-11-17"), "2017-11-20");
  assert.equal(ernDate("2020-01-05T00:00"), "2020-01-05");
  assert.equal(ernDate("soon"), "");
  assert.equal(webAddress("www.example.org"), "https://www.example.org/");
  assert.equal(webAddress("mailto:x@example.org"), "");
  assert.equal(webAddress("intranet"), "");
});

test("search: networks (any), full members only, countries, name, one hospital", () => {
  const h = compactErnCentres(CENTRES);
  const q = (o: Record<string, string | string[]>) => parseErnQuery(o);
  assert.deepEqual(ernRows(h, {}, q({})).map((r) => r.id), ["n:1", "n:4", "n:2"]);
  assert.deepEqual(ernRows(h, {}, q({ networks: "PaedCAN" })).map((r) => [r.id, r.shown.length, r.members.length]), [["n:4", 1, 1], ["n:1", 1, 2]]);
  assert.deepEqual(ernRows(h, {}, q({ networks: "PaedCAN", full: "1" })).map((r) => r.id), ["n:4"]);
  assert.deepEqual(ernRows(h, {}, q({ countries: "Czechia" })).map((r) => r.id), ["n:2"]);
  assert.deepEqual(ernRows(h, {}, q({ q: "exampleb" })).map((r) => r.id), ["n:1"]);
  assert.deepEqual(ernRows(h, {}, q({ hospital: "n:4" })).map((r) => r.id), ["n:4"]);
  assert.throws(() => q({ networks: "<script>" }), ErnQueryError);
  assert.throws(() => q({ hospital: "x" }), ErnQueryError);
  assert.deepEqual(ernCountries(h), [{ v: "Belgium", n: 1 }, { v: "Czechia", n: 1 }, { v: "Germany", n: 1 }]);
  assert.deepEqual([...ernNetworkCounts(h)].sort(), [["EURACAN", 2], ["PaedCAN", 2]]);
});

const org = (id: string, names: string[], city: string, country: string, o: { score?: number; chosen?: boolean; site?: string; lat?: number; lng?: number } = {}): RorCandidate =>
  ({
    score: o.score ?? 0.95,
    chosen: o.chosen ?? true,
    organization: {
      id,
      names: names.map((value, i) => ({ value, types: i ? ["alias"] : ["ror_display"] })),
      links: o.site ? [{ type: "website", value: o.site }] : [],
      locations: [{ geonames_details: { name: city, country_name: country, lat: o.lat ?? 50.1, lng: o.lng ?? 8.6 } }],
    },
  }) as unknown as RorCandidate;

test("ROR: city and name, else coordinates, else the website; consortia never", () => {
  const h = compactErnCentres(CENTRES);
  const uh = h.find((x) => x.id === "n:1")!;
  assert.equal(acceptRorForErn(uh, [org("https://ror.org/01", ["Example University Hospital"], "Exampleburg", "Germany")])?.id, "https://ror.org/01");
  // Another city and far away: not this hospital.
  assert.equal(acceptRorForErn(uh, [org("https://ror.org/02", ["Example University Hospital"], "Elsewhere", "Germany", { lat: 53, lng: 10 })]), null);
  // No city, but within 25 km and every identifying word found.
  const two = { ...uh, name: "Example Annaberg Hospital (fictional)", city: "", website: "" };
  assert.equal(acceptRorForErn(two, [org("https://ror.org/03", ["Example Annaberg Hospital"], "Nearby", "Germany", { lat: 50.15, lng: 8.65 })])?.id, "https://ror.org/03");
  // One identifying word is not enough to place it by coordinates alone.
  assert.equal(acceptRorForErn({ ...uh, city: "", website: "" }, [org("https://ror.org/07", ["Example University Hospital"], "Nearby", "Germany", { lat: 50.15, lng: 8.65 })]), null);
  // The website decides when the place cannot, and also over a distant ROR place.
  assert.equal(acceptRorForErn({ ...uh, city: "", lat: undefined, lon: undefined }, [org("https://ror.org/04", ["Example UH"], "Elsewhere", "Germany", { site: "https://example-uh.de" })])?.id, "https://ror.org/04");
  // A shared regional website does not carry it to a hospital in another city; in the same city it does.
  assert.equal(acceptRorForErn(uh, [org("https://ror.org/06", ["Example UH"], "Elsewhere", "Germany", { site: "https://www.example-uh.de", lat: 53, lng: 10 })]), null);
  assert.equal(acceptRorForErn(uh, [org("https://ror.org/08", ["Example UH"], "Exampleburg", "Germany", { site: "https://www.example-uh.de", score: 0.5, chosen: false })])?.id, "https://ror.org/08");
  // Only type words and the city: a university is not taken for its hospital; the same words in another order are.
  const generic = { name: "Exampleburg University Hospital", country: "Germany", city: "Exampleburg", website: "", lat: 50.1, lon: 8.6 };
  assert.equal(acceptRorForErn(generic, [org("https://ror.org/09", ["Exampleburg University"], "Exampleburg", "Germany")]), null);
  assert.equal(acceptRorForErn(generic, [org("https://ror.org/10", ["University Hospital Exampleburg"], "Exampleburg", "Germany")])?.id, "https://ror.org/10");
  // A department in ROR is never taken for a hospital.
  assert.equal(acceptRorForErn({ ...two, city: "Nearby" }, [org("https://ror.org/11", ["Klinik und Poliklinik für Example Annaberg Hospital"], "Nearby", "Germany")]), null);
  const cons = h.find((x) => x.id === "n:2")!;
  assert.equal(acceptRorForErn(cons, [org("https://ror.org/05", ["Sample Hospital A"], "Prague", "Czechia")]), null);
});

test("badges per ROR organisation and the CSV", () => {
  const h = compactErnCentres(CENTRES);
  const ror = { "n:1": { id: "https://ror.org/01", name: "Example UH", city: "Exampleburg", score: 1 }, "n:4": null };
  const b = ernByRor(h, ror);
  assert.deepEqual([...b.keys()], ["https://ror.org/01"]);
  assert.deepEqual(b.get("https://ror.org/01")!.members.map((m) => m.network), ["EURACAN", "PaedCAN"]);
  const rows = ernRows(h, ror, parseErnQuery({ networks: "EURACAN" }));
  const csv = ernCsv(rows, compactErnNetworks(NETWORKS), { query: "networks: EURACAN", source: "test" });
  assert.match(csv, /^Source: test\n/);
  assert.match(csv, /Example University Hospital \(fictional\),Germany,Exampleburg,https:\/\/www\.example-uh\.de\/,EURACAN \(Adult Cancers\),EURACAN: Full member,EURACAN,,https:\/\/ror\.org\/01,Example UH/);
  assert.doesNotMatch(csv, /@/);
});
