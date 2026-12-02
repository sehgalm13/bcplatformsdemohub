import assert from "node:assert/strict";
import { test } from "node:test";
import {
  checkClaims,
  checkStoryline,
  findRepoRoot,
  lintText,
  loadContent,
  loadStorylines,
  renderRefs,
  type Capability,
  type Claim,
} from "../src/index";

const { claims, capabilities, banned } = loadContent();
const base = { claims, capabilities, banned };
const rules = (text: string, extra = {}) => lintText(text, { ...base, ...extra }).map((i) => `${i.level}:${i.rule}`);

test("flags unreferenced figures and quantity words", () => {
  assert.deepEqual(rules("Access to 40+ partners"), ["error:unreferenced-figure"]);
  assert.deepEqual(rules("Covers 85% of sites"), ["error:unreferenced-figure"]);
  assert.deepEqual(rules("Millions of records"), ["error:unreferenced-figure"]);
});

test("ignores claim refs, dates, list markers, code and fenced blocks", () => {
  assert.deepEqual(rules("[[claim:mosaic-aws-marketplace]]"), []);
  assert.deepEqual(rules("1. First item\nReview on 2027-01-01"), []);
  assert.deepEqual(rules("Run `pnpm data:generate --n 5`"), []);
  assert.deepEqual(rules("```text\nperson_id: 42\n```"), []);
});

test("scans speaker notes in HTML comments", () => {
  assert.deepEqual(rules("<!--\nWe have 300 partners\n-->"), ["error:unreferenced-figure"]);
});

test("flags certifications, hype words and retired products", () => {
  assert.deepEqual(rules("ISO 27001 certified"), [
    "error:unreferenced-certification",
    "error:unreferenced-certification",
  ]);
  assert.deepEqual(rules("A seamless experience"), ["error:hype-word"]);
  assert.deepEqual(rules("Then open BC Insight"), ["error:retired-product"]);
});

test("unknown references are errors", () => {
  assert.deepEqual(rules("[[claim:does-not-exist]]"), ["error:unknown-ref"]);
  assert.deepEqual(rules("[[cap:nope]]"), ["error:unknown-ref"]);
});

test("TODO-CLAIM warns, and fails when strict", () => {
  assert.deepEqual(rules("TODO-CLAIM partner count"), ["warning:todo-claim"]);
  assert.deepEqual(rules("TODO-CLAIM partner count", { strict: true }), ["error:todo-claim"]);
});

test("account-page mode blocks pricing and other prospects", () => {
  const opts = { mode: "account-page" as const, otherAccountNames: ["Other Pharma"] };
  assert.ok(rules("Our list price is attractive", opts).includes("error:pricing"));
  assert.ok(rules("Like we did for Other Pharma", opts).includes("error:other-prospect"));
});

test("claim expiry: warn within 30 days, fail after", () => {
  const c: Claim = { id: "x", kind: "figure", statement: "s", source: "doc", owner: "me", review_by: "2026-01-01" };
  const at = (d: string) => checkClaims([c], [], { today: new Date(`${d}T00:00:00Z`) }).map((i) => i.rule);
  assert.deepEqual(at("2025-12-31"), []);
  assert.deepEqual(at("2026-01-20"), ["claim-review-due"]);
  assert.deepEqual(at("2026-02-15"), ["claim-expired"]);
});

test("available capabilities need a claim; roadmap ones render with a tag", () => {
  const caps: Capability[] = [
    { id: "a", offering: "catalyst", name: "Thing A", status: "available" },
    { id: "b", offering: "catalyst", name: "Thing B", status: "roadmap" },
  ];
  assert.deepEqual(checkClaims([], caps).map((i) => i.rule), ["capability-unsourced"]);
  assert.equal(renderRefs("[[cap:b]]", { claims: [], capabilities: caps }), "Thing B (Roadmap)");
  assert.match(renderRefs("[[cap:b]]", { claims: [], capabilities: caps, html: true }), /roadmap-tag/);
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

test("established names with numbers are not figures", () => {
  assert.deepEqual(rules("Adults with type 2 diabetes on SGLT2 inhibitors"), []);
  assert.deepEqual(rules("Type 2 diabetes in 2 countries"), ["error:unreferenced-figure"]);
});

test("a comma-truncated slide parameter is caught", () => {
  const root = findRepoRoot();
  const flagship = structuredClone(loadStorylines(root).find((s) => s.id === "flagship")!);
  const item = flagship.agenda.find((i) => i.kind === "limits")!;
  // What YAML produces for { title: A, text: one, two }: an extra key with a null value.
  item.slide = { limits: [{ title: "A", text: "one", " two": null }] };
  assert.ok(checkStoryline(flagship, { root }).some((i) => i.rule === "slide-param"));
});
