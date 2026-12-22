import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { loadSummaryPrompt } from "@demo-hub/content";
import { bound, buildSchematic, checkSummary, itemFor, itemsKey, line, namesIn, place, type RawSummary } from "../src/lib/study-summary-model";

const FX = JSON.parse(readFileSync(path.join(import.meta.dirname, "../../../tests/e2e/fixtures/protocol-ai.json"), "utf8")) as { protocol: string; summary: RawSummary };

test("summary prompt is versioned", () => {
  assert.match(loadSummaryPrompt().version, /^\d+$/);
});

test("checkSummary keeps quoted points and named medicines, drops the rest", () => {
  const c = checkSummary(FX.protocol, FX.summary);
  assert.deepEqual(
    c.overview.map((p) => p.topic),
    ["question", "design", "population", "outcome", "period"],
  );
  assert.ok(c.dropped.some((d) => d.part === "summary" && /national cancer registries/.test(d.text)));
  assert.deepEqual(
    c.drugs.map((d) => d.name),
    ["third-generation EGFR inhibitor", "first- or second-generation EGFR inhibitor"],
  );
  assert.ok(c.dropped.some((d) => d.part === "medicine" && d.text === "osimertinib" && d.why === "not named in the protocol"));
  // a gap without a quote is kept, with no quote
  assert.equal(c.gaps.length, 2);
  assert.equal(c.gaps[1].quote, "");
  assert.ok(c.gaps[0].span);
  // source not stated: no part; index and groups found
  assert.equal(c.design.source, null);
  assert.equal(c.design.index?.text, "Start of first-line systemic treatment");
  assert.equal(c.design.groups.length, 2);
  assert.deepEqual(c.design.period && [c.design.period.from, c.design.period.to], ["2016", "2023"]);
});

test("window numbers not in their quote are removed, open ends kept", () => {
  const c = checkSummary(FX.protocol, FX.summary);
  const [malig, cov, fu, minFu] = c.design.windows;
  assert.deepEqual([malig.start, malig.end, malig.unit], [-5, 0, "years"]);
  assert.equal(cov.start, null);
  assert.equal(cov.startOpen, false);
  assert.deepEqual(cov.removed, ["start -12 months (not in the quote)"]);
  assert.equal(fu.end, null);
  assert.equal(fu.endOpen, true);
  assert.deepEqual([minFu.start, minFu.end], [0, 6]);
});

test("a window whose quote is not in the protocol is dropped; an open flag with a number is ignored", () => {
  const raw: RawSummary = structuredClone(FX.summary);
  raw.design.windows = [
    { label: "Washout", kind: "washout", start: -90, end: 0, unit: "days", start_open: false, end_open: false, relative_to: "index date", text: "", quote: "No use of any EGFR inhibitor within 90 days before." },
    { label: "Look-back", kind: "lookback", start: -5, end: 0, unit: "years", start_open: true, end_open: false, relative_to: "index date", text: "", quote: "Any other primary malignancy within 5 years before the index date." },
  ];
  const c = checkSummary(FX.protocol, raw);
  assert.equal(c.design.windows.length, 1);
  assert.equal(c.design.windows[0].startOpen, false);
  assert.ok(c.dropped.some((d) => d.part === "window" && d.text === "Washout"));
});

test("line removes links and emails and cuts long text", () => {
  assert.equal(line("See https://example.org/x or mail a@b.org now"), "See or mail now");
  assert.equal(line("x".repeat(20), 10).length, 10);
});

test("namesIn matches whole words, folded", () => {
  assert.ok(namesIn("Patients starting a Third-generation EGFR inhibitor.", "third-generation EGFR inhibitor"));
  assert.ok(!namesIn("osimertinibs", "osimertinib"));
  assert.ok(!namesIn("anything", "ab"));
});

test("bounds read in the protocol's unit; place keeps the index date between the sides", () => {
  assert.deepEqual(bound(-12, false, "months", "start"), { days: -12 * 30.44, open: false, label: "12 months before" });
  assert.equal(bound(1, false, "years", "end").label, "1 year after");
  assert.equal(bound(0, false, "days", "start").label, "index date");
  assert.equal(bound(null, true, "days", "start").label, "any time before");
  assert.equal(bound(null, false, "days", "end").label, "not stated");
  const left = place(0, 365, 180);
  assert.ok(left > 0.3 && left < 0.7);
  assert.equal(place(-365, 365, 180), 0);
  assert.equal(place(180, 365, 180), 1);
  assert.ok(place(0, 0, 100) < 0.5 && place(0, 100, 0) > 0.5);
});

const items = [
  { id: "i1", kind: "inclusion", arm: "", wording: "Age 18 or older", quote: "Adults aged 18 years or older at diagnosis of non-small cell lung cancer, stage IIIB or IV." },
  { id: "i2", kind: "exclusion", arm: "", wording: "Other primary malignancy within 5 years", quote: "Any other primary malignancy within 5 years before the index date." },
  { id: "i3", kind: "index", arm: "", wording: "Start of first-line treatment", quote: "Index date: the start of first-line systemic treatment." },
  { id: "i4", kind: "outcome", arm: "", wording: "Overall survival", quote: "Outcome: overall survival, from the index date to death from any cause." },
  { id: "i5", kind: "arm", arm: "3G", wording: "Third-generation EGFR inhibitor", quote: "Arms: patients starting a third-generation EGFR inhibitor, and patients starting a first- or second-generation EGFR inhibitor." },
];

test("buildSchematic: flow from the items, design parts linked, what is missing listed", () => {
  const c = checkSummary(FX.protocol, FX.summary);
  const s = buildSchematic(c.design, items, "confirmed");
  assert.equal(s.shapeLabel, "Comparative cohort study");
  assert.deepEqual(s.inclusion.map((b) => b.itemId), ["i1"]);
  assert.deepEqual(s.exclusion.map((b) => b.itemId), ["i2"]);
  assert.equal(s.index?.itemId, "i3");
  assert.equal(s.outcomes[0].itemId, "i4");
  // the group's quote is inside the arm item's quote
  assert.equal(s.groups[0].itemId, "i5");
  assert.equal(s.period?.text, "2016 to 2023");
  assert.equal(s.rows.length, 4);
  assert.equal(s.rows[0].label, "Other malignancy look-back");
  assert.equal(Math.round(s.before), Math.round(5 * 365.25));
  assert.equal(Math.round(s.after), Math.round(6 * 30.44));
  assert.ok(s.missing.includes("Baseline covariates: its start is not stated."));
  assert.ok(!s.missing.some((m) => /index date/.test(m)));
});

test("buildSchematic without design parts falls back to the items and says what is missing", () => {
  const empty = checkSummary("nothing here at all", { ...FX.summary, design: { ...FX.summary.design, groups: [], windows: [], outcomes: [], index: { text: "", quote: "" }, period: { from: "", to: "", quote: "" } } });
  const s = buildSchematic(empty.design, items, "proposals");
  assert.equal(s.groups[0].text, "3G");
  assert.equal(s.outcomes[0].text, "Overall survival");
  assert.equal(s.index?.text, "Start of first-line treatment");
  assert.ok(s.missing.includes("No follow-up window is stated."));
  assert.ok(s.missing.includes("No study period is stated."));
  const none = buildSchematic(empty.design, [], "none");
  assert.ok(none.missing.includes("No index date (time zero) is stated."));
  assert.ok(none.missing.includes("No cohort, arm or comparator is stated."));
});

test("itemFor needs overlapping protocol words; itemsKey ignores order and notices edits", () => {
  assert.equal(itemFor("short", items), undefined);
  assert.equal(itemFor("Outcome: overall survival, from the index date", items, ["outcome"]), "i4");
  assert.equal(itemFor("Outcome: overall survival, from the index date", items, ["inclusion"]), undefined);
  const k = itemsKey(items);
  assert.equal(itemsKey([...items].reverse()), k);
  assert.notEqual(itemsKey(items.map((i) => (i.id === "i1" ? { ...i, wording: "Age 21 or older" } : i))), k);
  assert.notEqual(itemsKey(items.slice(1)), k);
});
