import assert from "node:assert/strict";
import { test } from "node:test";
import { acceptRorForPartner, ehdenByRor, ehdenCountries, ehdenCsv, ehdenRows, EhdenQueryError, parseEhdenPartners, parseEhdenQuery, partnerId } from "../src/lib/ehden-model";
import type { RorCandidate } from "../src/lib/site-intel-model";

/** A fictional page in the shape of EHDEN's data partner list. */
const PAGE = `
<p>Following the seven open calls we have organised, we currently have 4 Data Partners.</p>
<h3>BENELUX</h3>
<h4>Belgium (2)</h4>
<p>Vlaanderen</p>
<ul>
<li><a href="https://www.az-example.be/nl" target="_blank">AZ Example (fictional)</a></li>
<li>Example Clinic &amp; Partner (fictional)</li>
</ul>
<h4>The Netherlands (1)</h4>
<p>Utrecht</p>
<ul><li><a href="http://Example Broken Link">Utrecht Example Centre (fictional)</a></li></ul>
<h4>Germany (2)</h4>
<p>Berlin</p>
<ul><li>Berlin Example Hospital (fictional)</li></ul>
<p>Our EHDEN Portal with a Data Partner Catalogue is live.</p>
<ul><li>Not a partner: a later list on the page</li></ul>
`;

test("the partner page: countries with counts, regions, partners and websites; groups and prose skipped", () => {
  const r = parseEhdenPartners(PAGE);
  assert.equal(r.declared, 5);
  assert.deepEqual(
    r.partners.map((p) => [p.name, p.country, p.region, p.website]),
    [
      ["AZ Example (fictional)", "Belgium", "Vlaanderen", "https://www.az-example.be/nl"],
      ["Example Clinic & Partner (fictional)", "Belgium", "Vlaanderen", ""],
      ["Utrecht Example Centre (fictional)", "Netherlands", "Utrecht", ""],
      ["Berlin Example Hospital (fictional)", "Germany", "Berlin", ""],
    ],
  );
  assert.deepEqual(r.problems, ["Germany: the page counts 2, 1 listed"]);
  assert.equal(r.partners[0].id, partnerId("AZ Example (fictional)", "Belgium"));
});

test("search by name or region and country; countries by number of partners; CSV", () => {
  const { partners } = parseEhdenPartners(PAGE);
  const ror = { [partners[0].id]: { id: "https://ror.org/0azex", name: "AZ Example", city: "Exampleton", score: 1 } };
  assert.deepEqual(ehdenRows(partners, ror, parseEhdenQuery({ q: "utrecht" })).map((r) => r.name), ["Utrecht Example Centre (fictional)"]);
  assert.deepEqual(ehdenRows(partners, ror, parseEhdenQuery({ countries: "Belgium" })).length, 2);
  assert.equal(ehdenRows(partners, ror, parseEhdenQuery({}))[0].ror?.id, "https://ror.org/0azex");
  assert.deepEqual(ehdenCountries(partners)[0], { v: "Belgium", n: 2 });
  assert.deepEqual(ehdenByRor(partners, ror).get("https://ror.org/0azex"), ["AZ Example (fictional)"]);
  assert.throws(() => parseEhdenQuery({ q: "<x>" }), EhdenQueryError);
  const csv = ehdenCsv(ehdenRows(partners, ror, parseEhdenQuery({})), { query: "all", source: "EHDEN Foundation" });
  assert.match(csv, /^Source: EHDEN Foundation/);
  assert.match(csv, /AZ Example \(fictional\),Belgium,Vlaanderen,https:\/\/www\.az-example\.be\/nl,https:\/\/ror\.org\/0azex/);
});

test("ROR: the partner's website, or every word of its name among the organisation's names", () => {
  const org = (id: string, names: string[], site: string, score = 0.97, chosen = true): RorCandidate =>
    ({
      score,
      chosen,
      matching_type: "FUZZY",
      organization: { id, names: names.map((value, i) => ({ value, types: i ? ["alias"] : ["ror_display"] })), links: site ? [{ type: "website", value: site }] : [], locations: [{ geonames_details: { name: "X", country_name: "Belgium", lat: 0, lng: 0 } }] },
    }) as unknown as RorCandidate;
  // The website decides even at a low score.
  assert.equal(acceptRorForPartner({ name: "AZ Example", country: "Belgium", website: "https://www.az-example.be/nl" }, [org("https://ror.org/0a", ["Algemeen Ziekenhuis Example"], "http://az-example.be", 0.6, false)])?.id, "https://ror.org/0a");
  // Without a website, a joint entry is not taken for one of its organisations.
  assert.equal(acceptRorForPartner({ name: "Example Clinic & Partner", country: "Belgium", website: "" }, [org("https://ror.org/0b", ["Example Clinic"], "")]), null);
  assert.equal(acceptRorForPartner({ name: "Example Clinic", country: "Belgium", website: "" }, [org("https://ror.org/0b", ["Example Clinic"], "")])?.id, "https://ror.org/0b");
  assert.equal(acceptRorForPartner({ name: "Example Clinic", country: "Germany", website: "" }, [org("https://ror.org/0b", ["Example Clinic"], "")]), null);
  // A group's shared website does not pick one of its clinics: the name decides.
  const group = [org("https://ror.org/0l", ["Example Group Clinic Langenstadt"], "https://group.example", 0.97), org("https://ror.org/0g", ["Example Group Clinic Gautingen"], "https://group.example", 0.8, false)];
  assert.equal(acceptRorForPartner({ name: "Example Group Clinic Gautingen", country: "Belgium", website: "https://group.example/gautingen" }, group), null);
});
