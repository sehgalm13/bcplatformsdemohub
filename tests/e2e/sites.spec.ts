import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

// The dev server runs with CTGOV_FIXTURE (playwright.config.ts): crafted, fictional study records.
const SEARCH = "/sites?condition=lung+cancer&countries=Germany&countries=France&status=any";

test("Site Intelligence groups named institutions, keeps placeholders apart and attributes the source", async ({ page }) => {
  await signIn(page);
  await page.goto("/");
  await page.getByRole("navigation").getByRole("link", { name: "Site Intelligence" }).click();
  await page.waitForURL(/\/sites$/);
  await expect(page.getByTestId("si-band")).toContainText("Real public data from ClinicalTrials.gov");
  await expect(page.getByTestId("si-band")).toContainText("not the BC Platforms partner network");

  await page.getByLabel("Condition").fill("lung cancer");
  await page.getByTestId("si-countries").getByLabel("France").check();
  await page.getByRole("button", { name: "Find sites" }).click();
  await page.waitForURL(/condition=lung\+cancer/);

  await expect(page.getByTestId("si-studies")).toHaveText("3");
  await expect(page.getByTestId("si-sites")).toHaveText("3");
  await expect(page.getByTestId("si-unnamed-count")).toHaveText("2");
  const rows = page.getByTestId("si-row");
  await expect(rows).toHaveCount(3);
  // Two spellings (and a site number) of one hospital make one row with both studies.
  const uni = rows.filter({ hasText: "Beispielstadt" });
  await expect(uni.locator("td").nth(2)).toHaveText("2");
  await uni.locator("summary").click();
  await expect(uni).toContainText("Also registered as");
  await expect(uni.getByRole("link", { name: "NCT90000002" })).toHaveAttribute("href", "https://clinicaltrials.gov/study/NCT90000002");
  await expect(page.getByTestId("si-table")).not.toContainText("Research Site");
  await page.getByTestId("si-unnamed").locator("summary").click();
  await expect(page.getByTestId("si-unnamed")).toContainText("Example Pharma");

  await expect(page.getByTestId("si-attribution")).toContainText("Source: ClinicalTrials.gov");
  await expect(page.getByTestId("si-attribution")).toContainText("2026-01-01 00:00 UTC");
  await expect(page.getByTestId("si-attribution")).toContainText("Changes made");
});

test("Site Intelligence CSV states the source and has every site; bad input is refused", async ({ page }) => {
  await signIn(page);
  const csv = await page.request.get(SEARCH.replace("/sites", "/sites/export"));
  expect(csv.status()).toBe(200);
  expect(csv.headers()["content-type"]).toContain("text/csv");
  const lines = (await csv.text()).trim().split("\n");
  expect(lines[0]).toContain("Source: ClinicalTrials.gov");
  expect(lines[3]).toMatch(/^Institution,/);
  expect(lines).toHaveLength(4 + 3);

  await page.goto("/sites?condition=lung+cancer&countries=Atlantis");
  await expect(page.getByTestId("si-error")).toContainText("Unknown country");
  const bad = await page.request.get("/sites/export?condition=x%22%20OR");
  expect(bad.status()).toBe(400);
});

test("Site Intelligence export needs a signed-in presenter", async ({ request }) => {
  const r = await request.get(SEARCH.replace("/sites", "/sites/export"), { maxRedirects: 0 });
  expect(r.status()).toBe(401);
});
