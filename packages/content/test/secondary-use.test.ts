import assert from "node:assert/strict";
import { test } from "node:test";
import { addMonths, checkSecondaryUse, findRepoRoot, loadEhds, loadSecondaryUse, loadSyntheticConfig, workflowTimeline } from "../src/index";

const root = findRepoRoot();
const c = loadSecondaryUse(root);
const ehds = loadEhds(root);
const cfg = loadSyntheticConfig(root);

test("secondary-use content passes its cross-checks", () => {
  assert.deepEqual(
    checkSecondaryUse(c, ehds.regulation, ehds.programme.bc.statements.map((s) => s.id), cfg.indications.map((i) => i.id), cfg.countries.map((x) => x.code)),
    [],
  );
});

test("the checks catch a wrong quote, an unknown indication and a start before the chapter applies", () => {
  const bad = structuredClone(c);
  bad.glossary[0].quote = "a paraphrase of the definition";
  bad.catalogue.datasets[0].indications.push("not-an-indication");
  bad.request.received = "2028-01-01";
  const msgs = checkSecondaryUse(bad, ehds.regulation, ehds.programme.bc.statements.map((s) => s.id), cfg.indications.map((i) => i.id), cfg.countries.map((x) => x.code)).map((i) => i.message);
  assert.ok(msgs.some((m) => m.includes("not verbatim")));
  assert.ok(msgs.some((m) => m.includes("unknown indication")));
  assert.ok(msgs.some((m) => m.includes("after the secondary-use chapter applies")));
});

test("months are added on the calendar, keeping the last day of short months", () => {
  assert.equal(addMonths("2029-06-04", 3), "2029-09-04");
  assert.equal(addMonths("2029-11-30", 3), "2030-02-28");
  assert.equal(addMonths("2029-01-31", 1), "2029-02-28");
});

test("the permit timeline uses the legal maxima only, each from the previous step", () => {
  const t = workflowTimeline(c, "permit");
  const at = Object.fromEntries(t.map((s) => [s.id, s]));
  assert.equal(at.ask.latest, "2029-06-04");
  assert.equal(at.decide.latest, "2029-09-04"); // Article 68(4): three months
  assert.equal(at.decide.latestExtended, "2029-12-04"); // plus three
  assert.equal(at.deliver.latest, "2029-12-04"); // Article 60(2): three months from the request
  assert.equal(at.access.latest, "2030-02-04"); // Article 68(7): two months
  assert.equal(at.processing.latest, "2031-02-04"); // the 12 months the researcher asked for
  assert.equal(at.publish.latest, "2032-08-04"); // Article 61(4): 18 months
  assert.equal(at.publish.latestExtended, "2033-02-04");
  assert.deepEqual(t.map((s) => s.id), ["ask", "decide", "deliver", "access", "processing", "publish"]);
});

test("the statistics-only route: assessed in three months, answered in three more, published within 18", () => {
  const t = workflowTimeline(c, "statistics");
  assert.deepEqual(t.map((s) => [s.id, s.latest]), [
    ["ask", "2029-06-04"],
    ["decide", "2029-09-04"],
    ["answer", "2029-12-04"],
    ["publish", "2031-06-04"],
  ]);
});
