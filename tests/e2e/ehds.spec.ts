import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("a BC expert runs a readiness engagement: create, track weeks, score a domain, see the roadmap", async ({ page }) => {
  await signIn(page);
  await page.goto("/ehds/engagements");
  await page.getByLabel("Client", { exact: true }).fill(`E2E Readiness Client ${Date.now().toString(36)}`);
  await page.getByLabel("Engagement lead").fill("E2E lead");
  await page.getByRole("button", { name: "Create client engagement" }).click();
  await page.waitForURL(/\/ehds\/engagements\/[a-z0-9]+$/);
  const url = page.url();

  // A real engagement: nothing scored yet, and publishing waits for the model review.
  await expect(page.getByTestId("engagement")).toContainText("0/44");
  await expect(page.getByTestId("mode-banner")).toContainText("Publishing results opens once the readiness model has been reviewed");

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
  await expect(gaps).toContainText("Make sure an executive owner");
  await expect(gaps.locator("tbody tr")).toHaveCount(1);
  await gaps.getByLabel("Horizon").selectOption("later");
  const set = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/ehds/engagements/"));
  await gaps.getByRole("button", { name: "Set" }).click();
  await set;
  await page.goto(`${url}?tab=results`);
  await expect(page.getByTestId("gap-register").getByLabel("Horizon")).toHaveValue("later");
});

test("client summaries are checked for pricing before they can reach a client", async ({ page }) => {
  await signIn(page);
  await page.goto("/ehds/engagements");
  await page.getByLabel("Client", { exact: true }).fill(`E2E Readiness Lint ${Date.now().toString(36)}`);
  await page.getByLabel("Engagement lead").fill("E2E lead");
  await page.getByRole("button", { name: "Create client engagement" }).click();
  await page.waitForURL(/\/ehds\/engagements\/[a-z0-9]+$/);
  await page.getByTestId("engagement-tab-scoring").click();
  await page.getByTestId("domain-form").getByLabel(/Summary for the client/).fill("A discount is available on the next phase.");
  await page.getByTestId("save-domain").click();
  await expect(page.getByTestId("domain-form")).toContainText(/pricing|discount/i);
});

test("the sample engagement is complete, and only admins can reset it", async ({ page, browser }) => {
  await signIn(page);
  await page.goto("/ehds/engagements");
  await page.getByTestId("open-sample").click();
  await page.waitForURL(/\/ehds\/engagements\/[a-z0-9]+$/);
  await expect(page.getByTestId("engagement")).toContainText("44/44");
  await expect(page.getByRole("button", { name: "Reset the sample engagement" })).toHaveCount(0);
  // View-only, so the hub and the slides always show the same results.
  await expect(page.locator("[data-testid^=act-]").first()).toBeDisabled();
  await page.getByTestId("engagement-tab-scoring").click();
  await expect(page.getByTestId("view-only")).toBeVisible();
  await expect(page.getByTestId("save-domain")).toBeDisabled();
  await page.getByTestId("engagement-tab-results").click();
  await expect(page.getByTestId("gap-register").getByRole("button", { name: "Set" }).first()).toBeDisabled();
  // An expert override: AI literacy (AI Act Article 4) already applies, so it starts now.
  await expect(page.getByTestId("gap-register").locator("tr", { hasText: "AI literacy measures" }).getByLabel("Horizon")).toHaveValue("now");

  const ctx = await browser.newContext();
  const admin = await ctx.newPage();
  await signIn(admin, "admin");
  await admin.goto("/ehds/engagements");
  await admin.getByTestId("open-sample").click();
  await admin.getByRole("button", { name: "Reset the sample engagement" }).click();
  await admin.waitForURL(/saved=reset/);
  await expect(admin.getByTestId("engagement")).toContainText("44/44");
  await expect(admin.getByTestId("engagement-title")).toHaveText("Sample engagement for demos");
  await ctx.close();
});

test("client pre-assessment on a client engagement: a private link shown once, sent by copy or email, answered by role, shown as self-assessed; revoked links are unavailable", async ({ page, browser }) => {
  await signIn(page);
  await page.goto("/ehds/engagements");
  const org = `E2E Readiness Pre ${Date.now().toString(36)}`;
  await page.getByLabel("Client", { exact: true }).fill(org);
  await page.getByLabel("Engagement lead").fill("E2E lead");
  await page.getByRole("button", { name: "Create client engagement" }).click();
  await page.waitForURL(/\/ehds\/engagements\/[a-z0-9]+$/);
  const engagementUrl = page.url();
  // Internal evidence and notes that must never reach the client form.
  await page.goto(`${engagementUrl}?tab=scoring&domain=governance`);
  await page.getByTestId("question-gov-owner").getByPlaceholder(/Evidence seen/).fill("E2E internal evidence");
  await page.getByTestId("domain-form").getByLabel(/Internal notes/).fill("E2E internal note");
  await page.getByTestId("save-domain").click();
  await page.goto(`${engagementUrl}?tab=pre`);
  await page.getByTestId("create-prelink").click();
  const url = (await page.getByTestId("new-prelink").locator(".link-box").innerText()).trim();
  expect(url).toMatch(/\/q\/[A-Za-z0-9_-]{43}$/);
  const path = new URL(url).pathname;
  // Send: copy it, or open an email that carries it.
  const mail = decodeURIComponent((await page.getByTestId("email-prelink").getAttribute("href"))!);
  expect(mail).toMatch(/^mailto:\?subject=/);
  expect(mail).toContain(url);
  expect(mail).toContain(org);

  // An anonymous visitor (no hub session) opens the link.
  const ctx = await browser.newContext();
  const client = await ctx.newPage();
  const res = await client.goto(path);
  expect(res!.headers()["x-robots-tag"]).toContain("noindex");
  expect(res!.headers()["referrer-policy"]).toBe("no-referrer");
  expect(res!.headers()["cache-control"]).toContain("no-store");
  await expect(client.getByTestId("pre-form")).toBeVisible();
  // Nothing internal: no expert evidence, no internal notes, no scores.
  const html = await client.content();
  for (const internal of ["E2E internal evidence", "E2E internal note", "Validated", "Maturity"]) expect(html).not.toContain(internal);

  // A tampered answer is rejected and nothing is stored.
  await client.getByTestId("pre-role").selectOption("dpo");
  const owner = client.getByTestId("pre-q-gov-owner");
  await owner.getByLabel("In place").check();
  await owner.getByLabel("In place").evaluate((el: HTMLInputElement) => (el.value = "5"));
  await client.getByTestId("pre-submit").click();
  await expect(client.getByTestId("pre-error")).toContainText("unknown answer");

  // A real answer goes through.
  await client.goto(path);
  await client.getByTestId("pre-role").selectOption("dpo");
  await client.getByTestId("pre-q-gov-owner").getByLabel("In place").check();
  await client.getByTestId("pre-q-prv-optout").getByLabel("Don't know").check();
  await client.getByLabel(/Anything you would like us to know/).fill("E2E comment from the DPO.");
  await client.getByTestId("pre-submit").click();
  await expect(client.getByTestId("pre-thanks")).toBeVisible();

  // The experts see it, as self-assessed, with the comment, and can revoke the link.
  await page.goto(`${engagementUrl}?tab=pre`);
  await expect(page.getByTestId("pre-tab").locator("h3").first()).toContainText("1 response");
  await expect(page.getByTestId("pre-tab")).toContainText("E2E comment from the DPO.");
  await page.goto(`${engagementUrl}?tab=scoring&domain=governance`);
  await expect(page.getByTestId("question-gov-owner")).toContainText("Self-assessed");
  await page.goto(`${engagementUrl}?tab=pre`);
  await page.getByTestId("prelinks").locator("tr", { hasText: "Active" }).first().getByTestId("revoke-prelink").click();
  await expect(page.getByTestId("prelinks")).toContainText("Revoked");
  await client.goto(path);
  await expect(client.getByTestId("link-unavailable")).toBeVisible();
  await client.goto("/q/not-a-real-token");
  await expect(client.getByTestId("link-unavailable")).toBeVisible();
  await ctx.close();
});

test("readiness report: printable, client-facing content only, with the cited regulation text", async ({ page }) => {
  await signIn(page);
  await page.goto("/ehds/engagements");
  await page.getByTestId("open-sample").click();
  await page.waitForURL(/\/ehds\/engagements\/[a-z0-9]+$/);
  await page.getByTestId("engagement-tab-report").click();
  await page.getByTestId("open-report").click();
  const report = page.getByTestId("readiness-report");
  await expect(report).toContainText("Example Regional Hospital (fictional)");
  await expect(report).toContainText("An executive owner and a steering group are in place.");
  await expect(page.getByTestId("report-citations")).toContainText("Article 60");
  const html = await page.content();
  for (const internal of ["Chief medical information officer", "Sponsor keen", "E2E comment from the DPO."]) expect(html).not.toContain(internal);
  await page.goto(`${page.url()}?mode=readout`);
  await expect(page.getByTestId("report-citations")).toHaveCount(0);
  await expect(page.getByTestId("report-summary")).toBeVisible();
});

test("published results reach the client's private page as an allowlist, and can be unpublished", async ({ page, browser }) => {
  await signIn(page);
  await page.goto("/ehds/engagements");
  await page.getByTestId("open-sample").click();
  await page.waitForURL(/\/ehds\/engagements\/[a-z0-9]+$/);
  const engagementUrl = page.url();
  await page.getByTestId("engagement-tab-report").click();
  if (await page.getByTestId("published").count()) await page.getByRole("button", { name: "Unpublish" }).click();
  await page.getByTestId("publish").click();
  await page.waitForURL(/saved=published/);
  await expect(page.getByTestId("published")).toBeVisible();

  // Share straight from the same tab: create a private link.
  await page.getByTestId("published").getByRole("button", { name: "Create private link" }).click();
  const url = (await page.getByTestId("new-link").locator(".link-box").innerText()).trim();
  const path = new URL(url).pathname;

  const ctx = await browser.newContext();
  const client = await ctx.newPage();
  await client.goto(path);
  const pub = client.getByTestId("public-readiness");
  await expect(pub).toContainText("An executive owner and a steering group are in place.");
  await expect(pub).toContainText("Phased roadmap");
  await expect(pub).toContainText("AI readiness (complimentary)");
  const html = await client.content();
  for (const internal of ["Chief medical information officer", "Sponsor keen", "Self-assessed", "Validated", "Lead expert"]) expect(html).not.toContain(internal);

  // The account page shows that results are published.
  await page.goto(`${engagementUrl}?tab=report`);
  await page.getByRole("link", { name: "See links and views on the account page" }).click();
  await expect(page.getByTestId("published-readiness")).toBeVisible();

  // Unpublished: the page stays, the results go.
  await page.goto(`${engagementUrl}?tab=report`);
  await page.getByRole("button", { name: "Unpublish" }).click();
  await page.waitForURL(/saved=unpublished/);
  await client.goto(path);
  await expect(client.getByTestId("public-readiness")).toHaveCount(0);
  await ctx.close();
});

test("real engagements cannot publish results while the model is DRAFT or before week 5", async ({ page }) => {
  await signIn(page);
  await page.goto("/ehds/engagements");
  await page.getByLabel("Client", { exact: true }).fill(`E2E Readiness Publish ${Date.now().toString(36)}`);
  await page.getByLabel("Engagement lead").fill("E2E lead");
  await page.getByRole("button", { name: "Create client engagement" }).click();
  await page.waitForURL(/\/ehds\/engagements\/[a-z0-9]+$/);
  await page.getByTestId("engagement-tab-report").click();
  const issues = page.getByTestId("publish-issues");
  await expect(issues).toContainText("DRAFT");
  await expect(issues).toContainText("week 5");
  await expect(page.getByTestId("publish")).toHaveCount(0);
});

test("the EHDS readiness run sheet lists the demo notes and never claims compliance", async ({ page }) => {
  await signIn(page);
  await page.goto("/storylines/ehds-readiness");
  await expect(page.getByRole("heading", { name: "Where you stand on EHDS, and what to do first" })).toBeVisible();
  await expect(page.getByText("How a score is earned").first()).toBeVisible();
  const text = await page.locator("main").innerText();
  expect(text).not.toMatch(/\b(is|are) EHDS[- ]compliant\b/i);
  // Every slide view renders for a signed-in presenter.
  for (const view of ["payoff", "domain", "ai", "evidence", "weeks", "roadmap", "timeline"]) {
    await page.goto(`/embed/readiness?view=${view}`);
    await expect(page.getByTestId(`readiness-${view}`)).toBeVisible();
  }
});

test("the sample engagement and client engagements are clearly separate", async ({ page }) => {
  await signIn(page);
  // The offering page offers two paths.
  await page.goto("/ehds/readiness");
  await expect(page.getByTestId("path-sample")).toContainText("Show the sample engagement");
  await expect(page.getByTestId("path-client")).toHaveAttribute("href", "/ehds/engagements");

  // One click from the programme page to the sample.
  await page.goto("/ehds");
  await page.getByTestId("programme-sample").click();
  await page.waitForURL(/\/ehds\/engagements\/[a-z0-9]+$/);
  await expect(page.getByTestId("engagement")).toHaveAttribute("data-mode", "sample");

  // The list keeps the sample out of the client engagements, and out of the new-engagement form.
  await page.goto("/ehds/engagements");
  await expect(page.getByTestId("sample-engagement")).toContainText("Example Regional Hospital (fictional)");
  await expect(page.getByTestId("client-engagements")).not.toContainText("Example Regional Hospital (fictional)");
  await expect(page.locator('#eh-accounts option[value="Example Regional Hospital (fictional)"]')).toHaveCount(0);
  // And the server refuses it.
  await page.getByLabel("Client", { exact: true }).fill("Example Regional Hospital (fictional)");
  await page.getByLabel("Engagement lead").fill("E2E lead");
  await page.getByRole("button", { name: "Create client engagement" }).click();
  await page.waitForURL(/error=input/);

  // Inside, each engagement says which kind it is.
  await page.goto("/ehds/engagements");
  await page.getByTestId("open-sample").click();
  await expect(page.getByTestId("engagement")).toHaveAttribute("data-mode", "sample");
  await expect(page.getByTestId("engagement-title")).toHaveText("Sample engagement for demos");
  await expect(page.getByTestId("mode-banner")).toHaveCount(0);
  await expect(page.getByTestId("getting-started")).toHaveCount(0);
  // The sample is a closed engagement: its header is shown but cannot be changed.
  await expect(page.getByTestId("engagement-status")).toHaveValue("closed");
  await expect(page.getByTestId("engagement-status")).toBeDisabled();
  await expect(page.getByTestId("engagement-header-form").getByLabel("Lead")).toBeDisabled();
  await expect(page.getByTestId("engagement-header-form").getByRole("button", { name: "Save" })).toBeDisabled();
  // Pre-assessment is the first tab.
  await expect(page.getByRole("navigation", { name: "Engagement" }).getByRole("link").first()).toHaveText("Pre-assessment");
  await page.getByTestId("engagement-tab-pre").click();
  await expect(page.getByTestId("create-prelink")).toBeDisabled();
  await expect(page.getByTestId("prelink-off")).toContainText("Off for this demo engagement");

  await page.goto("/ehds/engagements");
  await page.getByLabel("Client", { exact: true }).fill(`E2E Readiness Mode ${Date.now().toString(36)}`);
  await page.getByLabel("Engagement lead").fill("E2E lead");
  await page.getByRole("button", { name: "Create client engagement" }).click();
  await page.waitForURL(/\/ehds\/engagements\/[a-z0-9]+$/);
  await expect(page.getByTestId("engagement")).toHaveAttribute("data-mode", "client");
  await expect(page.getByTestId("mode-banner")).toContainText("Client engagement: real client work");
  await expect(page.getByTestId("getting-started")).toBeVisible();
  await expect(page.getByTestId("engagement-status")).toBeEnabled();
  await expect(page.getByRole("navigation", { name: "Engagement" }).getByRole("link").first()).toHaveText("Pre-assessment");
  await page.goto("/ehds/engagements");
  await expect(page.getByTestId("client-engagements")).toContainText("E2E Readiness Mode");
});
