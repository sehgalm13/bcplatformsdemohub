import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("a presenter fills in the storyline request form and gets a brief with a skeleton", async ({ page }) => {
  await signIn(page);
  await page.getByRole("link", { name: "Request a new storyline" }).click();
  const f = page.getByTestId("request-form");

  // An empty submit explains what is missing, in plain words.
  await page.getByRole("button", { name: "Submit request" }).click();
  await expect(page.getByTestId("request-errors")).toContainText("1 Meeting: working title");

  await f.getByLabel("Working title").fill("Feasibility for an EGFR-mutated lung cancer comparator");
  await f.getByRole("textbox", { name: "Prospect", exact: true }).fill("Example Lung Pharma");
  await f.getByLabel("Fictional prospect").check();
  await f.getByLabel("Their situation").fill(
    "Example Lung Pharma needs a feasibility answer for an external comparator in advanced EGFR-mutated lung cancer, by country.",
  );
  await f.getByRole("textbox", { name: "Priority 1", exact: true }).fill("Feasibility answer by country");
  await f.getByRole("textbox", { name: "Priority 2", exact: true }).fill("Data stays with partners");
  for (const name of ["HEOR / real-world evidence lead", "Data governance / data protection officer"]) await f.getByLabel(name).check();
  // The order list follows the order of selection and can be changed.
  await expect(page.getByTestId("buying-order").locator("li").first()).toContainText("HEOR");
  await page.getByRole("button", { name: /Move Data governance .* up/ }).click();
  await expect(page.getByTestId("buying-order").locator("li").first()).toContainText("Data governance");

  await f.getByRole("combobox", { name: "Indication", exact: true }).selectOption("nsclc");
  for (const c of ["Finland", "Japan"]) await f.getByRole("checkbox", { name: c, exact: true }).check();
  await f.getByRole("combobox", { name: "EGFR mutation", exact: true }).selectOption("positive");
  // Live preview from the simulator, labelled synthetic.
  const preview = page.getByTestId("request-preview");
  await expect(preview.getByTestId("synthetic-label")).toBeVisible();
  await expect(preview.getByTestId("hero-value")).toHaveText(/^[\d,]+$/);

  await f.getByLabel("Next step", { exact: true }).fill("Scoped feasibility study for the external comparator.");
  await f.getByRole("textbox", { name: "Owner 1", exact: true }).fill("BC Platforms solutions lead");
  await f.getByLabel("Target date").fill("TBD - agree in the meeting");

  // Save a draft first, then submit.
  await page.getByRole("button", { name: "Save draft" }).click();
  await page.waitForURL(/\/requests\/[a-z0-9]+$/);
  await expect(page.getByTestId("request-status")).toHaveText("Draft");
  await page.getByRole("button", { name: "Submit request" }).click();
  await page.waitForURL(/submitted=1/);
  await expect(page.getByTestId("request-status")).toHaveText("Submitted");

  const brief = page.getByTestId("request-brief").locator("pre");
  await expect(brief).toContainText("Example Lung Pharma (fictional)");
  await expect(brief).toContainText("```yaml");
  await expect(brief).toContainText("id: example-lung-pharma-nsclc");
  await expect(brief).toContainText("persona: governance-dpo");
  await expect(brief).toContainText("/simulator?indication=nsclc");
  // The request links to Site Intelligence with the same indication and countries.
  await expect(page.getByTestId("request-sites-link")).toHaveAttribute("href", /^\/sites\?condition=Non-small\+cell\+lung\+cancer&countries=/);

  await page.goto("/requests");
  await expect(page.getByTestId("request-row").filter({ hasText: "EGFR-mutated lung cancer comparator" }).first()).toBeVisible();
});

test("the form only offers choices the synthetic data supports", async ({ page }) => {
  // The server re-checks every choice on submit (unit-tested in packages/content/test/request.test.ts).
  await signIn(page);
  await page.goto("/requests/new");
  const f = page.getByTestId("request-form");
  const indication = f.getByRole("combobox", { name: "Indication", exact: true });

  await indication.selectOption("nsclc");
  await expect(f.getByRole("checkbox", { name: "IV", exact: true })).toBeVisible();
  await expect(f.getByRole("combobox", { name: "EGFR mutation", exact: true })).toBeVisible();

  await indication.selectOption("t2d");
  await expect(f.getByRole("checkbox", { name: "IV", exact: true })).toHaveCount(0);
  await expect(f.getByRole("combobox", { name: "EGFR mutation", exact: true })).toHaveCount(0);
  await expect(f.getByRole("combobox", { name: "HbA1c", exact: true })).toBeVisible();
  // All-cause mortality is in the synthetic data for every indication.
  await expect(f.getByRole("combobox", { name: "Compare survival by", exact: true })).toBeVisible();

  // Supply-side storylines offer the partner-side personas only.
  await f.getByRole("combobox", { name: "Storyline type", exact: true }).selectOption("supply-side");
  await expect(f.getByLabel("HEOR / real-world evidence lead")).toHaveCount(0);
  await expect(f.getByLabel("Hospital data protection officer (data partner)")).toBeVisible();
});
