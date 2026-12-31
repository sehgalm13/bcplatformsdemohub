import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("primary use is a roadmap offering, with the six priority categories and their dates", async ({ page }) => {
  await signIn(page);
  await page.goto("/ehds");
  await page.getByTestId("ehds-offering-primary-use").getByRole("link", { name: /See the offering/ }).click();
  await page.waitForURL(/\/ehds\/primary-use$/);
  const p = page.getByTestId("primary-use");
  await expect(p).toContainText("Planned offering (roadmap): nothing on this page is available today.");
  // One menu on every Primary use page, with the status said once in the header.
  await expect(page.getByTestId("pu-status")).toHaveText("Planned offering (roadmap)");
  await expect(page.getByTestId("pu-nav").getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
  // The example hospital's roadmap in plain sentences, and each category row opens its page.
  await expect(page.getByTestId("roadmap-summary")).toContainText("1 of 6 priority categories is connected for exchange. Next date: 26 March 2029.");
  await page.getByTestId("coverage-imaging").getByRole("link").click();
  await page.waitForURL(/\/categories\/imaging$/);
  await expect(page.getByTestId("pu-nav").getByRole("link", { name: "Other categories" })).toHaveAttribute("aria-current", "page");
  await page.goBack();
  await expect(page.getByTestId("primary-use-categories").locator(".pu-cat")).toHaveCount(6);
  await expect(page.getByTestId("primary-use-categories")).toContainText("from 26 March 2029");
  await expect(page.getByTestId("primary-use-categories")).toContainText("from 26 March 2031");
  // Annex I text is quoted verbatim behind each citation.
  await page.getByTestId("primary-use-categories").locator("summary", { hasText: "Annex I, point 1" }).click();
  await expect(page.locator("details[open] blockquote").first()).toContainText("Vaccination/prophylaxis information");
});

test("the offering page in depth: timeline, categories, capabilities, phases, where to start and questions", async ({ page }) => {
  await signIn(page);
  await page.goto("/ehds/primary-use");
  // The timeline: every date cites its text.
  const tl = page.getByTestId("pu-timeline");
  await expect(tl.locator("li")).toHaveCount(3);
  await expect(tl).toContainText("26 March 2027");
  await expect(tl.locator("li").first().locator("summary").first()).toBeVisible();
  // Category cards quote Annex I and show where the example hospital stands.
  const ps = page.getByTestId("category-patient-summaries");
  await expect(ps.locator("blockquote.pu-annex")).toContainText("significant clinical facts");
  await expect(ps.locator("blockquote.pu-annex")).toContainText("[…]");
  await expect(page.getByTestId("category-imaging")).toContainText("Imaging system (PACS/RIS)");
  await expect(page.getByTestId("category-imaging")).toContainText("Not electronic");
  // In 30 seconds, then four tabs instead of one long page. "Sample" once on the page.
  await expect(page.getByTestId("pu-brief")).toContainText("What you can show today");
  let text = (await page.getByTestId("primary-use").innerText()).toLowerCase();
  expect(text.split("sample").length - 1).toBe(1);
  await expect(page.getByTestId("capability-board")).toHaveCount(0);
  // A term from the Regulation explained in place, quoted verbatim.
  const term = page.getByTestId("pu-timeline").locator(".pu-term", { hasText: "exchange format" }).first();
  await expect(term).toHaveAttribute("data-tip", /machine-readable.*\(Article 15\(1\)\)$/);
  await term.focus();
  expect(await term.evaluate((el) => getComputedStyle(el, "::after").display)).toBe("block");
  // Capabilities beyond the six categories, each with its citation.
  await page.getByTestId("offering-tab-needs").click();
  await page.waitForURL(/tab=needs/);
  const caps = page.getByTestId("capability-board");
  await expect(caps).toContainText("Health professionals");
  await caps.getByTestId("cap-restrictions").locator("summary", { hasText: "Article 8" }).click();
  await expect(caps.getByTestId("cap-restrictions").locator("details[open] blockquote")).toContainText("shall not be visible to healthcare providers");
  // The engagement model and the readiness link.
  await page.getByTestId("offering-tab-work").click();
  await page.waitForURL(/tab=work/);
  await expect(page.getByTestId("pu-phases").locator(".pu-phase")).toHaveCount(6);
  await expect(page.getByTestId("phase-test")).toContainText("synthetic patients");
  await expect(page.getByTestId("pu-readiness-questions").locator("li")).toHaveCount(4);
  // For presenters: questions, the terms and what is not shown.
  await page.getByTestId("offering-tab-presenters").click();
  await page.waitForURL(/tab=presenters/);
  await expect(page.getByTestId("pu-faq")).toContainText("We will confirm in writing.");
  await expect(page.getByTestId("pu-glossary")).toContainText("MyHealth@EU");
  await expect(page.getByTestId("pu-glossary")).toContainText("a central interoperability platform for digital health");
  text = (await page.getByTestId("primary-use").innerText()).toLowerCase();
  expect(text).toContain("not shown here");
});

test("category pages: Annex I verbatim, the ladder and the example hospital's work", async ({ page }) => {
  await signIn(page);
  await page.goto("/ehds/primary-use");
  await page.getByTestId("category-imaging").getByRole("link", { name: /Open imaging/ }).click();
  await page.waitForURL(/\/ehds\/primary-use\/categories\/imaging$/);
  await expect(page.getByTestId("category-title")).toHaveText("Medical imaging studies and related imaging reports");
  await expect(page.getByTestId("category-annex")).toContainText("view the human body");
  await expect(page.getByTestId("category-ladder").locator("> li")).toHaveCount(3);
  await expect(page.getByTestId("category-ladder")).toContainText("Done when:");
  const sample = page.getByTestId("category-sample");
  await expect(sample).toContainText("Scanned imaging report archive");
  await expect(sample.getByTestId("pkg-register:scans")).toContainText("In progress");
  // Only this category's work is listed.
  await expect(sample.getByTestId("pkg-supplier:ehr")).toHaveCount(0);
  // The patient summary page links to the walkthrough; unknown categories are not found.
  await page.locator(".pu-cat-tabs").getByRole("link", { name: "Patient summary", exact: true }).click();
  await page.getByTestId("category-example-link").getByRole("link").click();
  await page.waitForURL(/\/ehds\/primary-use\/patient-summary/);
  const res = await page.goto("/ehds/primary-use/categories/not-a-category");
  expect(res?.status()).toBe(404);
});

test("category examples on the synthetic patient: sources, assembled items with author and time, checks and hand-over", async ({ page }) => {
  await signIn(page);
  for (const [cat, example] of [
    ["e-prescriptions", "e-prescription"],
    ["e-dispensations", "e-dispensation"],
    ["imaging", "imaging"],
    ["test-results", "test-results"],
    ["discharge-reports", "discharge-report"],
  ]) {
    await page.goto(`/ehds/primary-use/categories/${cat}?indication=nsclc`);
    const x = page.getByTestId("category-example");
    // The example comes right after the Annex I text, before the systems and the ladder.
    const order = await page.locator("[data-testid=category-annex], [data-testid=category-example-section], [data-testid=category-ladder]").evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
    expect(order).toEqual(["category-annex", "category-example-section", "category-ladder"]);
    await expect(x).toHaveAttribute("data-example", example);
    await expect(page.getByTestId("category-example-section")).toContainText("not the European electronic health record exchange format");
    await expect(page.getByTestId("cx-checks").locator(".ps-check-flag")).toHaveCount(0);
    await expect(page.getByTestId("cx-checks")).toContainText("Who registered it, and when");
    await expect(page.getByTestId("cx-exchange")).toContainText("(simulated)");
    await expect(x.getByTestId("synthetic-label")).toBeVisible();
  }
  // Lineage: where an item came from, back to its source record and author.
  await page.goto("/ehds/primary-use/categories/imaging?indication=nsclc");
  const first = page.locator(".pu-cx-field").first();
  await first.locator("summary", { hasText: "Where it came from" }).click();
  await expect(first.locator(".pu-cx-lineage")).toContainText("Recorded in Imaging system (PACS/RIS)");
  await expect(first.locator(".pu-cx-lineage")).toContainText("Registered by Radiologist HP-");
  await expect(page.getByTestId("category-example-section")).toContainText("the images stay in the imaging system");
  // The prescription and its dispensation refer to the same prescription number.
  await page.goto("/ehds/primary-use/categories/e-prescriptions?indication=t2d");
  const rx = (await page.getByTestId("category-example").innerText()).match(/RX-\d{6}/)![0];
  await page.getByTestId("pu-indication").selectOption("t2d");
  await page.goto("/ehds/primary-use/categories/e-dispensations?indication=t2d");
  await expect(page.getByTestId("category-example")).toContainText(rx);
  // No inpatient stay for this patient: an honest empty state, not an invented stay.
  await page.goto("/ehds/primary-use/categories/discharge-reports?indication=t2d");
  await expect(page.getByTestId("cx-empty")).toContainText("No inpatient stay");
  // The indication picker reloads the page with the same patient as the walkthrough.
  await page.goto("/ehds/primary-use/categories/test-results");
  await page.getByTestId("pu-indication").selectOption("ra");
  await page.waitForURL(/indication=ra/);
  await expect(page.getByTestId("category-example")).toContainText("rheumatoid arthritis");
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
  // Suppliers: least settled first, with what is at stake.
  await expect(page.getByTestId("supplier-row").first()).toContainText("Not known");
  await expect(page.getByTestId("supplier-table")).toContainText("EHR supplier (fictional)");
  // Capabilities: status from the YAML, view-only.
  await expect(page.getByTestId("roadmap-facts")).toContainText("2/14");
  await expect(page.getByTestId("roadmap-summary")).toContainText("Biggest gap: imaging, not electronic in the Scanned imaging report archive");
  await expect(page.getByTestId("getting-started")).toHaveCount(0);
  // The unknowns are left not assessed on purpose, and the page says so.
  await expect(page.getByTestId("sample-note")).toContainText("Not assessed on purpose");
  await expect(page.getByTestId("sample-note")).toContainText("Oncology clinical system");
  await expect(page.getByTestId("pu-nav").getByRole("link", { name: "Integration roadmaps" })).toHaveAttribute("aria-current", "page");
  await page.getByTestId("roadmap-tab-capabilities").click();
  await expect(page.getByTestId("capability-summary")).toContainText("Yes 2");
  await expect(page.getByTestId("cap-restrictions")).toContainText("No");
  await expect(page.locator(".pu-capform")).toHaveCount(0);
  // The integration map: the prescribing module is connected, the scanned archive is a gap.
  await page.getByTestId("roadmap-tab-map").click();
  await expect(page.getByTestId("map-edge-prescribing")).toHaveAttribute("data-gap", "no");
  await expect(page.getByTestId("map-edge-scans")).toHaveAttribute("data-gap", "yes");
  await expect(page.getByTestId("map-edge-ncp")).toHaveAttribute("data-gap", "yes");
  // Capability work sits on the roadmap with the category work.
  await page.getByTestId("roadmap-tab-roadmap").click();
  await expect(page.getByTestId("pkg-cap:access-log")).toContainText("In progress");
  await page.getByTestId("deliv-code:pacs").locator("summary").click();
  await expect(page.getByTestId("deliv-code:pacs")).toContainText("Done when:");
});

test("a client roadmap: start from the hospital template, assess systems, track the work, print without internal notes", async ({ page }) => {
  await signIn(page);
  await page.goto("/ehds/primary-use/roadmaps");
  const client = `E2E Hospital ${Date.now().toString(36)}`;
  await page.getByLabel("Client", { exact: true }).fill(client);
  await expect(page.getByLabel("Setting")).toHaveCount(0);
  await page.getByLabel("Lead").fill("E2E lead");
  await page.getByRole("button", { name: "Create roadmap" }).click();
  await page.waitForURL(/tab=systems/);
  const url = page.url().split("?")[0];
  await expect(page.getByTestId("roadmap")).toHaveAttribute("data-mode", "client");
  await expect(page.getByTestId("roadmap-title")).toHaveText(client);
  // The hospital template holds every category, none assessed yet; a category can be marked as not applying.
  await expect(page.getByTestId("roadmap")).not.toContainText("Treatment centre");
  await expect(page.getByTestId("sample-note")).toHaveCount(0);
  // Getting started: nothing done yet; the summary says so plainly.
  await expect(page.getByTestId("getting-started").locator("li[data-done=yes]")).toHaveCount(0);
  await expect(page.getByTestId("roadmap-summary")).toContainText("Nothing is assessed yet.");
  await expect(page.getByTestId("roadmap-facts")).toContainText("0/6");
  await page.getByTestId("applies-form").getByLabel("e-Dispensations").uncheck();
  await page.getByTestId("applies-form").getByRole("button", { name: "Save" }).click();
  await page.waitForURL(/saved=1/);
  await expect(page.getByTestId("roadmap-facts")).toContainText("0/5");
  // Start from a clean URL, so each later "saved=1" belongs to its own save.
  await page.goto(`${url}?tab=systems`);

  // Assess the EHR: patient summaries electronic but local (1), with an internal note.
  const sys = page.getByTestId("system-ehr-1");
  await sys.getByTestId("level-ehr-1-patient-summaries").selectOption("1");
  await sys.getByText("Internal notes").click();
  await sys.getByLabel("Internal notes").fill("E2E internal: supplier contract renewal pending");
  await page.getByTestId("save-ehr-1").click();
  await page.waitForURL(/saved=1/);

  // The roadmap now has the code and connect work for patient summaries, due in 2029.
  await page.goto(`${url}?tab=roadmap`);
  await expect(page.getByTestId("pkg-code:ehr-1")).toContainText("Patient summary");
  await expect(page.getByTestId("pkg-connect:ehr-1")).toBeVisible();
  await page.getByTestId("progress-code:ehr-1-in-progress").click();
  await page.waitForURL(/tab=roadmap/);
  await expect(page.getByTestId("progress-code:ehr-1-in-progress")).toHaveAttribute("aria-pressed", "true");

  // Connected for exchange: the patient summary work disappears from this system.
  await page.goto(`${url}?tab=systems`);
  await page.getByTestId("level-ehr-1-patient-summaries").selectOption("3");
  await page.getByTestId("save-ehr-1").click();
  await page.waitForURL(/saved=1/);
  await page.goto(`${url}?tab=roadmap`);
  await expect(page.getByTestId("pkg-code:ehr-1")).toHaveCount(0);

  // Capabilities: a "No" adds a package with its citation; "Yes" removes it. Notes stay internal.
  await page.goto(`${url}?tab=capabilities`);
  await expect(page.getByTestId("capability-summary")).toContainText("Not assessed 14");
  const cap = page.getByTestId("cap-restrictions");
  await page.getByTestId("caplevel-restrictions").selectOption("no");
  await cap.getByText("Internal note").click();
  await cap.getByLabel("Internal note: Restrictions patients set").fill("E2E internal: waiting for the supplier's answer");
  await page.getByTestId("capsave-restrictions").click();
  await page.waitForURL(/tab=capabilities&saved=1/);
  await expect(page.getByTestId("cap-restrictions").locator(".pu-capchip")).toHaveText("No");
  await page.goto(`${url}?tab=roadmap`);
  await expect(page.getByTestId("pkg-cap:restrictions")).toContainText("Restrictions patients set");
  await page.goto(`${url}?tab=map`);
  await expect(page.getByTestId("map-edge-ehr-1")).toHaveAttribute("data-gap", "yes");
  await page.goto(`${url}?tab=capabilities`);
  await page.getByTestId("caplevel-author-time").selectOption("yes");
  await page.getByTestId("capsave-author-time").click();
  await page.waitForURL(/saved=1/);
  await expect(page.getByTestId("roadmap-facts")).toContainText("1/14");
  await page.goto(`${url}?tab=roadmap`);
  await expect(page.getByTestId("pkg-cap:author-time")).toHaveCount(0);
  // The capability step is not done until every capability is answered; the progress step is done.
  await expect(page.getByTestId("start-capabilities")).toHaveAttribute("data-done", "no");
  await expect(page.getByTestId("start-progress")).toHaveAttribute("data-done", "no");
  await page.goto(`${url}?tab=roadmap`);
  await page.getByTestId("progress-cap:restrictions-in-progress").click();
  await page.waitForURL(/tab=roadmap/);
  await expect(page.getByTestId("start-progress")).toHaveAttribute("data-done", "yes");
  await expect(page.getByTestId("roadmap-summary")).toContainText("1 of 14 capabilities in place");

  // The printable report: coverage, capabilities, map, packages and cited text, never the internal notes.
  await page.goto(`${url}/report`);
  await expect(page.getByTestId("report-capabilities")).toContainText("Restrictions patients set");
  expect(await page.getByTestId("roadmap-report").innerText()).not.toContain("Systems tab");
  await expect(page.getByTestId("report-map").getByTestId("integration-map")).toBeVisible();
  await expect(page.getByTestId("roadmap-report")).toContainText(client);
  await expect(page.getByTestId("roadmap-citations")).toContainText("Annex I, point 1");
  expect(await page.content()).not.toContain("E2E internal");

  // The client roadmap is listed; the sample is not among client roadmaps.
  await page.goto("/ehds/primary-use/roadmaps");
  await expect(page.getByTestId("client-roadmaps")).toContainText(client);
  await expect(page.getByTestId("client-roadmaps")).not.toContainText("Example Regional Hospital (fictional)");
});

test("patient summary walkthrough: sources to patient view, with review and lineage", async ({ page }) => {
  await signIn(page);
  await page.goto("/ehds/primary-use");
  await page.getByTestId("demo-patient-summary").click();
  await page.waitForURL(/\/ehds\/primary-use\/patient-summary/);
  // Without uploaded patients this is where it opens; with them (detailed-patients.spec.ts) it is one click away.
  await page.goto("/ehds/primary-use/patient-summary?indication=nsclc");
  const w = page.getByTestId("patient-summary");
  await expect(page.getByTestId("ps-glance")).toContainText("In: one hospital");
  // The EHDS is an EU regulation: the synthetic hospital is in an EU member state.
  await expect(page.getByTestId("ps-glance")).toContainText(/SYNTHETIC SITE (FI|EE|ES|DE|FR|IT|SE|DK|NL)-\d/i);
  await expect(page.getByText("Treatment centre")).toHaveCount(0);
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
  // Presenter notes: off by default, what to say and point at per stage, remembered on reload.
  await expect(page.getByTestId("ps-notes")).toHaveCount(0);
  await page.getByTestId("ps-notes-toggle").click();
  await expect(page.getByTestId("ps-notes")).toContainText("plain words, confirmed items only");
  await page.reload();
  await expect(page.getByTestId("ps-notes-toggle")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("ps-stage-sources").click();
  await expect(page.getByTestId("ps-notes")).toContainText("seven systems");
  await page.getByTestId("ps-notes-toggle").click();
  await expect(page.getByTestId("ps-notes")).toHaveCount(0);
  await page.getByTestId("ps-stage-patient").click();
  // The last stage says where to go next: the other categories (same patient) or a roadmap.
  const next = page.getByTestId("ps-what-next");
  await expect(next.getByRole("link", { name: /other five categories/ })).toHaveAttribute("href", /\/categories\/e-prescriptions\?indication=/);
  await expect(next.getByRole("link", { name: /integration roadmap/ })).toHaveAttribute("href", "/ehds/primary-use/sample");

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
  for (const view of ["coverage", "roadmap", "categories", "capabilities", "map", "suppliers", "timeline", "summary"]) {
    await page.goto(`/embed/primary-use?view=${view}`);
    await expect(page.getByTestId("embed-primary-use")).toBeVisible();
  }
  await page.goto("/embed/primary-use?view=timeline");
  await expect(page.getByTestId("primary-use-timeline")).toContainText("26 March 2031");
  for (const category of ["e-prescriptions", "e-dispensations", "imaging", "test-results", "discharge-reports"]) {
    await page.goto(`/embed/category?category=${category}&indication=nsclc`);
    await expect(page.getByTestId("category-example")).toBeVisible();
  }
  // The deep link from a slide opens the right tab of the sample roadmap.
  await page.goto("/ehds/primary-use/sample?tab=map");
  await expect(page.getByTestId("map-tab")).toBeVisible();
  for (const stage of ["sources", "link", "assemble", "code", "check", "deliver", "patient"]) {
    await page.goto(`/embed/patient-summary?stage=${stage}&indication=breast-cancer`);
    await expect(page.getByTestId("patient-summary")).toHaveAttribute("data-stage", stage);
  }
});
