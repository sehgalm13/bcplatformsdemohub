import { expect, test } from "@playwright/test";
import { fixtures, signIn } from "./helpers";

test("presenter pages and APIs require sign-in", async ({ page, request }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/accounts");
  await expect(page).toHaveURL(/\/login/);

  const api = await request.post("/api/simulator", { data: { indication: "nsclc", countries: ["FI"] } });
  expect(api.status()).toBe(401);
});

test("the home page introduces the hub and leads to every tool; storylines have their own page", async ({ page }) => {
  await signIn(page);
  const home = page.getByTestId("home");
  await expect(home.getByRole("heading", { name: "Our offerings" })).toBeVisible();
  for (const name of ["Global data partner network", "BC Mosaic", "BC Unify", "BC Catalyst"])
    await expect(home.getByRole("heading", { name, exact: true })).toBeVisible();
  // Three EHDS offerings, each with its status: only the Readiness Assessment is available today.
  await expect(home.getByTestId("home-offering-ehds-readiness-assessment")).toContainText("Available today");
  for (const id of ["ehds-primary-use", "ehds-secondary-use"]) await expect(home.getByTestId(`home-offering-${id}`)).toContainText("Planned (roadmap)");
  // Every link on the home page opens a hub page.
  const hrefs = [...new Set(await home.locator("a").evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? "")))];
  expect(hrefs.length).toBeGreaterThan(5);
  for (const href of hrefs) {
    expect(href.startsWith("/")).toBe(true);
    expect((await page.request.get(href)).status(), href).toBe(200);
  }
  await expect(page.getByRole("link", { name: "BC Platforms Demo Hub, home" })).toHaveAttribute("href", "/");
  await home.getByRole("link", { name: /Browse storylines/ }).click();
  await expect(page).toHaveURL(/\/storylines$/);
  await expect(page.getByRole("heading", { name: "Storylines" })).toBeVisible();
  await expect(page.getByTestId("story-card").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Storylines", exact: true })).toHaveAttribute("aria-current", "page");
});

test("flagship storyline opens its feasibility question in the simulator", async ({ page }) => {
  await signIn(page);
  await page.goto("/storylines");
  await page.getByRole("link", { name: /From study question/ }).click();
  await page.waitForURL(/\/storylines\/flagship$/);
  await expect(page.locator("summary").getByText("Demo principles pass")).toBeVisible();

  await page.getByRole("link", { name: "Open simulator" }).click();
  const result = page.getByTestId("simulator-result");
  await expect(result).toBeVisible();
  await expect(result.getByTestId("synthetic-label").first()).toHaveText("Illustrative (synthetic data)");
  await expect(result.getByTestId("hero-value")).toHaveText(/^[\d,]+$/);
  for (const step of ["Stage III or IV", "Histology: Adenocarcinoma", "EGFR mutation detected"]) {
    await expect(result.locator(".criteria-list")).toContainText(step);
  }
  // Every chart renders and labels itself as synthetic.
  for (const title of ["Where the patients are", "How each criterion narrows the cohort", "First-line treatment", "Data completeness by site"]) {
    await expect(result.getByRole("heading", { name: title, exact: true })).toBeVisible();
  }
  expect(await result.getByTestId("synthetic-label").count()).toBeGreaterThanOrEqual(5);
});

test("changing a criterion re-runs the simulator", async ({ page }) => {
  await signIn(page);
  await page.goto("/simulator?indication=nsclc&countries=FI,EE,ES,JP&stages=III,IV");
  const hero = page.getByTestId("hero-value");
  const before = await hero.innerText();
  await page.getByRole("combobox", { name: "EGFR mutation", exact: true }).selectOption("positive");
  await expect(hero).not.toHaveText(before);
  await expect(page).toHaveURL(/biomarkers=egfr%3Apositive|biomarkers=egfr:positive/);
});

test("simulator API always labels results and rejects unknown inputs", async ({ page }) => {
  await signIn(page);
  const ok = await page.request.post("/api/simulator", {
    data: { indication: "t2d", countries: ["DE", "GB"] },
  });
  expect(ok.status()).toBe(200);
  const body = await ok.json();
  expect(body.label).toBe("Illustrative (synthetic data)");
  expect(body.byCountry).toHaveLength(2);
  expect(body.funnel[0].count.value).toBeGreaterThan(0);

  for (const bad of [
    { indication: "nsclc", countries: ["FI'; DROP TABLE person; --"] },
    { indication: "nsclc", countries: ["FI"], stages: ["V'--"] },
    { indication: "nsclc", countries: ["FI"], biomarkers: [{ id: "x) OR 1=1 --", status: "positive" }] },
    { indication: "nsclc", countries: ["FI"], dataTypes: ["genomics; DROP"] },
  ]) {
    const res = await page.request.post("/api/simulator", { data: bad });
    expect(res.status(), JSON.stringify(bad)).toBe(400);
  }
});

test("live chart embeds: signed-in only, framable by the hub only", async ({ page, request }) => {
  const anon = await request.get("/embed/funnel?indication=nsclc&countries=FI", { maxRedirects: 0 });
  expect(anon.status()).toBeGreaterThanOrEqual(300);
  expect(anon.status()).toBeLessThan(400);

  await signIn(page);
  const res = await page.goto("/embed/funnel?indication=nsclc&countries=FI,JP&biomarkers=egfr:positive");
  expect(res!.headers()["x-frame-options"]).toBe("SAMEORIGIN");
  expect(res!.headers()["content-security-policy"]).toContain("frame-ancestors 'self'");
  await expect(page.getByTestId("synthetic-label")).toBeVisible();
  await expect(page.locator("svg text").filter({ hasText: "EGFR mutation detected" }).first()).toBeVisible();

  const other = await page.goto("/simulator");
  expect(other!.headers()["x-frame-options"]).toBe("DENY");
});

test("every storyline has a run sheet with demo notes, discovery questions and a leave-behind", async ({ page }) => {
  await signIn(page);
  await page.goto("/storylines");
  await expect(page.getByTestId("story-card")).toHaveCount(10);
  for (const id of ["flagship", "breast-her2", "t2d-cardiometabolic", "ra-immunology", "supply-side-partner", "bc-unify", "bc-catalyst", "ehds-readiness", "ehds-primary-use", "ehds-secondary-use"]) {
    await page.goto(`/storylines/${id}`);
    await expect(page.getByRole("heading", { name: "Run of show" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Confirm before the meeting" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Leave-behind draft" })).toBeVisible();
    expect(await page.locator(".rs-say").count()).toBeGreaterThanOrEqual(8);
    await expect(page.getByRole("link", { name: "Open slides" })).toBeVisible();
  }
});

test("account page editor fills from the storyline's leave-behind draft", async ({ page }) => {
  const f = fixtures();
  await signIn(page);
  await page.goto(`/accounts/${f.accountId}`);
  const editor = page.getByTestId("page-editor");
  await editor.getByRole("combobox", { name: "Storyline" }).selectOption("ra-immunology");
  await editor.getByRole("button", { name: "Fill from storyline" }).click();
  await expect(editor.getByLabel("Headline")).toHaveValue("Seropositive rheumatoid arthritis, analysed inside a governed environment");
  await expect(editor.getByLabel(/Next steps/)).toHaveValue(/Share legal's governance requirements/);
});

test("the synthetic data catalog lists every indication and opens it in the simulator", async ({ page }) => {
  await signIn(page);
  await page.getByRole("link", { name: "Data", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Synthetic data catalog" })).toBeVisible();
  await expect(page.getByTestId("synthetic-label").first()).toHaveText("Illustrative (synthetic data)");
  await expect(page.getByTestId("catalog-card")).toHaveCount(10);
  await expect(page.getByTestId("catalog-matrix").locator("tbody tr")).toHaveCount(10);
  // Indications already used by a storyline link to it; the others say the data is ready.
  await expect(page.locator("#nsclc")).toContainText("Storyline ready");
  await expect(page.locator("#melanoma")).toContainText("The data is ready for one");
  await page.locator("#melanoma").getByRole("link", { name: "Explore in simulator" }).click();
  await page.waitForURL(/\/simulator\?indication=melanoma/);
  // The storyline request form was removed (December 2026).
  await expect(page.getByRole("link", { name: "Requests", exact: true })).toHaveCount(0);
  expect((await page.goto("/requests"))!.status()).toBe(404);
});

test("data access patterns show what crosses each data holder's boundary", async ({ page }) => {
  await signIn(page);
  await page.getByRole("link", { name: "Patterns", exact: true }).click();
  const ex = page.getByTestId("pattern-explorer");
  await expect(ex.getByRole("tab", { name: /Federated queries/ })).toHaveAttribute("aria-selected", "true");
  // Real counts from the synthetic extract, labelled.
  await expect(ex.getByTestId("synthetic-label")).toBeVisible();
  // Start state: every data holder's records are harmonized to OMOP inside its boundary, before any request.
  await expect(ex.getByTestId("pattern-caption")).toContainText("each data holder maps its own records to OMOP");
  await expect(ex.getByTestId("pat-omop")).toHaveCount(3);
  // Tokens stay where they arrived: after step 3, the query at each site and the counts at the portal.
  for (let i = 0; i < 3; i++) await ex.getByTestId("pattern-next").click();
  await ex.getByTestId("pattern-next").click();
  await expect(ex.getByTestId("pat-token-resting")).toHaveCount(6);
  await expect(ex.getByTestId("pattern-caption")).toContainText("No patient record has left a data holder");
  await expect(ex.getByTestId("pattern-moved")).toContainText("none");
  await expect(ex.getByText(/^Total [\d,]+/)).toBeVisible();

  // Centralised TRE: records move into the TRE.
  await ex.getByRole("tab", { name: /Centralised TRE/ }).click();
  await ex.getByTestId("pattern-next").click();
  await expect(ex.getByTestId("pattern-moved")).toContainText("from 3 of 3, into the TRE");
  await expect(ex.getByTestId("pattern-products")).toContainText("BC Mosaic · Centralised trusted research environment");

  // Hybrid: each data holder's rule decides whether its records move.
  await ex.getByRole("tab", { name: /hybrid/ }).click();
  await ex.getByTestId("pattern-next").click();
  await expect(ex.getByTestId("pattern-moved")).toContainText("from 2 of 4");
  await ex.getByRole("button", { name: /Data platform.*Switch rule/ }).click();
  await ex.getByTestId("pattern-next").click();
  await expect(ex.getByTestId("pattern-moved")).toContainText("from 3 of 4");

  // Side-by-side comparison, one click away.
  await page.getByRole("button", { name: "Compare all patterns" }).click();
  await expect(page.getByTestId("pattern-compare").locator("tbody tr")).toHaveCount(5);
  await page.getByRole("button", { name: "Back to the walkthrough" }).click();
  await expect(ex.getByTestId("pattern-caption")).toBeVisible();
});

test("the evidence view shows the hospital data, what travels out and what comes back", async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/patterns");
  // One screen: walkthrough, data, analysis and results without scrolling the page.
  expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);
  const ev = page.getByTestId("pattern-explorer");
  await expect(ev.getByTestId("synthetic-label").first()).toBeVisible();
  // 1. Inside each data holder: OMOP tables and one synthetic record.
  await expect(ev.getByTestId("ev-inventory").locator('th[title="OMOP table: condition_occurrence"]')).toContainText("Diagnoses");
  await expect(page.getByText(/One synthetic patient record \(SYN-\d+\)/)).toBeVisible();
  await expect(page.getByText("in this pattern, the record stays at the data holder")).toBeVisible();
  // 2. The cohort definition with OMOP domains; 3. counts per data holder.
  await expect(ev.getByTestId("ev-definition")).toContainText("Measurement");
  await expect(ev.getByTestId("ev-counts")).toContainText("<10");
  // The section the current step is about is highlighted.
  await page.getByTestId("pattern-next").click();
  await expect(page.getByTestId("ev-out")).toHaveClass(/ev-active/);

  // Another indication, and the model weights each data holder returns.
  await page.getByTestId("pattern-indication").selectOption("colorectal-cancer");
  await expect(page).toHaveURL(/indication=colorectal-cancer/);
  await page.getByRole("tab", { name: /Federated learning/ }).click();
  await expect(ev.getByTestId("ev-model")).toContainText("Combined model (weighted average)");
  // Centralised TRE: pooled patient-level rows, then aggregate results only.
  await page.getByRole("tab", { name: /Centralised TRE/ }).click();
  await expect(ev.getByTestId("ev-pooled").locator("tbody tr")).toHaveCount(3);
  await expect(page.getByText("in this pattern, a record like this moves into the TRE")).toBeVisible();
  // 4. Evidence questions for pharma, by persona.
  await expect(ev.getByTestId("ev-supports")).toContainText("HEOR / RWE");
});

test("the hybrid pattern: the same aggregate results from every site, produced two ways", async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/patterns?pattern=federated-tre");
  await expect(page.getByTestId("ev-hybrid-same")).toContainText("The same for every site");
  const out = page.getByTestId("ev-hybrid-out");
  await expect(out).toContainText("Route A · Sites that pool data");
  await expect(out).toContainText("Route B · Sites that keep data in place");
  const results = page.getByTestId("ev-hybrid-results");
  const routeA = results.locator('tbody tr[data-route="A"]');
  await expect(routeA).toHaveCount(2);
  await expect(results.locator('tbody tr[data-route="B"]')).toHaveCount(2);
  await expect(routeA.first()).toContainText("In the TRE, from");
  await expect(results.locator('tbody tr[data-route="B"]').first()).toContainText("At the site; only these numbers sent");
  // Step 1 (records into the TRE) highlights route A.
  await page.getByTestId("pattern-next").click();
  await expect(routeA.first()).toHaveClass(/ev-row-active/);
  // Switching a site to "code only" moves it to route B.
  await page.getByRole("button", { name: /Data holder \(Synthetic site [A-Z]{2}-\d\): pooling permitted\. Switch rule/ }).first().click();
  await expect(routeA).toHaveCount(1);
  await expect(results.locator('tbody tr[data-route="B"]')).toHaveCount(3);
});

test("the evidence panel slides to the table for each step", async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/patterns?pattern=federated-analysis");
  const car = page.getByTestId("evidence-carousel");
  const next = page.getByTestId("pattern-next");
  await expect(car).toHaveAttribute("data-panel", "inside");
  await next.click(); // code goes out
  await expect(car).toHaveAttribute("data-panel", "out");
  await next.click(); // runs on local data
  await expect(car).toHaveAttribute("data-panel", "inside");
  await next.click(); // aggregates come back
  await expect(car).toHaveAttribute("data-panel", "back");
  await next.click();
  await next.click(); // after the last step: evidence questions
  await expect(car).toHaveAttribute("data-panel", "questions");
  await expect(page.getByTestId("pattern-caption")).toHaveText("The evidence questions this pattern is typically used for.");
  // The tabs jump to any panel; the page never scrolls.
  await car.getByRole("tab", { name: /What travels out/ }).click();
  await expect(car).toHaveAttribute("data-panel", "out");
  expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);
});

test("the patterns page stays side by side in a typical laptop browser window", async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 1366, height: 650 });
  await page.goto("/patterns");
  const walk = await page.locator(".wb-walk").boundingBox();
  const car = await page.getByTestId("evidence-carousel").boundingBox();
  expect(car!.x).toBeGreaterThan(walk!.x + walk!.width - 5);
  expect(Math.abs(car!.y - walk!.y)).toBeLessThan(5);
  expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);
});

test("BC Unify walkthrough: raw sources to OMOP, with review and a trail for every value", async ({ page }) => {
  await signIn(page);
  await page.getByRole("link", { name: "BC Unify", exact: true }).click();
  const w = page.getByTestId("unify-walkthrough");
  // Honest framing, with the product page as the source of every quoted statement.
  await expect(page.getByTestId("unify-framing")).toContainText("It is not the BC Unify interface");
  await expect(page.getByTestId("unify-quote")).toContainText("Automates the ingestion, harmonization, and transformation");
  await expect(w.getByTestId("synthetic-label").first()).toBeVisible();
  // Ingest: five source systems, each with its own identifier.
  await expect(w.getByTestId("unify-source")).toHaveCount(5);
  await page.getByTestId("unify-next").click();
  await expect(w.getByTestId("unify-extract").locator("mark").first()).toBeVisible();
  for (let i = 0; i < 3; i++) await page.getByTestId("unify-next").click();
  // Validate: live checks across the site.
  await expect(w.getByTestId("unify-checks")).toContainText("Every code maps to a concept in the vocabulary");
  await page.getByTestId("unify-next").click();
  // Review: rows wait until a reviewer approves them; then every row is loaded.
  await expect(w.getByTestId("unify-lineage")).toContainText("Waiting");
  await page.getByRole("button", { name: /Approve all/ }).click();
  await expect(w.getByTestId("unify-lineage")).not.toContainText("Waiting");
  await page.getByTestId("unify-next").click();
  await expect(w).toHaveAttribute("data-stage", "ready");
  await expect(w.getByTestId("unify-waiting")).toHaveCount(0);
  await expect(w.getByTestId("unify-omop")).toContainText("condition_occurrence");
  // Another indication: a different synthetic hospital and patient, same stages.
  await page.goto("/unify?indication=t2d&stage=extract");
  await expect(page.getByTestId("unify-extract")).toContainText("Only in the note");
});

test("BC Catalyst walkthrough: from the harmonized data to cohorts, biomarkers and disease distribution", async ({ page }) => {
  await signIn(page);
  // The hand-off from the BC Unify walkthrough.
  await page.goto("/unify?indication=nsclc&stage=ready");
  await page.getByTestId("unify-to-catalyst").click();
  await expect(page.getByTestId("catalyst-composer")).toBeVisible();
  await expect(page.getByTestId("catalyst-framing")).toContainText("uses no AI");
  // Catalyst 360 (illustrative): a typed question is read by keyword matching, shown phrase by phrase.
  await page.getByTestId("catalyst-tab-catalyst-360").click();
  const prompt = page.getByTestId("catalyst-prompt");
  await prompt.fill("HER2 positive breast cancer, stage II or III, aged 40 to 70");
  await expect(page.getByTestId("catalyst-reading")).toContainText("HER2 positive");
  await expect(page.getByTestId("catalyst-reading")).toContainText("Aged 40-70");
  await page.getByTestId("catalyst-ask").click();
  await expect(page.getByTestId("catalyst-answer")).toContainText("Stage II or III");
  await expect(page.getByTestId("catalyst-total")).toHaveText(/^[\d,]+$/);
  await expect(page.getByTestId("catalyst-summary")).toContainText("Illustrative (synthetic data)");
  // Cohort Composer: criteria and segments run live.
  await page.getByRole("link", { name: /Refine in Cohort Composer/ }).click();
  await expect(page.getByTestId("catalyst-segments")).toBeVisible();
  await page.getByTestId("catalyst-segment").selectOption("sex");
  await expect(page.getByTestId("catalyst-segments")).toContainText("Female");
  // Biomarker Intelligence (patient data) and the ICD-10 Explorer.
  await page.getByTestId("catalyst-tab-biomarker").click();
  await expect(page.getByTestId("catalyst-biomarkers")).toContainText("tested");
  await page.getByTestId("catalyst-tab-icd10").click();
  await expect(page.getByTestId("catalyst-icd10")).toContainText("C34");
  // Trial Intelligence is never simulated.
  await page.getByTestId("catalyst-tab-trials").click();
  await expect(page.getByTestId("catalyst-trials")).toContainText("Not shown");
  await expect(page.getByTestId("catalyst-quote")).toContainText("Examine global trial activity");
});

test("EHDS: the offering line, a timeline citing the regulation verbatim, and the 5-week readiness assessment", async ({ page }) => {
  await signIn(page);
  await page.getByRole("link", { name: "EHDS", exact: true }).click();
  await expect(page.getByTestId("ehds-programme")).toBeVisible();
  // Only the Readiness Assessment is available; the three solutions are roadmap.
  await expect(page.getByTestId("ehds-offering-readiness")).toContainText("Available");
  for (const id of ["primary-use", "secondary-use", "spe"]) await expect(page.getByTestId(`ehds-offering-${id}`)).toContainText("Roadmap");
  await expect(page.getByTestId("ehds-offering-spe")).toContainText("EHDS-compliant SPE");
  // Dates trace to the cited text: open Article 105 and read it.
  const timeline = page.getByTestId("ehds-timeline");
  await timeline.locator("summary", { hasText: /^Article 105$/ }).first().click();
  await expect(timeline.locator("details[open] blockquote")).toContainText("This Regulation shall apply from 26 March 2027.");
  // The offering page: five weeks, the DRAFT notice, the model, and fictional sample outputs.
  await page.getByTestId("ehds-offering-readiness").getByRole("link", { name: /See the offering/ }).click();
  await expect(page.getByTestId("ehds-readiness")).toBeVisible();
  await expect(page.getByTestId("ehds-weeks").locator("> li")).toHaveCount(5);
  await expect(page.getByTestId("ehds-draft")).toContainText("pending review");
  await expect(page.getByTestId("ehds-domains").locator("article")).toHaveCount(8);
  await expect(page.getByTestId("ehds-sample")).toContainText("(fictional)");
  await expect(page.getByTestId("readiness-profile")).toHaveCount(2);
  await expect(page.getByTestId("roadmap-board")).toContainText("Now");
});
