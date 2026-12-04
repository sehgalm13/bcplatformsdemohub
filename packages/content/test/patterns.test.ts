import assert from "node:assert/strict";
import { test } from "node:test";
import {
  PatternsFileSchema,
  assembleDeck,
  findRepoRoot,
  lintText,
  loadContent,
  loadPatterns,
  loadStorylines,
  loadSyntheticConfig,
  patternsProse,
} from "../src/index";

const root = findRepoRoot();
const file = loadPatterns(root);
const { claims, capabilities, banned } = loadContent();

test("the five data access patterns load and name known capabilities", () => {
  assert.deepEqual(
    file.patterns.map((p) => p.id),
    ["federated-query", "federated-analysis", "federated-learning", "central-tre", "federated-tre"],
  );
  for (const p of file.patterns) for (const c of p.products) assert.ok(capabilities.some((x) => x.id === c), c);
});

test("only the pooling patterns move patient-level records", () => {
  const moves = file.patterns.filter((p) => p.steps.some((s) => s.send === "data")).map((p) => p.id);
  assert.deepEqual(moves, ["central-tre", "federated-tre"]);
});

test("pattern text passes the claims lint (pending products stay marked)", () => {
  const issues = patternsProse(file).flatMap(({ text }) => lintText(text, { claims, capabilities, banned }));
  assert.deepEqual(issues.filter((i) => i.level === "error"), []);
  assert.ok(issues.every((i) => i.rule === "todo-claim"));
});

test("a step has exactly one action", () => {
  const bad = { ...file, patterns: [{ ...file.patterns[0], steps: [{ caption: "x", send: "query", dir: "out", local: "y" }, file.patterns[0].steps[1]] }] };
  assert.equal(PatternsFileSchema.safeParse(bad).success, false);
});

test("pattern slides get one click per step", () => {
  const s = loadStorylines(root).find((x) => x.id === "supply-side-partner")!;
  const deck = assembleDeck(s, { root, claims, capabilities, countries: loadSyntheticConfig(root).countries });
  const hybrid = file.patterns.find((p) => p.id === "federated-tre")!;
  assert.match(deck, new RegExp(`pattern: federated-tre\\nclicks: ${hybrid.steps.length}\\n`));
  assert.doesNotMatch(deck, /pattern_clicks/);
});
