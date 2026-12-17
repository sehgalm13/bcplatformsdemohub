import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers";

// The fictional protocol and the canned AI reading (PROTOCOL_AI_FIXTURE): no request leaves the server.
const FX = JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures/protocol-ai.json"), "utf8")) as { protocol: string };

async function newStudy(page: Page, title: string, customer = "E2E Fictional Pharma") {
  await page.goto("/feasibility");
  await expect(page.getByTestId("fz-band")).toBeVisible();
  await page.getByLabel("Customer").fill(customer);
  await page.getByLabel("Study title").fill(title);
  await page.getByLabel("Lead").fill("E2E lead");
  await page.getByTestId("fz-create").click();
  await expect(page).toHaveURL(/\/feasibility\/[^/?]+\?tab=protocol/);
}

/** A study with the fixture's criteria accepted and its suggested study types saved. */
async function studyWithCriteria(page: Page, title: string, customer?: string): Promise<string> {
  await newStudy(page, title, customer);
  await page.getByTestId("fz-protocol-text").fill(FX.protocol);
  await page.getByLabel("Yes, the customer allows it").check();
  await page.getByTestId("fz-save-protocol").click();
  await expect(page.getByTestId("fz-msg")).toHaveText("Saved.");
  await page.getByTestId("fz-read").click();
  await expect(page.getByTestId("fz-msg")).toContainText("items proposed");
  await page.getByTestId("fz-save-protocol").click();
  await expect(page.getByTestId("fz-msg")).toHaveText("Saved.");
  await page.getByTestId("fz-accept-all").click();
  await expect(page.getByTestId("fz-msg")).toContainText("items accepted");
  return page.url().split("?")[0];
}

test.describe("feasibility workflow", () => {
  test("protocol: Claude's reading is checked, confirmed item by item, and becomes the criteria", async ({ page }) => {
    await signIn(page);
    await newStudy(page, `E2E study ${Date.now()}`);
    await expect(page.getByTestId("fz-version")).toHaveText(/Version 1/);
    await expect(page.getByTestId("fz-status")).toHaveText("Draft");

    // Without the customer's permission, nothing is sent to the AI service
    await page.getByTestId("fz-protocol-text").fill(FX.protocol);
    await page.getByTestId("fz-save-protocol").click();
    await expect(page.getByTestId("fz-ai-not-allowed")).toBeVisible();
    await expect(page.getByTestId("fz-read")).toHaveCount(0);

    await page.getByLabel("Yes, the customer allows it").check();
    await page.getByTestId("fz-save-protocol").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Saved.");
    await page.getByTestId("fz-read").click();

    // 13 suggestions: the one whose quote is not in the protocol is dropped by the hub's check
    await expect(page.getByTestId("fz-msg")).toContainText("12 items proposed");
    await expect(page.getByTestId("fz-msg")).toContainText("1 suggestion dropped");
    await expect(page.getByTestId("fz-proposal")).toHaveCount(12);
    await page.getByTestId("fz-dropped").locator("summary").click();
    await expect(page.getByTestId("fz-dropped")).toContainText("PD-L1");
    await expect(page.getByTestId("fz-proposals")).not.toContainText("PD-L1 expression of 50%");
    // Codes are marked as on the team list or AI-suggested
    await expect(page.getByTestId("fz-proposal").first()).toContainText("ICD-10 C34 · team list");
    await expect(page.getByTestId("fz-proposals")).toContainText("ATC L01EB · AI-suggested, check");
    // The study types the reading suggests are ticked, not yet saved
    await expect(page.getByTestId("fz-types-suggested")).toBeVisible();

    // Drop one, accept one, then accept the rest
    const covariate = page.getByTestId("fz-proposal").filter({ hasText: "ECOG performance status at baseline" });
    await covariate.getByTestId("fz-drop").click();
    await expect(page.getByTestId("fz-proposal")).toHaveCount(11);
    await page.getByTestId("fz-proposal").first().getByTestId("fz-accept").click();
    await expect(page.getByTestId("fz-proposal")).toHaveCount(10);
    await page.getByTestId("fz-accept-all").click();
    await expect(page.getByTestId("fz-msg")).toContainText("10 items accepted");
    // The dropped covariate's sentence is now listed as not covered by any item
    await expect(page.getByTestId("fz-uncovered")).toContainText("ECOG performance status");

    // Criteria: the open decision and the study type block; saving the suggested types settles one
    await page.getByTestId("fz-step-criteria").click();
    await expect(page.getByTestId("fz-item")).toHaveCount(11);
    await expect(page.getByTestId("fz-blockers")).toContainText("Choose the study type");
    await expect(page.getByTestId("fz-blockers")).toContainText("has an open decision");
    await expect(page.getByTestId("fz-group-inclusion")).toContainText("Public data can check: names the condition");
    await expect(page.getByTestId("fz-group-arm")).toContainText("Public data cannot check this");

    await page.getByTestId("fz-step-protocol").click();
    await page.getByTestId("fz-save-protocol").click();
    await page.getByTestId("fz-step-criteria").click();
    await expect(page.getByTestId("fz-blockers")).not.toContainText("Choose the study type");

    // Settle the decision by editing the item
    const trial = page.getByTestId("fz-item").filter({ hasText: "In an interventional trial" });
    await trial.locator("summary", { hasText: "Edit" }).click();
    await trial.getByLabel(/Open decision/).fill("");
    await trial.getByTestId("fz-item-save").click();
    await expect(page.getByTestId("fz-ready")).toContainText("The criteria are ready");

    // A code with a wrong format is refused in words
    const add = page.getByTestId("fz-add");
    await add.getByLabel("Wording").fill("Brain metastases at baseline");
    await add.getByLabel(/^Codes/).fill("C79.3");
    await add.getByTestId("fz-item-add").click();
    await expect(page.getByTestId("fz-error")).toContainText("start the line with the code system");
    await add.getByLabel("Wording").fill("Brain metastases at baseline");
    await add.getByLabel("Kind").selectOption("covariate");
    await add.getByLabel(/^Codes/).fill("ICD-10: C79.3");
    await add.getByTestId("fz-item-add").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Item added.");
    await expect(page.getByTestId("fz-group-covariate")).toContainText("ICD-10 C79.3");

    // Overview: the next step is the public search
    await page.getByTestId("fz-step-overview").click();
    await expect(page.getByTestId("fz-status")).toHaveText("Criteria ready");
    await expect(page.getByTestId("fz-next")).toContainText("Search the public registries");
    await expect(page.getByTestId("fz-log")).toContainText("read by AI");
  });

  test("Version 1: the public search, candidates with a coverage matrix, and the public assessment", async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page);
    const base = await studyWithCriteria(page, `E2E public ${Date.now()}`);
    await page.goto(`${base}?tab=public`);
    // The reading set the condition and countries; the period item gives the registries' start year
    await expect(page.getByTestId("fz-condition")).toHaveValue("lung cancer");
    await page.getByTestId("fz-run").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Public search done.");
    await expect(page.getByTestId("fz-searched-with")).toContainText("studies starting 2016 or later");
    await expect(page.getByTestId("fz-run-result")).toContainText("not eligible-patient counts");
    await expect(page.getByTestId("fz-record")).not.toHaveCount(0);
    // Lead sponsors are shown here, internally
    await expect(page.getByTestId("fz-institutions")).toContainText("Lead sponsors (internal)");

    // Keep two data sources and one institution
    const recs = page.getByTestId("fz-records").locator('input[type="checkbox"]');
    await recs.nth(0).check();
    await recs.nth(1).check();
    await page.getByTestId("fz-institutions").locator('input[type="checkbox"]').first().check();
    await page.getByTestId("fz-keep").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("3 candidates kept.");
    await expect(page.getByTestId("fz-candidate")).toHaveCount(3);
    await expect(page.getByTestId("fz-matrix-row")).toHaveCount(2);
    await expect(page.getByTestId("fz-matrix")).toContainText("Not stated");
    await expect(page.getByTestId("fz-not-checkable")).toContainText("Third-generation EGFR inhibitor");
    // Each candidate carries its own source line only
    await expect(page.getByTestId("fz-candidate").first()).not.toContainText("ERDRI.dor");

    // Rate one; the ratings fold into one line
    const first = page.getByTestId("fz-candidate").first();
    await first.getByLabel(/Large enough for the question/).selectOption("partly");
    await first.getByTestId("fz-rate").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Ratings saved.");
    await expect(page.getByTestId("fz-candidate").first().getByTestId("fz-fit-summary")).toContainText("Large enough for the question partly");

    // Kept items are marked on the search page
    await page.getByTestId("fz-step-public").click();
    await expect(page.getByTestId("fz-records").getByText("Candidate")).toHaveCount(2);

    // Assessment: the landscape, the limits, and customer text checked for pricing
    await page.getByTestId("fz-step-assessment").click();
    await expect(page.getByTestId("fz-land-row")).not.toHaveCount(0);
    await expect(page.getByTestId("fz-limits")).toContainText("nothing here counts patients");
    await page.getByLabel(/Feasible to pursue/).check();
    await page.getByLabel(/^Rationale/).fill("Two sources name the condition in Germany; a quote follows.");
    await page.getByLabel(/^Next steps/).fill("Ask the holders for counts | BC Platforms | January 2027");
    await page.getByTestId("fz-save-assessment").click();
    await expect(page.getByTestId("fz-error")).toContainText("Pricing");
    await page.getByLabel(/Feasible to pursue/).check();
    await page.getByLabel(/^Rationale/).fill("Two sources name the condition in Germany; counts need the partners.");
    await page.getByLabel(/^Next steps/).fill("Ask the holders for counts | BC Platforms | January 2027");
    await page.getByTestId("fz-save-assessment").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Assessment saved.");
    await page.getByTestId("fz-step-overview").click();
    await expect(page.getByTestId("fz-step-assessment")).toHaveAttribute("data-done", "1");
  });

  test("report: issued versions are frozen, the customer version is an allowlist, and it goes on the private page", async ({ page, context }) => {
    test.setTimeout(150_000);
    await signIn(page);
    const base = await studyWithCriteria(page, `E2E report ${Date.now()}`, "E2E Feasibility Customer");
    // Settle the open decision and check the AI-suggested codes
    await page.goto(`${base}?tab=criteria`);
    const trial = page.getByTestId("fz-item").filter({ hasText: "In an interventional trial" });
    await trial.locator("summary", { hasText: "Edit" }).click();
    await trial.getByLabel(/Open decision/).fill("");
    await trial.getByTestId("fz-item-save").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Item saved.");
    // Report tab lists what is missing
    await page.getByTestId("fz-step-report").click();
    await expect(page.getByTestId("fz-issue-blockers")).toContainText("AI-suggested codes not yet checked");
    await expect(page.getByTestId("fz-issue-blockers")).toContainText("Run the public search");
    await expect(page.getByTestId("fz-issue-button")).toBeDisabled();
    await page.goto(`${base}?tab=criteria`);
    // Three items carry AI-suggested codes (the EGFR test and the two arms)
    await expect(page.getByTestId("fz-codes-checked")).toHaveCount(3);
    for (let left = 3; left > 0; left--) {
      await page.getByTestId("fz-codes-checked").first().click();
      await expect(page.getByTestId("fz-codes-checked")).toHaveCount(left - 1);
    }
    await page.goto(`${base}?tab=public`);
    await page.getByTestId("fz-run").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Public search done.");
    await page.getByTestId("fz-records").locator('input[type="checkbox"]').first().check();
    await page.getByTestId("fz-institutions").locator('input[type="checkbox"]').first().check();
    await page.getByTestId("fz-keep").click();
    await page.getByTestId("fz-candidate").first().getByTestId("fz-rate").click();
    await page.getByTestId("fz-step-assessment").click();
    await page.getByLabel(/Feasible to pursue/).check();
    await page.getByLabel(/^Rationale/).fill("Sources name the condition in Germany and France; counts need the partners.");
    await page.getByLabel(/^Next steps/).fill("Ask the holders for counts | BC Platforms | January 2027");
    await page.getByTestId("fz-save-assessment").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Assessment saved.");

    // Issue v1; the customer version has no sponsors; the internal one does
    await page.getByTestId("fz-step-report").click();
    await expect(page.getByTestId("fz-issue")).toContainText("Ready to issue");
    await page.getByTestId("fz-issue-button").click();
    await expect(page.getByTestId("fz-msg")).toContainText("Report v1 issued");
    await page.getByRole("link", { name: "Customer version" }).click();
    await expect(page.getByTestId("fz-report-verdict")).toHaveText("Feasible to pursue: partner counts needed");
    await expect(page.getByTestId("fz-report")).toContainText("Public data only: no eligible-patient counts");
    await expect(page.getByTestId("fz-report")).not.toContainText("Other Example Pharma");
    await expect(page.getByTestId("fz-report")).not.toContainText("Lead sponsors");
    await page.getByTestId("fz-report-switch").click();
    await expect(page.getByTestId("fz-report-internal")).toContainText("Other Example Pharma");

    // A later change does not alter v1
    await page.goto(`${base}?tab=assessment`);
    await page.getByLabel(/^Rationale/).fill("Changed after issuing.");
    await page.getByLabel(/Feasible to pursue/).check();
    await page.getByTestId("fz-save-assessment").click();
    await page.goto(`${base}/report?v=1`);
    await expect(page.getByTestId("fz-report")).toContainText("counts need the partners");
    await expect(page.getByTestId("fz-report")).not.toContainText("Changed after issuing");

    // Publish to the account page, create the private link, open it as the customer
    await page.goto(`${base}?tab=report`);
    await page.getByTestId("fz-publish").click();
    await expect(page.getByTestId("fz-published")).toBeVisible();
    await page.getByTestId("fz-account-link").click();
    await expect(page.getByTestId("published-feasibility")).toContainText("Version 1");
    await page.getByRole("button", { name: "Create private link" }).click();
    const url = (await page.getByTestId("new-link").locator(".link-box").innerText()).trim();
    const prospect = await context.browser()!.newPage();
    await prospect.goto(url);
    await expect(prospect.getByTestId("prospect-feasibility")).toContainText("Feasible to pursue: partner counts needed");
    await expect(prospect.getByTestId("prospect-feasibility")).not.toContainText("Other Example Pharma");
    await expect(page.getByTestId("email-preview")).toBeVisible();
    await prospect.close();
  });
});
