import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("a BC expert runs a readiness engagement: create, track weeks, score a domain, see the roadmap", async ({ page }) => {
  await signIn(page);
  await page.goto("/ehds/engagements");
  await page.getByLabel("Client account").selectOption("");
  await page.getByLabel("New account name").fill(`E2E Readiness Client ${Date.now().toString(36)}`);
  await page.getByLabel("Engagement lead").fill("E2E lead");
  await page.getByRole("button", { name: "Create engagement" }).click();
  await page.waitForURL(/\/ehds\/engagements\/[a-z0-9]+$/);
  const url = page.url();

  // A real engagement: nothing scored yet, and client links are blocked while the model is DRAFT.
  await expect(page.getByTestId("engagement")).toContainText("0/44");
  await expect(page.getByTestId("engagement")).toContainText("Client links and publishing are blocked");

  // Week tracker: mark the kick-off as done.
  await page.getByTestId("act-w1-kickoff-done").click();
  await expect(page.getByTestId("act-w1-kickoff-done")).toHaveAttribute("aria-pressed", "true");

  // Score one question, validate it, set a target and write a client summary.
  await page.getByTestId("engagement-tab-scoring").click();
  const form = page.getByTestId("domain-form");
  const q = page.getByTestId("question-gov-owner");
  await q.getByLabel("2 Developing").check();
  await q.getByPlaceholder(/Evidence seen/).fill("E2E evidence: owner named, no budget.");
  await q.getByLabel("Validated").check();
  await form.getByLabel("Target").selectOption("4");
  await form.getByLabel(/Summary for the client/).fill("An owner is named; a budget is still needed.");
  await page.getByTestId("save-domain").click();
  await expect(page.getByRole("status")).toContainText("Saved");
  await expect(page.getByTestId("domain-governance")).toContainText("1/4");

  // Unvalidated scores never count: score a second question without validating it.
  await page.getByTestId("question-gov-roles").getByLabel("1 Initial").check();
  await page.getByTestId("save-domain").click();
  await expect(page.getByTestId("domain-governance")).toContainText("1/4");

  // Results: the gap becomes a recommendation; the horizon can be overridden.
  await page.getByTestId("engagement-tab-results").click();
  const gaps = page.getByTestId("gap-register");
  await expect(gaps).toContainText("Name an executive owner");
  await expect(gaps.locator("tbody tr")).toHaveCount(1);
  await gaps.getByLabel("Horizon").selectOption("later");
  await gaps.getByRole("button", { name: "Set" }).click();
  await page.goto(`${url}?tab=results`);
  await expect(page.getByTestId("gap-register").getByLabel("Horizon")).toHaveValue("later");
});

test("client summaries are checked for pricing before they can reach a client", async ({ page }) => {
  await signIn(page);
  await page.goto("/ehds/engagements");
  await page.getByLabel("New account name").fill(`E2E Readiness Lint ${Date.now().toString(36)}`);
  await page.getByLabel("Engagement lead").fill("E2E lead");
  await page.getByRole("button", { name: "Create engagement" }).click();
  await page.waitForURL(/\/ehds\/engagements\/[a-z0-9]+$/);
  await page.getByTestId("engagement-tab-scoring").click();
  await page.getByTestId("domain-form").getByLabel(/Summary for the client/).fill("A discount is available on the next phase.");
  await page.getByTestId("save-domain").click();
  await expect(page.getByTestId("domain-form")).toContainText(/pricing|discount/i);
});

test("the sample engagement is complete, and only admins can reset it", async ({ page, browser }) => {
  await signIn(page);
  await page.goto("/ehds/engagements");
  const row = page.getByTestId("engagement-row").filter({ hasText: "Sample (fictional)" });
  await expect(row).toContainText("44 of 44");
  await row.getByRole("link").click();
  await page.waitForURL(/\/ehds\/engagements\/[a-z0-9]+$/);
  await expect(page.getByTestId("engagement")).toContainText("44/44");
  await expect(page.getByRole("button", { name: "Reset the sample engagement" })).toHaveCount(0);

  const ctx = await browser.newContext();
  const admin = await ctx.newPage();
  await signIn(admin, "admin");
  await admin.goto("/ehds/engagements");
  await admin.getByTestId("engagement-row").filter({ hasText: "Sample (fictional)" }).getByRole("link").click();
  await admin.getByRole("button", { name: "Reset the sample engagement" }).click();
  await admin.waitForURL(/saved=reset/);
  await expect(admin.getByTestId("engagement")).toContainText("44/44");
  await expect(admin.getByTestId("engagement")).toContainText("Sample engagement (fictional)");
  await ctx.close();
});
