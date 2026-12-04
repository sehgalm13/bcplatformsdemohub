import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

const num = (t: string) => (t.trim().startsWith("<") ? null : Number(t.replace(/[^\d]/g, "")));

// Every number shown for a pattern must agree across the diagram and the evidence panels.
test("data access patterns: numbers agree across the diagram and the evidence panels", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page);
  await page.setViewportSize({ width: 1920, height: 1080 });
  const p = page;
  const base = "";
  const problems: string[] = [];
  const fail = (ind: string, pat: string, msg: string) => problems.push(`${ind} / ${pat}: ${msg}`);
  for (const ind of ['nsclc', 't2d', 'ovarian-cancer']) {
    await p.goto(`${base}/patterns?indication=${ind}`); await p.waitForTimeout(400);
    const tables = async (testid: string): Promise<string[][]> => p.getByTestId(testid).evaluate((t) => [...t.querySelectorAll("tr")].map((r) => [...r.children].map((c) => (c.textContent ?? "").trim())));
    // Inside panel: matching the question, per site (header row has site short names).
    const inside = async () => {
      const rows = await tables('ev-inventory');
      const head = rows[0].slice(1);
      const match = rows.find((r) => r[0].startsWith('Matching')).slice(1);
      return Object.fromEntries(head.map((h, i) => [h, match[i]]));
    };
    // --- Federated queries
    await p.getByRole('tab', { name: /Federated queries/ }).click(); await p.waitForTimeout(200);
    let ins = await inside();
    const counts = await tables('ev-counts');
    for (const r of counts.slice(1, -1)) { const k = r[0].replace('Synthetic site ', ''); if (ins[k] !== r[1]) fail(ind, 'FQ', `count ${k}: table ${r[1]} vs inside ${ins[k]}`); }
    const steps = await tables('ev-fq-steps');
    const lastStep = steps.at(-1); const total = counts.at(-1)[1];
    if (!total.startsWith(lastStep[1])) fail(ind, 'FQ', `total ${total} vs last step ${lastStep[1]}`);
    for (let i = 2; i < steps.length; i++) if (num(steps[i][1]) > num(steps[i - 1][1])) fail(ind, 'FQ', `funnel grows at ${steps[i][0]}`);
    // Diagram node statuses after the counting step equal the table.
    for (let k = 0; k < 4; k++) { await p.getByTestId('pattern-next').click(); }
    await p.waitForTimeout(1800);
    const nodes = await p.locator('.wb-walk svg text.pat-status').allTextContents();
    const hub = nodes[0];
    const siteCounts = counts.slice(1, -1).map((r) => r[1]);
    for (const c of siteCounts) if (!nodes.some((t) => t === `${c} patients`)) fail(ind, 'FQ', `diagram lacks ${c} patients`);
    const sum = siteCounts.map(num).filter((v) => v !== null).reduce((a, v) => a + v, 0);
    if (!hub.includes(sum.toLocaleString('en-GB'))) fail(ind, 'FQ', `hub "${hub}" vs sum ${sum}`);
    // --- Federated analysis: per-site treatment counts add up to the site's matching patients.
    await p.getByRole('tab', { name: /Federated analysis/ }).click(); await p.waitForTimeout(200);
    ins = await inside();
    const fa = await tables("ev-site-aggregates");
    const siteNames = fa[0].slice(1).map((h) => h.split(' · ')[0]);
    const bodyRows = fa.slice(2).filter((r) => !r[0].startsWith('Labs'));
    const per = fa[1].length / siteNames.length;
    siteNames.forEach((sn, i) => {
      const vals = bodyRows.map((r) => r[1 + i * per]);
      const exact = vals.map(num).filter((v) => v !== null).reduce((a, v) => a + v, 0);
      const small = vals.filter((v) => v.startsWith('<')).length;
      const target = num(ins[sn]);
      if (!(exact <= target && target <= exact + 9 * small)) fail(ind, 'FA', `${sn}: treatments ${exact}+${small}x<10 vs matching ${target}`);
      const header = num(fa[0][1 + i].split(' · ')[1]);
      if (header !== target) fail(ind, 'FA', `${sn}: header ${header} vs matching ${target}`);
    });
    // --- Federated learning
    await p.getByRole('tab', { name: /Federated learning/ }).click(); await p.waitForTimeout(200);
    ins = await inside();
    const fl = await tables("ev-model").catch(() => null);
    if (!fl) fail(ind, 'FL', 'no model table');
    else for (const r of fl.slice(1)) {
      if (!r[0].startsWith('Synthetic site')) continue;
      const k = r[0].replace("Synthetic site ", ""); const n = num(r[1]); const d = num(r[2]);
      if (n !== null && n > num(ins[k])) fail(ind, 'FL', `${k}: model n ${n} > matching ${ins[k]}`);
      if (d !== null && n !== null && d > n) fail(ind, 'FL', `${k}: deaths ${d} > n ${n}`);
      if (r.slice(3).some((v) => v !== 'too few to train' && !(Number(v) > 0.05 && Number(v) < 20))) fail(ind, 'FL', `${k}: odd ORs ${r.slice(3).join(',')}`);
    }
    // --- Centralised TRE: records into the TRE equal matching patients.
    await p.getByRole('tab', { name: /Centralised/ }).click(); await p.waitForTimeout(200);
    ins = await inside();
    const into = (await p.locator('[data-testid="ev-back"] .ev-site-name').first().textContent()) ?? "";
    for (const m of into.matchAll(/([\d,]+) records from Synthetic site ([A-Z]{2}-\d+)/g)) if (num(m[1]) !== num(ins[m[2]])) fail(ind, 'CT', `${m[2]} pooled ${m[1]} vs matching ${ins[m[2]]}`);
    // --- Hybrid: route A pooled records equal matching; per-site table rows exist for all 4.
    await p.getByRole('tab', { name: /hybrid/ }).click(); await p.waitForTimeout(200);
    ins = await inside();
    const hy = await tables('ev-hybrid-results');
    if (hy.length - 1 !== 4) fail(ind, 'HY', `rows ${hy.length - 1}`);
    for (const r of hy.slice(1)) {
      const k = r[0].replace(/^[AB]\s*/, '');
      const m = r[1].match(/from ([\d,]+) pooled records/);
      if (m && num(m[1]) !== num(ins[k])) fail(ind, 'HY', `${k} pooled ${m[1]} vs matching ${ins[k]}`);
    }
  }
  expect(problems).toEqual([]);
});
