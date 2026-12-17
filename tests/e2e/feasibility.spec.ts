import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers";

// The fictional protocol and the canned AI reading (PROTOCOL_AI_FIXTURE): no request leaves the server.
const FX = JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures/protocol-ai.json"), "utf8")) as { protocol: string };

async function newStudy(page: Page, title: string) {
  await page.goto("/feasibility");
  await expect(page.getByTestId("fz-band")).toBeVisible();
  await page.getByLabel("Customer").fill("E2E Fictional Pharma");
  await page.getByLabel("Study title").fill(title);
  await page.getByLabel("Lead").fill("E2E lead");
  await page.getByTestId("fz-create").click();
  await expect(page).toHaveURL(/\/feasibility\/[^/?]+\?tab=protocol/);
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
});
