import assert from "node:assert/strict";
import { test } from "node:test";
import { inOrder, overInOrder, progressShare, searchKey, stepsDone, type Stage } from "../src/lib/progress-model";

const stage = (id: string, state: Stage["state"], over: Partial<Stage> = {}): Stage => ({ id, label: id, state, note: "", weight: 1, ...over });

test("a search has one key, however its address is written", () => {
  assert.equal(searchKey({ condition: "lung cancer", countries: ["Germany", "France"], terms: "" }), searchKey(new URLSearchParams("countries=France&condition=lung+cancer&countries=Germany&part=search")));
  assert.notEqual(searchKey({ condition: "asthma" }), searchKey({ condition: "asthma", refresh: "1" }));
});

test("the bar is the share of steps done, by weight; waiting and uncounted steps add nothing", () => {
  assert.equal(progressShare([]), 0);
  assert.equal(progressShare([stage("a", "done"), stage("b", "waiting", { weight: 3 })]), 0.25);
  assert.equal(progressShare([stage("a", "done"), stage("b", "running")]), 0.5);
  assert.equal(progressShare([stage("a", "running", { done: 30, total: 60 })]), 0.5);
  // A failed or skipped step is over: the search goes on without it.
  assert.equal(progressShare([stage("a", "failed"), stage("b", "skipped")]), 1);
  assert.equal(stepsDone([stage("a", "failed"), stage("b", "running"), stage("c", "done")]), 2);
});

test("steps are ticked one after the other: one that is over before its turn waits for it", () => {
  const all = [stage("a", "running", { done: 1, total: 4 }), stage("b", "done", { note: "5 found" }), stage("c", "failed"), stage("d", "waiting")];
  assert.equal(overInOrder(all), 0);
  assert.deepEqual(inOrder(all, 0).map((s) => [s.state, s.note]), [["running", ""], ["waiting", ""], ["waiting", ""], ["waiting", ""]]);
  const next = [{ ...all[0], state: "done" as const }, ...all.slice(1)];
  assert.equal(overInOrder(next), 3);
  assert.deepEqual(inOrder(next, 1).map((s) => s.state), ["done", "running", "waiting", "waiting"]);
  assert.deepEqual(inOrder(next, 9).map((s) => s.state), ["done", "done", "failed", "running"], "never further than the search is");
  assert.equal(stepsDone(inOrder(next, 2)), 2);
});
