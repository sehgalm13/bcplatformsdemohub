import assert from "node:assert/strict";
import { test } from "node:test";
import { READING_GROUP_IDS } from "@demo-hub/content";
import { teamCodes, verifyItems, type ProposedItem } from "../src/lib/protocol-check";
import { READING_GROUPS, groupOfKind, mergeProposals, orderProposals } from "../src/lib/protocol-reading";

// A fictional protocol excerpt.
const TEXT = [
  "3.2 Exclusion criteria",
  "Another primary malignancy diagnosed within 5 years before the index date.",
  "8 Covariates",
  "Baseline characteristics are assessed in the 12 months before the index date.",
  "Covariates: age, sex, smoking status and chronic obstructive pulmonary disease.",
].join("\n");
const item = (over: Partial<ProposedItem>): ProposedItem => ({ kind: "covariate", domain: "observation", arm: "", wording: "Smoking status", quote: "Covariates: age, sex, smoking status and chronic obstructive pulmonary disease.", values: {}, codes: [], decision: "", ...over });
const team = teamCodes([]);

test("readers: every kind has exactly one reader, and every reader has a task file id", () => {
  const kinds = READING_GROUPS.flatMap((g) => g.kinds).sort();
  assert.deepEqual(kinds, ["arm", "covariate", "exclusion", "inclusion", "index", "outcome", "period"]);
  assert.deepEqual(READING_GROUPS.map((g) => g.id), [...READING_GROUP_IDS]);
  assert.equal(groupOfKind("exclusion"), "eligibility");
  assert.equal(groupOfKind("index"), "period-index");
});

test("window: kept when its numbers are in the quote or in its own passage, removed otherwise", () => {
  const r = verifyItems(
    TEXT,
    [
      item({ kind: "exclusion", domain: "condition", wording: "Other primary malignancy", quote: "Another primary malignancy diagnosed within 5 years before the index date.", window: "within 5 years before the index date" }),
      item({ window: "within 12 months before the index date", windowQuote: "Baseline characteristics are assessed in the 12 months before the index date." }),
      item({ wording: "Sex", window: "within 365 days before the index date", windowQuote: "Baseline characteristics are assessed in the 12 months before the index date." }),
      item({ wording: "Age", window: "within 12 months before the index date", windowQuote: "Characteristics are assessed in the 24 months before the index date." }),
      item({ wording: "COPD", window: "at any time before the index date" }),
    ],
    team,
  );
  const [malignancy, smoking, sex, age, copd] = r.items;
  assert.equal(malignancy.window, "within 5 years before the index date");
  assert.equal(malignancy.windowQuote, "");
  assert.equal(smoking.window, "within 12 months before the index date");
  assert.ok(smoking.windowSpan && TEXT.slice(smoking.windowSpan[0], smoking.windowSpan[1]).startsWith("Baseline characteristics"));
  // 365 is in neither passage: removed and said so
  assert.equal(sex.window, "");
  assert.match(sex.removed.join(" "), /window "within 365 days before the index date" \(365 not in the quote\)/);
  // a window passage that is not in the protocol is removed with its window
  assert.equal(age.window, "");
  assert.match(age.removed.join(" "), /its passage is not in the protocol/);
  // a window without numbers needs no passage of its own
  assert.equal(copd.window, "at any time before the index date");
});

test("merge: a part read again replaces its waiting items only, and never brings back a dropped or confirmed item", () => {
  const p = (kind: ProposedItem["kind"], wording: string, status: "pending" | "accepted" | "dropped") => ({ kind, wording, quote: `${wording}.`, status, key: `${kind}-${wording}` });
  const earlier = [p("covariate", "Age", "pending"), p("covariate", "Sex", "dropped"), p("covariate", "BMI", "accepted"), p("outcome", "Overall survival", "pending")];
  const fresh = [p("covariate", "Age", "pending"), p("covariate", "Sex", "pending"), p("covariate", "Smoking", "pending"), p("covariate", "Region", "pending")];
  const confirmed = [{ kind: "covariate", wording: "Region", quote: "Region." }];
  const r = mergeProposals(earlier, fresh, ["covariates"], confirmed);
  const keys = r.proposals.map((x) => `${x.wording}:${x.status}`);
  assert.deepEqual(keys, ["Sex:dropped", "BMI:accepted", "Overall survival:pending", "Age:pending", "Smoking:pending"]);
  assert.equal(r.repeated, 2); // Sex (dropped before) and Region (already confirmed)
  // a whole new reading starts from nothing but still skips confirmed items
  assert.equal(mergeProposals([], fresh, READING_GROUPS.map((g) => g.id), confirmed).proposals.length, 3);
});

test("order: proposals by reader, each reader's items in the order it gave them", () => {
  const o = orderProposals([
    { kind: "covariate" as const, n: 1 },
    { kind: "period" as const, n: 2 },
    { kind: "exclusion" as const, n: 3 },
    { kind: "inclusion" as const, n: 4 },
    { kind: "covariate" as const, n: 5 },
  ]);
  assert.deepEqual(o.map((x) => `${x.kind}${x.n}`), ["exclusion3", "inclusion4", "covariate1", "covariate5", "period2"]);
});
