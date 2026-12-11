import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("decks require sign-in", async ({ request }) => {
  const res = await request.get("/decks/flagship/", { maxRedirects: 0 });
  expect(res.status()).toBeGreaterThanOrEqual(300);
  expect(res.status()).toBeLessThan(400);
  expect(res.headers()["location"]).toBe("/login");

  const asset = await request.get("/decks/flagship/index.html", { maxRedirects: 0 });
  expect(asset.status()).not.toBe(200);
});

test("signed-in presenter opens the flagship deck and presenter view", async ({ page }) => {
  await signIn(page);
  await page.locator("header nav").getByRole("link", { name: "Slides", exact: true }).click();
  await expect(page.getByTestId("deck-row")).toHaveCount(10);

  await page.goto("/decks/flagship/2");
  await expect(page.getByRole("heading", { name: "What a feasibility answer looks like" })).toBeVisible();
  // The payoff slide frames the live chart, which carries the synthetic label.
  const chart = page.frameLocator("iframe.hub-chart").first();
  await expect(chart.getByTestId("synthetic-label").first()).toBeVisible({ timeout: 20000 });
  await expect(chart.getByTestId("hero-value")).toHaveText(/^[\d,]+$/);

  await page.goto("/decks/flagship/presenter/1");
  // Speaker notes carry the structured demo script.
  await expect(page.getByText("Before we show anything, let us check").first()).toBeVisible();
  await expect(page.getByText("If asked:").first()).toBeVisible();
});

test("every storyline deck opens with its first slide and live payoff", async ({ page }) => {
  await signIn(page);
  for (const deck of ["breast-her2", "t2d-cardiometabolic", "ra-immunology"]) {
    await page.goto(`/decks/${deck}/1`);
    await expect(page.getByRole("heading", { name: "Your situation" })).toBeVisible();
    await page.goto(`/decks/${deck}/2`);
    const chart = page.frameLocator("iframe.hub-chart").first();
    await expect(chart.getByTestId("synthetic-label").first()).toBeVisible({ timeout: 20000 });
    await expect(chart.getByTestId("hero-value")).toHaveText(/^[\d,]+$/);
    // Presenters can pivot from the slide into the live simulator.
    await expect(page.getByRole("link", { name: /Open in simulator/ })).toHaveAttribute("href", /^\/simulator\?indication=/);
    // Every payoff map shows some small sites and explains them.
    await expect(chart.getByText("1 to 9 patients (exact number hidden to protect privacy)")).toBeVisible();
  }
});

test("the partner deck puts the hospital in the picture, with live synthetic numbers", async ({ page }) => {
  await signIn(page);
  await page.goto("/decks/supply-side-partner/1");
  await expect(page.getByRole("heading", { name: "Your situation" })).toBeVisible();
  // Payoff: the federated query, with the first data holder shown as the prospect's hospital.
  await page.goto("/decks/supply-side-partner/2");
  const fq = page.frameLocator('iframe[src*="/embed/patterns"]');
  await expect(fq.getByTestId("synthetic-label").first()).toBeVisible({ timeout: 20000 });
  await expect(fq.getByText("Your hospital")).toBeVisible();
  // Trust: what comes back, with the hospital's own aggregate tables first.
  await page.goto("/decks/supply-side-partner/3");
  const back = page.frameLocator('iframe[src*="/embed/evidence"]');
  await expect(back.getByText(/Your hospital \(synthetic example/).first()).toBeVisible({ timeout: 20000 });
  // IT: the data at the site and the code that runs on it, with what leaves.
  await page.goto("/decks/supply-side-partner/6");
  const site = page.frameLocator('iframe[src*="view=inside"]');
  await expect(site.getByTestId("ev-inventory")).toBeVisible({ timeout: 20000 });
  await expect(site.getByText("No patient-level records")).toBeVisible();
  await expect(site.getByTestId("synthetic-label").first()).toBeVisible();
});

test("deck paths cannot escape the deck folder", async ({ page }) => {
  await signIn(page);
  const res = await page.request.get("/decks/flagship/..%2F..%2F.env");
  const body = await res.text();
  expect(body).not.toContain("AUTH_SECRET");
  expect(body).not.toContain("DATABASE_URL");
});

test("deck navigation: visible buttons, and arrow keys still work after clicking a live chart", async ({ page }) => {
  await signIn(page);
  await page.goto("/decks/flagship/1");
  await expect(page.locator(".deck-nav")).toContainText("1 / 12");
  await page.getByRole("button", { name: "Next slide", exact: true }).click();
  await expect(page).toHaveURL(/\/decks\/flagship\/2$/);

  // Clicking into a framed chart must not trap the keyboard.
  const chart = page.frameLocator("iframe.hub-chart").first();
  await chart.locator("svg").first().click();
  await page.keyboard.press("ArrowRight");
  await expect(page).toHaveURL(/\/decks\/flagship\/3$/);
});

test("the data access patterns slide steps with the deck's arrow keys", async ({ page }) => {
  await signIn(page);
  await page.goto("/decks/flagship/11");
  const frame = page.frameLocator('iframe[src^="/embed/patterns"]');
  await expect(frame.getByRole("tab", { name: /Federated queries/ })).toHaveAttribute("aria-selected", "true", { timeout: 20000 });
  await expect(frame.getByTestId("pattern-caption")).toContainText("Press Next");
  await page.keyboard.press("ArrowRight");
  await expect(frame.getByTestId("pattern-caption")).toHaveText("The question goes out to every data holder.");
  await page.keyboard.press("ArrowRight");
  await expect(frame.getByTestId("pattern-caption")).toContainText("Each data holder runs it on its own data");
  await expect(frame.getByTestId("pattern-moved")).toContainText("none");
  await expect(page).toHaveURL(/\/decks\/flagship\/11\?clicks=2$/);
  await expect(page.getByRole("link", { name: /Open in hub/ }).first()).toHaveAttribute("href", /^\/patterns\?/);
});

test("the evidence slide shows what travels out and what comes back", async ({ page }) => {
  await signIn(page);
  await page.goto("/decks/breast-her2/12");
  // Slidev also renders the neighbouring slide, so pick the evidence frame by its address.
  const frame = page.frameLocator('iframe[src^="/embed/evidence"]');
  await expect(frame.getByTestId("evidence-panel")).toBeVisible({ timeout: 20000 });
  await expect(frame.getByText("What travels out")).toBeVisible();
  await expect(frame.getByTestId("synthetic-label")).toBeVisible();
  // Federated analysis: per-site aggregate tables, no patient rows.
  await expect(frame.getByTestId("ev-site-aggregates").first()).toContainText("First-line treatment");
  await expect(page.getByRole("link", { name: /Open in hub/ })).toHaveAttribute("href", /^\/patterns\?/);
});

test("the BC Unify deck opens on the harmonized record, then each stage", async ({ page }) => {
  await signIn(page);
  await page.goto("/decks/bc-unify/2");
  const frame = page.frameLocator('iframe[src*="/embed/unify"][src*="stage=ready"]');
  await expect(frame.getByTestId("unify-omop")).toBeVisible({ timeout: 20000 });
  await expect(frame.getByTestId("synthetic-label").first()).toBeVisible();
  await expect(page.getByRole("link", { name: /Open in hub/ })).toHaveAttribute("href", /^\/unify\?indication=nsclc&stage=ready/);
  await page.goto("/decks/bc-unify/3");
  await expect(page.frameLocator('iframe[src*="/embed/unify"][src*="stage=extract"]').getByTestId("unify-extract")).toBeVisible({ timeout: 20000 });
});

test("the BC Catalyst deck opens on a question answered from harmonized data", async ({ page }) => {
  await signIn(page);
  await page.goto("/decks/bc-catalyst/2");
  const frame = page.frameLocator('iframe[src*="/embed/catalyst"][src*="tool=catalyst-360"]');
  await expect(frame.getByTestId("catalyst-answer")).toBeVisible({ timeout: 20000 });
  await expect(frame.getByTestId("synthetic-label").first()).toBeVisible();
  await expect(page.getByRole("link", { name: /Open in hub/ })).toHaveAttribute("href", /^\/catalyst\?/);
  await page.goto("/decks/bc-catalyst/4");
  await expect(page.frameLocator('iframe[src*="/embed/catalyst"][src*="tool=composer"]').getByTestId("catalyst-segments")).toBeVisible({ timeout: 20000 });
});

test("the EHDS readiness deck shows the sample engagement: results, evidence and the five weeks", async ({ page }) => {
  await signIn(page);
  await page.goto("/decks/ehds-readiness/2");
  const payoff = page.frameLocator('iframe[src*="/embed/readiness"][src*="view=payoff"]');
  await expect(payoff.getByTestId("readiness-payoff")).toBeVisible({ timeout: 20000 });
  await expect(payoff.getByText("Example Regional Hospital (fictional)")).toBeVisible();
  await expect(page.getByRole("link", { name: /Open in hub/ })).toHaveAttribute("href", "/ehds/engagements");
  await page.goto("/decks/ehds-readiness/3");
  const dpo = page.frameLocator('iframe[src*="/embed/readiness"][src*="domain=privacy"]');
  await expect(dpo.getByTestId("readiness-domain")).toContainText("Article 71(1)");
  await page.goto("/decks/ehds-readiness/6");
  const trust = page.frameLocator('iframe[src*="/embed/readiness"][src*="view=evidence"]');
  // The regulation text is quoted verbatim.
  await expect(trust.getByTestId("readiness-evidence")).toContainText("Natural persons shall have the right to opt out at any time");
  await page.goto("/decks/ehds-readiness/8");
  await expect(page.frameLocator('iframe[src*="/embed/readiness"][src*="view=weeks"]').getByTestId("readiness-weeks")).toContainText("Week 5");
  await expect(page.getByRole("link", { name: /Open in hub/ })).toHaveAttribute("href", "/ehds/readiness");
  // Appendix: "Your hospital" is a synthetic site in an EU member state, never Japan.
  await page.goto("/decks/ehds-readiness/13");
  const ev = page.frameLocator('iframe[src*="/embed/evidence"]');
  await expect(ev.getByText(/Your hospital/).first()).toBeVisible({ timeout: 20000 });
  await expect(ev.locator("body")).not.toContainText("Japan");
});

test("the EHDS primary use deck: a patient summary payoff, coverage for IT, capabilities for the DPO, and a discharge report", async ({ page }) => {
  await signIn(page);
  await page.goto("/decks/ehds-primary-use/2");
  const payoff = page.frameLocator('iframe[src*="/embed/patient-summary"][src*="stage=deliver"]');
  await expect(payoff.getByTestId("ps-deliver")).toContainText("sections filled", { timeout: 20000 });
  await expect(payoff.getByText("Illustrative (synthetic data)")).toBeVisible();
  await expect(page.getByRole("link", { name: /Open in hub/ })).toHaveAttribute("href", /\/ehds\/primary-use\/patient-summary\?indication=nsclc&stage=deliver/);
  await page.goto("/decks/ehds-primary-use/3");
  await expect(page.frameLocator('iframe[src*="/embed/primary-use"][src*="view=coverage"]').getByTestId("coverage-matrix")).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole("link", { name: /Open in hub/ })).toHaveAttribute("href", "/ehds/primary-use/sample?tab=coverage");
  await page.goto("/decks/ehds-primary-use/5");
  await expect(page.frameLocator('iframe[src*="/embed/primary-use"][src*="view=capabilities"]').getByTestId("capability-board")).toContainText("Restrictions patients set", { timeout: 20000 });
  await expect(page.getByRole("link", { name: /Open in hub/ })).toHaveAttribute("href", "/ehds/primary-use/sample?tab=capabilities");
  // Appendix: the same synthetic patient's discharge report.
  await page.goto("/decks/ehds-primary-use/13");
  await expect(page.frameLocator('iframe[src*="/embed/category"][src*="category=discharge-reports"]').getByTestId("category-example")).toHaveAttribute("data-example", "discharge-report", { timeout: 20000 });
  await expect(page.getByRole("link", { name: /Open in hub/ })).toHaveAttribute("href", /\/ehds\/primary-use\/categories\/discharge-reports\?indication=nsclc/);
});

test("the EHDS secondary use deck: the payoff, the catalogue for IT, preparation for the DPO, and the output check", async ({ page }) => {
  await signIn(page);
  await page.goto("/decks/ehds-secondary-use/2");
  const payoff = page.frameLocator('iframe[src*="/embed/secondary-use"][src*="view=payoff"]');
  await expect(payoff.getByTestId("su-clock")).toContainText("4 September 2029", { timeout: 20000 });
  await expect(payoff.getByText("Illustrative (synthetic data)")).toBeVisible();
  await expect(page.getByRole("link", { name: /Open in hub/ })).toHaveAttribute("href", /\/ehds\/secondary-use\/request/);
  await page.goto("/decks/ehds-secondary-use/3");
  await expect(page.frameLocator('iframe[src*="/embed/secondary-use"][src*="view=catalogue"]').getByTestId("label-summary")).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole("link", { name: /Open in hub/ })).toHaveAttribute("href", "/ehds/secondary-use/catalogue?dataset=cancer-registry");
  await page.goto("/decks/ehds-secondary-use/4");
  const prep = page.frameLocator('iframe[src*="/embed/secondary-use"][src*="step=deliver"]');
  await expect(prep.getByTestId("su-funnel")).toContainText("illustrative scenario", { timeout: 20000 });
  await expect(prep.getByTestId("su-before")).toContainText("Pseudonym");
  await page.goto("/decks/ehds-secondary-use/6");
  const check = page.frameLocator('iframe[src*="/embed/secondary-use"][src*="step=check"]');
  await expect(check.getByTestId("output-listing")).toHaveAttribute("data-decision", "refuse", { timeout: 20000 });
  await expect(page.getByRole("link", { name: /Open in hub/ })).toHaveAttribute("href", /step=check/);
  // Appendix: what opt-outs would change, as a scenario.
  await page.goto("/decks/ehds-secondary-use/9");
  const oo = page.frameLocator('iframe[src*="/embed/secondary-use"][src*="view=optout"]');
  await expect(oo.getByTestId("oo-scenario")).toContainText("Scenario, not a figure", { timeout: 20000 });
  await expect(page.getByRole("link", { name: /Open in hub/ })).toHaveAttribute("href", "/ehds/secondary-use/opt-out?lens=researcher&rate=10&pattern=younger");
});
