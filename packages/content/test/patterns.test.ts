import assert from "node:assert/strict";
import { test } from "node:test";
import {
  PatternsFileSchema,
  assembleDeck,
  findRepoRoot,
  loadPatterns,
  loadStorylines,
  loadSyntheticConfig,
} from "../src/index";

const root = findRepoRoot();
const file = loadPatterns(root);

test("the five data access patterns load, each with its products", () => {
  assert.deepEqual(
    file.patterns.map((p) => p.id),
    ["federated-query", "federated-analysis", "federated-learning", "central-tre", "federated-tre"],
  );
  for (const p of file.patterns) assert.ok(p.products.length > 0 && p.products.every((x) => x.product && x.name), p.id);
});

test("only the pooling patterns move patient-level records", () => {
  const moves = file.patterns.filter((p) => p.steps.some((s) => s.send === "data")).map((p) => p.id);
  assert.deepEqual(moves, ["central-tre", "federated-tre"]);
});

test("a step has exactly one action", () => {
  const bad = { ...file, patterns: [{ ...file.patterns[0], steps: [{ caption: "x", send: "query", dir: "out", local: "y" }, file.patterns[0].steps[1]] }] };
  assert.equal(PatternsFileSchema.safeParse(bad).success, false);
});

test("pattern slides get one click per step", () => {
  const s = loadStorylines(root).find((x) => x.id === "supply-side-partner")!;
  const deck = assembleDeck(s, { root, countries: loadSyntheticConfig(root).countries });
  const hybrid = file.patterns.find((p) => p.id === "federated-tre")!;
  assert.match(deck, new RegExp(`pattern: federated-tre\\n(you: true\\n)?clicks: ${hybrid.steps.length}\\n`));
  assert.doesNotMatch(deck, /pattern_clicks/);
});
