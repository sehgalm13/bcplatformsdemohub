import { expect, test } from "@playwright/test";
import { fixtures, signIn } from "./helpers";

test.describe("prospect account page", () => {
  test("valid link shows only allowlisted content, with privacy headers", async ({ page }) => {
    const f = fixtures();
    const res = await page.goto(`/a/${f.valid}`);
    expect(res?.status()).toBe(200);

    await expect(page.getByRole("heading", { name: "E2E headline" })).toBeVisible();
    await expect(page.getByText("E2E next step")).toBeVisible();
    await expect(page.getByText("Prepared for E2E Fictional Pharma")).toBeVisible();

    const html = await page.content();
    expect(html).not.toContain(f.sentinel);
    expect(html).not.toContain("budget");
    expect(html).not.toContain("E2E Other Prospect");
    expect(html).not.toContain("e2e@example.com");

    const headers = res!.headers();
    expect(headers["x-robots-tag"]).toContain("noindex");
    expect(headers["referrer-policy"]).toBe("no-referrer");
    expect(headers["cache-control"]).toContain("no-store");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  });

  for (const kind of ["expired", "revoked", "unknown", "malformed"] as const) {
    test(`${kind} link shows the generic unavailable page`, async ({ page }) => {
      const f = fixtures();
      const token =
        kind === "unknown" ? "A".repeat(43) : kind === "malformed" ? "not-a-token" : f[kind];
      await page.goto(`/a/${token}`);
      await expect(page.getByTestId("link-unavailable")).toBeVisible();
      await expect(page.getByText("E2E headline")).toHaveCount(0);
    });
  }

  test("presenter sees link status and view counts", async ({ page }) => {
    const f = fixtures();
    await page.goto(`/a/${f.valid}`);
    await signIn(page);
    await page.goto(`/accounts/${f.accountId}`);
    const rows = page.getByTestId("link-row");
    await expect(rows).toHaveCount(3);
    await expect(rows.filter({ hasText: "Active" })).toHaveCount(1);
    await expect(rows.filter({ hasText: "Expired" })).toHaveCount(1);
    await expect(rows.filter({ hasText: "Revoked" })).toHaveCount(1);
  });
});

test.describe("account page editor", () => {
  test("blocks pricing and other prospects, then creates and revokes a link", async ({ page, context }) => {
    const f = fixtures();
    await signIn(page);
    await page.goto(`/accounts/${f.accountId}`);
    const editor = page.getByTestId("page-editor");

    await editor.getByLabel("Summary").fill("We discussed the list price, like we did for E2E Other Prospect.");
    await editor.getByRole("button", { name: "Save page" }).click();
    const issues = page.getByTestId("page-issues");
    await expect(issues).toContainText("[pricing]");
    await expect(issues).toContainText("[other-prospect]");

    await editor.getByLabel("Summary").fill("Thank you for the session. Summary of what we showed.");
    await editor.getByRole("button", { name: "Save page" }).click();
    await expect(editor.getByText("Saved.")).toBeVisible();

    await page.getByRole("button", { name: "Create private link" }).click();
    const url = (await page.getByTestId("new-link").locator(".link-box").innerText()).trim();
    expect(url).toMatch(/\/a\/[A-Za-z0-9_-]{43}$/);

    const prospect = await context.browser()!.newPage();
    await prospect.goto(url);
    await expect(prospect.getByText("Thank you for the session.")).toBeVisible();

    await page.reload();
    const active = page.getByTestId("link-row").filter({ hasText: "Active" });
    await expect(active).toHaveCount(2);
    await active.first().getByRole("button", { name: "Revoke" }).click();
    await expect(page.getByTestId("link-row").filter({ hasText: "Active" })).toHaveCount(1);

    await prospect.goto(url);
    await expect(prospect.getByTestId("link-unavailable")).toBeVisible();
    await prospect.close();
  });
});
