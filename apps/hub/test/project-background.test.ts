import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { afterBackgroundReading, backgroundFor, backgroundGiven, backgroundStatements, besideQueries, checkBackground, customerIn, type Background, type RawBackground } from "../src/lib/project-background-model";
import type { SearchSnapshot } from "../src/lib/saved-search-model";

const snapshot = (over: Partial<SearchSnapshot> = {}): SearchSnapshot => ({
  v: 1, where: "Studies and sites", title: "Examplitis", at: "2026-12-29T10:00:00.000Z", settings: [{ label: "Countries", value: "Germany" }], figures: [{ label: "Institutions", value: "12" }], gaps: [], notes: [], sources: ["Registry"],
  tables: [
    { id: "hospitals", title: "Institutions", total: 12, order: "most studies first", columns: [{ label: "Institution" }, { label: "Studies", num: true }], rows: [["Hospital of Alpha", 7], ["Hospital of Beta", 5]] },
    { id: "studies", title: "Registered studies", total: 2, order: "latest first", columns: [{ label: "Study" }, { label: "Lead sponsor" }], rows: [["NCT00000001 Alpha study", "Example Pharma Deutschland GmbH"], ["NCT00000002 Beta study", "Other Biotech Inc."]] },
  ],
  ...over,
});
const given = (body = "Example Pharma wants to know which hospitals could run a registry study by June 2027.") => backgroundGiven({ customer: "Example Pharma", comments: body ? [{ at: "2026-12-29T09:00:00.000Z", body }] : [], overview: null, results: [{ snapshot: snapshot(), saved: true }], notSearched: [] });
const p = (text: string, ...names: string[]) => ({ text, names });
const raw = (over: Partial<RawBackground> = {}): RawBackground => ({
  headline: p("Example Pharma needs hospitals for a registry study; 12 institutions have studies."),
  disease: [p("Examplitis hurts.")],
  customer: [p("Example Pharma wants hospitals for a registry study by June 2027.")],
  needs: [{ need: "Which hospitals could run it?", quote: "which hospitals could run a registry study", status: "answered", found: [p("Hospital of Alpha has 7 studies.", "Hospital of Alpha"), p("Hospital of Beta has 7 studies.", "Hospital of Beta"), p("Hospital of Gamma is ready.", "Hospital of Gamma")], open: "Whether they would take part." }],
  research: [{ heading: "Trials", points: [p("The search found 12 institutions.")] }, { heading: "Gossip", points: [p("x")] }],
  clarify: ["Which patients?", "Would 500 be enough?"],
  ...over,
});

describe("project background: what stands", () => {
  it("keeps what the data holds: numbers, names, needs in a comment's words", () => {
    const left: string[] = [];
    const b = checkBackground(raw(), given(), (t) => left.push(t))!;
    assert.deepEqual(b.needs[0].found, ["Hospital of Alpha has 7 studies.", "Hospital of Beta has 7 studies."]);
    // Another hospital's number: not decided here, the second reading is told to look it up.
    assert.deepEqual(backgroundStatements(b).filter((s) => s.look).map((s) => s.text), ["Hospital of Beta has 7 studies."]);
    assert.deepEqual(b.clarify, ["Which patients?"]);
    assert.deepEqual(b.research.map((r) => r.heading), ["Trials"]);
    assert.deepEqual(left, ["Hospital of Gamma is ready.", "Would 500 be enough?"]);
    assert.equal(b.dropped, 2);
  });
  it("has no need nobody wrote, and none answered without evidence", () => {
    const need = raw().needs[0];
    assert.equal(checkBackground(raw({ needs: [{ ...need, quote: "please find the cheapest hospital" }] }), given())!.needs.length, 0);
    assert.equal(checkBackground(raw(), given(""))!.needs.length, 0);
    assert.equal(checkBackground(raw({ needs: [{ ...need, found: [] }] }), given())!.needs[0].status, "open");
    assert.equal(checkBackground(raw({ needs: [{ ...need, quote: "Sites?" }] }), given("Sites?"))!.needs[0].quote, "Sites?", "a comment of one word is quoted whole");
  });
  it("applies the second reading, and leaves out what it did not answer or got wrong", () => {
    const b = checkBackground(raw(), given())!;
    const s = backgroundStatements(b);
    const fix = (text: string) => (text.startsWith("Examplitis") ? "-" : text.startsWith("Hospital of Beta") ? "-" : text.startsWith("Hospital of Alpha") ? "Hospital of Alpha is listed with 7 studies." : text.startsWith("The search") ? "The search found 99 institutions." : "");
    const after = afterBackgroundReading(b, given(), s.filter((x) => x.part !== "question for the customer").map((x) => ({ n: x.n, start: x.text, fix: fix(x.text) })))!;
    assert.deepEqual([after.disease, after.needs[0].found, after.research, after.clarify], [[], ["Hospital of Alpha is listed with 7 studies."], [], []]);
    assert.equal(after.needs[0].need, "Which hospitals could run it?");
  });
});

describe("project background: what it is written from", () => {
  it("adds the kind of search that was not saved, never the registries worldwide", () => {
    assert.deepEqual(besideQueries("condition=asthma&countries=Germany&countries=France&status=any"), { queries: ["mode=rwd&cat=all&go=1&condition=asthma&countries=Germany&countries=France"], not: [] });
    assert.deepEqual(besideQueries("mode=rwd&cat=all&go=1&condition=asthma&countries=Germany").queries, ["condition=asthma&countries=Germany"]);
    const world = besideQueries("mode=rwd&cat=bbmri&condition=asthma");
    assert.deepEqual([world.queries.length, world.not.length], [0, 1]);
    assert.equal(besideQueries("mode=studies&condition=asthma&countries=Germany").queries.length, 2);
    assert.deepEqual(besideQueries("mode=rwd&cat=ehden"), { queries: [], not: [] });
  });
  it("finds the customer among sponsors by its name, not by a part of a word", () => {
    const names = (c: string) => customerIn(c, [snapshot()], null).rows.map((r) => r["Lead sponsor"]);
    assert.deepEqual(names("Example Pharma Ltd"), ["Example Pharma Deutschland GmbH"]);
    assert.deepEqual(names("Exam"), []);
    assert.deepEqual(names("Pharma"), []);
  });
  it("shows a link the background of its day", () => {
    const b = (commentsUntil: string, headline: string) => ({ commentsUntil, headline }) as Background;
    const list = [b("2026-12-01T10:00:00.000Z", "first"), b("2026-12-05T10:00:00.000Z", "second")];
    assert.equal(backgroundFor(list)?.headline, "second");
    assert.equal(backgroundFor(list, "2026-12-03T00:00:00.000Z")?.headline, "first");
    assert.equal(backgroundFor(list, "2026-11-01T00:00:00.000Z"), null);
    assert.equal(backgroundFor(null), null);
  });
});
