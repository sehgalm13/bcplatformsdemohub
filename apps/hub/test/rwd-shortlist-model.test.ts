import assert from "node:assert/strict";
import { test } from "node:test";
import type { OverviewInstitution, OverviewRecord } from "../src/lib/rwd-overview-model";
import { evidenceLine, recordIndex, rwdShortlistChanges, rwdShortlistCsv, rwdSiteKey, rwdSnapshot } from "../src/lib/rwd-shortlist-model";

const UH = { id: "https://ror.org/0exampl01", name: "University Hospital Example (fictional)", city: "Exampleburg", score: 1 };
const inst = (over: Partial<OverviewInstitution> = {}): OverviewInstitution => ({
  key: `ror:${UH.id}`,
  name: UH.name,
  ror: UH,
  listedAs: [],
  countries: ["Germany"],
  sourceCount: 2,
  studiesOnly: false,
  strong: 3,
  weak: 1,
  sources: [
    { source: "ema", strong: 1, weak: 0, holders: [], ids: { strong: ["1"], weak: [] } },
    { source: "bbmri", strong: 2, weak: 1, holders: [], ids: { strong: ["c1", "c2"], weak: ["c9"] } },
  ],
  ern: { hospital: "UH", hospitalId: "n:1", members: [{ network: "EURACAN", type: "Full Member", coordinator: false, since: "" }] },
  ...over,
});
const rec = (source: OverviewRecord["source"], id: string, title: string): OverviewRecord => ({ source, id, title, holder: "", kind: { key: "named", label: "", strong: true }, url: `https://example.org/${id}`, size: "" });
const RECORDS = recordIndex([rec("ema", "1", "Example registry"), rec("bbmri", "c1", "Lung collection"), rec("bbmri", "c2", "Tumour collection"), rec("bbmri", "c3", "New collection"), rec("bbmri", "c9", "Broad collection")]);

test("a snapshot keeps the counted records per source with their titles, and the badges", () => {
  const s = rwdSnapshot(inst(), { weak: false }, RECORDS);
  assert.equal(s.siteKey, rwdSiteKey(`ror:${UH.id}`));
  assert.deepEqual([s.kind, s.name, s.city, s.country, s.rorId, s.studies], ["rwd", UH.name, "Exampleburg", "Germany", UH.id, 3]);
  assert.deepEqual(s.studyKeys, ["bbmri:c1", "bbmri:c2", "ema:1"]);
  assert.deepEqual(s.evidence.sources, [{ source: "ema", n: 1 }, { source: "bbmri", n: 2 }]);
  assert.equal(s.evidence.titles["bbmri:c1"], "Lung collection");
  assert.deepEqual(s.evidence.ern, ["EURACAN"]);
  assert.equal(evidenceLine(s.evidence), "EMA data sources 1 · BBMRI-ERIC 2");
  // A search that counts weaker matches counts them in the snapshot too.
  assert.equal(rwdSnapshot(inst(), { weak: true }, RECORDS).studies, 4);
});

test("changes: new records with titles and links, records no longer listed with the recorded titles, institutions no longer found", () => {
  const before = rwdSnapshot(inst(), { weak: false }, RECORDS);
  const now = inst({ sources: [{ source: "bbmri", strong: 2, weak: 0, holders: [], ids: { strong: ["c1", "c3"], weak: [] } }] });
  const ch = rwdShortlistChanges([before], [now], { weak: false }, RECORDS);
  assert.equal(ch.length, 1);
  assert.deepEqual(ch[0].added, [{ key: "bbmri:c3", source: "BBMRI-ERIC", title: "New collection", url: "https://example.org/c3" }]);
  assert.deepEqual(ch[0].removed.map((r) => [r.key, r.title]), [["bbmri:c2", "Tumour collection"], ["ema:1", "Example registry"]]);
  // Nothing changed: no entry.
  assert.deepEqual(rwdShortlistChanges([before], [inst()], { weak: false }, RECORDS), []);
  // No longer in the result.
  assert.deepEqual(rwdShortlistChanges([before], [], { weak: false }, RECORDS)[0], { siteKey: before.siteKey, name: UH.name, found: false, added: [], removed: [] });
  const sources = new Set(before.studyKeys.map((k) => k.split(":")[0]));
  assert.deepEqual(rwdShortlistChanges([before], [], { weak: false }, RECORDS, sources), [], "nothing is gone when its source could not be read");
});

test("the CSV section for real-world data entries", () => {
  const s = rwdSnapshot(inst(), { weak: false }, RECORDS);
  const csv = rwdShortlistCsv([{ ...s, status: "contacted", notes: "=call back", addedBy: "e2e", addedAt: "2026-12-15T00:00:00Z" }], "mode=rwd&cat=all&condition=lung+cancer");
  assert.match(csv, /# Search: \/sites\?mode=rwd&cat=all&condition=lung\+cancer/);
  assert.match(csv, /University Hospital Example \(fictional\),Exampleburg,Germany,https:\/\/ror\.org\/0exampl01,Contacted,'=call back,3,EMA data sources 1 · BBMRI-ERIC 2,EURACAN,,e2e,2026-12-15/);
});
