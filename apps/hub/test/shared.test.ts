import assert from "node:assert/strict";
import test from "node:test";
import { shared, trimCache } from "../src/lib/shared.ts";

test("one value per name, however often it is asked for", () => {
  const a = shared("test.one", () => new Map([["k", 1]]));
  assert.equal(shared("test.one", () => new Map<string, number>()), a);
  assert.notEqual(shared("test.two", () => new Map<string, number>()), a);
});

test("a cache keeps the newest entries within its weight, and always the newest", () => {
  const c = new Map([["a", 40], ["b", 30], ["c", 50]]);
  trimCache(c, (v) => v, 90);
  assert.deepEqual([...c.keys()], ["b", "c"]);
  c.set("d", 500);
  trimCache(c, (v) => v, 90);
  assert.deepEqual([...c.keys()], ["d"]);
});
