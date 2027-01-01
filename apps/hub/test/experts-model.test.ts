import assert from "node:assert/strict";
import { test } from "node:test";
import { AuthorBook, type Authorship, expertsCsv, expertsFrom, filterExperts, guidelinesOf, guidelineTerm, leadsIn, leadsOf, parseExpertFilter, personIn, samePerson } from "../src/lib/experts-model";
import type { Org } from "../src/lib/publications-model";

// Every person and hospital here is fictional.
const org = (id: string, name: string, city: string, kind: Org["kind"] = "hospital"): [string, Org] => [id, { id, ror: `https://ror.org/${id}`, name, names: [], acronyms: [], city, cc: "DE", kind }];
const orgs = new Map([org("H1", "Klinikum Beispielstadt", "Beispielstadt"), org("U1", "Universität Beispielstadt", "Beispielstadt", "university"), org("H2", "Klinik Musterburg", "Musterburg"), org("C1", "Example Pharma", "Musterburg", "company")]);
const a = (paper: string, author: string, name: string, at: string[], more: Partial<Authorship> = {}): Authorship => ({ paper, author, name, orcid: "", lead: false, at: at.map((o) => ({ org: o, address: `${o} address` })), ...more });
const year = (p: string) => Number(p.slice(1, 5));
const from = (l: Authorship[], ok: (o: string, x: string) => boolean = () => true) => expertsFrom(l, year, orgs, 2026, ok);

test("experts: recent papers and papers as first or last author decide; one paper is not enough", () => {
  const r = from([
    ...["p2025a", "p2024a", "p2015a"].map((p) => a(p, "A1", "Ana Beispiel", ["H1"], { lead: p === "p2025a" })),
    ...["p2010a", "p2011a", "p2012a", "p2013a"].map((p) => a(p, "A2", "Bo Muster", ["H2"])),
    a("p2025a", "A3", "Cy Einmal", ["H1"]),
  ]);
  assert.deepEqual(r.map((e) => e.name), ["Ana Beispiel", "Bo Muster"]);
  assert.deepEqual([r[0].papers.length, r[0].recent.length, r[0].lead.length], [3, 2, 1]);
  assert.equal(r[0].papers[0], "p2025a");
});
test("experts: only a workplace the person's own address names, the hospital before its university, nobody at a company", () => {
  const r = from([a("p2025a", "A1", "Ana Beispiel", ["U1", "H1"]), a("p2025b", "A1", "Ana Beispiel", ["U1"]), a("p2025a", "A2", "Bo Muster", ["C1"]), a("p2025b", "A2", "Bo Muster", ["C1"]), a("p2025a", "A3", "Cy Unklar", ["H2"]), a("p2025b", "A3", "Cy Unklar", ["H2"])], (o) => o !== "H2");
  assert.deepEqual(r.map((e) => [e.name, e.orgs.map((o) => o.name)]), [["Ana Beispiel", ["Klinikum Beispielstadt", "Universität Beispielstadt"]]]);
});
test("experts: one person with two numbers is one; two who share a paper, or work elsewhere, stay two and are marked", () => {
  const two = (at: string, paper: string) => from([a("p2025a", "A1", "José García", ["H1"], { orcid: "1" }), a("p2024a", "A1", "José García", ["H1"], { orcid: "1" }), a(paper, "A2", "Jose Garcia", [at], { orcid: "2" }), a("p2023b", "A2", "Jose Garcia", [at], { orcid: "2" })]);
  const one = two("H1", "p2022b");
  assert.equal(one.length, 1);
  assert.deepEqual([one[0].papers.length, one[0].orcids], [4, ["1", "2"]]);
  for (const l of [two("H1", "p2025a"), two("H2", "p2022b")]) {
    assert.equal(l.length, 2);
    assert.ok(l.every((e) => e.twin?.papers === 2));
  }
  // The same OpenAlex number with and without its ORCID iD.
  assert.equal(from([a("p2025a", "A1", "Ana Beispiel", ["H1"], { orcid: "1" }), a("p2024a", "A1", "A. Beispiel", ["H2"])]).length, 1);
});

test("leaders of studies: people only, without titles; what is no person is left out, and nothing of their contact details", () => {
  assert.equal(personIn("Prof. Dr. med. Ana Beispiel, MD, PhD"), "Ana Beispiel");
  for (const x of ["Clinical Trials", "Medical Director", "Example Pharma GmbH", "Beispiel", "ana@example.org x", undefined]) assert.equal(personIn(x), "");
  const s = { protocolSection: { identificationModule: { nctId: "NCT1", briefTitle: "T" }, contactsLocationsModule: { overallOfficials: [{ name: "Ana Beispiel, MD", affiliation: "Klinikum Beispielstadt", role: "PRINCIPAL_INVESTIGATOR" }, { name: "Dana Direktor", role: "STUDY_DIRECTOR" }], locations: [{ facility: "Klinik Musterburg", city: "Musterburg", country: "Germany", contacts: [{ name: "Bo Muster, Dr.", role: "PRINCIPAL_INVESTIGATOR" }, { name: "Nina Neverwritten", role: "CONTACT" }] }, { facility: "X", city: "Y", country: "France", contacts: [{ name: "Cy Ailleurs", role: "PRINCIPAL_INVESTIGATOR" }] }] } } };
  assert.deepEqual(leadsIn([s], ["Germany"]).map((l) => l.name), ["Ana Beispiel", "Bo Muster"]);
});
test("leaders of studies are matched by name, and by place when the name alone does not decide", () => {
  assert.ok(samePerson("Ana M. Beispiel", "A. Beispiel") && samePerson("Beispiel Ana", "Ana Beispiel"));
  assert.ok(!samePerson("Ana Beispiel", "Eva Beispiel") && !samePerson("Ana Beispiel", "Ana Muster"));
  const people = from([...["p2025a", "p2024a"].flatMap((p) => [a(p, "A1", "Ana Beispiel", ["H1"]), a(p, "A2", "Ada Beispiel", ["H2"])])]);
  const lead = (name: string, at: string) => ({ study: "NCT1", title: "T", name, at });
  const who = (name: string, at: string) => [...leadsOf(people, [lead(name, at)]).by.keys()].map((id) => people.find((e) => e.id === id)!.name);
  assert.deepEqual(who("Ana Beispiel", "anywhere"), ["Ana Beispiel"]);
  assert.deepEqual(who("A. Beispiel", "Klinik Musterburg, Musterburg"), ["Ada Beispiel"]);
  assert.deepEqual(who("A. Beispiel", "anywhere"), []);
  assert.equal(leadsOf(people, [lead("Eva Anders", "")]).others, 1);
});

test("guidelines: by number only, never by name; the search asks for titles", () => {
  const people = from(["p2025a", "p2024a"].map((p) => a(p, "A1", "Ana Beispiel", ["H1"], { orcid: "1" })));
  const g = guidelinesOf(people, [{ paper: "9", author: "A1", orcid: "" }, { paper: "9", author: "A1", orcid: "1" }, { paper: "8", author: "A7", orcid: "" }]);
  assert.deepEqual([...g.values()], [["9"]]);
  assert.match(guidelineTerm(["Crohn's (disease)"], 2026), /^\("Crohn's {2}disease"\[ti\]\) AND .*2016:2027\[dp\]/);
});

test("filter and file: person, hospital or city in any spelling, one country, other orders; no contact details and a warning", () => {
  const rows = from([...["p2025a", "p2024a"].map((p) => a(p, "A1", "Jörg Beispiel", ["H1"])), ...["p2025b", "p2024b", "p2023b"].map((p) => a(p, "A2", "Bo Muster", ["H2"]))]).map((e) => ({ ...e, guidelines: e.name === "Jörg Beispiel" ? ["7"] : [], leads: [] }));
  const ask = (q: Record<string, string>) => filterExperts(rows, parseExpertFilter(q), () => "Germany").map((e) => e.name);
  assert.deepEqual(ask({}), ["Bo Muster", "Jörg Beispiel"]);
  assert.deepEqual(ask({ esort: "guidelines" }), ["Jörg Beispiel", "Bo Muster"]);
  assert.deepEqual(ask({ who: "jorg" }), ["Jörg Beispiel"]);
  assert.deepEqual(ask({ who: "musterburg" }), ["Bo Muster"]);
  assert.deepEqual(ask({ ecountry: "France" }), []);
  assert.deepEqual(parseExpertFilter({ eror: "02jet3w32" }).ror, "02jet3w32");
  assert.deepEqual(parseExpertFilter({ eror: "x" }).ror, "");
  assert.deepEqual(filterExperts(rows.map((e) => ({ ...e, orgs: e.orgs.map((o) => ({ ...o, ror: "https://ror.org/02jet3w32" })) })), parseExpertFilter({ eror: "02jet3w32" }), () => "").length, 2);
  const csv = expertsCsv(rows, () => "Germany", { query: "x", sources: ["S"], partial: "", thisYear: 2026 });
  assert.match(csv, /internal use only/);
  assert.match(csv, /\nBo Muster,,Klinik Musterburg,Musterburg,Germany,/);
});

test("the author book gives back everybody with two papers, as they were, and nobody else", () => {
  const book = new AuthorBook();
  const two = [a("p1", "A1", "Ana Beispiel", ["H1", "U1"], { orcid: "1", lead: true }), a("p2", "A1", "A. Beispiel", [], { orcid: "1" }), a("p2", "A2", "Bo Muster", ["H2"]), a("p3", "A2", "Bo Muster", ["H2"])];
  for (const x of [two[0], a("p1", "A3", "Cy Einmal", ["H1"]), two[1], two[2], two[3]]) book.add(x);
  assert.deepEqual(book.repeated(() => true), two);
  assert.deepEqual(book.repeated((p) => p !== "p3").map((x) => x.paper), ["p1", "p2", "p2"]);
});
