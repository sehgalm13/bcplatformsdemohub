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
