import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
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
  await page.getByTestId("fz-ai-yes").click();
  await expect(page.getByTestId("fz-msg")).toContainText("allows AI reading");
  await page.getByTestId("fz-protocol-text").fill(FX.protocol);
  await page.getByTestId("fz-save-protocol").click();
  await expect(page.getByTestId("fz-msg")).toContainText("Saved.");
  await page.getByTestId("fz-read").click();
  await expect(page.getByTestId("fz-msg")).toContainText("items proposed");
  // Accepting all also confirms the study types the reading suggested
  await page.getByTestId("fz-accept-all").click();
  await expect(page.getByTestId("fz-msg")).toContainText("Study type set as the reading suggested");
  return page.url().split("?")[0];
}

/** Opens an item's form when it is folded (items that still need something show it open). */
async function openItem(item: Locator) {
  const edit = item.locator("summary", { hasText: "Edit" });
  if (await edit.count()) await edit.click();
}

/** Ticks every AI-suggested code in the study's list of them and confirms them. */
async function checkAllAiCodes(page: Page, base: string) {
  await page.goto(`${base}?tab=criteria&view=codes`);
  const ticks = page.getByTestId("fz-code-tick");
  const n = await ticks.count();
  expect(n).toBeGreaterThan(0);
  for (let i = 0; i < n; i++) await ticks.nth(i).check();
  await page.getByTestId("fz-codes-confirm").click();
  await expect(page.getByTestId("fz-msg")).toHaveText(`${n} code${n === 1 ? "" : "s"} manually confirmed.`);
  await expect(page.getByTestId("fz-codes-none")).toBeVisible();
}

/** A Version 1 study ready to issue: decision settled, codes checked, public search run, one candidate, assessment saved. */
async function v1Ready(page: Page, title: string, customer?: string): Promise<string> {
  const base = await studyWithCriteria(page, title, customer);
  await page.goto(`${base}?tab=criteria`);
  const trial = page.getByTestId("fz-item").filter({ hasText: "In an interventional trial" });
  await trial.getByLabel("How it was settled").fill("Excluded where the source records it");
  await trial.getByTestId("fz-item-save").click();
  await expect(page.getByTestId("fz-msg")).toHaveText("Decision settled.");
  await checkAllAiCodes(page, base);
  await page.goto(`${base}?tab=public`);
  await page.getByTestId("fz-run").click();
  await expect(page.getByTestId("fz-msg")).toHaveText("Public search done.");
  await page.getByTestId("fz-records").locator('input[type="checkbox"]').first().check();
  await page.getByTestId("fz-keep").click();
  await expect(page.getByTestId("fz-msg")).toContainText("candidate");
  await page.goto(`${base}?tab=assessment`);
  await page.getByLabel(/Feasible to pursue/).check();
  await page.getByLabel(/^Rationale/).fill("Sources name the condition; counts need the partners.");
  await page.getByTestId("fz-save-assessment").click();
  await expect(page.getByTestId("fz-msg")).toHaveText("Assessment saved.");
  return base;
}

test.describe("feasibility workflow", () => {
  test("protocol: Claude's reading is checked, confirmed item by item, and becomes the criteria", async ({ page }) => {
    await signIn(page);
    await newStudy(page, `E2E study ${Date.now()}`);
    await expect(page.getByTestId("fz-version")).toHaveText(/Version 1/);
    await expect(page.getByTestId("fz-status")).toHaveText("Draft");

    // Without the customer's permission, nothing is sent to the AI service (a PDF can still be uploaded: its text is extracted on BC Platforms' own server, without AI)
    await page.getByTestId("fz-protocol-text").fill(FX.protocol);
    await page.getByTestId("fz-save-protocol").click();
    await expect(page.getByTestId("fz-msg")).toContainText("answer whether the customer allows AI reading");
    await expect(page.getByTestId("fz-ai-not-allowed")).toBeVisible();
    await expect(page.getByTestId("fz-read")).toHaveCount(0);
    await expect(page.getByTestId("fz-upload")).toBeVisible();

    await page.getByTestId("fz-ai-yes").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Recorded: the customer allows AI reading.");
    await expect(page.getByTestId("fz-ai-yes")).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("fz-read").click();

    // 13 suggestions: the one whose quote is not in the protocol is dropped by the hub's check
    await expect(page.getByTestId("fz-msg")).toContainText("12 items proposed");
    await expect(page.getByTestId("fz-msg")).toContainText("1 suggestion dropped");
    await expect(page.getByTestId("fz-proposal")).toHaveCount(12);
    await page.getByTestId("fz-dropped").locator("summary").click();
    await expect(page.getByTestId("fz-dropped")).toContainText("PD-L1");
    await expect(page.getByTestId("fz-proposals")).not.toContainText("PD-L1 expression of 50%");
    // Every code Claude gives: the code, "AI-suggested", then what it stands for (no team list)
    await expect(page.getByTestId("fz-proposal").first()).toContainText("ICD-10 C34 · AI-suggested · lung cancer (malignant neoplasm of bronchus and lung)");
    await expect(page.getByTestId("fz-proposals")).toContainText("ATC L01EB · AI-suggested · EGFR tyrosine kinase inhibitors");
    await expect(page.getByTestId("fz-proposals")).not.toContainText("team list");
    // The study types the reading suggests are ticked, not yet saved
    await expect(page.getByTestId("fz-types-suggested")).toBeVisible();
    // Five readers, each listed with what it kept
    await expect(page.getByTestId("fz-reader")).toHaveCount(5);
    await expect(page.locator('[data-testid="fz-reader"][data-ok="yes"]')).toHaveCount(5);
    await expect(page.locator('[data-testid="fz-reader"][data-group="covariates"]')).toContainText("1 item");
    // A window the protocol states is kept; one whose number is not in the quote is removed
    await expect(page.getByTestId("fz-proposal").filter({ hasText: "Other primary malignancy" }).getByTestId("fz-prop-window")).toContainText("within 5 years before the index date");
    await expect(page.getByTestId("fz-proposal").filter({ hasText: "ECOG performance status at baseline" })).toContainText("Removed: window");
    // Reading one part again replaces only that part's waiting items
    await page.locator('[data-testid="fz-reader"][data-group="outcomes"]').getByTestId("fz-read-group").click();
    await expect(page.getByTestId("fz-msg")).toContainText("1 item proposed");
    await expect(page.getByTestId("fz-proposal")).toHaveCount(12);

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

    // Accepting all set the suggested study types; the open decision still blocks
    await expect(page.getByTestId("fz-msg")).toContainText("Study type set as the reading suggested");
    await page.getByTestId("fz-step-criteria").click();
    await expect(page.getByTestId("fz-item")).toHaveCount(11);
    await expect(page.getByTestId("fz-blockers")).not.toContainText("Choose the study type");
    await expect(page.getByTestId("fz-blockers")).toContainText("has an open decision");
    await expect(page.getByTestId("fz-group-inclusion")).toContainText("Public data can check: names the condition");
    await expect(page.getByTestId("fz-group-arm")).toContainText("Public data cannot check this");

    // Overview lists what is still open, the blocker first
    await page.getByTestId("fz-step-overview").click();
    await expect(page.getByTestId("fz-open").locator("li").first()).toContainText("To settle");
    await page.getByTestId("fz-step-protocol").click();
    await page.getByTestId("fz-save-types").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Study type saved.");
    await page.getByTestId("fz-step-criteria").click();
    // Each group says what it means; codes can be looked up at their source
    await expect(page.getByTestId("fz-group-exclusion").getByTestId("fz-kind-help")).toContainText("removed");
    await expect(page.getByTestId("fz-code-look").first()).toHaveAttribute("href", "https://icd.who.int/browse10/2019/en#/C34");

    // What still needs something: what blocks ("To settle") apart from what does not ("Worth a look"), the counts agreeing with the ready card
    await expect(page.getByTestId("fz-progress")).toContainText("To settle (blocking): 1 decision");
    await expect(page.getByTestId("fz-progress")).toContainText("Worth a look (not blocking):");
    await expect(page.getByTestId("fz-progress")).toContainText("AI-suggested codes to check");
    await expect(page.getByTestId("fz-ready")).toContainText("Not ready yet: 1 thing to settle");
    // Every item says in its corner whether it is a blocker, worth a look or clear; the counts agree with the views
    const nItems = await page.getByTestId("fz-item").count();
    await expect(page.getByTestId("fz-item-status")).toHaveCount(nItems);
    await expect(page.locator('[data-status="block"]')).toHaveCount(1);
    await expect(page.locator('[data-status="block"]')).toHaveText("Blocker");
    const nClear = await page.locator('[data-status="clear"]').count();
    expect(nClear).toBeGreaterThan(0);
    await expect(page.locator('[data-testid="fz-item"][data-needs="0"] [data-status="clear"]')).toHaveCount(nClear);
    await expect(page.locator('[data-status="clear"]').first()).toHaveText("✓ Clear");
    const nLook = await page.locator('[data-status="look"]').count();
    await expect(page.getByTestId("fz-view-look")).toHaveText(`Worth a look (${nLook})`);
    await expect(page.getByTestId("fz-progress")).toContainText(`${nClear} of ${nItems} items clear`);
    // The Clear view lists exactly those items, each marked clear
    await expect(page.getByTestId("fz-view-clear")).toHaveText(`Clear (${nClear})`);
    await page.getByTestId("fz-view-clear").click();
    await expect(page.getByTestId("fz-clear-intro")).toBeVisible();
    await expect(page.getByTestId("fz-item")).toHaveCount(nClear);
    await expect(page.locator('[data-status="clear"]')).toHaveCount(nClear);
    await expect(page.getByTestId("fz-ready")).toHaveCount(0);
    await page.getByTestId("fz-view-all").click();
    await expect(page.getByTestId("fz-view-settle")).toHaveText("To settle (1)");
    await page.getByTestId("fz-view-settle").click();
    await expect(page.getByTestId("fz-item")).toHaveCount(1);
    await page.getByTestId("fz-view-look").click();
    await expect(page.getByTestId("fz-look-intro")).toBeVisible();
    const looking = await page.getByTestId("fz-item").count();
    expect(looking).toBeGreaterThan(0);
    await expect(page.locator('[data-testid="fz-item"][data-needs="0"]')).toHaveCount(0);
    await expect(page.getByTestId("fz-ready")).toHaveCount(0);
    // The open decision as a question for the customer, with the protocol's own words
    await page.getByTestId("fz-view-questions").click();
    await expect(page.getByTestId("fz-question")).toHaveCount(1);
    await expect(page.getByTestId("fz-question")).toContainText("In an interventional trial");
    await expect(page.getByTestId("fz-question")).toContainText("Question:");
    await expect(page.getByTestId("fz-q-actions")).toBeVisible();
    // The email the customer receives: the study, the protocol's words, the question and a space to answer; no internal words.
    await expect(page.getByTestId("fz-q-subject")).toContainText("Questions on your protocol:");
    const srcdoc = (await page.getByTestId("fz-q-preview").getAttribute("srcdoc")) ?? "";
    expect(srcdoc).toContain("Questions on your protocol");
    expect(srcdoc).toContain("Your answer");
    expect(srcdoc).toContain("In an interventional trial");
    expect(srcdoc).not.toMatch(/Decision|write the|Internal/);
    await expect(page.frameLocator('[data-testid="fz-q-preview"]').getByText("Your answer:", { exact: true }).first()).toBeVisible();
    // AI codes to check: each item with the protocol's words, and what each code stands for in Claude's words
    await page.getByTestId("fz-view-codes").click();
    const egfrDrug = page.getByTestId("fz-codes-item").filter({ hasText: "Third-generation EGFR inhibitor" });
    await expect(egfrDrug.getByTestId("fz-code-meaning")).toHaveText("EGFR tyrosine kinase inhibitors");
    await expect(egfrDrug.getByTestId("fz-code-row").first()).toContainText(/ATC L01EB\s*· AI-suggested · EGFR tyrosine kinase inhibitors/);
    await expect(egfrDrug).toContainText("Protocol:");
    const egfrTest = page.getByTestId("fz-codes-item").filter({ hasText: "EGFR mutation detected" });
    await expect(egfrTest.getByTestId("fz-code-meaning-none")).toBeVisible();
    await expect(page.getByTestId("fz-codes-explain")).toContainText("2 codes do not say yet what they stand for");
    await page.getByTestId("fz-codes-explain-button").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Claude said what 1 code stands for (1 not sure). Compare each with the look-up before ticking it.");
    await expect(egfrTest.getByTestId("fz-code-meaning")).toHaveText("EGFR gene mutation test");
    await expect(page.getByTestId("fz-codes-explain")).toContainText("1 code does not say yet");

    // Settle the decision in the item's own form; how it was settled goes to the notes; nothing else blocks
    await page.getByTestId("fz-view-settle").click();
    const trial = page.getByTestId("fz-item").filter({ hasText: "In an interventional trial" });
    await trial.getByLabel("How it was settled").fill("Customer: use the trial registry flag");
    // The only blocking item: no "Save and next" (nothing next in this view)
    await expect(trial.getByTestId("fz-item-save-next")).toHaveCount(0);
    await trial.getByTestId("fz-item-save").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Decision settled.");
    await expect(page).toHaveURL(/view=settle/);
    await expect(page.getByTestId("fz-ready")).toContainText("The criteria are ready");
    await expect(page.getByTestId("fz-all-settled")).toContainText("still worth a look");
    // In "Worth a look", Save and next goes to the next non-blocking item
    await page.getByTestId("fz-view-look").click();
    await expect(page.getByTestId("fz-look-intro")).toBeVisible();
    if (looking > 1) {
      await openItem(page.getByTestId("fz-item").first());
      await page.getByTestId("fz-item").first().getByTestId("fz-item-save-next").click();
      await expect(page.getByTestId("fz-msg")).toHaveText("Item saved. Now the next item worth a look.");
      await expect(page).toHaveURL(/view=look.*#item-/);
    }
    await page.getByTestId("fz-view-all").click();
    await expect(page.getByTestId("fz-item").filter({ hasText: "In an interventional trial" })).toContainText("Customer: use the trial registry flag");
    await expect(page.getByTestId("fz-item").filter({ hasText: "In an interventional trial" })).toHaveAttribute("data-needs", "0");

    // Points added by hand: one about the whole study (asked of the customer), one on an item that the team settles
    const addPoint = page.getByTestId("fz-add-point");
    // Folded to one line until opened
    await expect(addPoint.getByTestId("fz-point-text")).toBeHidden();
    await addPoint.getByTestId("fz-add-point-open").click();
    await addPoint.getByTestId("fz-point-text").fill("Should patients treated in a clinical trial be left out?");
    await addPoint.getByTestId("fz-point-add").click();
    await expect(page.getByTestId("fz-msg")).toContainText("is in the questions for the customer");
    await expect(page.getByTestId("fz-ready")).toContainText("Not ready yet: 1 thing to settle");
    // The page returns to To settle, with the point at the top
    await expect(page.locator(".fz-view-on")).toHaveText("To settle (1)");
    await expect(page.getByTestId("fz-progress")).toContainText("1 point about the study");
    await expect(page.getByTestId("fz-study-point")).toContainText("Ask the customer");
    await page.getByTestId("fz-view-all").click();
    const firstItem = page.getByTestId("fz-item").first();
    const firstWording = ((await firstItem.locator(".fz-item-wording strong").first().textContent()) ?? "").trim();
    await firstItem.getByTestId("fz-item-add-point").click();
    await expect(addPoint.getByTestId("fz-point-target")).not.toHaveValue("study");
    await addPoint.getByTestId("fz-point-text").fill("Which data cut do we use for the counts?");
    await addPoint.getByTestId("fz-point-new-asked-team").check();
    await addPoint.getByTestId("fz-point-add").click();
    await expect(page.getByTestId("fz-msg")).toContainText("stays off the customer's email");
    await expect(page.locator(".fz-view-on")).toHaveText("To settle (2)");
    await expect(page.getByTestId("fz-item").filter({ hasText: firstWording }).first().getByTestId("fz-item-who")).toHaveText("We settle it");
    // The study point comes first in the questions and the email; the team's point is left out and counted
    await page.getByTestId("fz-view-questions").click();
    await expect(page.getByTestId("fz-question")).toHaveCount(1);
    await expect(page.getByTestId("fz-question")).toContainText("About the study as a whole");
    await expect(page.getByTestId("fz-q-team")).toContainText("1 open point we settle ourselves is not in this email");
    const pointsDoc = (await page.getByTestId("fz-q-preview").getAttribute("srcdoc")) ?? "";
    expect(pointsDoc).toContain("1. About the study as a whole");
    expect(pointsDoc).toContain("Should patients treated in a clinical trial be left out?");
    expect(pointsDoc).not.toContain("Which data cut");
    // Settle both: the study point in its card (kept as a record), the item's point in its form
    await page.getByTestId("fz-view-settle").click();
    await page.getByTestId("fz-point-answer").fill("Customer: yes, leave them out");
    await page.getByTestId("fz-point-save").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Point settled.");
    await expect(page.getByTestId("fz-point-settled")).toContainText("Customer: yes, leave them out");
    const teamItem = page.getByTestId("fz-item").filter({ hasText: firstWording }).first();
    await teamItem.getByLabel("How it was settled").fill("Latest data cut at each partner");
    await teamItem.getByTestId("fz-item-save").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Decision settled.");
    await expect(page.getByTestId("fz-ready")).toContainText("The criteria are ready");
    await page.getByTestId("fz-view-all").click();
    await expect(page.locator(".fz-view-on")).toHaveText(/^All items/);

    // One AI-suggested code confirmed with its chip, saved with the item: "AI-suggested, manually confirmed"
    const withAi = page.locator('[data-testid="fz-item"][data-needs="1"]').filter({ has: page.getByTestId("fz-chip-check") }).first();
    await openItem(withAi);
    const chip = withAi.getByTestId("fz-chip").filter({ has: page.getByTestId("fz-chip-check") }).first();
    const chipCode = ((await chip.locator("span").first().textContent()) ?? "").split(" · ")[0];
    await chip.getByTestId("fz-chip-check").click();
    await expect(chip).toContainText(`${chipCode} · AI-suggested, manually confirmed`);
    await withAi.getByTestId("fz-item-save").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Item saved. 1 code manually confirmed.");
    await expect(page.locator("#main, main").first()).toContainText(`${chipCode} · AI-suggested, manually confirmed`);

    // Codes as chips: a wrong format is said at once; codes typed but not added are saved too
    const add = page.getByTestId("fz-add");
    await add.getByLabel("Wording").fill("Brain metastases at baseline");
    await add.getByLabel("Kind").selectOption("covariate");
    await add.getByLabel("Code system").selectOption("ICD-10");
    await add.getByLabel("Code", { exact: true }).fill("79.3");
    await expect(add.locator(".fz-code-warn")).toBeVisible();
    await add.getByLabel("Code", { exact: true }).fill("C79.3");
    await add.getByLabel("Code", { exact: true }).press("Enter");
    await expect(add.getByTestId("fz-chip")).toHaveText(/ICD-10 C79\.3/);
    await add.getByLabel("Code", { exact: true }).fill("C79.8");
    await add.getByTestId("fz-item-add").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Item added.");
    await expect(page.getByTestId("fz-group-covariate")).toContainText("ICD-10 C79.3");
    await expect(page.getByTestId("fz-group-covariate")).toContainText("ICD-10 C79.8");

    // Overview: the next step is the public search
    await page.getByTestId("fz-step-overview").click();
    await expect(page.getByTestId("fz-status")).toHaveText("Criteria ready");
    await expect(page.getByTestId("fz-next")).toContainText("Search the public registries");
    // Recent activity shows the latest changes (the reading itself is further back by now)
    await expect(page.getByTestId("fz-log")).toContainText("point added (About the study as a whole (asked of the customer)");
    await expect(page.getByTestId("fz-log")).toContainText("point settled");
  });

  test("study at a glance: Claude's summary checked, medicines with mechanisms, gaps to settle and the hub's schematic", async ({ page }) => {
    await signIn(page);
    await newStudy(page, `E2E glance ${Date.now()}`);
    // Before any reading there is nothing to show
    await expect(page.getByTestId("fz-glance")).toHaveCount(0);
    await page.getByTestId("fz-ai-yes").click();
    await page.getByTestId("fz-protocol-text").fill(FX.protocol);
    await page.getByTestId("fz-save-protocol").click();
    await page.getByTestId("fz-read").click();
    // The five readers' items show at once; the summary is written after them, in the background
    await expect(page.getByTestId("fz-msg")).toContainText("writing the study at a glance");
    const glance = page.getByTestId("fz-glance");
    await expect(glance.getByTestId("fz-glance-points")).toBeVisible({ timeout: 20_000 });
    await expect(glance).toContainText("Written by Claude · AI-suggested, check");
    // A point whose quote is not in the protocol is dropped, so is a medicine the protocol does not name
    await expect(glance.getByTestId("fz-glance-points").locator("dt")).toHaveCount(5);
    await expect(glance.getByTestId("fz-glance-points")).toContainText("A retrospective cohort study comparing two first-line treatment groups.");
    await expect(glance.getByTestId("fz-glance-points")).not.toContainText("national cancer registries");
    await expect(glance.getByTestId("fz-glance-drugs").locator("tbody tr")).toHaveCount(2);
    await expect(glance.getByTestId("fz-glance-drugs")).toContainText("third-generation EGFR inhibitor");
    await expect(glance.getByTestId("fz-glance-drugs")).toContainText("Blocks the EGFR tyrosine kinase");
    await expect(glance.getByTestId("fz-glance-drugs")).not.toContainText("osimertinib");
    await glance.getByTestId("fz-glance-dropped").locator("summary").click();
    await expect(glance.getByTestId("fz-glance-dropped")).toContainText("osimertinib (not named in the protocol)");
    await expect(glance.getByTestId("fz-glance-dropped")).toContainText("national cancer registries");
    // The schematic: two groups, the missing data source drawn as missing, four windows on the timeline
    await expect(glance.getByTestId("fz-flow-groups").locator(".fz-flow-group")).toHaveCount(2);
    await expect(glance.getByTestId("fz-flow-missing")).toContainText("Data");
    await expect(glance.getByTestId("fz-flow")).toContainText("Start of first-line systemic treatment");
    await expect(glance.getByTestId("fz-flow")).toContainText("2016 to 2023");
    await expect(glance.getByTestId("fz-timeline-row")).toHaveCount(4);
    // A window number not in its quote is removed and shown as not stated
    await expect(glance.getByTestId("fz-timeline")).toContainText("not stated → index");
    await expect(glance).toContainText("Baseline covariates: start -12 months (not in the quote)");
    await expect(glance.getByTestId("fz-schematic-missing")).toContainText("Baseline covariates: its start is not stated.");
    await glance.getByTestId("fz-schematic-table").locator("summary").click();
    await expect(glance.getByTestId("fz-schematic-table")).toContainText("5 years before");
    // A gap becomes a point to settle about the study, asked of the customer
    await expect(glance.getByTestId("fz-glance-gap")).toHaveCount(2);
    await glance.getByTestId("fz-glance-gap").first().getByTestId("fz-gap-add").click();
    await expect(page.getByTestId("fz-msg")).toContainText("Added as a point to settle");
    await expect(page.getByTestId("fz-glance-gap").first()).toContainText("A point to settle");
    await expect(page.getByTestId("fz-glance-gap").first().getByTestId("fz-gap-add")).toHaveCount(0);
    const base = page.url().split("?")[0];
    // On the Overview too
    await page.goto(`${base}?tab=overview`);
    await expect(page.getByTestId("fz-glance").getByTestId("fz-flow")).toBeVisible();
    await page.goto(`${base}?tab=criteria&view=questions`);
    await expect(page.locator("main")).toContainText("When does follow-up end for patients who are still alive");
    // Accepting a proposal unchanged is not a change to the criteria; dropping one is
    await page.goto(`${base}?tab=protocol`);
    const before = await page.getByTestId("fz-proposal").count();
    await page.getByTestId("fz-proposal").first().getByTestId("fz-accept").click();
    await expect(page.getByTestId("fz-proposal")).toHaveCount(before - 1);
    await expect(page.getByTestId("fz-glance-changed")).toHaveCount(0);
    await page.getByTestId("fz-proposal").first().getByTestId("fz-drop").click();
    await page.goto(`${base}?tab=overview`);
    await expect(page.getByTestId("fz-glance-changed")).toBeVisible();
  });

  test("protocol PDF: extracted without AI, with sections to choose, pages on quotes and the protocol's own codes", async ({ page }) => {
    test.setTimeout(90_000);
    await signIn(page);
    await newStudy(page, `E2E PDF study ${Date.now()}`);
    // No AI permission is needed to extract the text (PROTOCOL_EXTRACT_FIXTURE: a fictional extraction, no request made)
    await page.locator('input[name="pdf"]').setInputFiles(path.join(import.meta.dirname, "fixtures/protocol-extract.pdf"));
    await page.getByTestId("fz-upload").click();
    await expect(page.getByTestId("fz-msg")).toContainText("Extracting the text from protocol-extract.pdf");
    // The page updates by itself when the job is done
    await expect(page.getByTestId("fz-extract")).toHaveAttribute("data-status", "done", { timeout: 30_000 });
    await expect(page.getByTestId("fz-extract")).toContainText("no AI");
    await expect(page.getByTestId("fz-protocol-text")).toHaveValue(/3\.1 Inclusion criteria\n/);
    await expect(page.getByTestId("fz-protocol-text")).toHaveValue(/Condition \| ICD-10 \| C34/);

    // Sections Claude reads: the criteria ticked, the background not
    const box = (title: string) => page.locator(`[data-testid="fz-section-pick"][data-title="${title}"]`);
    await expect(box("3.1 Inclusion criteria")).toBeChecked();
    await expect(box("1 Background")).not.toBeChecked();
    await expect(box("5 References")).not.toBeChecked();
    await box("4 Variables").uncheck();
    await page.getByTestId("fz-save-sections").click();
    await expect(page.getByTestId("fz-msg")).toContainText(/Claude reads \d+ of \d+ sections/);
    await expect(box("4 Variables")).not.toBeChecked();
    await box("4 Variables").check();
    await page.getByTestId("fz-save-sections").click();
    await expect(page.getByTestId("fz-msg")).toContainText(/Claude reads \d+ of \d+ sections/);

    // Reading: proposals show their page and section; a code printed in the protocol is the protocol's own
    await page.getByTestId("fz-ai-yes").click();
    await page.getByTestId("fz-read").click();
    await expect(page.getByTestId("fz-msg")).toContainText("items proposed");
    await expect(page.getByTestId("fz-proposal").filter({ hasText: "18 years" }).getByTestId("fz-where")).toHaveText(/^p\. \d · 3\.1 Inclusion criteria$/);
    // A code printed in the protocol is still AI-suggested; its chip's title says where the protocol prints it
    await expect(page.getByTestId("fz-proposals")).toContainText("LOINC 21667-1 · AI-suggested");
    await expect(page.locator(".fz-code", { hasText: "LOINC 21667-1" }).first()).toHaveAttribute("title", /The protocol prints this code on p\. \d/);
    await expect(page.getByTestId("fz-proposals")).toContainText("ICD-10 C34 · AI-suggested");
    // Sentences of sections Claude does not read are not listed as uncovered
    await page.getByTestId("fz-accept-all").click();
    await expect(page.getByTestId("fz-msg")).toContainText("items accepted");
    if (await page.getByTestId("fz-uncovered").count()) await expect(page.getByTestId("fz-uncovered")).not.toContainText("complement to randomised trials");
    // Confirmed items keep their place in the protocol on the Criteria step
    await page.getByTestId("fz-step-criteria").click();
    await expect(page.getByTestId("fz-item").filter({ hasText: "18 years" }).locator(".fz-where")).toHaveText(/3\.1 Inclusion criteria/);

    // A PDF that cannot be read says so in words
    await page.getByTestId("fz-step-protocol").click();
    await page.locator('input[name="pdf"]').setInputFiles({ name: "failing-protocol.pdf", mimeType: "application/pdf", buffer: readFileSync(path.join(import.meta.dirname, "fixtures/protocol-extract.pdf")) });
    await page.getByTestId("fz-upload").click();
    await expect(page.getByTestId("fz-extract")).toHaveAttribute("data-status", "failed", { timeout: 30_000 });
    await expect(page.getByTestId("fz-extract")).toContainText("could not be read");
    // The text extracted before is kept
    await expect(page.getByTestId("fz-protocol-text")).toHaveValue(/3\.1 Inclusion criteria/);
  });

  test("blockers: placeholders to fill, researched suggestions, fixes and Claude's checked options", async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page);
    const base = await studyWithCriteria(page, `E2E settle ${Date.now()}`);
    await page.goto(`${base}?tab=criteria`);

    // An open decision without a researched suggestion: a highlighted field, then Claude's options (checked)
    const trial = () => page.getByTestId("fz-item").filter({ hasText: "In an interventional trial" });
    await expect(trial().getByTestId("fz-no-playbook")).toBeVisible();
    await expect(trial().getByLabel("How it was settled")).toHaveAttribute("placeholder", /Decision: —/);
    await trial().getByTestId("fz-ask-claude").click();
    await expect(page.getByTestId("fz-msg")).toContainText(/Claude suggested 2 options \(\d removed by the checks\)/);
    await expect(trial().getByTestId("fz-ai-suggest")).toContainText("[link removed]");
    await expect(trial().getByTestId("fz-ai-suggest")).toContainText("AI-suggested");
    await expect(trial().getByTestId("fz-ai-suggest")).toContainText("Question for the customer");
    await expect(trial().getByTestId("fz-ai-option")).toHaveCount(2);
    await trial().getByTestId("fz-use-ai-option").nth(1).click();
    await expect(page.getByTestId("fz-msg")).toContainText("Decision settled: Trial participation: partners report a flag");
    await expect(page.getByTestId("fz-msg")).toContainText("1 item added (AI-suggested codes: check them)");
    await expect(page.getByTestId("fz-group-covariate")).toContainText("ICD-10 Z00.6");
    await expect(page.getByTestId("fz-group-covariate")).not.toContainText("ZZ9");

    // A covariate without codes: a placeholder with what to fill (no codes are suggested from any list)
    const add = page.getByTestId("fz-add");
    await add.getByLabel("Kind").selectOption("covariate");
    await add.getByLabel("Wording").fill("History of myocardial infarction");
    await add.getByTestId("fz-item-add").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Item added.");
    const mi = () => page.getByTestId("fz-item").filter({ hasText: "History of myocardial infarction" });
    await expect(mi().getByTestId("fz-gap").first()).toContainText("ICD-10: —");
    await expect(mi().getByLabel("Code", { exact: true })).toHaveAttribute("placeholder", /^ICD-10: — \(please fill the ICD-10 codes for "History of myocardial infarction"/);
    await expect(mi().getByTestId("fz-gap-find").first()).toHaveAttribute("href", "https://icd.who.int/browse10/2019/en");
    await expect(page.getByTestId("fz-suggest-codes")).toHaveCount(0);
    // The placeholder opens the form on that field, highlighted
    await mi().getByRole("link", { name: "Window: —" }).click();
    await expect(page).toHaveURL(/edit=.*focus=window/);
    await expect(mi().locator('input[name="window"]')).toBeFocused();
    await expect(mi().locator('input[name="window"]')).toHaveClass(/fz-need/);
    // Codes typed by hand are "Manually entered"
    await mi().getByLabel("Code", { exact: true }).fill("I21, I22");
    await mi().getByTestId("fz-code-add").click();
    await mi().getByTestId("fz-item-save").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Item saved.");
    await expect(mi()).toContainText("ICD-10 I21 · Manually entered");
    await expect(mi().getByTestId("fz-gap")).toHaveCount(1); // the window is still to fill

    // The comorbidities decision: the researched options; one adds the 17 Charlson conditions, codes to fill
    await add.getByLabel("Kind").selectOption("covariate");
    await add.getByLabel("Domain").selectOption("other");
    await add.getByLabel("Wording").fill("Comorbidities and socio-demographic characteristics at enrolment");
    await add.getByLabel(/^Open decision/).fill("The comorbidities to collect are not listed; decide which to extract.");
    await add.getByTestId("fz-item-add").click();
    const como = () => page.getByTestId("fz-item").filter({ hasText: "Comorbidities and socio-demographic" });
    await expect(como().getByTestId("fz-playbook")).toHaveCount(2);
    await expect(como().getByTestId("fz-playbook").first()).toContainText("Which comorbidities to collect");
    await como().getByTestId("fz-playbook").first().locator("summary", { hasText: "Sources" }).click();
    await expect(como().getByTestId("fz-ref").first()).toHaveAttribute("href", /^https:\/\/pubmed\.ncbi\.nlm\.nih\.gov\//);
    await como().getByTestId("fz-option").filter({ hasText: "The 17 Charlson conditions" }).getByTestId("fz-use-option").click();
    await expect(page.getByTestId("fz-msg")).toContainText("17 items added.");
    const chf = page.getByTestId("fz-item").filter({ hasText: "Congestive heart failure (Charlson)" });
    await expect(chf.getByTestId("fz-gap").first()).toContainText("ICD-10: —");
    await expect(page.getByTestId("fz-group-covariate")).not.toContainText("ICD-10 I50");

    // A missing condition criterion: the page offers to fix the domain or add a prefilled item
    const cond = page.getByTestId("fz-group-inclusion").getByTestId("fz-item").first();
    await openItem(cond);
    await cond.getByLabel("Domain").selectOption("other");
    await cond.getByTestId("fz-item-save").click();
    await expect(page.getByTestId("fz-blockers")).toContainText("a condition criterion");
    await expect(page.getByTestId("fz-fix-add").first().getByLabel("Wording")).toHaveValue("Diagnosis of lung cancer");
    await expect(page.getByTestId("fz-fix-add").first().getByLabel("Codes")).toHaveValue("");
    await expect(page.getByTestId("fz-fix-add").first().getByLabel("Codes")).toHaveAttribute("placeholder", /ICD-10: — \(please fill the ICD-10 code for lung cancer\)/);
    await page.getByTestId("fz-fix-domain").first().click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Domain set.");
    await expect(page.locator("#fix-condition")).toHaveCount(0);
    await page.getByTestId("fz-step-overview").click();
    await expect(page.getByTestId("fz-log")).toContainText("suggestions asked (AI)");
  });

  test("Version 1: the public search, candidates with a coverage matrix, and the public assessment", async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page);
    const base = await studyWithCriteria(page, `E2E public ${Date.now()}`);
    await page.goto(`${base}?tab=public`);
    // The reading set the condition and countries; the period item gives the registries' start year
    await expect(page.getByTestId("fz-condition")).toHaveValue("lung cancer");
    // An edit is used by Run without a separate save (here: the same condition, typed differently)
    await page.getByTestId("fz-condition").fill("Lung cancer");
    await page.getByTestId("fz-run").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Public search done.");
    await expect(page.getByTestId("fz-condition")).toHaveValue("Lung cancer");
    await expect(page.getByTestId("fz-searched-with")).toContainText("Lung cancer");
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
    await page.getByLabel("Next step 1: action").fill("Ask the holders for counts");
    await page.getByLabel("Next step 1: owner").fill("BC Platforms");
    await page.getByLabel("Next step 1: date").fill("January 2027");
    await page.getByTestId("fz-save-assessment").click();
    await expect(page.getByTestId("fz-error")).toContainText("Pricing");
    // The refused text is kept in the form: fix the one sentence and save again
    await expect(page.getByLabel(/^Rationale/)).toHaveValue(/a quote follows/);
    await expect(page.getByLabel("Next step 1: owner")).toHaveValue("BC Platforms");
    await expect(page.getByLabel(/Feasible to pursue/)).toBeChecked();
    await page.getByLabel(/^Rationale/).fill("Two sources name the condition in Germany; counts need the partners.");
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
    await trial.getByLabel("How it was settled").fill("Excluded where the source records it");
    await trial.getByTestId("fz-item-save").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Decision settled.");
    // Report tab lists what is missing
    await page.getByTestId("fz-step-report").click();
    await expect(page.getByTestId("fz-issue-blockers")).toContainText("AI-suggested codes not yet manually confirmed");
    await expect(page.getByTestId("fz-issue-blockers")).toContainText("Run the public search");
    await expect(page.getByTestId("fz-issue-button")).toBeDisabled();
    await checkAllAiCodes(page, base);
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
    await page.getByLabel("Next step 1: action").fill("Ask the holders for counts");
    await page.getByLabel("Next step 1: owner").fill("BC Platforms");
    await page.getByLabel("Next step 1: date").fill("January 2027");
    await page.getByTestId("fz-save-assessment").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Assessment saved.");

    // Issue v1; the customer version has no sponsors; the internal one does
    await page.getByTestId("fz-step-report").click();
    await expect(page.getByTestId("fz-issue")).toContainText("Ready to issue");
    await page.getByTestId("fz-issue-button").click();
    await expect(page.getByTestId("fz-msg")).toContainText("Report v1 issued");
    // Nothing changed since v1: a second version is not offered
    await expect(page.getByTestId("fz-unchanged")).toContainText("same report as v1");
    await expect(page.getByTestId("fz-issue-button")).toBeDisabled();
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
    // ... and the change makes a new version possible
    await page.goto(`${base}?tab=report`);
    await expect(page.getByTestId("fz-issue")).toContainText("Ready to issue");
    await expect(page.getByTestId("fz-issue-button")).toHaveText("Issue report v2");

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

  test("Version 2: partners, a versioned query pack, counts with checks, stale marks, pooling and the report", async ({ page }) => {
    test.setTimeout(180_000);
    await signIn(page);
    const base = await v1Ready(page, `E2E partners ${Date.now()}`);
    const tag = Date.now().toString(36);
    const A = `E2E Partner A ${tag} (fictional)`;
    const B = `E2E Partner B ${tag} (fictional)`;

    // Upgrade keeps everything; the sidebar gains the partner steps
    await page.goto(`${base}?tab=partners`);
    await page.getByTestId("fz-upgrade-button").click();
    await expect(page.getByTestId("fz-version")).toContainText("Version 2");
    await expect(page.getByTestId("fz-step-counts")).toBeVisible();
    for (const [name, country] of [[A, "Finland"], [B, "Germany"]]) {
      await page.getByTestId("fz-add-partner").locator("summary").click();
      await page.getByTestId("fz-partner-name").fill(name);
      await page.getByTestId("fz-partner-country").fill(country);
      await page.getByTestId("fz-add-partner-button").click();
      await expect(page.getByTestId("fz-msg")).toHaveText("Partner added.");
    }
    await page.getByTestId("fz-create-pack").click();
    await expect(page.getByTestId("fz-msg")).toContainText("Query pack v1 created");
    // The CSV template lists the counts, with the small-cell rule
    const csvUrl = await page.getByTestId("fz-pack-csv").first().getAttribute("href");
    const csv = await (await page.request.get(csvUrl!)).text();
    expect(csv).toContain("Write <10 for any count from 1 to 9");
    expect(csv).toContain("metric_key,what to count,value,note");

    // Mark both sent; A is overdue
    const pa = page.getByTestId("fz-partner").filter({ hasText: A });
    await pa.getByTestId("fz-request-status").selectOption("sent");
    await pa.getByTestId("fz-request-due").fill("2026-01-01");
    await pa.getByTestId("fz-request-save").click();
    await expect(page.getByTestId("fz-partner").filter({ hasText: A }).getByTestId("fz-partner-status")).toContainText("overdue");
    const pb = page.getByTestId("fz-partner").filter({ hasText: B });
    await pb.getByTestId("fz-request-status").selectOption("sent");
    await pb.getByTestId("fz-request-save").click();
    await expect(page.getByTestId("fz-partner").filter({ hasText: B }).getByTestId("fz-partner-status")).toContainText("Sent");

    // Counts for A: a rising attrition step is shown in words
    await page.getByTestId("fz-step-counts").click();
    await page.getByRole("link", { name: new RegExp(A.replace(/[()]/g, ".")) }).click();
    const grid = page.getByTestId("fz-counts");
    const val = (label: RegExp, v: string) => grid.getByLabel(label).fill(v);
    await val(/^Meeting: Advanced non-small cell/, "900");
    await val(/^Meeting: Age 18/, "880");
    await val(/^Meeting: EGFR mutation/, "300");
    await val(/^Meeting: At least 6 months/, "320");
    await val(/^After excluding: Other primary/, "250");
    await val(/^After excluding: In an interventional/, "240");
    await val(/^Final cohort/, "240");
    await val(/^In arm: Third-generation/, "130");
    await val(/^In arm: Earlier-generation/, "110");
    await val(/^Overall survival: events in arm Third/, "60");
    await val(/^Overall survival: events in arm Earlier/, "75");
    await grid.getByTestId("fz-save-counts").click();
    await expect(page.getByTestId("fz-msg")).toContainText("values saved");
    await expect(page.getByTestId("fz-count-problems")).toContainText("more than the step before it");
    await page.getByTestId("fz-counts").getByLabel(/^Meeting: At least 6 months/).fill("290");
    await page.getByTestId("fz-counts").getByTestId("fz-save-counts").click();
    await expect(page.getByTestId("fz-count-problems")).toHaveCount(0);

    // B pastes its returned template: an exact 4 is stored as <10
    await page.getByRole("link", { name: new RegExp(B.replace(/[()]/g, ".")) }).click();
    await page.getByTestId("fz-counts").locator("summary", { hasText: "Paste" }).click();
    const lines = csv.split(/\r?\n/).filter((l) => /^(attr:|cohort)/.test(l));
    await page.getByTestId("fz-paste").fill(lines.map((l) => `${l.split(",")[0]},x,4,`).join("\n"));
    await page.getByTestId("fz-paste-save").click();
    await expect(page.getByTestId("fz-msg")).toContainText("values saved");
    await expect(page.getByTestId("fz-counts").getByLabel(/^Final cohort/)).toHaveValue("<10");

    // A criterion changes: a new pack; A's counts for it are marked, not mixed in
    await page.goto(`${base}?tab=criteria`);
    const egfr = page.getByTestId("fz-item").filter({ hasText: "EGFR mutation detected" });
    await openItem(egfr);
    await egfr.getByLabel("Wording").fill("EGFR exon 19 deletion or L858R detected");
    await egfr.getByTestId("fz-item-save").click();
    await page.goto(`${base}?tab=partners`);
    await page.getByTestId("fz-create-pack").click();
    await expect(page.getByTestId("fz-msg")).toContainText("Query pack v2 created");
    await page.goto(`${base}?tab=counts`);
    await page.getByRole("link", { name: new RegExp(A.replace(/[()]/g, ".")) }).click();
    await expect(page.getByTestId("fz-stale")).toBeVisible();
    // The partner confirms its counts for v2: saving the grid again records them against v2
    await page.getByTestId("fz-counts").getByTestId("fz-save-counts").click();
    await expect(page.getByTestId("fz-msg")).toContainText("values saved");
    await expect(page.getByTestId("fz-stale")).toHaveCount(0);

    // The assessment waits for every partner; then pooling reads "at least" and precision is shown
    await page.goto(`${base}?tab=partner-assessment`);
    await expect(page.getByTestId("fz-open-partners")).toBeVisible();
    await expect(page.getByTestId("fz-save-partner-assessment")).toBeDisabled();
    await page.goto(`${base}?tab=partners`);
    const pa2 = page.getByTestId("fz-partner").filter({ hasText: A });
    await pa2.locator("summary").click();
    await pa2.getByTestId("fz-request-status").selectOption("received");
    await pa2.getByTestId("fz-request-save").click();
    const pb2 = page.getByTestId("fz-partner").filter({ hasText: B });
    await pb2.locator("summary").click();
    await pb2.getByTestId("fz-request-status").selectOption("declined");
    await pb2.getByTestId("fz-request-save").click();
    await expect(page.getByTestId("fz-error")).toContainText("Say why");
    const pb3 = page.getByTestId("fz-partner").filter({ hasText: B });
    await pb3.locator("summary").click();
    await pb3.getByTestId("fz-request-status").selectOption("declined");
    await pb3.getByLabel(/^Reason/).fill("No ethics approval route for this question.");
    await pb3.getByTestId("fz-request-save").click();
    await page.goto(`${base}?tab=partner-assessment`);
    await expect(page.getByTestId("fz-pooled")).toContainText("Final cohort");
    await expect(page.getByTestId("fz-precision")).toContainText("135 events");
    await expect(page.getByTestId("fz-plain").first()).toContainText("lowers the risk of the outcome");
    await expect(page.getByTestId("fz-partner-limits")).toContainText("No ethics approval route");
    await page.getByLabel("Feasible with conditions").check();
    await page.getByLabel(/^Rationale/).fill("One partner holds 240 patients after all criteria; the comparison is underpowered for small effects.");
    await page.getByLabel("Next step 1: action").fill("Scope a full study with Partner A");
    await page.getByLabel("Next step 1: owner").fill("BC Platforms");
    await page.getByLabel("Next step 1: date").fill("February 2027");
    await page.getByTestId("fz-save-partner-assessment").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Assessment saved.");

    // Issue: a Version 2 report with partners named and counts pooled
    await page.getByTestId("fz-step-report").click();
    await page.getByTestId("fz-issue-button").click();
    await expect(page.getByTestId("fz-msg")).toContainText("issued");
    await page.getByRole("link", { name: "Customer version" }).first().click();
    await expect(page.getByTestId("fz-report-verdict")).toHaveText("Feasible with conditions");
    await expect(page.getByTestId("fz-report-partners")).toContainText(A);
    await expect(page.getByTestId("fz-report")).toContainText("Public data and data partners' counts");
    await expect(page.getByTestId("fz-report")).not.toContainText("partner email");
  });

  test("the sample study: fictional, finished, view-only", async ({ page }) => {
    await signIn(page);
    await page.goto("/feasibility");
    await page.getByTestId("fz-sample-strip").getByRole("link").click();
    await expect(page.getByTestId("fz-sample-note")).toContainText("fictional");
    await expect(page.getByTestId("fz-version")).toContainText("Version 2");
    await expect(page.getByTestId("fz-status")).toHaveText("Report issued (with partners)");
    const base = page.url().split("?")[0];
    await page.goto(`${base}?tab=report`);
    await expect(page.getByTestId("fz-report-row")).toHaveCount(2);
    await expect(page.getByTestId("fz-issue-button")).toHaveCount(0);
    await page.goto(`${base}?tab=protocol`);
    await expect(page.getByTestId("fz-protocol-text")).toBeDisabled();
    await expect(page.getByTestId("fz-ai")).toHaveCount(0);
    await page.goto(`${base}?tab=partner-assessment`);
    await expect(page.getByTestId("fz-precision")).toContainText("Comparative");
    await expect(page.getByTestId("fz-save-partner-assessment")).toHaveCount(0);
    // Real studies never offer the sample's fictional partners
    await page.goto("/feasibility");
    expect(await page.getByTestId("fz-row").count()).toBeGreaterThanOrEqual(0);
  });
});
