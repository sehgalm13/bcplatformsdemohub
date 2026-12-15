import assert from "node:assert/strict";
import { test } from "node:test";
import {
  acceptRorForHriHolder,
  compactHri,
  dutchTerms,
  homepage,
  hriAccessChoices,
  hriByRor,
  hriCsv,
  hriDatasetUrl,
  hriHolder,
  hriHolderName,
  hriHolders,
  hriMatch,
  hriRows,
  HriQueryError,
  parseHriQuery,
  type HriDataset,
  type HriRaw,
} from "../src/lib/hri-model";
import type { RorCandidate } from "../src/lib/site-intel-model";

/** Fictional rows in the shape of the Health-RI discovery API's search results. */
const ROWS: HriRaw[] = [
  {
    id: "11111111-aaaa-4bbb-8ccc-000000000001",
    title: "Example lung cancer registry (fictional)",
    description: "All patients with lung cancer. Contact jan.voorbeeld@example.org or www.example.org/contact",
    keywords: ["Lung cancer", "Registry"],
    publishers: [{ name: "Example University Medical Center (fictional)", url: "https://www.example-umc.nl/", identifier: ["https://ror.org/0exampl02"], email: "research@example-umc.nl" }],
    accessRights: { label: "Restricted" },
    numberOfUniqueIndividuals: 12000,
    temporalCoverageStart: "2010-01-01T00:00:00Z",
    modifiedAt: "2026-10-01T00:00:00Z",
  },
  {
    id: "11111111-aaaa-4bbb-8ccc-000000000002",
    title: "Voorbeeldcohort longkanker (fictief)",
    description: "Dutch-only record.",
    keywords: [],
    publishers: [{ name: "Example Cardiovascular Alliance (ECA)", url: "https://eca.example/", identifier: ["https://metadatacenter.org/use"] }],
    accessRights: null,
    numberOfUniqueIndividuals: 800,
  },
  {
    id: "11111111-aaaa-4bbb-8ccc-000000000003",
    title: "COVID-19 project with a researcher as publisher (fictional)",
    description: "Mentions lung cancer in passing.",
    publishers: [{ name: "Jan Voorbeeld", url: "https://www.example-umc.nl/personen/jan-voorbeeld", identifier: ["https://metadatacenter.org/use"], email: "jan.voorbeeld@example.org" }],
    accessRights: { label: "Non-Public" },
  },
  {
    id: "11111111-aaaa-4bbb-8ccc-000000000004",
    title: "Another project (fictional)",
    publishers: [{ name: "Anna de Vries", url: "", identifier: ["https://orcid.org/0000-0000-0000-0000"] }],
  },
  { id: "not-an-id", title: "Broken" },
];
const ds = () => ROWS.map(compactHri).filter((d): d is HriDataset => !!d);

test("compaction: allowlisted fields; descriptions as words without emails; bad rows left out", () => {
  const d = ds();
  assert.equal(d.length, 4);
  assert.deepEqual([d[0].holder, d[0].holderRorId, d[0].access, d[0].individuals, d[0].start, d[0].modified], ["Example University Medical Center (fictional)", "https://ror.org/0exampl02", "Restricted", 12000, "2010-01-01", "2026-10-01"]);
  assert.match(d[0].descWords, /lung/);
  assert.doesNotMatch(d[0].descWords, /jan|voorbeeld|example\.org/);
  assert.doesNotMatch(JSON.stringify(d), /@/);
  assert.equal(hriDatasetUrl(d[0].id), "https://catalogus.healthdata.nl/datasets/11111111-aaaa-4bbb-8ccc-000000000001");
});

test("holders: organisations only; a person named as publisher is never kept", () => {
  const [a, b, c, d] = ds();
  assert.equal(b.holder, "Example Cardiovascular Alliance (ECA)");
  assert.equal(c.holder, "", "a plain first and last name with a profile page");
  assert.equal(c.holderSite, "", "a profile page is not a holder's website");
  assert.equal(d.holder, "", "an ORCID identifier marks a person");
  assert.equal(hriHolderName({ holder: c.holder, holderSite: c.holderSite, holderRor: null }), "");
  assert.doesNotMatch(JSON.stringify(ds()), /Jan Voorbeeld|Anna de Vries|orcid/);
  assert.ok(a.holderId && a.holderId !== b.holderId);
  // Rules one by one.
  assert.equal(hriHolder([{ name: "Erasmus MC", url: "https://www.erasmusmc.nl/" }]).name, "Erasmus MC");
  assert.equal(hriHolder([{ name: "Vektis" }]).name, "Vektis");
  assert.equal(hriHolder([{ name: "Example Hartenbank" }]).name, "Example Hartenbank");
  assert.equal(hriHolder([{ name: "MARK EXAMPLE" }]).name, "");
  assert.equal(hriHolder([{ name: "Dr. Example" }]).name, "");
  assert.equal(hriHolder([{ name: "Lisa de Example", url: "https://example-umc.nl/" }]).site, "example-umc.nl");
  // A web address as the name: a ROR link names the organisation by its ID, any other is the website.
  assert.deepEqual(hriHolder([{ name: "https://ror.org/0exampl03" }]), { name: "", site: "", ror: "https://ror.org/0exampl03" });
  assert.deepEqual(hriHolder([{ name: "www.example-umc.nl" }]), { name: "", site: "example-umc.nl", ror: "" });
  assert.equal(homepage("https://www.example.nl/people/someone"), "");
});

test("matching: names it in title or keywords, Dutch spellings, description only; filters", () => {
  const [a, b, c] = ds();
  const q = (o: Record<string, string | string[]>) => parseHriQuery(o);
  assert.equal(hriMatch(a, q({ condition: "lung cancer" })), "named");
  assert.equal(hriMatch(b, q({ condition: "lung cancer" })), "named", "Dutch spelling longkanker");
  assert.equal(hriMatch(c, q({ condition: "lung cancer" })), "description");
  assert.equal(hriMatch(c, q({ condition: "lung cancer", desc: "0" })), null);
  assert.deepEqual(dutchTerms("lung cancer")[0], ["longkanker"]);
  assert.deepEqual(dutchTerms("sarcoma"), []);
  assert.deepEqual(hriRows(ds(), {}, q({ condition: "lung cancer" })).map((r) => [r.id.slice(-1), r.match]), [["1", "named"], ["2", "named"], ["3", "description"]]);
  assert.deepEqual(hriRows(ds(), {}, q({ access: "Not stated" })).map((r) => r.id.slice(-1)).sort(), ["2", "4"]);
  assert.deepEqual(hriRows(ds(), {}, q({ minpop: "1000" })).map((r) => r.id.slice(-1)), ["1"]);
  assert.deepEqual(hriRows(ds(), {}, q({ holder: a.holderId })).map((r) => r.id.slice(-1)), ["1"]);
  assert.throws(() => q({ condition: "<x>" }), HriQueryError);
  assert.throws(() => q({ minpop: "lots" }), HriQueryError);
  assert.throws(() => q({ holder: "x" }), HriQueryError);
  assert.deepEqual(hriAccessChoices(ds())[0], { v: "Not stated", n: 2 });
});

const org = (id: string, names: string[], site = "", score = 0.97): RorCandidate =>
  ({
    score,
    chosen: true,
    organization: {
      id,
      names: names.map((value, i) => ({ value, types: i ? ["alias"] : ["ror_display"] })),
      links: site ? [{ type: "website", value: site }] : [],
      locations: [{ geonames_details: { name: "Exampledam", country_name: "Netherlands" } }],
    },
  }) as unknown as RorCandidate;

test("ROR: holders with the catalogue's ROR ID, else the website rule in the Netherlands and the same kind; badges and CSV", () => {
  const h = hriHolders(ds());
  assert.deepEqual(h.map((x) => [x.name, x.ror]), [["Example University Medical Center (fictional)", "https://ror.org/0exampl02"], ["Example Cardiovascular Alliance (ECA)", ""]]);
  assert.equal(acceptRorForHriHolder({ name: "Example Cardiovascular Alliance (ECA)", site: "eca.example" }, [org("https://ror.org/0exampl04", ["ECA"], "https://eca.example")])?.id, "https://ror.org/0exampl04");
  // A university is not taken for its medical centre.
  assert.equal(acceptRorForHriHolder({ name: "Example University Medical Center", site: "" }, [org("https://ror.org/0exampl05", ["Example University"])]), null);
  const [a] = ds();
  const ror = { [a.holderId]: { id: "https://ror.org/0exampl02", name: "Example UMC", city: "Exampledam", score: 1 } };
  assert.deepEqual(hriByRor(ds(), ror).get("https://ror.org/0exampl02"), { holderId: a.holderId, names: ["Example lung cancer registry (fictional)"] });
  const csv = hriCsv(hriRows(ds(), ror, parseHriQuery({ condition: "lung cancer" })), { query: "condition: lung cancer", source: "test" });
  assert.match(csv, /^Source: test\n/);
  assert.match(csv, /Not named \(a person is listed\)/);
  assert.match(csv, /https:\/\/ror\.org\/0exampl02,Example UMC/);
  assert.doesNotMatch(csv, /@|Jan Voorbeeld|personen/);
});
