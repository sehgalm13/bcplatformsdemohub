import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("primary use is a roadmap offering, with the six priority categories and their dates", async ({ page }) => {
  await signIn(page);
  await page.goto("/ehds");
  await page.getByTestId("ehds-offering-primary-use").getByRole("link", { name: /See the offering/ }).click();
  await page.waitForURL(/\/ehds\/primary-use$/);
  const p = page.getByTestId("primary-use");
  await expect(p).toContainText("Roadmap offering: nothing on this page is available today.");
  await expect(page.getByTestId("primary-use-categories").locator(".pu-cat")).toHaveCount(6);
  await expect(page.getByTestId("primary-use-categories")).toContainText("from 26 March 2029");
  await expect(page.getByTestId("primary-use-categories")).toContainText("from 26 March 2031");
  // Annex I text is quoted verbatim behind each citation.
  await page.getByTestId("primary-use-categories").locator("summary", { hasText: "Annex I, point 1" }).click();
  await expect(page.locator("details[open] blockquote").first()).toContainText("Vaccination/prophylaxis information");
});

test("the sample roadmap opens in one click and is view-only", async ({ page }) => {
  await signIn(page);
  await page.goto("/ehds/primary-use");
  await page.getByTestId("demo-roadmap").click();
  await page.waitForURL(/\/ehds\/primary-use\/roadmaps\/[a-z0-9]+$/);
  const r = page.getByTestId("roadmap");
  await expect(r).toHaveAttribute("data-mode", "sample");
  await expect(page.getByTestId("roadmap-title")).toHaveText("Sample roadmap for demos");
  await expect(page.getByTestId("roadmap-header-form").getByRole("button", { name: "Save" })).toBeDisabled();
  // Coverage: a category is as ready as its least ready system.
  await expect(page.getByTestId("coverage-imaging").locator(".pu-status-col")).toContainText("0");
  await expect(page.getByTestId("coverage-e-prescriptions").locator(".pu-status-col")).toContainText("3");
  await expect(page.getByTestId("roadmap-facts")).toContainText("1/6");
  // Roadmap: lanes by Article 105 date, no status controls on the sample.
  await page.getByTestId("roadmap-tab-roadmap").click();
  const lanes = page.getByTestId("roadmap-lanes");
  await expect(lanes).toContainText("Before 26 March 2029");
  await expect(lanes).toContainText("Before 26 March 2031");
  await expect(page.getByTestId("pkg-supplier:ehr")).toContainText("In progress");
  await expect(page.locator(".pu-progress")).toHaveCount(0);
  // Systems: a read-only table, no forms.
  await page.getByTestId("roadmap-tab-systems").click();
  await expect(page.getByRole("button", { name: "Save system" })).toHaveCount(0);
  await expect(page.getByTestId("systems-tab")).toContainText("Oncology clinical system");
});

test("a client roadmap: start from the treatment-centre template, assess systems, track the work, print without internal notes", async ({ page }) => {
  await signIn(page);
  await page.goto("/ehds/primary-use/roadmaps");
  const client = `E2E Treatment Centre ${Date.now().toString(36)}`;
  await page.getByLabel("Client", { exact: true }).fill(client);
  await page.getByLabel("Setting").selectOption("treatment-centre");
  await page.getByLabel("Lead").fill("E2E lead");
  await page.getByRole("button", { name: "Create roadmap" }).click();
  await page.waitForURL(/tab=systems/);
  const url = page.url().split("?")[0];
  await expect(page.getByTestId("roadmap")).toHaveAttribute("data-mode", "client");
  await expect(page.getByTestId("roadmap-title")).toHaveText(client);
  // Treatment centres start without e-dispensations; every held category is not assessed.
  await expect(page.getByTestId("applies-form").getByLabel("e-Dispensations")).not.toBeChecked();
  await expect(page.getByTestId("roadmap-facts")).toContainText("0/5");

  // Assess the specialist system: patient summaries electronic but local (1), with an internal note.
  const sys = page.getByTestId("system-specialist-1");
  await sys.getByTestId("level-specialist-1-patient-summaries").selectOption("1");
  await sys.getByText("Internal notes").click();
  await sys.getByLabel("Internal notes").fill("E2E internal: supplier contract renewal pending");
  await page.getByTestId("save-specialist-1").click();
  await page.waitForURL(/saved=1/);

  // The roadmap now has the code and connect work for patient summaries, due in 2029.
  await page.goto(`${url}?tab=roadmap`);
  await expect(page.getByTestId("pkg-code:specialist-1")).toContainText("Patient summary");
  await expect(page.getByTestId("pkg-connect:specialist-1")).toBeVisible();
  await page.getByTestId("progress-code:specialist-1-in-progress").click();
  await page.waitForURL(/tab=roadmap/);
  await expect(page.getByTestId("progress-code:specialist-1-in-progress")).toHaveAttribute("aria-pressed", "true");

  // Connected for exchange: the patient summary work disappears from this system.
  await page.goto(`${url}?tab=systems`);
  await page.getByTestId("level-specialist-1-patient-summaries").selectOption("3");
  await page.getByTestId("save-specialist-1").click();
  await page.waitForURL(/saved=1/);
  await page.goto(`${url}?tab=roadmap`);
  await expect(page.getByTestId("pkg-code:specialist-1")).toHaveCount(0);

  // The printable report: coverage, packages and cited text, never the internal notes.
  await page.goto(`${url}/report`);
  await expect(page.getByTestId("roadmap-report")).toContainText(client);
  await expect(page.getByTestId("roadmap-citations")).toContainText("Annex I, point 1");
  expect(await page.content()).not.toContain("E2E internal");

  // The client roadmap is listed; the sample is not among client roadmaps.
  await page.goto("/ehds/primary-use/roadmaps");
  await expect(page.getByTestId("client-roadmaps")).toContainText(client);
  await expect(page.getByTestId("client-roadmaps")).not.toContainText("Example Regional Hospital (fictional)");
});

test("patient summary walkthrough: sources to patient view, with review, lineage and both settings", async ({ page }) => {
  await signIn(page);
  await page.goto("/ehds/primary-use");
  await page.getByTestId("demo-patient-summary").click();
  await page.waitForURL(/\/ehds\/primary-use\/patient-summary/);
  const w = page.getByTestId("patient-summary");
  await expect(w).toHaveAttribute("data-setting", "hospital");
  await expect(page.getByTestId("ps-framing")).toContainText("not the European electronic health record exchange format");
  await expect(page.getByTestId("ps-glance")).toContainText("Illustrative (synthetic data)");
  // 1 Sources: each system with its own identifier; the clinical note is free text.
  await expect(page.getByTestId("ps-source").first()).toBeVisible();
  await expect(page.getByTestId("ps-sources")).toContainText("Clinical history note (EHR)");

  // 3 Assemble: the 18 sections of Annex I, patient-provided data not held at a hospital.
  await page.getByTestId("ps-stage-assemble").click();
  await expect(page.getByTestId("ps-assemble").locator(".ps-section")).toHaveCount(18);
  await expect(page.getByTestId("ps-section-patient-provided")).toContainText("Not held");
  await expect(page.getByTestId("ps-section-problems")).toContainText("current");

  // 4 Code: local codes to standard codes, problems with ICD-10.
  await page.getByTestId("ps-stage-code").click();
  await expect(page.getByTestId("ps-code")).toContainText("ICD-10");

  // 5 Check and review: confirm everything that came from free text.
  await page.getByTestId("ps-stage-check").click();
  await expect(page.getByTestId("ps-check")).toContainText("Every problem carries an international classification code");
  await page.getByTestId("ps-approve-all").click();
  await expect(page.getByTestId("ps-review")).toContainText("Confirmed");
  await expect(page.getByTestId("ps-site-checks")).toContainText("patients with non-small cell lung cancer");

  // 6 Make available: nothing waits for review; every item has a trail back to its source.
  await page.getByTestId("ps-stage-deliver").click();
  await expect(page.getByTestId("ps-deliver")).not.toContainText("awaiting review");
  await expect(page.getByTestId("ps-handover")).toContainText("simulated");
  await expect(page.getByTestId("ps-lineage")).toContainText("Recorded in");

  // 7 Patient view: plain words, no codes.
  await page.getByTestId("ps-stage-patient").click();
  await expect(page.getByTestId("ps-patient")).toContainText("Your health summary");
  await expect(page.getByTestId("ps-patient").locator(".ps-phone")).not.toContainText("MED-");

  // Treatment centre: the referral letter and the patient's questionnaire; vaccinations not held.
  await page.getByTestId("ps-setting-treatment-centre").click();
  await expect(w).toHaveAttribute("data-setting", "treatment-centre");
  await page.getByTestId("ps-stage-assemble").click();
  await expect(page.getByTestId("ps-section-vaccinations")).toContainText("Not held");
  await expect(page.getByTestId("ps-section-patient-provided")).toContainText("Filled");

  // Another indication.
  await page.getByTestId("ps-indication").selectOption("t2d");
  await page.waitForURL(/indication=t2d/);
  await expect(page.getByTestId("ps-glance")).toContainText("sections filled");
});

test("the primary use run sheet and every slide view render", async ({ page }) => {
  await signIn(page);
  await page.goto("/storylines/ehds-primary-use");
  await expect(page.getByRole("heading", { name: "Meeting the primary-use dates with the systems you already have" })).toBeVisible();
  const text = await page.locator("main").innerText();
  expect(text).toContain("Primary use is on our roadmap");
  expect(text).not.toMatch(/\b(is|are) EHDS[- ]compliant\b/i);
  for (const view of ["coverage", "roadmap", "categories"]) {
    await page.goto(`/embed/primary-use?view=${view}`);
    await expect(page.getByTestId("embed-primary-use")).toBeVisible();
  }
  for (const stage of ["sources", "link", "assemble", "code", "check", "deliver", "patient"]) {
    await page.goto(`/embed/patient-summary?stage=${stage}&setting=treatment-centre&indication=breast-cancer`);
    await expect(page.getByTestId("patient-summary")).toHaveAttribute("data-stage", stage);
  }
});
