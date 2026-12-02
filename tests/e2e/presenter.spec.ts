import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("presenter pages and APIs require sign-in", async ({ page, request }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/accounts");
  await expect(page).toHaveURL(/\/login/);

  const api = await request.post("/api/simulator", { data: { indication: "nsclc", countries: ["FI"] } });
  expect(api.status()).toBe(401);
});

test("flagship storyline passes checks and links to the simulator preset", async ({ page }) => {
  await signIn(page);
  await page.getByRole("link", { name: /From study question/ }).click();
  await expect(page.getByText("All checks pass.")).toBeVisible();
  await expect(page.getByText("pnpm deck decks/flagship.md")).toBeVisible();

  await page.getByRole("link", { name: "with EGFR mutation" }).click();
  const result = page.getByTestId("simulator-result");
  await expect(result).toBeVisible();
  await expect(result.getByTestId("synthetic-label")).toHaveText("Illustrative (synthetic data)");
  await expect(result).toContainText("EGFR mutation detected");
  for (const country of ["Finland", "Estonia", "Spain", "Japan"]) {
    await expect(result.getByRole("cell", { name: country, exact: true })).toBeVisible();
  }
});

test("simulator API always labels results and rejects unknown inputs", async ({ page }) => {
  await signIn(page);
  const ok = await page.request.post("/api/simulator", {
    data: { indication: "t2d", countries: ["DE", "GB"] },
  });
  expect(ok.status()).toBe(200);
  const body = await ok.json();
  expect(body.label).toBe("Illustrative (synthetic data)");
  expect(body.rows).toHaveLength(2);

  const bad = await page.request.post("/api/simulator", {
    data: { indication: "nsclc", countries: ["FI'; DROP TABLE person; --"] },
  });
  expect(bad.status()).toBe(400);
});
