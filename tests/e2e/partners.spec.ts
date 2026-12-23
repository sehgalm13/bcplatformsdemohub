import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";
test("data partners: a country chip sets the country dropdown, one spelling per country", async ({ page }) => {
  await signIn(page, "admin");
  await page.goto("/partners");
  await page.setInputFiles('[data-testid="dp-file-direct"]', { name: "d.csv", mimeType: "text/csv", buffer: Buffer.from("partner_name,country\nE2E Exampla Klinik,GERMANY\nE2E Exampla Clinic,FINLAND\n") });
  await page.getByTestId("dp-submit-direct").click();
  await page.waitForURL(/\/partners\?/);
  await page.getByTestId("dp-by-country").getByRole("link", { name: /Germany/ }).click();
  await page.waitForURL(/country=/);
  await expect(page.getByTestId("dp-country")).toHaveValue("Germany");
  await expect(page.getByTestId("dp-direct-table")).toContainText("E2E Exampla Klinik");
  await expect(page.getByTestId("dp-direct-table")).not.toContainText("E2E Exampla Clinic");
  await expect(page.locator('[data-testid="dp-country"] option', { hasText: /^germany$/i })).toHaveCount(1);
});

test("data partners: the map places partners by country and hides the ones unticked", async ({ page }) => {
  await signIn(page, "admin");
  await page.goto("/partners");
  await page.evaluate(() => (localStorage.removeItem("bc-partner-map-hidden-v1"), localStorage.removeItem("bc-partner-map-layers-v1")));
  await page.setInputFiles('[data-testid="dp-file-direct"]', {
    name: "d.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("partner_name,country\nE2E Map Klinik A,GERMANY\nE2E Map Klinik B,GERMANY\nE2E Map Clinic,FINLAND\nE2E Map Hospital US,UNITED STATES\nE2E Map Iceland Clinic,ICELAND\nE2E Map Nowhere,Atlantis\n"),
  });
  await page.getByTestId("dp-submit-direct").click();
  await page.waitForURL(/\/partners\?/);
  const map = page.getByTestId("dp-map");
  const shown = async () => Number((await map.getByTestId("pm-count").innerText()).match(/\d+/)![0]);
  await expect(map.locator('[data-testid="pm-bubble"][data-country="Finland"]')).toHaveCount(1);
  await expect(map).toContainText("1 without a recognised country");
  await map.getByTestId("pm-preset-americas").click();
  await expect(map.getByTestId("pm-count")).toContainText("in the Americas");
  await expect(map.locator('[data-testid="pm-bubble"][data-country="Germany"], [data-testid="pm-cluster"][data-country="Germany"]')).toHaveCount(0);
  await expect(map.locator('[data-testid="pm-bubble"][data-country="United States"], [data-testid="pm-cluster"][data-country="United States"]')).toHaveCount(1);
  await map.getByTestId("pm-preset-world").click();
  await expect(map.getByTestId("pm-count")).toContainText("on the map");
  const all = await shown();
  const directs = Number((await map.getByTestId("pm-layer-direct").innerText()).match(/\d+/)![0]);
  await map.getByTestId("pm-layer-direct").click();
  await expect(map.getByTestId("pm-layer-direct")).toHaveAttribute("aria-pressed", "false");
  // Iceland holds only this test's direct partner (other tests leave network members elsewhere).
  await expect(map.locator('[data-testid="pm-bubble"][data-country="Iceland"]')).toHaveCount(0);
  expect(await shown()).toBe(all - directs);
  await page.reload();
  await expect(map.getByTestId("pm-layer-direct")).toHaveAttribute("aria-pressed", "false");
  await map.getByTestId("pm-layer-direct").click();
  await expect(map.getByTestId("pm-count")).toContainText(`${all} on the map`);
  const before = await shown();
  await map.locator('[data-testid="pm-bubble"][data-country="Germany"]').click();
  const dot = (name: string) => map.locator(`[data-testid="pm-dot"][data-name="${name}"]`);
  await expect(dot("E2E Map Klinik A")).toHaveCount(1);
  await expect(dot("E2E Map Klinik B")).toHaveCount(1);
  const germany = map.getByTestId("pm-group").filter({ hasText: "E2E Map Klinik A" });
  await germany.locator("summary").click();
  await germany.getByRole("checkbox", { name: "E2E Map Klinik A", exact: true }).uncheck();
  await expect(dot("E2E Map Klinik A")).toHaveCount(0);
  await expect(dot("E2E Map Klinik B")).toHaveCount(1);
  expect(await shown()).toBe(before - 1);
  await page.reload();
  await expect(map.getByTestId("pm-count")).toContainText(`${before - 1} on the map`);
  await map.getByTestId("pm-show-all").click();
  await expect(map.getByTestId("pm-count")).toContainText(`${before} on the map`);
});
