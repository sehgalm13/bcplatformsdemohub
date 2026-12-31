import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const src = path.join(import.meta.dirname, "..", "src");

test("Site Intelligence uses one font and one short scale of sizes", () => {
  const css = readFileSync(path.join(src, "app/globals.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const own = /\.(?:si-atlas|sx-|fs-|fc-|ff-|fr-|fk-|fz-(?!matrix|cell)|sv\b|sv-|pb-|nd-|db-|rw|dx\b|dx-|ss-|bt-|mn\b)/;
  const stray = [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)].flatMap(([, selector, body]) =>
    own.test(selector) ? [...body.matchAll(/(?<![-\w])font-size:\s*([^;]+)/g)].map((m) => m[1].trim()).filter((v) => !/^(?:var\(--t-(?:sup|xs|s|m|l|xl|xxl)\)|inherit|0|1px|[\d.]+pt)(?: !important)?$/.test(v)).map((v) => `${selector.trim()}: ${v}`) : [],
  );
  assert.deepEqual(stray, [], "use a step of the scale (--t-xs … --t-xxl), not a size of its own");
});

test("the email of a saved search uses the same sizes", () => {
  const code = readFileSync(path.join(src, "lib/saved-search-email-html.ts"), "utf8");
  const sizes = [...code.matchAll(/(?<![\w.])(?:f|cell)\((?:big \? )?(\d+)/g)].map((m) => Number(m[1]));
  assert.ok(sizes.length > 30);
  assert.deepEqual([...new Set(sizes)].filter((n) => ![11, 12, 13, 14, 16, 20, 26].includes(n)), []);
});
