import assert from "node:assert/strict";
import { test } from "node:test";
import { checkStoryline, findRepoRoot, lintProspectText, loadContent, loadStorylines } from "../src/index";

const { banned } = loadContent();
const rules = (text: string, otherAccountNames: string[] = []) =>
  lintProspectText(text, { banned, otherAccountNames }).map((i) => i.rule);

test("prospect-facing text: no pricing or other prospects", () => {
  assert.deepEqual(rules("A scoped feasibility study in the first quarter"), []);
  assert.deepEqual(rules("The list price is EUR 40,000"), ["pricing"]);
  assert.deepEqual(rules("As we showed Example Pharma", ["Example Pharma"]), ["other-prospect"]);
});

test("flagship storyline passes the demo-principle checks", () => {
  const root = findRepoRoot();
  const flagship = loadStorylines(root).find((s) => s.id === "flagship")!;
  assert.deepEqual(checkStoryline(flagship, { root }), []);

  const broken = structuredClone(flagship);
  broken.agenda = broken.agenda.filter((i) => i.kind !== "limits");
  broken.agenda.unshift({ id: "overview", title: "Company overview", kind: "recap", minutes: 5 });
  const found = checkStoryline(broken, { root }).map((i) => i.rule);
  for (const rule of ["recap-length", "no-overview", "limits"]) assert.ok(found.includes(rule), rule);
});

test("a comma-truncated slide parameter is caught", () => {
  const root = findRepoRoot();
  const flagship = structuredClone(loadStorylines(root).find((s) => s.id === "flagship")!);
  const item = flagship.agenda.find((i) => i.kind === "limits")!;
  // What YAML produces for { title: A, text: one, two }: an extra key with a null value.
  item.slide = { limits: [{ title: "A", text: "one", " two": null }] };
  assert.ok(checkStoryline(flagship, { root }).some((i) => i.rule === "slide-param"));
});
