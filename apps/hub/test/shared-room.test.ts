import assert from "node:assert/strict";
import { test } from "node:test";
import { droppable, MANY_PAPERS, roomForPapers, searching, trimByPapers } from "../src/lib/shared";

test("room for many papers: CTIS's records go, DRKS's only for a search too large to read, and nothing while registries are searched", async () => {
  const gone: string[] = [];
  droppable("ctis", () => gone.push("ctis"));
  droppable("drks", () => gone.push("drks"));
  roomForPapers(MANY_PAPERS, true);
  assert.deepEqual(gone, []);
  roomForPapers(MANY_PAPERS + 1, true);
  assert.deepEqual(gone, ["ctis"]);
  let done = () => {};
  const search = searching(new Promise<void>((r) => (done = r)));
  roomForPapers(5000, false);
  assert.deepEqual(gone, ["ctis"]);
  done();
  await search;
  roomForPapers(5000, false);
  assert.deepEqual(gone, ["ctis", "ctis", "drks"]);
  await assert.rejects(searching(Promise.reject(new Error("no"))));
  roomForPapers(5000, true);
  assert.equal(gone.length, 4);
});
test("remembered searches: the oldest go beyond 12,000 papers, the newest always stays", async () => {
  const kept = new Map<string, { value: Promise<number> }>();
  const weigh = trimByPapers("test", kept);
  const add = (k: string, n: number) => {
    const value = Promise.resolve(n);
    kept.set(k, { value });
    weigh(value, n);
  };
  add("a", 300);
  add("b", 5000);
  add("c", 5000);
  assert.deepEqual([...kept.keys()], ["a", "b", "c"]);
  add("d", 5000);
  assert.deepEqual([...kept.keys()], ["c", "d"]);
  add("e", 20_000);
  assert.deepEqual([...kept.keys()], ["e"]);
});
