import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("secondary use is a roadmap offering with roles, eight steps and four tabs", async ({ page }) => {
  await signIn(page);
  await page.goto("/ehds");
  await page.getByTestId("ehds-offering-secondary-use").getByRole("link", { name: /See the offering/ }).click();
  await page.waitForURL(/\/ehds\/secondary-use$/);
  await expect(page.getByTestId("su-status")).toHaveText("Planned offering (roadmap)");
  await expect(page.getByTestId("su-nav").getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("su-brief")).toContainText("26 March 2029");
  await expect(page.getByTestId("su-roles")).toContainText("Health data access body");
  await expect(page.getByTestId("su-workflow").locator("li")).toHaveCount(8);
  await expect(page.getByTestId("su-step-decide")).toContainText("within 3 months (+3)");
  // Citations open the verbatim text.
  await page.getByTestId("su-step-decide").locator("summary", { hasText: "Article 68(4)" }).click();
  await expect(page.locator("details[open] blockquote").first()).toContainText("within three months of receiving a complete health data access application");

  // Each step says what it means for the hospital and for the researcher, numbered 1 to 8.
  await expect(page.getByTestId("su-step-find")).toContainText("Hospital");
  await expect(page.getByTestId("su-step-find")).toContainText("Searches the catalogue");
  await expect(page.getByTestId("su-step-ready").locator(".su-step-n")).toHaveText("1");
  await page.getByTestId("su-tab-needs").click();
  await expect(page.getByTestId("su-needs-ready").locator("li")).toHaveCount(5);
  await expect(page.getByTestId("su-needs-deliver")).toContainText("opted out");

  await page.getByTestId("su-tab-work").click();
  await expect(page.getByTestId("su-phases").locator("[data-testid^=su-phase-]")).toHaveCount(5);
  await expect(page.getByTestId("su-product")).toContainText("BC Unify");
  await page.getByTestId("su-tab-presenters").click();
  await expect(page.getByTestId("su-faq")).toContainText("We do not make that claim. We will confirm in writing.");
  await expect(page.getByTestId("secondary-use")).not.toContainText(/EHDS[- ]compliant/i);
});

test("dataset catalogue: hospital entries with gaps, the label, and the researcher's search", async ({ page }) => {
  await signIn(page);
  await page.goto("/ehds/secondary-use/catalogue");
  await expect(page.getByTestId("su-catalogue-framing")).toContainText("Example Regional Hospital (fictional)");
  // The example hospital is a synthetic site in an EU member state.
  await expect(page.getByTestId("su-catalogue-framing")).not.toContainText(/Japan|United States|United Kingdom/);
  await expect(page.getByTestId("entry-missing")).toHaveCount(3);
  // The outpatient records hold diagnoses, medicines and laboratory results only, with no mortality link.
  await page.getByTestId("entry-chronic-outpatient").click();
  await expect(page.getByTestId("quality-label").getByTestId("label-b")).not.toContainText("Genomics");
  await expect(page.getByTestId("quality-label").getByTestId("label-f")).toContainText("No link");
  await page.getByTestId("entry-cancer-registry").click();
  await page.waitForURL(/dataset=cancer-registry/);
  const label = page.getByTestId("quality-label");
  for (const p of ["a", "b", "c", "d", "e", "f"]) await expect(label.getByTestId(`label-${p}`)).toBeVisible();
  // What the data cannot show is never computed; what only the hospital knows is declared.
  await expect(label.getByTestId("label-b")).toContainText("Not assessed");
  await expect(label.getByTestId("label-d")).toContainText("Not assessed");
  await expect(label.getByTestId("label-e")).toContainText("Declared by the hospital");
  await expect(label).toContainText("Illustrative (synthetic data)");
  await expect(page.getByTestId("su-description")).toContainText("Article 51(1)");

  // An unmapped dataset flags its data model.
  await page.getByTestId("entry-chronic-outpatient").click();
  await expect(page.getByTestId("quality-label").getByTestId("label-a")).toHaveAttribute("data-state", "flag");

  // The researcher's view: search and filter by category.
  await page.getByTestId("view-researcher").click();
  await page.getByTestId("su-search").fill("lung");
  await page.getByTestId("su-search").press("Enter");
  await page.waitForURL(/q=lung/);
  await expect(page.getByTestId("result-cancer-registry")).toBeVisible();
  await expect(page.getByTestId("result-chronic-outpatient")).toHaveCount(0);
  await page.goto("/ehds/secondary-use/catalogue?view=researcher");
  await page.getByTestId("cat-k").click();
  await expect(page.getByTestId("result-cancer-registry")).toBeVisible();
  await expect(page.getByTestId("result-chronic-outpatient")).toHaveCount(0);
});

test("request to result: eight steps, legal dates, preparation, access and the output check", async ({ page }) => {
  await signIn(page);
  await page.goto("/ehds/secondary-use");
  await page.getByTestId("demo-request").click();
  await page.waitForURL(/\/ehds\/secondary-use\/request/);
  const w = page.getByTestId("su-request");
  await expect(w).toHaveAttribute("data-step", "ready");
  await expect(w).toHaveAttribute("data-lens", "hospital");
  await expect(page.getByTestId("su-clock")).toContainText("4 September 2029");
  await expect(page.getByTestId("su-clock")).toContainText("Not a forecast");

  await page.getByTestId("su-go-ask").click();
  await expect(page.getByTestId("su-application").locator("tr")).toHaveCount(11);
  await page.getByTestId("su-next").click();
  await expect(w).toHaveAttribute("data-step", "decide");
  await expect(page.getByTestId("su-permit-checks").locator("li")).toHaveCount(8);
  await expect(page.getByTestId("su-permit")).toContainText("user-01");

  // The hospital prepares: opt-outs left out under a labelled scenario, pseudonymised rows.
  await page.getByTestId("su-next").click();
  await expect(page.getByTestId("su-funnel")).toContainText("illustrative scenario, 2%");
  await expect(page.getByTestId("su-before")).toContainText("Hospital number");
  await expect(page.getByTestId("su-after")).not.toContainText("Hospital number");
  await expect(page.getByTestId("su-after").locator("td").first()).toHaveText(/^P-[0-9A-F]{6}$/);
  // The researcher's lens never shows the rows as held in the hospital.
  await page.getByTestId("lens-researcher").click();
  await expect(w).toHaveAttribute("data-lens", "researcher");
  await expect(w).toHaveAttribute("data-step", "deliver");
  await expect(page.getByTestId("su-before")).toHaveCount(0);

  await page.getByTestId("su-next").click();
  await expect(page.getByTestId("su-access-list").locator("li")).toHaveCount(3);
  await expect(page.getByTestId("su-log")).toContainText("1 refused");
  await page.getByTestId("su-next").click();
  await expect(page.getByTestId("output-survival")).toHaveAttribute("data-decision", "release");
  await expect(page.getByTestId("output-listing")).toHaveAttribute("data-decision", "refuse");
  await expect(page.getByTestId("output-listing").locator("table")).toHaveCount(0);
  await expect(page.getByTestId("su-counts")).toContainText("<10");
  await page.getByTestId("su-next").click();
  await expect(page.getByTestId("su-ack")).toContainText("obtained in the framework of the European Health Data Space");
  await expect(page.getByTestId("su-what-next")).toBeVisible();

  // Presenter notes are hidden until switched on.
  await expect(page.getByTestId("su-notes")).toBeHidden();
  await page.getByTestId("su-notes-toggle").click();
  await expect(page.getByTestId("su-notes")).toBeVisible();
  await page.getByTestId("su-notes-toggle").click();
});

test("request to result: the statistics-only route gives counts only, never data", async ({ page }) => {
  await signIn(page);
  await page.goto("/ehds/secondary-use/request?step=deliver&route=statistics");
  await expect(page.getByTestId("su-after")).toHaveCount(0);
  await expect(page.getByTestId("panel-deliver")).toContainText("never sees the prepared data");
  await page.getByTestId("su-go-check").click();
  await expect(page.getByTestId("su-go-access")).toContainText("Produce the answer");
  await expect(page.getByTestId("su-counts")).toBeVisible();
  await expect(page.getByTestId("su-survival")).toHaveCount(0);
  await expect(page.getByTestId("su-clock").locator("li")).toHaveCount(4);
  await expect(page.getByTestId("su-clock")).toContainText("4 June 2031");
  // The researcher receives no data on this route; the study is the counts, and only a permit holder informs the access body.
  await page.goto("/ehds/secondary-use/request?step=deliver&route=statistics&lens=researcher");
  await expect(page.getByTestId("panel-deliver").locator("h3")).toHaveText("What the hospital prepares");
  await page.getByTestId("su-go-publish").click();
  await expect(page.getByTestId("su-ack")).toContainText("Patients by stage and first-line treatment");
  await expect(page.getByTestId("panel-publish")).not.toContainText("informs the health data access body");
});

test("opt-out impact: scenarios, the study before and after, and the hospital's view", async ({ page }) => {
  await signIn(page);
  await page.goto("/ehds/secondary-use");
  await page.getByTestId("demo-optout").click();
  await page.waitForURL(/\/ehds\/secondary-use\/opt-out/);
  await expect(page.getByTestId("su-nav").getByRole("link", { name: "Opt-out impact" })).toHaveAttribute("aria-current", "page");
  const t = page.getByTestId("su-optout");
  await expect(t).toHaveAttribute("data-lens", "researcher");
  // The default scenario is the walkthrough's: the same people are left out.
  await expect(page.getByTestId("oo-scenario")).toContainText("Scenario, not a figure");
  await expect(page.getByTestId("oo-cohort")).toContainText("1,885");
  await expect(page.getByTestId("oo-summary")).toContainText("36 of 1,921 patients");
  // An uneven pattern keeps the hospital's rate and changes the mix.
  await page.getByTestId("rate-20").click();
  await expect(t).toHaveAttribute("data-rate", "0.2");
  await page.getByTestId("pattern-younger").click();
  await expect(t).toHaveAttribute("data-pattern", "younger");
  await expect(page.getByTestId("oo-summary")).toContainText("The mix changes");
  await expect(page.getByTestId("oo-sweep").locator("tbody tr")).toHaveCount(6);
  await expect(page.getByTestId("oo-sweep").locator("tr[aria-current]")).toContainText("20%");
  await expect(page.getByTestId("oo-survival")).toContainText("Before opt-outs");
  // The hospital's view: people left out per dataset, and which permits an opt-out affects.
  await page.getByTestId("lens-hospital").click();
  await expect(t).toHaveAttribute("data-lens", "hospital");
  await expect(t).toHaveAttribute("data-pattern", "younger");
  await expect(page.getByTestId("oo-dataset-cancer-registry")).toBeVisible();
  await expect(page.getByTestId("oo-timing")).toContainText("Data included");
  await expect(page.getByTestId("oo-timing")).toContainText("Data left out");
  // What the tool assumes, said plainly: the text does not say who removes opted-out data.
  await expect(page.getByTestId("oo-assumptions")).toContainText("does not say who removes them");
  await page.getByTestId("oo-rules").locator("summary", { hasText: "Article 71(3)" }).click();
  await expect(page.locator("details[open] blockquote").first()).toContainText("approved after the natural person has exercised the right to opt out");
  // The walkthrough links here from the preparation step.
  await page.goto("/ehds/secondary-use/request?step=deliver");
  await expect(page.getByTestId("su-optout-link")).toHaveAttribute("href", "/ehds/secondary-use/opt-out");
});
