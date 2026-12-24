import { test } from "node:test";
import assert from "node:assert/strict";
import { entriesBySearch, entrySearch, searchesLine } from "../src/lib/site-intel-model";

test("shortlist entries are checked against the search they were added from", () => {
  const list = { search: "condition=lung+cancer&countries=France", rwdSearch: "mode=rwd&cat=all&go=1&condition=lung+cancer" };
  const entries = [
    { id: "a", kind: "registry", search: "" }, // older entry: the shortlist's search
    { id: "b", kind: "registry", search: "condition=lung+cancer&countries=Germany" },
    { id: "c", kind: "registry", search: "condition=lung+cancer&countries=France" },
    { id: "d", kind: "rwd", search: "" },
  ];
  assert.equal(entrySearch(entries[0], list), list.search);
  assert.equal(entrySearch(entries[3], list), list.rwdSearch);
  const reg = entriesBySearch(entries, list, "registry");
  assert.deepEqual([...reg.keys()], [list.search, "condition=lung+cancer&countries=Germany"]);
  assert.deepEqual(reg.get(list.search)!.map((e) => e.id), ["a", "c"]);
  assert.deepEqual([...entriesBySearch(entries, list, "rwd").values()].flat().map((e) => e.id), ["d"]);
  // An entry with no search anywhere is left out (nothing to compare with).
  assert.equal(entriesBySearch([{ kind: "registry", search: "" }], { search: "", rwdSearch: "" }, "registry").size, 0);
});

test("the shortlist CSV names every search its entries came from", () => {
  assert.equal(searchesLine("condition=a"), "Search: /sites?condition=a");
  assert.equal(searchesLine("condition=a\ncondition=b"), "Searches: /sites?condition=a; /sites?condition=b");
});
