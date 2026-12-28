import { test } from "node:test";
import assert from "node:assert/strict";
import { releaseCopies, shared, usingCopies } from "../src/lib/shared";

test("the catalogue copies are let go only when memory is short, nobody uses them and none is being read", () => {
  const ema = shared("ema-rwd", () => ({ state: { a: 1 } as object | null, matching: null as object | null }));
  const hdr = shared("hdruk", () => ({ state: { a: 1 } as object | null, refreshing: {} as object | null }));
  const recent = shared("rwd-overview.recent", () => new Map([["x", 1]]));
  const tight = 250 * 1024 * 1024;
  assert.equal(releaseCopies(100 * 1024 * 1024), false, "enough room");
  usingCopies();
  assert.equal(releaseCopies(tight), false, "just used");
  assert.ok(ema.state);
  shared("copies.used", () => ({ at: 0 })).at = Date.now() - 120_000;
  assert.equal(releaseCopies(tight), true);
  assert.equal(ema.state, null);
  assert.ok(hdr.state, "one being read stays");
  assert.equal(recent.size, 0);
  const store = (globalThis as { __hubShared?: Map<string, unknown> }).__hubShared!;
  assert.equal(store.has("bbmri"), false, "a copy nobody asked for is not made here");
});
