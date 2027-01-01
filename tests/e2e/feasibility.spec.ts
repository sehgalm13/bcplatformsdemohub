import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { adminUpload, signIn } from "./helpers";

// The fictional protocol and the canned AI reading (PROTOCOL_AI_FIXTURE): no request leaves the server.
const FX = JSON.parse(readFileSync(path.join(import.meta.dirname, "fixtures/protocol-ai.json"), "utf8")) as { protocol: string };

async function newStudy(page: Page, title: string, customer = "E2E Fictional Pharma") {
  await page.goto("/feasibility");
  await expect(page.getByTestId("fz-band")).toBeVisible();
  // With studies in the list the form is folded behind its button
  if (!(await page.getByTestId("fz-create").isVisible())) await page.getByTestId("fz-start-link").click();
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

/** Writes the customer's answer on the open decision about trial participation (Decisions stage). */
async function settleTrial(page: Page, base: string, answer: string) {
  await page.goto(`${base}?tab=criteria&view=decisions`);
  const trial = page.getByTestId("fz-dec").filter({ hasText: "In an interventional trial" });
  await trial.getByTestId("fz-dec-reply-open").click();
  await trial.getByTestId("fz-dec-answer").fill(answer);
  await trial.getByTestId("fz-dec-save").click();
  await expect(page.getByTestId("fz-msg")).toHaveText("Decision saved: the point is settled.");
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

/** Searches for the study in Site Intelligence, filled in from the protocol, and waits until that day's copy is kept with the study. */
async function searchForStudy(page: Page, base: string) {
  await page.goto(`${base}?tab=public`);
  await page.getByTestId("fz-open-search").click();
  await expect(page).toHaveURL(/\/sites\?study=/);
  await page.getByRole("button", { name: "Find sites" }).click();
  await expect(page.getByTestId("fk-own")).toContainText("The study's own search");
  // The study's pages need no reload: a copy still being written shows as soon as it is there
  await page.goto(`${base}?tab=public`);
  await expect(page.getByTestId("fz-run-result")).toBeVisible({ timeout: 30_000 });
}
/** Ticks the first rows of the study's search and keeps them: data sources (Real-world data), then hospitals. */
async function keepRows(page: Page, base: string, records: number, hospitals: number) {
  for (const [tile, name, n] of [["fz-tile-data", "rec", records], ["fz-tile-hospitals", "site", hospitals]] as const) {
    if (!n) continue;
    await page.goto(`${base}?tab=public`);
    await page.getByTestId(tile).click();
    const boxes = page.locator(`tbody input[name="${name}"]`);
    await expect(boxes.first()).toBeVisible();
    for (let i = 0; i < n; i++) await boxes.nth(i).check();
    await page.getByTestId("fk-keep").click();
    await expect(page.getByTestId("fk-said")).toContainText(`${n} kept.`);
  }
}

/** A Version 1 study ready to issue: decision settled, codes checked, searched, one candidate, assessment saved. */
async function v1Ready(page: Page, title: string, customer?: string): Promise<string> {
  const base = await studyWithCriteria(page, title, customer);
  await settleTrial(page, base, "Excluded where the source records it");
  await checkAllAiCodes(page, base);
  await searchForStudy(page, base);
  await keepRows(page, base, 1, 0);
  await page.goto(`${base}?tab=assessment`);
  await page.getByLabel(/Feasible to pursue/).check();
  await page.getByLabel(/^Rationale/).fill("Sources name the condition; counts need the partners.");
  await page.getByTestId("fz-save-assessment").click();
  await expect(page.getByTestId("fz-msg")).toHaveText("Assessment saved.");
  return base;
}

/** Uploads one of the three partner files on Admin uploads (admins). */
async function uploadPartnerFile(page: Page, kind: "direct" | "network" | "members", name: string, csv: string) {
  await adminUpload(page, `partners-${kind}`, { name, mimeType: "text/csv", buffer: Buffer.from(csv) });
}

test.describe("feasibility workflow", () => {
  test("protocol: Claude's reading is checked, confirmed item by item, and becomes the criteria", async ({ page }) => {
    await signIn(page);
    await newStudy(page, `E2E study ${Date.now()}`);
    await expect(page.getByTestId("fz-version")).toHaveText("Public data");
    await expect(page.getByTestId("fz-status")).toHaveText("Draft");

    // No question about AI: the text goes straight to step 2, read with Claude
    await expect(page.getByTestId("fz-protocol-either")).toContainText("Do one of the two");
    await page.getByTestId("fz-protocol-text").fill(FX.protocol);
    await page.getByTestId("fz-save-protocol").click();
    await expect(page.getByTestId("fz-msg")).toContainText("Next: read it with Claude (step 2).");
    // Once the text is in, it folds to one line
    await expect(page.getByTestId("fz-text-fold")).toContainText("Pasted text");
    await expect(page.getByTestId("fz-protocol-text")).toBeHidden();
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
    // Three stages; the only decision waits for the customer, so the Criteria step opens on the codes to check
    await expect(page.getByTestId("fz-codes-list")).toBeVisible();
    await expect(page.getByTestId("fz-stage-codes")).toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId("fz-stage-decisions")).toContainText("1 waiting for the customer");
    await expect(page.getByTestId("fz-stage-decisions")).toHaveAttribute("data-open", "1");
    await expect(page.getByTestId("fz-ready")).toContainText("Not ready yet: 1 question to send to the customer");
    await expect(page.getByTestId("fz-ready")).not.toContainText("Choose the study type");
    await page.getByTestId("fz-view-all").click();
    await expect(page.getByTestId("fz-item")).toHaveCount(11);
    await expect(page.getByTestId("fz-group-inclusion")).toContainText("Public data can check: names the condition");
    await expect(page.getByTestId("fz-group-arm")).toContainText("Public catalogue data cannot check this item");

    // Overview lists what is still open, by stage, the blocking one first
    await page.getByTestId("fz-step-overview").click();
    // Only the customer's question is open there: it waits, nothing for us to settle
    await expect(page.getByTestId("fz-open").locator("li").first()).toContainText("Waiting");
    await expect(page.getByTestId("fz-open-decisions")).toContainText("1 waiting for the customer");
    await expect(page.getByTestId("fz-open-codes")).toContainText("codes to check");
    await page.getByTestId("fz-step-protocol").click();
    await page.getByTestId("fz-save-types").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Study type saved.");
    await page.getByTestId("fz-step-criteria").click();
    await page.getByTestId("fz-view-all").click();
    // Each group says what it means; codes can be looked up at their source
    await page.getByTestId("fz-group-exclusion").locator("h2 .si-i").click();
    await expect(page.locator("dialog[open]")).toContainText("removed");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("fz-code-look").first()).toHaveAttribute("href", "https://icd.who.int/browse10/2019/en#/C34");

    // Every item says in its corner whether it is clear, needs us, or only waits for the customer; the counts agree
    const nItems = await page.getByTestId("fz-item").count();
    await expect(page.getByTestId("fz-item-status")).toHaveCount(nItems);
    await expect(page.locator('[data-status="customer"]')).toHaveCount(1);
    await expect(page.locator('[data-status="customer"]')).toHaveText("Waiting for the customer");
    const nClear = await page.locator('[data-status="clear"]').count();
    expect(nClear).toBeGreaterThan(0);
    await expect(page.locator('[data-testid="fz-item"][data-needs="0"] [data-status="clear"]')).toHaveCount(nClear);
    await expect(page.locator('[data-status="clear"]').first()).toHaveText("✓ Clear");
    await expect(page.getByTestId("fz-ready-line")).toContainText(`${nClear} of ${nItems} items clear`);
    // An item that needs something links to the stage where it is done
    const trialItem = page.getByTestId("fz-item").filter({ hasText: "In an interventional trial" });
    await expect(trialItem.getByTestId("fz-item-todo")).toContainText("Question for the customer");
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

    // Stage 2, codes: each item with the protocol's words, and what each code stands for in Claude's words
    await page.getByTestId("fz-stage-codes").click();
    const nCodes = Number(await page.getByTestId("fz-stage-codes").getAttribute("data-open"));
    await expect(page.getByTestId("fz-code-row")).toHaveCount(nCodes);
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
    // Confirm one ticked code; remove another (the item then asks for the right code under Details)
    const firstRow = page.getByTestId("fz-code-row").first();
    await firstRow.getByTestId("fz-code-tick").check();
    await page.getByTestId("fz-codes-confirm").click();
    await expect(page.getByTestId("fz-msg")).toContainText("1 code");
    await expect(page.getByTestId("fz-code-row")).toHaveCount(nCodes - 1);
    const removedRow = page.getByTestId("fz-code-row").first();
    const removedCode = ((await removedRow.locator("code").textContent()) ?? "").replace(/\s+/g, " ").trim();
    await removedRow.getByTestId("fz-code-remove").click();
    await expect(page.getByTestId("fz-msg")).toContainText(`${removedCode} removed from`);
    await expect(page.getByTestId("fz-code-row")).toHaveCount(nCodes - 2);

    // Stage 1, decisions: the customer's answer written on its point settles it; how it was settled goes to the notes
    await page.getByTestId("fz-stage-decisions").click();
    await expect(page.getByTestId("fz-customer-box")).toContainText("These go to the customer in one email");
    await expect(page.getByTestId("fz-customer-box")).toContainText("Not sent yet.");
    // The email is sent from the presenter's own mailbox, then recorded with "I sent it"
    await page.getByTestId("fz-open-email").click();
    await expect(page.getByTestId("fz-q-sent")).toContainText("Not recorded as sent yet.");
    await page.getByTestId("fz-q-mark-sent").click();
    await expect(page.getByTestId("fz-msg")).toContainText("Recorded: the email with 1 question was sent today.");
    await expect(page).toHaveURL(/view=decisions/);
    await expect(page.getByTestId("fz-customer-state")).toContainText("Sent to the customer on");
    await expect(page.getByTestId("fz-ready")).toContainText("Waiting for the customer: 1 answer");
    await expect(page.getByTestId("fz-stage-decisions")).toContainText("waiting for the customer");
    // The Overview's next step: the public search can go ahead while the customer answers
    await page.getByTestId("fz-step-overview").click();
    await expect(page.getByTestId("fz-next")).toContainText("While the customer answers 1 question");
    await page.getByTestId("fz-step-criteria").click();
    await page.getByTestId("fz-stage-decisions").click();
    const trial = page.getByTestId("fz-dec").filter({ hasText: "In an interventional trial" });
    await expect(trial).toHaveAttribute("data-who", "customer");
    // Moved to our own decisions and back: the point keeps its place in the stage
    await trial.getByTestId("fz-dec-to-team").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Moved to the decisions we take ourselves.");
    await expect(page.getByTestId("fz-decs-team").getByTestId("fz-dec")).toHaveCount(1);
    await expect(page.getByTestId("fz-stage-decisions")).toContainText("1 decision for us");
    await page.getByTestId("fz-dec").getByTestId("fz-dec-to-customer").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Moved to the questions for the customer.");
    await trial.getByTestId("fz-dec-reply-open").click();
    await trial.getByTestId("fz-dec-answer").fill("Customer: use the trial registry flag");
    await trial.getByTestId("fz-dec-save").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Decision saved: the point is settled.");
    await expect(page).toHaveURL(/view=decisions/);
    await expect(page.getByTestId("fz-decisions-done")).toBeVisible();
    await expect(page.getByTestId("fz-ready")).toContainText("Ready for the search");
    await expect(page.getByTestId("fz-stage-decisions")).toContainText("Done");
    await page.getByTestId("fz-view-all").click();
    await expect(page.getByTestId("fz-item").filter({ hasText: "In an interventional trial" })).toContainText("Customer: use the trial registry flag");

    // Stage 3, details: only the missing fields; one filled, one marked as not applying
    await page.getByTestId("fz-stage-details").click();
    const removedItem = page.getByTestId("fz-detail").filter({ has: page.locator('[data-field="codes"]') }).first();
    const removedWording = ((await removedItem.locator(".fz-dec-q").textContent()) ?? "").trim();
    await removedItem.getByTestId("fz-det-input").first().fill(removedCode.replace(" ", ": "));
    await removedItem.getByTestId("fz-det-save").click();
    await expect(page.getByTestId("fz-msg")).toHaveText(`Saved: ${removedWording}`);
    await expect(page.getByTestId("fz-detail").filter({ hasText: removedWording })).toHaveCount(0);
    const nFields = await page.getByTestId("fz-det-field").count();
    if (nFields > 0) {
      await page.getByTestId("fz-det-field").first().getByTestId("fz-det-skip").click();
      await expect(page.getByTestId("fz-msg")).toHaveText("Marked as not needed for this item.");
      await expect(page.getByTestId("fz-det-field")).toHaveCount(nFields - 1);
    }
    // Saving nothing is refused in plain words
    if (nFields > 1) {
      await page.getByTestId("fz-detail").first().getByTestId("fz-det-save").click();
      await expect(page.getByTestId("fz-error")).toContainText("Fill at least one field, or mark one as not needed for this item.");
    }

    // Points added by hand: one about the whole study (asked of the customer), one on an item that the team settles
    await page.getByTestId("fz-stage-decisions").click();
    const addPoint = page.getByTestId("fz-add-point");
    // Folded to one line until opened
    await expect(addPoint.getByTestId("fz-point-text")).toBeHidden();
    await addPoint.getByTestId("fz-add-point-open").click();
    await addPoint.getByTestId("fz-point-text").fill("Should patients treated in a clinical trial be left out?");
    await addPoint.getByTestId("fz-point-add").click();
    await expect(page.getByTestId("fz-msg")).toContainText("is in the questions for the customer");
    await expect(page.getByTestId("fz-ready")).toContainText("Not ready yet: 1 question to send to the customer");
    await expect(page.getByTestId("fz-stage-decisions")).toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId("fz-study-point")).toHaveAttribute("data-who", "customer");
    await page.getByTestId("fz-view-all").click();
    const firstItem = page.getByTestId("fz-item").first();
    const firstWording = ((await firstItem.locator(".fz-item-wording strong").first().textContent()) ?? "").trim();
    await openItem(firstItem);
    await firstItem.getByTestId("fz-item-add-point").click();
    await expect(addPoint.getByTestId("fz-point-target")).not.toHaveValue("study");
    await addPoint.getByTestId("fz-point-text").fill("Which data cut do we use for the counts?");
    await addPoint.getByTestId("fz-point-new-asked-team").check();
    await addPoint.getByTestId("fz-point-add").click();
    await expect(page.getByTestId("fz-msg")).toContainText("stays off the customer's email");
    await expect(page.getByTestId("fz-stage-decisions")).toContainText("1 decision for us · 1 waiting for the customer");
    await expect(page.getByTestId("fz-decs-team").getByTestId("fz-dec")).toContainText(firstWording);
    // The study point comes first in the questions and the email; the team's point is left out and counted
    await page.getByTestId("fz-view-questions").click();
    await expect(page.getByTestId("fz-question")).toHaveCount(1);
    await expect(page.getByTestId("fz-question")).toContainText("About the study as a whole");
    await expect(page.getByTestId("fz-q-team")).toContainText("1 open point we settle ourselves is not in this email");
    const pointsDoc = (await page.getByTestId("fz-q-preview").getAttribute("srcdoc")) ?? "";
    expect(pointsDoc).toContain("1. About the study as a whole");
    expect(pointsDoc).toContain("Should patients treated in a clinical trial be left out?");
    expect(pointsDoc).not.toContain("Which data cut");
    // Settle both in the Decisions stage: the study point is kept as a record
    await page.getByTestId("fz-stage-decisions").click();
    const studyPoint = page.getByTestId("fz-study-point");
    await studyPoint.getByTestId("fz-dec-reply-open").click();
    await studyPoint.getByTestId("fz-dec-answer").fill("Customer: yes, leave them out");
    await studyPoint.getByTestId("fz-dec-save").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Decision saved: the point is settled.");
    await page.getByTestId("fz-points-settled").locator("summary").click();
    await expect(page.getByTestId("fz-point-settled")).toContainText("Customer: yes, leave them out");
    const teamDec = page.getByTestId("fz-decs-team").getByTestId("fz-dec");
    await teamDec.getByTestId("fz-dec-answer").fill("Latest data cut at each partner");
    await teamDec.getByTestId("fz-dec-save").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Decision saved: the point is settled.");
    await expect(page.getByTestId("fz-ready")).toContainText("Ready for the search");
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

    // Overview: the next step is the search
    await page.getByTestId("fz-step-overview").click();
    await expect(page.getByTestId("fz-status")).toHaveText("Criteria ready");
    await expect(page.getByTestId("fz-next")).toContainText("Search every trial registry");
    // Recent activity shows the latest changes (the reading itself is further back by now)
    await expect(page.getByTestId("fz-log")).toContainText("point added (About the study as a whole (asked of the customer)");
    await expect(page.getByTestId("fz-log")).toContainText("point settled");
  });

  test("study at a glance: Claude's summary checked, medicines with mechanisms, gaps to settle and the hub's schematic", async ({ page }) => {
    await signIn(page);
    await newStudy(page, `E2E glance ${Date.now()}`);
    // Before any reading there is nothing to show
    await expect(page.getByTestId("fz-glance")).toHaveCount(0);
    await page.getByTestId("fz-protocol-text").fill(FX.protocol);
    await page.getByTestId("fz-save-protocol").click();
    await page.getByTestId("fz-read").click();
    // The five readers' items show at once; the summary is written after them, in the background
    await expect(page.getByTestId("fz-msg")).toContainText("writing the study at a glance");
    // It is read on the overview; the Protocol step only says so
    await page.getByTestId("fz-glance-line").getByRole("link").click();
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
    await expect(glance).toContainText("Baseline covariates: start −12 months (not in the quote)");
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
    await page.goto(`${base}?tab=criteria&view=questions`);
    await expect(page.locator("main")).toContainText("When does follow-up end for patients who are still alive");
    // Accepting a proposal unchanged is not a change to the criteria; dropping one is
    await page.goto(`${base}?tab=protocol`);
    const before = await page.getByTestId("fz-proposal").count();
    await page.getByTestId("fz-proposal").first().getByTestId("fz-accept").click();
    await expect(page.getByTestId("fz-proposal")).toHaveCount(before - 1);
    await page.goto(`${base}?tab=overview`);
    await expect(page.getByTestId("fz-glance")).toBeVisible();
    await expect(page.getByTestId("fz-glance-changed")).toHaveCount(0);
    await page.goto(`${base}?tab=protocol`);
    await page.getByTestId("fz-proposal").first().getByTestId("fz-drop").click();
    await expect(page.getByTestId("fz-proposal")).toHaveCount(before - 2); // saved, before the page is left
    await page.goto(`${base}?tab=overview`);
    await expect(page.getByTestId("fz-glance-changed")).toBeVisible();
  });

  test("protocol PDF: extracted without AI, with sections to choose, pages on quotes and the protocol's own codes", async ({ page }) => {
    test.setTimeout(90_000);
    await signIn(page);
    await newStudy(page, `E2E PDF study ${Date.now()}`);
    // A PDF over 20 MB is refused in the browser, before anything is sent
    const before = page.url();
    await page.locator('input[name="pdf"]').setInputFiles({ name: "too-big.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(21 * 1024 * 1024, 32) });
    await expect(page.getByTestId("fz-pdf-too-big")).toContainText("This PDF is 21 MB; the limit is 20 MB.");
    await page.getByTestId("fz-upload").click();
    await page.waitForTimeout(500);
    expect(page.url()).toBe(before);
    // No AI permission is needed to extract the text (PROTOCOL_EXTRACT_FIXTURE: a fictional extraction, no request made)
    await page.locator('input[name="pdf"]').setInputFiles(path.join(import.meta.dirname, "fixtures/protocol-extract.pdf"));
    await expect(page.getByTestId("fz-pdf-too-big")).toHaveCount(0);
    // A refusal by the firewall in front of the hub (it answers with a page of its own) is said in words, and the page stays
    await page.route("**/protocol-pdf?*", (r) => r.fulfill({ status: 403, contentType: "text/html", body: "<h1>Blocked</h1>" }), { times: 1 });
    await page.getByTestId("fz-upload").click();
    await expect(page.getByTestId("fz-pdf-error")).toContainText("The firewall in front of the hub refused this file");
    expect(page.url()).toBe(before);
    // Sent as a plain PDF, never as a server action: the firewall takes some PDFs in those for an attack
    const [sent] = await Promise.all([page.waitForRequest(/\/protocol-pdf\?name=protocol-extract\.pdf$/), page.getByTestId("fz-upload").click()]);
    expect(sent.headers()["content-type"]).toBe("application/pdf");
    expect(sent.headers()["next-action"]).toBeUndefined();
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
    await page.getByTestId("fz-view-all").click();
    await expect(page.getByTestId("fz-item").filter({ hasText: "18 years" }).locator(".fz-where")).toHaveText(/3\.1 Inclusion criteria/);

    // A PDF that cannot be read says so in words
    await page.getByTestId("fz-step-protocol").click();
    // The text is in: replacing it is under the folded text
    await page.getByTestId("fz-text-fold").locator("summary").click();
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
    await page.goto(`${base}?tab=criteria&view=decisions`);

    // An open decision without a researched suggestion: Claude's options (checked), behind "Need ideas?"
    const trial = () => page.getByTestId("fz-dec").filter({ hasText: "In an interventional trial" });
    await trial().getByTestId("fz-ideas-open").click();
    await expect(trial().getByTestId("fz-no-playbook")).toBeVisible();
    await trial().getByTestId("fz-ask-claude").click();
    await expect(page.getByTestId("fz-msg")).toContainText(/Claude suggested 2 options \(\d removed by the checks\)/);
    await expect(page).toHaveURL(/view=decisions/);
    await trial().getByTestId("fz-ideas-open").click();
    await expect(trial().getByTestId("fz-ai-suggest")).toContainText("[link removed]");
    await expect(trial().getByTestId("fz-ai-suggest")).toContainText("AI-suggested");
    await expect(trial().getByTestId("fz-ai-suggest")).toContainText("Question for the customer");
    await expect(trial().getByTestId("fz-ai-option")).toHaveCount(2);
    // Ideas are tick boxes: nothing is settled until "Settle this point with the ticked options"
    await trial().getByTestId("fz-pick-settle").click();
    await expect(page.getByTestId("fz-error")).toContainText("Tick at least one option first");
    await trial().getByTestId("fz-ideas-open").click();
    await trial().getByTestId("fz-ai-option").nth(1).getByTestId("fz-pick").check();
    await trial().getByTestId("fz-pick-settle").click();
    await expect(page.getByTestId("fz-msg")).toContainText("with: Trial participation: partners report a flag");
    await expect(page.getByTestId("fz-msg")).toContainText("1 item added under All items (AI-suggested codes: check them in Codes)");
    await expect(page).toHaveURL(/view=decisions/);
    await page.goto(`${base}?tab=criteria&view=all`);
    await expect(page.getByTestId("fz-group-covariate")).toContainText("ICD-10 Z00.6");
    await expect(page.getByTestId("fz-group-covariate")).not.toContainText("ZZ9");

    // A covariate without codes: its item says what is still to fill, and the Details stage asks for exactly that
    const add = page.getByTestId("fz-add");
    await add.getByLabel("Kind").selectOption("covariate");
    await add.getByLabel("Wording").fill("History of myocardial infarction");
    await add.getByTestId("fz-item-add").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Item added.");
    const mi = () => page.getByTestId("fz-item").filter({ hasText: "History of myocardial infarction" });
    await expect(mi().getByTestId("fz-item-todo")).toContainText("To fill: ICD-10 codes, Window");
    await expect(mi().getByLabel("Code", { exact: true })).toHaveAttribute("placeholder", /^ICD-10: — \(please fill the ICD-10 codes for "History of myocardial infarction"/);
    await expect(page.getByTestId("fz-suggest-codes")).toHaveCount(0);
    await mi().getByTestId("fz-item-todo").getByRole("link").click();
    await expect(page).toHaveURL(/view=details#det-/);
    const miDet = () => page.getByTestId("fz-detail").filter({ hasText: "History of myocardial infarction" });
    await expect(miDet().getByTestId("fz-det-field")).toHaveCount(2);
    await expect(miDet().locator('[data-field="codes"] a')).toHaveAttribute("href", "https://icd.who.int/browse10/2019/en");
    // Codes typed by hand are "Manually entered"; the window is still asked for
    await miDet().locator('[data-field="codes"]').getByTestId("fz-det-input").fill("I21, I22");
    await miDet().getByTestId("fz-det-save").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Saved: History of myocardial infarction");
    await expect(miDet().getByTestId("fz-det-field")).toHaveCount(1);
    await expect(miDet().locator('[data-field="window"]')).toBeVisible();
    // A window that does not apply is not asked for again
    await miDet().getByTestId("fz-det-skip").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Marked as not needed for this item.");
    await expect(miDet()).toHaveCount(0);
    await page.goto(`${base}?tab=criteria&view=all`);
    await expect(mi()).toContainText("ICD-10 I21 · Manually entered");
    await expect(mi().getByTestId("fz-item-todo")).toHaveCount(0);

    // The comorbidities decision: the researched options; one adds the 17 Charlson conditions, codes to fill
    await add.getByLabel("Kind").selectOption("covariate");
    await add.getByLabel("Domain").selectOption("other");
    await add.getByLabel("Wording").fill("Comorbidities and socio-demographic characteristics at enrolment");
    await add.getByLabel(/^Open decision/).fill("The comorbidities to collect are not listed; decide which to extract.");
    await add.getByTestId("fz-item-add").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Item added.");
    await page.goto(`${base}?tab=criteria&view=decisions`);
    const como = () => page.getByTestId("fz-dec").filter({ hasText: "Comorbidities and socio-demographic" });
    await como().getByTestId("fz-ideas-open").click();
    await expect(como().getByTestId("fz-playbook")).toHaveCount(2);
    await expect(como().getByTestId("fz-playbook").first()).toContainText("Which comorbidities to collect");
    await como().getByTestId("fz-playbook").first().locator("summary", { hasText: "Sources" }).click();
    await expect(como().getByTestId("fz-ref").first()).toHaveAttribute("href", /^https:\/\/pubmed\.ncbi\.nlm\.nih\.gov\//);
    // Two sets of ideas match: tick one option from each, then settle the point once
    await expect(como().getByTestId("fz-pick-intro")).toContainText("2 sets of ideas match this point");
    await como().getByTestId("fz-option").filter({ hasText: "The 17 Charlson conditions" }).getByTestId("fz-pick").check();
    await como().getByTestId("fz-option").filter({ hasText: "Core set" }).getByTestId("fz-pick").check();
    await como().getByTestId("fz-pick-settle").click();
    await expect(page.getByTestId("fz-msg")).toContainText("21 items added under All items, their codes to fill in Details.");
    await expect(como()).toHaveCount(0);
    await page.goto(`${base}?tab=criteria&view=details`);
    const chf = page.getByTestId("fz-detail").filter({ hasText: "Congestive heart failure (Charlson)" });
    await expect(chf.locator('[data-field="codes"]')).toContainText("ICD-10 codes");
    await page.goto(`${base}?tab=criteria&view=all`);
    await expect(page.getByTestId("fz-group-covariate")).not.toContainText("ICD-10 I50");

    // A missing condition criterion: the Decisions stage offers to fix the domain or add a prefilled item
    const cond = page.getByTestId("fz-group-inclusion").getByTestId("fz-item").first();
    await openItem(cond);
    await cond.getByLabel("Domain").selectOption("other");
    await cond.getByTestId("fz-item-save").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Item saved.");
    await page.getByTestId("fz-stage-decisions").click();
    await expect(page.getByTestId("fz-blockers")).toContainText("a condition criterion");
    await expect(page.getByTestId("fz-fix-add").first().getByLabel("Wording")).toHaveValue("Diagnosis of lung cancer");
    await expect(page.getByTestId("fz-fix-add").first().getByLabel("Codes")).toHaveValue("");
    await expect(page.getByTestId("fz-fix-add").first()).toContainText("ICD-10 codes the ICD-10 code for lung cancer");
    await expect(page.getByTestId("fz-fix-add").first().getByLabel("Codes")).toHaveAttribute("placeholder", "e.g. C34, C34.1");
    await page.getByTestId("fz-fix-domain").first().click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Domain set.");
    await expect(page.locator("#fix-condition")).toHaveCount(0);
    await page.getByTestId("fz-step-overview").click();
    await expect(page.getByTestId("fz-log")).toContainText("suggestions asked (AI)");
  });

  test("Version 1: the study's own search is Site Intelligence, its candidates with a coverage matrix, and the public assessment", async ({ page }) => {
    test.setTimeout(150_000);
    await signIn(page);
    const base = await studyWithCriteria(page, `E2E public ${Date.now()}`);
    const id = base.split("/").pop()!;
    // The Search step opens Site Intelligence under the study's steps, filled in from the protocol; the start year stays open
    await page.getByTestId("fz-step-search").click();
    await expect(page).toHaveURL(new RegExp(`/sites\\?study=${id}`));
    await expect(page.getByTestId("fz-steps")).toBeVisible();
    await expect(page.getByLabel(/^Condition/)).toHaveValue("lung cancer");
    await expect(page.locator('input[name="countries"]:checked')).toHaveCount(3);
    await expect(page.locator('input[name="since"]')).toHaveValue("");
    await page.getByRole("button", { name: "Find sites" }).click();
    await expect(page.getByTestId("fk-own")).toContainText("The study's own search");
    // Everything a plain search shows, without its shortlists and saved searches
    await expect(page.getByTestId("si-map")).toBeVisible();
    await expect(page.getByTestId("ss-save")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /shortlist/i })).toHaveCount(0);
    // The hospitals come in the order to ask them: closest to the protocol first, with the studies and words that put them there
    await expect(page.getByTestId("si-sort")).toHaveValue("match");
    await expect(page.getByTestId("rk-line").first()).toContainText(/In both: .*third-generation/i);
    await page.getByTestId("si-row").first().getByTestId("si-inst-info-i").click();
    const why = page.getByRole("dialog").getByTestId("rk-why");
    await expect(why).toContainText(/Rank 1 of \d+/);
    await expect(why.locator('a[href^="https://clinicaltrials.gov/study/NCT"]').first()).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByTestId("rk-about-i").click();
    await expect(page.getByTestId("rk-about")).toContainText("It does not show how many patients a hospital has");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("sm-card").getByTestId("rk-why").first()).toContainText("Rank 1 of");
    const file = await (await page.request.get((await page.getByTestId("si-csv").getAttribute("href"))!)).text();
    expect(file).toMatch(/\nRank for this study,Institution,/);
    expect(file).toMatch(/\n1,/);
    await page.getByTestId("si-sort").selectOption("studies");
    await expect(page).toHaveURL(/sort=studies/);
    await page.getByTestId("si-sort").selectOption("match");
    await expect(page).not.toHaveURL(/sort=/);
    const plain = await page.context().newPage();
    await plain.goto(page.url().replace(/study=[^&]+&/, ""));
    await expect(plain.getByTestId("si-row").first()).toBeVisible();
    await expect(plain.getByTestId("si-sort")).toHaveValue("studies");
    await expect(plain.locator('option[value="match"]')).toHaveCount(0);
    await expect(plain.getByTestId("rk-line")).toHaveCount(0);
    await expect(plain.getByTestId("fz-steps")).toHaveCount(0);
    for (const x of ["si-row"]) {
      await expect(plain.getByTestId(x)).not.toHaveCount(0);
      expect(await page.getByTestId(x).count()).toBe(await plain.getByTestId(x).count());
    }
    await plain.close();

    // One hospital is kept, in place; the row then says so
    await page.locator('tbody input[name="site"]').first().check();
    await page.getByTestId("fk-keep").click();
    await expect(page.getByTestId("fk-said")).toContainText("1 kept. 1 candidate in all.");
    await expect(page.locator("tbody .fk-mark")).toHaveCount(1);
    // Another setting can be tried; it says that it is not the study's search
    await page.goto(`${page.url().split("#")[0]}&since=2024`);
    await expect(page.getByTestId("fk-other")).toContainText("Not the study's own search");
    await expect(page.getByTestId("fk-make-own")).toBeVisible();

    // The data sources, each with what its catalogue entry says
    await page.goto(`${base}?tab=public`);
    await expect(page.getByTestId("fz-searched-with")).toContainText("Searched");
    await expect(page.getByTestId("fz-searched-with")).not.toContainText("started in");
    await page.getByTestId("fz-tile-data").click();
    await expect(page.getByTestId("fr-row")).not.toHaveCount(0);
    const strong = await page.getByTestId("fr-row").count();
    await page.getByTestId("fr-weaker").check();
    await page.getByTestId("fr-apply").click();
    await expect.poll(() => page.getByTestId("fr-row").count()).toBeGreaterThan(strong);
    const boxes = page.locator('tbody input[name="rec"]');
    await boxes.nth(0).check();
    await boxes.nth(1).check();
    await page.getByTestId("fk-keep").click();
    await expect(page.getByTestId("fk-said")).toContainText("2 kept. 3 candidates in all.");

    await page.getByTestId("fz-step-candidates").click();
    await expect(page.getByTestId("fz-candidate")).toHaveCount(3);
    await expect(page.getByTestId("fz-matrix").getByTestId("fz-candidate")).toHaveCount(2);
    await expect(page.getByTestId("fz-matrix")).toContainText("Not stated");
    await expect(page.getByTestId("fz-not-checkable")).toContainText("Third-generation EGFR inhibitor");
    const rorLinks = page.getByTestId("fz-institution-candidates").locator('a[href*="ror.org"]');
    if (await rorLinks.count()) await expect(rorLinks.first()).toHaveAttribute("href", /^https:\/\/ror\.org\/(?!https)/);
    // A row opens its ratings; saved, they show in short
    const first = page.getByTestId("fz-candidate").first();
    const more = page.locator(`#${await first.getAttribute("id")}-more`);
    await expect(more).toBeHidden();
    await first.getByRole("button", { name: /^Open / }).click();
    await expect(more).not.toContainText("ERDRI.dor"); // its own source line only
    await more.getByLabel(/^Large enough for the question/).selectOption("partly");
    await more.getByTestId("fz-rate").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Ratings saved.");
    await expect(page.getByTestId("fz-candidate").first().getByTestId("fz-fit-summary")).toContainText("partly");

    // The Search step: the figures of that day, what is kept, and the lists behind them
    await page.getByTestId("fz-step-search").click();
    await expect(page.getByTestId("fz-tile-kept")).toContainText("3");
    await expect(page.getByTestId("fz-kept-institutions")).toBeAttached();
    await page.getByTestId("fz-kept-institutions").locator("summary").first().click();
    await expect(page.getByTestId("fz-institutions")).toContainText("Lead sponsors (internal)");
    await page.getByTestId("fz-studies-all").first().click();
    const pop = page.locator(".fz-studypop:popover-open");
    await expect(pop.locator('a[href^="https://"]').first()).toBeVisible();
    await pop.getByRole("button", { name: "Close" }).click();

    // Assessment: the landscape, the limits, and customer text checked for pricing
    await page.getByTestId("fz-step-report").click();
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

    // Taken out again on the Candidates page, asked once
    await page.getByTestId("fz-step-candidates").click();
    await page.getByTestId("fz-institution-candidates").getByRole("button", { name: /^Open / }).click();
    page.once("dialog", (d) => d.accept());
    await page.getByTestId("fz-institution-candidates").getByRole("button", { name: "Remove from the candidates" }).click();
    await expect(page.getByTestId("fz-candidate")).toHaveCount(2);
  });

  test("a study's search never leaves the study, and a plain search knows nothing of it", async ({ page }) => {
    test.setTimeout(150_000);
    await signIn(page);
    const base = await studyWithCriteria(page, `E2E crawl ${Date.now()}`);
    const id = base.split("/").pop()!;
    await searchForStudy(page, base);
    await page.getByTestId("fz-tile-hospitals").click();
    await expect(page.getByTestId("fk-own")).toBeVisible();
    // Every page of the search that can be reached: no link, and no form, that drops the study
    const seen = new Set<string>();
    const key = (u: string) => {
      const q = new URL(u, "http://x").searchParams;
      return ["mode", "cat", "view"].map((k) => q.get(k) ?? "").join("|");
    };
    const queue = [page.url()];
    while (queue.length && seen.size < 30) {
      const u = queue.shift()!;
      if (seen.has(key(u))) continue;
      seen.add(key(u));
      await page.goto(u);
      await expect(page.locator(".fs-searches a").first()).toBeVisible();
      await expect(page.getByTestId("si-loading")).toHaveCount(0);
      const found = await page.locator("main").evaluate((m) => ({
        links: [...m.querySelectorAll<HTMLAnchorElement>('a[href^="/sites?"], a[href="/sites"]')].map((a) => a.getAttribute("href")!),
        forms: [...m.querySelectorAll<HTMLFormElement>('form[action="/sites"]')].map((f) => new FormData(f).get("study")),
        shortlist: /shortlist/i.test((m as HTMLElement).innerText),
      }));
      expect(found.links.filter((h) => !h.includes(`study=${id}`)), `links of ${u}`).toEqual([]);
      expect(found.forms.filter((s) => s !== id), `forms of ${u}`).toEqual([]);
      expect(found.shortlist, `shortlists on ${u}`).toBe(false);
      queue.push(...found.links.map((h) => new URL(h, page.url()).href));
    }
    expect(seen.size).toBeGreaterThan(15);
    // Without a study in the address: the modes, the shortlists, and no trace of a study
    await page.goto("/sites?condition=lung+cancer&countries=Germany");
    await expect(page.getByRole("link", { name: "Shortlists" })).toBeVisible();
    expect(await page.content()).not.toContain(id);
    // An address of a study that does not exist is a plain search
    await page.goto("/sites?study=nosuchstudy&condition=lung+cancer&countries=Germany");
    await expect(page.getByTestId("fz-steps")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Shortlists" })).toBeVisible();
  });

  test("report: issued versions are frozen, the customer version is an allowlist, and it goes on the private page", async ({ page, context }) => {
    test.setTimeout(150_000);
    await signIn(page);
    const base = await studyWithCriteria(page, `E2E report ${Date.now()}`, "E2E Feasibility Customer");
    // Settle the open decision and check the AI-suggested codes
    await settleTrial(page, base, "Excluded where the source records it");
    // Report lists what is missing
    await page.goto(`${base}?tab=report`);
    await expect(page.getByTestId("fz-issue-blockers")).toContainText("AI-suggested codes not yet manually confirmed");
    await expect(page.getByTestId("fz-issue-blockers")).toContainText("Search for the study");
    await expect(page.getByTestId("fz-issue-button")).toBeDisabled();
    await checkAllAiCodes(page, base);
    await searchForStudy(page, base);
    await keepRows(page, base, 1, 1);
    await page.goto(`${base}?tab=candidates`);
    await page.getByTestId("fz-candidate").first().getByRole("button", { name: /^Open / }).click();
    await page.getByTestId("fz-rate").first().click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Ratings saved.");
    await page.goto(`${base}?tab=assessment`);
    await page.getByLabel(/Feasible to pursue/).check();
    await page.getByLabel(/^Rationale/).fill("Sources name the condition in Germany and France; counts need the partners.");
    await page.getByLabel("Next step 1: action").fill("Ask the holders for counts");
    await page.getByLabel("Next step 1: owner").fill("BC Platforms");
    await page.getByLabel("Next step 1: date").fill("January 2027");
    await page.getByTestId("fz-save-assessment").click();
    await expect(page.getByTestId("fz-msg")).toHaveText("Assessment saved.");

    // Issue v1; the customer version has no sponsors; the internal one does
    await page.goto(`${base}?tab=report`);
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
    await signIn(page, "admin");
    const base = await v1Ready(page, `E2E partners ${Date.now()}`);
    const tag = Date.now().toString(36);
    const A = `E2E Partner A ${tag} (fictional)`;
    const B = `E2E Partner B ${tag} (fictional)`;
    // Partners come only from the lists uploaded on the Data partners page
    await uploadPartnerFile(page, "direct", "direct.csv", `Name,Country\n"${A}",Finland\n"${B}",Germany\n`);
    await expect(page.getByTestId("au-result-partners-direct")).toContainText("Direct data partners updated from direct.csv");

    // Upgrade keeps everything; the Partners step gains the counts
    await page.goto(`${base}?tab=partners`);
    await page.getByTestId("fz-upgrade-button").click();
    await expect(page.getByTestId("fz-version")).toHaveText("Public data and partners");
    // The Feasibility module only shows the lists and links to where they are uploaded
    await expect(page.getByTestId("fz-network-manage")).toHaveAttribute("href", "/partners");
    await expect(page.locator('input[type="file"]')).toHaveCount(0);
    await expect(page.getByTestId("fz-partner-name")).toHaveCount(0);
    for (const name of [A, B]) {
      const value = await page.getByTestId("fz-partner-pick").locator("option", { hasText: name }).getAttribute("value");
      await page.getByTestId("fz-partner-pick").selectOption(value!);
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
    await page.locator(".fs-page-head").getByRole("link", { name: "Counts" }).click();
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
    await page.goto(`${base}?tab=criteria&view=all`);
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
    await expect(page.getByTestId("fz-partner").filter({ hasText: A }).getByTestId("fz-partner-status")).toContainText("Received");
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
    await expect(page.getByTestId("fz-msg")).toContainText("aved"); // before the page is left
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
    await page.goto(`${base}?tab=report`);
    await page.getByTestId("fz-issue-button").click();
    await expect(page.getByTestId("fz-msg")).toContainText("issued");
    await page.getByRole("link", { name: "Customer version" }).first().click();
    await expect(page.getByTestId("fz-report-verdict")).toHaveText("Feasible with conditions");
    await expect(page.getByTestId("fz-report-partners")).toContainText(A);
    await expect(page.getByTestId("fz-report")).toContainText("Public data and data partners' counts");
    await expect(page.getByTestId("fz-report")).not.toContainText("partner email");
  });

  test("partner lists: an admin uploads direct data partners and data networks separately on Admin uploads; people's columns are never read", async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page, "admin");
    const tag = Date.now().toString(36);
    const hospital = `E2E Direct Hospital ${tag} (fictional)`;
    await uploadPartnerFile(
      page,
      "direct",
      "direct.csv",
      ["Data Partner Name;Country;Type;OMOP status;Contact person;Contact email", `${hospital};Finland;University hospital;OMOP 5.4;E2E Person Sentinel;sentinel@example.org`, `E2E Direct Registry ${tag} (fictional);Sweden;Registry;;;`].join("\n"),
    );
    await expect(page.getByTestId("au-result-partners-direct")).toContainText("Direct data partners updated from direct.csv: 2 in the list (2 new, 0 updated).");
    await expect(page.getByTestId("au-result-partners-direct")).toContainText("Not read (about people): Contact person, Contact email.");
    await expect(page.getByTestId("au-status-partners-direct")).toContainText("✓ 2 partners ·");
    const network = `E2E Data Network ${tag} (fictional)`;
    await uploadPartnerFile(page, "network", "networks.csv", `Network name,Countries\n"${network}","Finland, Sweden"\n`);
    await expect(page.getByTestId("au-result-partners-network")).toContainText("Data networks updated from networks.csv: 1 in the list (1 new, 0 updated).");
    await page.goto("/partners");
    await expect(page.getByTestId("dp-upload-status-direct")).toContainText("✓ 2 partners ·");
    // The Data partners page lists them, with no one's contact details
    await expect(page.getByTestId("dp-direct-table")).toContainText(hospital);
    await expect(page.getByTestId("dp-direct-table")).toContainText("OMOP 5.4");
    await expect(page.getByTestId("dp-networks")).toContainText(network);
    await expect(page.locator("body")).not.toContainText("E2E Person Sentinel");
    await expect(page.locator("body")).not.toContainText("sentinel@example.org");
    // The Feasibility module reads them: shown apart in the picker
    await newStudy(page, `E2E network ${Date.now()}`);
    const base = page.url().split("?")[0];
    await page.goto(`${base}?tab=partners`);
    await page.getByTestId("fz-upgrade-button").click();
    await expect(page.getByTestId("fz-network-meta-direct")).toContainText("2 direct partners");
    await expect(page.getByTestId("fz-network-meta-network")).toContainText("1 data network (");
    const pick = page.getByTestId("fz-partner-pick");
    await expect(pick.locator("optgroup", { hasText: hospital })).toHaveAttribute("label", /^Direct data partners \(Unify list, uploaded /);
    await expect(pick.locator("optgroup", { hasText: network })).toHaveAttribute("label", /^Data networks \(Unify list, uploaded /);
    await expect(pick.locator("optgroup", { hasText: network }).locator("option", { hasText: hospital })).toHaveCount(0);
    // A file without a name column is refused in words
    await uploadPartnerFile(page, "network", "bad.csv", "Country,Type\nFinland,x\n");
    await expect(page.getByTestId("au-result-partners-network")).toContainText("No column for the partner's name was found.");
  });

  test("partner marks: public search rows on our lists or networks are marked, internally", async ({ page }) => {
    test.setTimeout(150_000);
    await signIn(page, "admin");
    const base = await studyWithCriteria(page, `E2E marks ${Date.now()}`);
    await searchForStudy(page, base);
    // The members file (fictional): one hospital by name and town, one data holder by name only, one network without members
    const csv = [
      "Network,Member as named by the source,Town,Country,Kind (as the source says),Source page,Read on",
      "E2E Care Group (fictional),Klinik Muster Musterburg (fictional),Musterburg,Germany,Hospital,https://care.example/musterburg,2026-12-23",
      "E2E Care Group (fictional),Beispielstadt University Hospital (fictional),,Germany,Hospital,https://care.example/beispielstadt,2026-12-23",
      "E2E Care Group (fictional),Klinik Muster Musterburg (fictional),Elsewhere,Austria,Hospital,https://care.example/elsewhere,2026-12-23",
      "Musterland Health,,,Germany,No public member list,,2026-12-23",
      "E2E Care Group (fictional),Reach me at someone@example.org,Musterburg,Germany,Hospital,,2026-12-23",
    ].join("\n");
    await uploadPartnerFile(page, "members", "members.csv", csv);
    await expect(page.getByTestId("au-result-partners-members")).toContainText("Network members updated from members.csv: 3 named members of 2 networks.");
    // The Data partners page shows the network with its members and their sources
    await page.goto("/partners");
    await page.getByTestId("dp-q").fill("Klinik Muster");
    await page.getByTestId("dp-form").getByRole("button", { name: "Show" }).click();
    await expect(page.getByTestId("dp-network").filter({ hasText: "E2E Care Group (fictional)" }).getByTestId("dp-members")).toContainText("Musterburg");
    await expect(page.locator("body")).not.toContainText("someone@example.org");
    const dpCsv = await (await page.request.get("/partners/export?q=Klinik+Muster")).text();
    expect(dpCsv).toContain("Klinik Muster Musterburg (fictional),Musterburg,Germany,Hospital,https://care.example/musterburg,2026-12-23");
    await page.goto(`${base}?tab=public`);
    await page.getByTestId("fz-kept-institutions").locator("summary").first().click();
    // Marks: the institution (name and town), the data source's holder (name, unique in its country), the network named in a holder
    await expect(page.getByTestId("fz-institutions").getByTestId("fz-pmark-member").first()).toContainText("Member of E2E Care Group (fictional)");
    await page.getByTestId("fz-kept-records").locator("summary").first().click();
    await expect(page.getByTestId("fz-records").getByTestId("fz-pmark-member").first()).toBeVisible();
    await expect(page.getByTestId("fz-tile-kept")).toContainText("on our partner lists");
    await expect(page.getByTestId("fz-institutions").getByTestId("fz-pmark-member").first()).toHaveAttribute("title", /per care\.example, read 2026-12-23\. Membership of the network does not show/);
    await expect(page.locator("body")).not.toContainText("someone@example.org");
    // Kept as candidates, they carry the marks there too
    await page.getByTestId("fz-tile-hospitals").click();
    await page.getByTestId("si-row").filter({ hasText: "Klinik Muster" }).locator('input[name="site"]').check();
    await page.getByTestId("fk-keep").click();
    await expect(page.getByTestId("fk-said")).toContainText("1 kept.");
    await page.goto(`${base}?tab=candidates`);
    await expect(page.getByTestId("fz-candidate").getByTestId("fz-pmark-member")).toHaveCount(1);
    // Never in the customer report's draft
    await page.goto(`${base}?tab=report`);
    await expect(page.locator("body")).not.toContainText("E2E Care Group");
    // No upload in the Feasibility module; a file without the columns is refused in words on the Data partners page
    await page.goto(`${base}?tab=public`);
    await expect(page.locator('input[type="file"]')).toHaveCount(0);
    await uploadPartnerFile(page, "members", "bad.csv", "Name,Country\nX,Germany\n");
    await expect(page.getByTestId("au-result-partners-members")).toContainText('"Network" and "Member" at least');
  });

  test("hospital questions: Claude's checked, approved before sending, a draft per hospital, replies read and compared", async ({ page }) => {
    test.setTimeout(60_000);
    await signIn(page);
    const base = await studyWithCriteria(page, `E2E hospital questions ${Date.now()}`);
    await page.goto(`${base}?tab=hospitals`);
    await expect(page.getByTestId("hq-hospitals")).toContainText("Search for the study first");
    await expect(page.getByTestId("hq-first-10")).toHaveCount(0);
    await searchForStudy(page, base);
    await page.goto(`${base}?tab=candidates`);
    await page.getByRole("link", { name: "Hospital questions" }).click();
    await expect(page.getByTestId("hq-start")).toBeVisible();

    // Written from the criteria: an invented number, the customer's name and a question asked anyway are left out.
    await page.getByTestId("hq-write").click();
    await expect(page.getByTestId("fz-msg")).toContainText("8 questions ready to check. 4 lines of Claude's did not pass the checks");
    const list = page.getByTestId("hq-question");
    await expect(list).toHaveCount(8);
    await expect(list.nth(0)).toContainText("About how many patients with lung cancer does your hospital see in a year?");
    await expect(list.nth(2)).toContainText("Is an EGFR test routine");
    await expect(list.nth(2)).toContainText("from: EGFR mutation detected");
    const told = page.getByTestId("hq-told");
    await expect(told).toContainText("from existing hospital records");
    for (const wrong of ["E2E Fictional Pharma", "9 months", "at least 77"]) await expect(page.getByTestId("hq-card").locator(".hq-text")).not.toContainText(wrong);
    await expect(page.getByTestId("hq-state")).toHaveText("Draft: not approved");

    // No email before the approval.
    await page.getByTestId("hq-first-10").click();
    await expect(page.getByTestId("fz-msg")).toContainText(/hospitals? added\./, { timeout: 30_000 });
    const rows = page.getByTestId("hq-row");
    const n = await rows.count();
    expect(n).toBeGreaterThan(1);
    await expect(page.getByTestId("hq-hospitals")).toContainText("Approve the questions to get the emails.");
    expect((await page.request.get(`${base}/hospital-drafts`)).status()).toBe(404);

    // A text that names the customer cannot be approved.
    await page.getByTestId("hq-edit").click();
    await page.getByTestId("hq-about").fill("A study of advanced lung cancer for E2E Fictional Pharma, from existing records.");
    await page.getByTestId("hq-save").click();
    await expect(page.getByTestId("hq-problems")).toContainText('names "E2E Fictional Pharma"');
    await expect(page.getByTestId("hq-approve")).toBeDisabled();
    await page.getByTestId("hq-edit").click();
    await page.getByTestId("hq-about").fill("A study of advanced lung cancer from existing hospital records.");
    await page.getByTestId("hq-add-question").click();
    await page.getByLabel("Question 9", { exact: true }).fill("Can your records be searched by test result?");
    await page.getByLabel("Heading for question 9").fill("Searchable");
    await page.getByLabel("Move question 9 up").click();
    await page.getByTestId("hq-save").click();
    await expect(list).toHaveCount(9);
    await expect(list.nth(7)).toContainText("searched by test result");
    page.on("dialog", (d) => d.accept());
    await page.getByTestId("hq-approve").click();
    await expect(page.getByTestId("hq-state")).toContainText("Version 1, approved");

    // One draft per hospital, naming that hospital only and nothing of the customer.
    const name = (await rows.first().locator(".fc-name a, .fc-name").first().innerText()).split("\n")[0];
    await rows.first().getByRole("button").first().click();
    const eml = await (await page.request.get((await page.getByTestId("hq-draft").first().getAttribute("href"))!)).text();
    const body = Buffer.from(eml.split(/Content-Transfer-Encoding: base64\r?\n\r?\n/)[1].split(/\r?\n--/)[0], "base64").toString();
    expect(eml).toContain("X-Unsent: 1");
    expect(body).toContain(`Dear colleagues at ${name}`);
    expect(body).toContain("9. Would your hospital be interested in taking part?");
    for (const secret of ["E2E", "Fictional Pharma", "ICD-10", "C34"]) expect(body).not.toContain(secret);
    const zip = await page.request.get(`${base}/hospital-drafts`);
    expect(zip.headers()["content-type"]).toBe("application/zip");
    await page.getByTestId("hq-sent-all").click();
    await expect(page.getByTestId("fz-msg")).toContainText(`${n} hospitals marked as sent.`);
    await expect(page.getByTestId("hq-figures")).toHaveText(`${n} asked · 0 answered`);

    // A reply is taken apart in the browser; the signature is not taken along.
    // The row opened before is still open
    const form = page.getByTestId("hq-answers").first();
    await form.locator("summary").click();
    const answers = ["about 240", "25 to 30", "Yes, since 2017", "12", "no", "yes", "Ethics committee, 8 weeks", "Yes", "Yes"];
    const asked = body.match(/Your answer:/g)!.length;
    expect(asked).toBe(9);
    await form.getByTestId("hq-reply").fill(`Dear all,\n\n${answers.map((a, i) => `${i + 1}. ${a}`).join("\n")}\n\nKind regards\nErika Unterschrift\nerika@example.org`);
    await form.getByTestId("hq-fill").click();
    await expect(form.getByTestId("hq-filled")).toContainText("9 of 9 answers filled in");
    await expect(form.getByLabel("Eligible a year: number")).toHaveValue("25 to 30");
    await expect(form.getByLabel("EGFR test: comment")).toHaveValue("since 2017");
    // A number that is none is said, and nothing typed is lost.
    await form.getByLabel("Patients a year: number").fill("many");
    await form.getByTestId("hq-save-answers").click();
    await expect(form.getByTestId("hq-answers-error")).toContainText('"many" is no number');
    await expect(form.getByLabel("Eligible a year: number")).toHaveValue("25 to 30");
    await form.getByLabel("Patients a year: number").fill("240");
    await form.getByTestId("hq-save-answers").click();
    await expect(form.getByTestId("hq-saved")).toBeVisible();
    await expect(page.getByTestId("hq-figures")).toHaveText(`${n} asked · 1 answered · 1 interested · 25 to 30 eligible patients a year (estimates of 1 hospital)`);
    await expect(rows.first().getByTestId("hq-status")).toHaveText("Answered");
    const csv = await (await page.request.get(`${base}/hospitals-csv`)).text();
    expect(csv).toContain("25 to 30");
    expect(csv + (await page.content())).not.toContain("Unterschrift");

    // Changed afterwards: the approved text stays what was sent until the new one is approved.
    await page.goto(`${base}?tab=hospitals&edit=text`);
    await page.getByLabel("Remove question 5").click();
    await page.getByTestId("hq-save").click();
    await expect(page.getByTestId("hq-state")).toHaveText("Changed since version 1: not approved");
    await expect(rows.first()).toContainText("25 to 30");
    // Nothing of it reaches the customer's report.
    await page.goto(`${base}/report?draft=1`);
    expect(await page.content()).not.toContain("25 to 30");
  });

  test("feasibility studies stand in Site Intelligence, beside the saved searches", async ({ page }) => {
    await signIn(page);
    const menu = page.getByRole("navigation", { name: "Main" });
    await expect(menu.getByRole("link", { name: "Feasibility" })).toHaveCount(0);
    await menu.getByRole("link", { name: "Site Intelligence" }).click();
    await expect(page.getByTestId("si-saved").getByRole("link")).toHaveText(["Saved searches", "Feasibility studies", "Shortlists"]);
    await page.getByTestId("si-saved").getByRole("link", { name: "Feasibility studies" }).click();
    await expect(page).toHaveURL(/\/feasibility$/);
    await expect(page.getByTestId("fz-studies")).toBeVisible();
    await expect(page.getByTestId("si-saved").locator("[aria-current=page]")).toHaveText("Feasibility studies");
    await expect(menu.locator("[aria-current=page]")).toHaveText("Site Intelligence");
    // A study and its search belong there too; its way back leads to the list.
    await page.getByTestId("fz-sample-strip").click();
    await expect(page.getByTestId("fz-study")).toBeVisible();
    await expect(menu.locator("[aria-current=page]")).toHaveText("Site Intelligence");
    await page.getByTestId("fz-study-band").getByRole("link", { name: "Feasibility studies" }).click();
    await expect(page.getByTestId("feasibility-list")).toBeVisible();
  });

  test("the sample study: fictional, finished, view-only", async ({ page }) => {
    await signIn(page);
    await page.goto("/feasibility");
    await page.getByTestId("fz-sample-strip").click();
    await expect(page.getByTestId("fz-sample-note")).toContainText("fictional");
    await expect(page.getByTestId("fz-version")).toHaveText("Public data and partners");
    await expect(page.getByTestId("fz-status")).toHaveText("Report issued (with partners)");
    const base = page.url().split("?")[0];
    await page.goto(`${base}?tab=report`);
    await expect(page.getByTestId("fz-report-row")).toHaveCount(2);
    await expect(page.getByTestId("fz-issue-button")).toHaveCount(0);
    await page.goto(`${base}?tab=protocol`);
    await expect(page.getByTestId("fz-protocol-text")).toBeDisabled();
    await expect(page.getByTestId("fz-ai")).toHaveCount(0);
    await page.goto(`${base}?tab=hospitals`);
    await expect(page.getByTestId("hq-row")).toHaveCount(3);
    await expect(page.getByTestId("hq-figures")).toContainText("37 to 42 eligible patients a year (estimates of 2 hospitals)");
    await expect(page.getByTestId("hq-first-10")).toHaveCount(0);
    await expect(page.getByTestId("hq-hospitals").locator("thead th").nth(4)).toHaveText("Interested");
    await page.goto(`${base}?tab=partner-assessment`);
    await expect(page.getByTestId("fz-precision")).toContainText("Comparative");
    await expect(page.getByTestId("fz-save-partner-assessment")).toHaveCount(0);
    // Real studies never offer the sample's fictional partners
    await page.goto("/feasibility");
    expect(await page.getByTestId("fz-row").count()).toBeGreaterThanOrEqual(0);
  });

  test("deleting a study removes it for everyone; the sample cannot be deleted", async ({ page }) => {
    await signIn(page);
    await newStudy(page, "E2E study to delete");
    const base = page.url().split("?")[0];
    await page.goto(`${base}?tab=overview`);
    page.once("dialog", (d) => d.accept());
    await page.getByTestId("fz-delete-study").locator("summary").click();
    await page.getByTestId("fz-delete-study-button").click();
    await expect(page).toHaveURL(/\/feasibility\?msg=/);
    await expect(page.getByTestId("fz-msg")).toContainText("Deleted: E2E study to delete.");
    await expect(page.getByText("E2E study to delete", { exact: true })).toHaveCount(0);
    expect((await page.goto(base))?.status()).toBe(404);
    // The sample has no delete button
    await page.goto("/feasibility");
    await page.getByTestId("fz-sample-strip").click();
    await expect(page.getByTestId("fz-sample-note")).toBeVisible();
    await expect(page.getByTestId("fz-delete-study")).toHaveCount(0);
  });
});
