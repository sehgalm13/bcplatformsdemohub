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
