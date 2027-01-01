import { expect, test, type Page } from "@playwright/test";
import { adminUpload, signIn } from "./helpers";
import { fictionalEmaExport } from "../../apps/hub/test/xlsx-write";
import { fictionalStudyCsv } from "../../apps/hub/test/study-csv-write";

// The dev server runs with CTGOV_FIXTURE (playwright.config.ts): crafted, fictional study records.
const SEARCH = "/sites?condition=lung+cancer&countries=Germany&countries=France&status=any";
/** The same search with its list opened out over the map: trials on the left, papers on the right. */
const TABLE = `${SEARCH}&view=table`; // an old address of the hospitals: it opens the same page

test("Site Intelligence groups named institutions, keeps placeholders apart and attributes the source", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 }); // on a low window neighbouring towns share a bubble
  await signIn(page);
  await page.goto("/");
  await page.getByRole("navigation").getByRole("link", { name: "Site Intelligence" }).click();
  await page.waitForURL(/\/sites$/);
  await expect(page.getByTestId("si-band")).toContainText("Real public data: not synthetic");
  await expect(page.getByTestId("si-band")).toContainText("not the BC Platforms partner network");

  await page.getByLabel("Condition").fill("lung cancer");
  await page.getByTestId("si-countries").getByLabel("France").check();
  await page.getByRole("button", { name: "Find sites" }).click();
  await page.waitForURL(/condition=lung\+cancer/);
  // One page: the map, and under it the table of the same institutions.
  await expect(page.getByTestId("si-atlas")).toBeVisible();
  // "Klinikum Neustadt" has no coordinates in the registry: it stands at Neustadt's own place, from the hospital list.
  await expect(page.getByTestId("si-map-point")).toHaveCount(3);
  await expect(page.getByTestId("si-map")).toContainText("1 row has no place");
  await expect(page.getByTestId("si-row")).toHaveCount(4);
  await expect(page.getByTestId("si-summary")).toContainText("4 named institutions, ");

  // One line says what was searched; nobody chooses. The papers stream in after the trials.
  await expect(page.getByTestId("si-searched")).toHaveText("Trial registries searched: ClinicalTrials.gov, EU CTIS, ISRCTN and DRKS (Germany). Publication databases searched: PubMed, PubMed Central and Europe PMC.");
  await expect(page.getByTestId("si-papers-kpi").getByRole("link")).toHaveText("5 study papers");
  // 3 ClinicalTrials.gov studies and 2 CTIS trials, one of them the same study.
  await expect(page.getByTestId("si-studies")).toHaveText("4");
  // ISRCTN's one fictional record carries NCT90000002, so it joins that study: still 4 studies.
  // DRKS is matched by the tool itself; none of its fictional records is about lung cancer.
  await expect(page.getByTestId("si-registry-counts")).toContainText("3 ClinicalTrials.gov · 2 CTIS · 1 ISRCTN · 0 DRKS; 1 in more than one");
  // All names of the disease are looked for, whichever was typed.
  await expect(page.getByTestId("si-named-note")).toContainText("Looked for: lung cancer, lung carcinoma.");
  await expect(page.getByTestId("si-sites")).toHaveText("4");
  // Records without an institution name are counted once, in their own section's heading.
  await expect(page.getByTestId("si-unnamed")).toContainText("Sites without an institution name (2 records)");
  // The band carries no Shortlists button: the sidebar has it.
  await expect(page.getByTestId("si-band").getByRole("link", { name: "Shortlists" })).toHaveCount(0);
  const rows = page.getByTestId("si-row");
  await expect(rows).toHaveCount(4);
  // Spellings of one hospital across both registries (a site number, an AöR) and an English name that ROR
  // matches to the same organisation: one row, each study once.
  await expect(page.getByTestId("si-ror-note")).toContainText("1 row combined");
  // The (fictional) hospital list recognises both spellings; "Klinikum Neustadt" is not Neustadt's university hospital.
  await expect(page.getByTestId("si-ror-note")).toContainText("2 by name, city and kind of hospital in its list of 3 healthcare organisations");
  await expect(page.getByTestId("si-ror-note")).toContainText("A doubtful match is not made");
  await expect(rows.filter({ hasText: "Klinikum Neustadt" }).getByTestId("si-ror")).toHaveCount(0);
  const uni = rows.filter({ hasText: "Beispielstadt" });
  await expect(uni.getByTestId("si-count-all")).toHaveText("3");
  // Interventional studies, not the latest start, stand beside the observational ones and open the studies they count.
  await expect(uni.getByTestId("si-count-interventional")).toHaveText("1");
  await expect(uni.locator(".bt-left")).not.toContainText("Latest start");
  await uni.getByTestId("si-count-interventional").click();
  await expect(page.locator("[data-testid=si-studypop]:popover-open li")).toHaveCount(1);
  await expect(page.locator("[data-testid=si-studypop]:popover-open")).toContainText("Fictional adjuvant chemotherapy trial");
  await page.keyboard.press("Escape");
  // On the right, the papers whose author address names it; the wider OpenAlex count stands beside them.
  await expect(uni.getByTestId("bt-papers-confirmed")).toHaveText("3");
  await expect(uni.getByTestId("bt-papers")).toBeVisible();
  // Interventional, observational and design not stated add up to them; empty ones show 0.
  await expect(uni.locator(".bt-right .bt-sub").first()).toContainText(/Interventional\s*0\s*Observational\s*3\s*Design not stated\s*0/);
  await expect(page.getByTestId("si-table").locator("thead")).toContainText(/Papers\s*interventional\s*observational\s*design not stated/);
  await expect(uni.getByTestId("si-ror")).toContainText("University Hospital Beispielstadt (fictional)");
  await expect(uni.getByTestId("si-ror")).toContainText("part of Beispielstadt University (fictional)");
  // Wikidata facts through the ROR id: meaningful types only, beds with their year.
  await expect(uni.getByTestId("si-wikidata")).toHaveText("university hospital");
  await expect(uni.getByTestId("si-beds")).toHaveText("1,234 (2022)");
  // Topics from study titles (fixture titles are made up).
  await expect(uni.getByTestId("si-topics")).toContainText("EGFR (2)");
  // Real-world papers from OpenAlex for rows matched to ROR; "–" otherwise.
  await expect(uni.getByTestId("si-papers").getByRole("link")).toHaveText("12");
  await expect(uni.getByTestId("si-papers").getByRole("link")).toHaveAttribute("href", /^https:\/\/openalex\.org\/works\?filter=/);
  await expect(rows.filter({ hasText: "Klinikum Neustadt" }).getByTestId("si-papers")).toHaveText("–");
  await expect(page.getByTestId("si-papers-note")).toContainText("Publication experience, not patient numbers");
  // The page says once that this is real data: the band and the summary's label, not the map again.
  await expect(page.getByTestId("si-summary").locator(".si-source")).toContainText("Real data");
  // ROR's choice of a namesake in another city is not accepted; here the (fictional) alias list names the row,
  // so it is not matched by name at all.
  const muster = rows.filter({ hasText: "Klinik Muster" });
  await expect(muster.getByTestId("si-ror")).toHaveCount(0);
  await expect(muster.locator(".si-inst")).toHaveText("Klinik Muster Musterburg (fictional)");
  await expect(muster.getByTestId("si-alias")).toContainText("Alias list");
  await expect(page.getByTestId("si-alias-note")).toContainText("combined 2 registry spellings into 1 institution");
  // The row shows its name and place; everything else about it is in the box behind its "i".
  await expect(uni.locator("th")).toHaveText(/^Universitaetsklinikum Beispielstadt/);
  await expect(uni.getByText("1,234 (2022)")).toBeHidden();
  await uni.getByTestId("si-inst-info-i").click();
  await expect(uni.getByText("1,234 (2022)")).toBeVisible();
  await expect(uni.getByTestId("si-inst-info")).toContainText("ClinicalTrials.gov");
  await expect(uni).toContainText("CTIS");
  await expect(uni).toContainText("ISRCTN");
  await expect(uni.getByTestId("si-inst-info")).toContainText("Also registered as");
  await uni.getByTestId("si-inst-info").getByRole("button", { name: "Close" }).click();
  await expect(uni.getByText("1,234 (2022)")).toBeHidden();
  // The studies count opens its studies, each with a link to every registry that lists it (no list under the name).
  await expect(uni.locator(".si-studies")).toHaveCount(0);
  await uni.getByTestId("si-count-all").click();
  const pop = page.locator("[data-testid=si-studypop]:popover-open");
  await expect(pop.getByRole("link", { name: "NCT90000002" })).toHaveAttribute("href", "https://clinicaltrials.gov/study/NCT90000002");
  await expect(pop.getByRole("link", { name: "2024-500001-11-00" })).toHaveAttribute("href", "https://euclinicaltrials.eu/ctis-public/view/2024-500001-11-00");
  await expect(pop.getByRole("link", { name: "ISRCTN90000002" })).toHaveAttribute("href", "https://www.isrctn.com/ISRCTN90000002");
  await expect(pop.locator("li")).toHaveCount(Number(await uni.getByTestId("si-count-all").innerText()));
  // EU CT numbers that only ClinicalTrials.gov names are checked with CTIS: linked when CTIS publishes the trial, else plain text.
  await expect(pop.getByRole("link", { name: "2024-500091-10-00" })).toHaveAttribute("href", "https://euclinicaltrials.eu/ctis-public/view/2024-500091-10-00");
  await expect(pop.getByRole("link", { name: "2024-500092-10-00" })).toHaveCount(0);
  await expect(pop.getByTestId("si-unlinked").filter({ hasText: "2024-500092-10-00" })).toHaveAttribute("title", /CTIS does not publish this trial/);
  await pop.getByRole("button", { name: "Close" }).click();
  // Recruiting now opens only the studies recruiting there.
  await uni.getByTestId("si-count-recruiting").click();
  await expect(page.locator("[data-testid=si-studypop]:popover-open li")).toHaveCount(Number(await uni.getByTestId("si-count-recruiting").innerText()));
  await page.keyboard.press("Escape");
  // A CTIS-only trial: status given for the country.
  const neu = rows.filter({ hasText: "Klinikum Neustadt" });
  await expect(neu.getByTestId("si-count-recruiting")).toHaveText("1");
  await neu.getByTestId("si-count-all").click();
  await expect(page.locator("[data-testid=si-studypop]:popover-open")).toContainText("status in this country: ongoing, recruiting");
  await page.keyboard.press("Escape");
  // Investigator names and contact details in CTIS records never reach the page.
  await expect(page.locator("main")).not.toContainText("investigator@example.org");
  await expect(page.locator("main")).not.toContainText("Example Investigator");
  await expect(page.getByTestId("si-table")).not.toContainText("Research Site");
  await page.getByTestId("si-unnamed").locator("summary").click();
  await expect(page.getByTestId("si-unnamed")).toContainText("Example Pharma");

  await expect(page.getByTestId("si-attribution")).toContainText("Source: ClinicalTrials.gov");
  await expect(page.getByTestId("si-attribution")).toContainText("EMA is acknowledged as the source");
  await expect(page.getByTestId("si-attribution")).toContainText("Obtained from the ISRCTN registry");
  await expect(page.getByTestId("si-attribution")).toContainText("ROR (Research Organization Registry)");
  await expect(page.getByTestId("si-attribution")).toContainText("Data from OpenAlex (openalex.org), CC0");
  await expect(page.getByTestId("si-attribution")).toContainText("Data from Wikidata (wikidata.org), CC0");
  await expect(page.getByTestId("si-attribution")).toContainText("2026-01-01 00:00 UTC");
  await expect(page.getByTestId("si-attribution")).toContainText("Changes made");
});

test("Site Intelligence CSV states the source and has every site; bad input is refused", async ({ page }) => {
  await signIn(page);
  const csv = await page.request.get(SEARCH.replace("/sites", "/sites/export"));
  expect(csv.status()).toBe(200);
  expect(csv.headers()["content-type"]).toContain("text/csv");
  const lines = (await csv.text()).trim().split("\n");
  expect(lines[0]).toContain("Source: ClinicalTrials.gov");
  expect(lines[1]).toContain("European Medicines Agency");
  expect(lines[2]).toContain("ISRCTN registry");
  expect(lines[3]).toContain("DRKS, the German Clinical Trials Register");
  expect(lines[4]).toContain("ROR (Research Organization Registry)");
  expect(lines[5]).toContain("Data from Wikidata (wikidata.org), CC0");
  expect(lines[6]).toContain("Data from OpenAlex (openalex.org), CC0");
  // A line about our partner lists comes before the header when lists are uploaded.
  const head = lines.findIndex((l) => l.startsWith("Institution,"));
  expect(head).toBeGreaterThanOrEqual(10);
  expect(lines[head]).toMatch(/^Institution,.*Beds \(Wikidata\).*Real-world papers.*ISRCTN numbers,DRKS numbers/);
  expect(lines.join("\n")).toContain("university hospital,1234,2022");
  expect(lines).toHaveLength(head + 1 + 4);
  // The two modes are isolated: no real-world data columns in the registry CSV.
  expect(lines.join("\n")).not.toMatch(/Real-world data on|Networks \(any condition\)|biobank collection/);
  expect(lines.join("\n")).not.toContain("investigator@example.org");

  // An old link that names one registry searches all of them; CTIS is skipped, and says so, for observational-only searches.
  await page.goto(`${SEARCH}&registries=ctgov`);
  await expect(page.getByTestId("si-studies")).toHaveText("4");
  await page.goto(`${SEARCH}&types=OBSERVATIONAL`);
  await expect(page.getByTestId("si-note-ctis")).toContainText("holds interventional trials of medicines only");
  await expect(page.getByTestId("si-searched")).toContainText("Trial registries searched: ClinicalTrials.gov, ISRCTN and DRKS (Germany).");
  // (The ClinicalTrials.gov fixture ignores filters; only the CTIS trials drop out.)
  await expect(page.getByTestId("si-studies")).toHaveText("3");

  await page.goto("/sites?condition=lung+cancer&countries=Atlantis");
  await expect(page.getByTestId("si-error")).toContainText("Unknown country");
  const bad = await page.request.get("/sites/export?condition=x%22%20OR");
  expect(bad.status()).toBe(400);
});

test("Site Intelligence export needs a signed-in presenter", async ({ request }) => {
  const r = await request.get(SEARCH.replace("/sites", "/sites/export"), { maxRedirects: 0 });
  expect(r.status()).toBe(401);
});

test("the simulator points presenters to Site Intelligence for the same question", async ({ page }) => {
  await signIn(page);
  await page.goto("/simulator?indication=nsclc&countries=FI,DE");
  const link = page.getByTestId("sim-sites-link").getByRole("link", { name: "Site Intelligence" });
  await expect(link).toHaveAttribute("href", "/sites?condition=Non-small+cell+lung+cancer&countries=Finland&countries=Germany");
});

test("a presenter shortlists sites, sets their status and notes, checks for changes and exports", async ({ page }) => {
  await signIn(page);
  await page.goto(TABLE);
  const uni = page.getByTestId("si-row").filter({ hasText: "Beispielstadt" });
  await uni.getByRole("checkbox").check();
  const form = page.getByTestId("si-shortlist-form");
  await form.getByLabel("Shortlist", { exact: true }).selectOption("new");
  const name = `E2E shortlist ${Date.now()}`;
  await form.getByLabel("Name of a new shortlist").fill(name);
  await form.getByRole("button", { name: "Add to shortlist" }).click();
  await page.waitForURL(/\/sites\/shortlists\/[a-z0-9]+\?added=1/);
  await expect(page.getByTestId("sl-added")).toHaveText("1 institution added.");
  await expect(page.getByTestId("sl-detail-band")).toContainText(name);
  const entry = page.getByTestId("sl-entry");
  await expect(entry).toHaveCount(1);
  await expect(entry).toContainText("Universitaetsklinikum Beispielstadt");
  await expect(entry.locator("td").nth(2)).toHaveText("3");
  await entry.getByTestId("sl-studies").click();
  await expect(page.locator("[data-testid=si-studypop]:popover-open").getByRole("link", { name: "NCT90000002" })).toHaveAttribute("href", "https://clinicaltrials.gov/study/NCT90000002");
  await page.keyboard.press("Escape");

  // Status and internal notes.
  await entry.getByLabel(/^Status of/).selectOption("contacted");
  await entry.getByLabel(/^Notes on/).fill("Spoke to the research office (fictional note).");
  await entry.getByRole("button", { name: "Save" }).click();
  await page.reload();
  await expect(page.getByTestId("sl-entry").getByLabel(/^Status of/)).toHaveValue("contacted");
  await expect(page.getByTestId("sl-entry").getByLabel(/^Notes on/)).toHaveValue("Spoke to the research office (fictional note).");

  // Nothing changed in the (fixed) fixture registries.
  await page.getByTestId("sl-check").click();
  await expect(page.getByTestId("sl-no-changes")).toBeVisible();

  // A site added from another search (France only) keeps that search; the first entry is still compared with its own,
  // so it is not reported as "no longer in the result".
  const listUrl = page.url().split("?")[0];
  await page.goto("/sites?condition=lung+cancer&countries=France&status=any&view=table");
  await page.getByTestId("si-row").first().getByRole("checkbox").check();
  const form2 = page.getByTestId("si-shortlist-form");
  await form2.getByLabel("Shortlist", { exact: true }).selectOption({ label: name });
  await form2.getByRole("button", { name: "Add to shortlist" }).click();
  await page.waitForURL(/\/sites\/shortlists\/[a-z0-9]+\?added=1/);
  await expect(page.getByTestId("sl-entry")).toHaveCount(2);
  await page.goto(`${listUrl}?check=1`);
  await expect(page.getByTestId("sl-no-changes")).toBeVisible();
  await page.goto(listUrl);

  // CSV with status and notes.
  const csv = await page.request.get(await page.getByTestId("sl-csv").getAttribute("href") as string);
  const text = await csv.text();
  expect(text).toContain("Internal record");
  expect(text).toContain("Contacted");
  expect(text).toContain("research office");

  // The search shows the row is on the shortlist; the list page lists it.
  await page.goto(TABLE);
  await expect(page.getByTestId("si-row").filter({ hasText: "Beispielstadt" }).getByTestId("si-on-shortlist")).toContainText(name);
  await page.goto("/sites/shortlists");
  await expect(page.getByTestId("sl-row").filter({ hasText: name })).toContainText("1 contacted");

  // Check all shortlists: this one has no changes in the fixed fixture.
  await page.getByTestId("sl-check-all").click();
  await expect(page.getByTestId("sl-checked")).toContainText("for changes");
  await expect(page.getByTestId("sl-row").filter({ hasText: name }).getByTestId("sl-row-changes")).toContainText("No changes");

  // Delete.
  await page.getByTestId("sl-row").filter({ hasText: name }).getByRole("link").click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete this shortlist" }).click();
  await page.waitForURL(/\/sites\/shortlists\?deleted=1/);
  await expect(page.getByTestId("sl-row").filter({ hasText: name })).toHaveCount(0);
});

test("the institutions table finds a name, filters by country and recruiting, ticks all, and the CSV follows", async ({ page }) => {
  await signIn(page);
  await page.goto(TABLE);
  const rows = page.getByTestId("si-row");
  await expect(rows).toHaveCount(4);
  await expect(page.getByTestId("bt-papers-confirmed").first()).toBeVisible(); // the papers have streamed in, so the page is interactive
  // Tick all on the page, and the count follows.
  await page.getByTestId("si-tick-all").check();
  await expect(page.getByTestId("si-ticked")).toHaveText("4 ticked");
  await rows.first().getByRole("checkbox").uncheck();
  await expect(page.getByTestId("si-ticked")).toHaveText("3 ticked");
  // Find by words of the name (accents and case ignored).
  await page.getByTestId("si-find").fill("universitaetsklinikum");
  await page.getByTestId("si-refine-apply").click();
  await page.waitForURL(/find=universitaetsklinikum/);
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("Beispielstadt");
  await expect(page.locator("#si-sites-h")).toContainText("1 of 4");
  const csv = await (await page.request.get((await page.getByTestId("si-csv").getAttribute("href"))!)).text();
  expect(csv).toContain('table filtered to name or city "universitaetsklinikum" (1 of 4 institutions)');
  const lines = csv.split("\n");
  expect(lines.slice(lines.findIndex((l) => l.startsWith("Institution,")) + 1).filter(Boolean)).toHaveLength(1);
  // Clearing, then one country through the table's Country filter, whose options carry the counts per country.
  await page.getByTestId("si-refine-clear").click();
  await expect(rows).toHaveCount(4);
  await expect(page.getByTestId("si-country").locator("option", { hasText: "France" })).toHaveText("France (1 institution, 2 studies)");
  await page.getByTestId("si-country").selectOption("France");
  await page.getByTestId("si-refine-apply").click();
  await page.waitForURL(/country=France/);
  for (const c of await rows.locator(".si-place").first().allTextContents()) expect(c).toContain("France");
  await expect(page.getByTestId("si-country")).toHaveValue("France");
  // Recruiting now: the table's filter keeps only institutions with a study recruiting there.
  await page.goto(TABLE);
  await expect(page.getByTestId("bt-papers-confirmed").first()).toBeVisible();
  await page.getByTestId("si-only-recruiting").check();
  await page.getByTestId("si-refine-apply").click();
  await page.waitForURL(/recruiting=1/);
  for (const n of await rows.getByTestId("si-count-recruiting").allTextContents()) expect(Number(n)).toBeGreaterThan(0);
  await expect(page.getByTestId("si-only-recruiting")).toBeChecked();
  // Study design: observational only keeps rows with observational studies; interventional only, rows with none.
  await page.goto(TABLE);
  await expect(page.getByTestId("bt-papers-confirmed").first()).toBeVisible();
  await expect(page.getByTestId("si-design").locator("option")).toHaveText(["Any design", "Observational only", "Interventional only", "Both observational and interventional"]);
  await page.getByTestId("si-design").selectOption("observational");
  await page.getByTestId("si-refine-apply").click();
  await page.waitForURL(/design=observational/);
  await expect(rows.getByTestId("si-count-observational")).toHaveCount(await rows.count());
  await page.getByTestId("si-design").selectOption("interventional");
  await page.getByTestId("si-refine-apply").click();
  await page.waitForURL(/design=interventional/);
  await expect(rows.getByTestId("si-count-observational")).toHaveCount(0); // a count of 0 is plain text
  await expect(page.getByTestId("si-design")).toHaveValue("interventional");
});

test("what is ticked is what is searched: defaults ticked, nothing ticked stops the search, empty groups shown with 0", async ({ page }) => {
  await signIn(page);
  // A new search: no registry or database to choose, only told; both study types ticked.
  await page.goto("/sites");
  const types = page.getByTestId("si-types");
  await expect(page.locator('[name="registries"]')).toHaveCount(0);
  await expect(page.getByTestId("si-what")).toHaveText("Searches ClinicalTrials.gov, EU CTIS, ISRCTN, DRKS (Germany), PubMed, PubMed Central and Europe PMC.");
  await expect(types.getByLabel("Observational")).toBeChecked();
  await expect(types.getByLabel("Interventional")).toBeChecked();
  await expect(page.getByTestId("si-form")).not.toContainText("None ticked");
  // Nothing ticked in a group: the browser stops the search and says which group needs a tick.
  await page.locator('input[name="condition"]').fill("lung cancer");
  await types.getByLabel("Observational").uncheck();
  await types.getByLabel("Interventional").uncheck();
  await page.getByTestId("si-submit").click();
  await expect(page).toHaveURL(/\/sites$/);
  expect(await types.getByLabel("Observational").evaluate((b: HTMLInputElement) => b.validationMessage)).toBe("Tick at least one study type.");
  // Ticked again: the search runs; groups with every box ticked are left out of the address (all of them).
  await types.getByLabel("Observational").check();
  await types.getByLabel("Interventional").check();
  await page.getByTestId("si-submit").click();
  await page.waitForURL(/condition=lung/);
  expect(page.url()).not.toContain("types=");
  expect(page.url()).not.toContain("registries=");
  await expect(page.getByTestId("si-row").first()).toBeVisible();
  await page.getByTestId("si-searchbox").locator(".si-searchbox-edit").first().click();
  await expect(types.getByLabel("Observational")).toBeChecked();
  await expect(types.getByLabel("Interventional")).toBeChecked();
  // One type ticked is sent as it is.
  await types.getByLabel("Interventional").uncheck();
  await page.getByTestId("si-submit").click();
  await page.waitForURL(/types=OBSERVATIONAL/);
  // A searched country without institutions stays in the table's Country filter, with 0.
  await page.goto(SEARCH + "&countries=Malta");
  await expect(page.getByTestId("si-country").locator("option", { hasText: "Malta" })).toHaveText("Malta (0 institutions, 0 studies)");
  await expect(page.getByTestId("si-country").locator("option", { hasText: "Malta" })).toHaveAttribute("disabled", "");
  // Real-world data: every country ticked unless the search names some; Clear then search is stopped; All ticks them again.
  await page.goto("/sites?mode=rwd&cat=all");
  const ov = page.getByTestId("ov-countries");
  await expect(ov.getByLabel("France", { exact: true })).toBeChecked();
  await page.getByTestId("si-presets").getByRole("button", { name: "Clear" }).click();
  await page.getByTestId("si-submit").click();
  await expect(page).toHaveURL(/cat=all$/);
  expect(await ov.getByRole("checkbox").first().evaluate((b: HTMLInputElement) => b.validationMessage)).toBe("Tick at least one country.");
  await page.getByTestId("si-preset-all").click();
  await expect(ov.getByLabel("Germany", { exact: true })).toBeChecked();
  expect(await ov.getByRole("checkbox").first().evaluate((b: HTMLInputElement) => b.validationMessage)).toBe("");
  // One source's countries are one field: nothing ticked opens it again, or the message would have nothing to stand at.
  await page.goto("/sites?mode=rwd");
  const one = page.getByTestId("rwd-countries");
  await page.getByTestId("rwd-countries-menu").click();
  await one.getByRole("button", { name: "Clear" }).click();
  await one.getByRole("button", { name: "Done" }).click();
  await expect(page.getByTestId("si-presets")).toBeHidden();
  await page.getByTestId("si-submit").click();
  await expect(page.getByTestId("si-presets")).toBeVisible();
  await expect(page).toHaveURL(/mode=rwd$/);
  // A tab whose countries come from its own copy groups them by region, like the registry search.
  await page.goto("/sites?mode=rwd&cat=ern");
  await expect(page.getByTestId("ern-countries").locator(".si-country-group p").first()).toHaveText("EU and EEA");
});

test("a topic narrows the search to studies about it; sponsor and study views of the same search", async ({ page }) => {
  await signIn(page);
  await page.goto(`${SEARCH}&topic=egfr`);
  await expect(page.getByTestId("si-topic-note")).toContainText("Topic: EGFR.");
  await expect(page.getByTestId("si-topic-note")).toContainText("2 of the 4 studies");
  await expect(page.getByTestId("si-studies")).toHaveText("2");
  await expect(page.getByTestId("si-topic")).toHaveValue("egfr");

  await page.goto(SEARCH);
  await page.getByTestId("si-views").getByRole("link", { name: "Studies" }).click();
  await expect(page.getByTestId("si-study-row")).toHaveCount(4);
  await expect(page.getByTestId("si-study-table")).toContainText("Fictional adjuvant chemotherapy trial");
  await page.getByTestId("si-views").getByRole("link", { name: "Sponsors" }).click();
  await expect(page.getByTestId("si-sponsor-row")).toHaveCount(3);
  await expect(page.getByTestId("si-sponsor-row").first()).toContainText("Example Pharma");
  await expect(page.getByTestId("si-sponsor-row").first().locator("td").nth(1)).toHaveText("2");
  await page.getByTestId("si-sponsor-row").first().getByTestId("si-sponsor-count-all").click();
  await expect(page.locator("[data-testid=si-studypop]:popover-open li")).toHaveCount(2);
  await page.keyboard.press("Escape");
  const csv = await page.request.get(`${SEARCH.replace("/sites", "/sites/export")}&view=sponsors`);
  const lines = (await csv.text()).trim().split("\n");
  expect(lines.find((l) => l.startsWith("Sponsor,"))).toBeTruthy();
  expect(lines.filter((l) => !l.startsWith("#") && !l.startsWith("\ufeff#"))).toHaveLength(4);
});

test("DRKS studies join the search: titles of older entries are not shown, contacts are never read", async ({ page }) => {
  await signIn(page);
  // The other registries' fixtures ignore the condition; DRKS is matched here, and its fictional records are about asthma.
  await page.goto("/sites?condition=asthma&countries=Germany&countries=France&status=any&view=table");
  // 3 ClinicalTrials.gov + 2 CTIS (+ the ISRCTN record, which joins NCT90000002) + 4 DRKS, one of them NCT90000003: 7 studies.
  await expect(page.getByTestId("si-registry-counts")).toContainText("3 ClinicalTrials.gov · 2 CTIS · 1 ISRCTN · 4 DRKS; 2 in more than one");
  await expect(page.getByTestId("si-studies")).toHaveText("7");
  const rows = page.getByTestId("si-row");
  // A practice only DRKS lists becomes a new row; its older entry shows its number and a link, not its title.
  const praxis = rows.filter({ hasText: "Lungenpraxis Musterburg" });
  await expect(praxis).toContainText("DRKS");
  await praxis.getByTestId("si-count-all").click();
  const prPop = page.locator("[data-testid=si-studypop]:popover-open");
  await expect(prPop.getByRole("link", { name: "DRKS00090002" })).toHaveAttribute("href", "https://drks.de/search/en/trial/DRKS00090002");
  await expect(prPop).toContainText("Title not shown (DRKS entry from before 2025");
  await page.keyboard.press("Escape");
  await expect(page.locator("main")).not.toContainText("hidden title");
  await expect(page.getByTestId("si-drks-titles")).toContainText("may be subject to copyright");
  // A CC BY entry shows its title; the multi-country study's Neustadt institute is placed in Germany (its city is in a German DRKS study).
  const neu = rows.filter({ hasText: "Klinikum Neustadt" });
  await expect(neu.getByTestId("si-count-all")).toHaveText("3");
  await neu.getByTestId("si-count-all").click();
  await expect(page.locator("[data-testid=si-studypop]:popover-open")).toContainText("Fictional asthma registry at Neustadt");
  await expect(page.locator("[data-testid=si-studypop]:popover-open")).toContainText("status of the study: recruiting ongoing");
  await page.keyboard.press("Escape");
  // The Vienna institute of the two-country study has no country in DRKS and is left out, with a note.
  await expect(page.getByTestId("si-drks-unplaced")).toContainText("1 institute record");
  await expect(page.getByTestId("si-table")).not.toContainText("Klinik Beispiel Wien");
  // DRKS's study that records NCT90000003 joins that ClinicalTrials.gov study.
  const uni = rows.filter({ hasText: "Beispielstadt" });
  await uni.getByTestId("si-count-all").click();
  await expect(page.locator("[data-testid=si-studypop]:popover-open").getByRole("link", { name: "DRKS00090003" })).toBeVisible();
  await page.keyboard.press("Escape");
  // Contact people in DRKS records are never read; summaries are never read.
  await expect(page.locator("main")).not.toContainText("Musterfrau");
  await expect(page.locator("main")).not.toContainText("example.org");
  await expect(page.locator("main")).not.toContainText("never read");
  await expect(page.getByTestId("si-attribution")).toContainText("DRKS, the German Clinical Trials Register (drks.de, run by BfArM)");
  await expect(page.getByTestId("si-attribution")).toContainText("CC BY 4.0");
  // The studies view and its CSV hide the older title too.
  await page.goto("/sites?condition=asthma&countries=Germany&countries=France&status=any&view=studies");
  await expect(page.getByTestId("si-study-row").filter({ hasText: "DRKS00090002" })).toContainText("Title not shown");
  const csv = await (await page.request.get("/sites/export?condition=asthma&countries=Germany&countries=France&status=any&view=studies")).text();
  expect(csv).toContain("DRKS00090002");
  expect(csv).not.toContain("hidden title");
  expect(csv).not.toContain("Musterfrau");
});

test("real-world data mode lists HMA-EMA catalogue sources with their own filters, and one holder's sources", async ({ page }) => {
  await signIn(page);
  // Within the mode, the source tabs keep the condition and countries.
  await page.goto("/sites?mode=rwd&cat=all&condition=lung+cancer&countries=Germany");
  await expect(page.getByTestId("ov-condition")).toHaveValue("lung cancer");
  await page.getByTestId("rwd-catalogues").getByRole("link", { name: /HMA-EMA catalogue/ }).click();
  await page.waitForURL(/mode=rwd&condition=lung\+cancer&countries=Germany$/);
  await expect(page.getByTestId("rwd-form")).toBeVisible();
  await expect(page.getByTestId("si-form")).toHaveCount(0);
  // The condition carries over; the catalogue's fictional records are matched by the tool.
  // Results come only from the last uploaded export, and the page says which.
  await expect(page.getByTestId("rwd-data-note")).toContainText("uploaded on 30 November 2026");
  await page.getByRole("button", { name: "Find data sources" }).click();
  await expect(page.getByTestId("rwd-data-note")).toContainText("The following results are per the last uploaded HMA-EMA catalogue export, which was uploaded on 30 November 2026 (3 human data sources)");
  await expect(page.getByTestId("rwd-count")).toHaveText("2");
  await expect(page.getByTestId("rwd-disease-count")).toHaveText("1");
  const rows = page.getByTestId("rwd-row");
  // Sources naming the condition first; a source without a disease focus is shown as general, with EMA's "Outdated" flag.
  await expect(rows.first()).toContainText("Beispielstadt Lung Cancer Cohort (fictional)");
  await expect(rows.first().getByTestId("rwd-match")).toHaveText("Disease focus");
  await expect(rows.first().getByTestId("rwd-cdm-cell")).toHaveText("OMOP 5.4 completed");
  await expect(rows.first().getByTestId("rwd-darwin")).toBeVisible();
  await expect(rows.first().getByTestId("rwd-ror")).toContainText("University Hospital Beispielstadt (fictional)");
  await expect(rows.first().getByRole("link", { name: "Beispielstadt Lung Cancer Cohort (fictional)" })).toHaveAttribute("href", "https://catalogues.ema.europa.eu/data-source/1000009001");
  await expect(rows.nth(1).getByTestId("rwd-match")).toHaveText("General source");
  await expect(rows.nth(1).getByTestId("rwd-outdated")).toBeVisible();
  await expect(page.getByTestId("rwd-table")).not.toContainText("Diabetes");
  await expect(page.getByTestId("rwd-attribution")).toContainText("HMA-EMA Catalogue of real-world data sources");
  // Filters: OMOP only; general sources left out.
  await page.goto("/sites?mode=rwd&go=1&condition=lung+cancer&cdm=omop");
  await expect(page.getByTestId("rwd-count")).toHaveText("1");
  await page.goto("/sites?mode=rwd&go=1&condition=lung+cancer&general=0");
  await expect(page.getByTestId("rwd-count")).toHaveText("1");
  // CSV with the source named.
  const csv = await (await page.request.get("/sites/export?mode=rwd&condition=lung+cancer")).text();
  expect(csv).toContain("Source: HMA-EMA Catalogue of real-world data sources");
  expect(csv).toContain("export uploaded on 30 November 2026");
  expect(csv).toContain("Beispielstadt Lung Cancer Cohort (fictional)");
  expect(csv).not.toContain("Diabetes");
  // One data holder's sources (the holder filter of the tab).
  await page.goto("/sites?mode=rwd&go=1&condition=lung+cancer&holder=h%3Abeispielstadt-university-hospital-fictional");
  await expect(page.getByTestId("rwd-holder-note")).toBeVisible();
  await expect(page.getByTestId("rwd-count")).toHaveText("1");
});

test("real-world data mode also searches the HDR UK Gateway's datasets, never showing contacts", async ({ page }) => {
  await signIn(page);
  await page.goto("/sites?mode=rwd&condition=lung+cancer");
  await page.getByTestId("rwd-catalogues").getByRole("link", { name: /HDR UK Gateway/ }).click();
  await page.waitForURL(/cat=hdruk/);
  await expect(page.getByTestId("hdr-form")).toBeVisible();
  await expect(page.getByTestId("rwd-form")).toHaveCount(0);
  await expect(page.getByTestId("hdr-data-note")).toContainText("read on 7 December 2026");
  await page.getByRole("button", { name: "Find datasets" }).click();
  await expect(page.getByTestId("hdr-data-note")).toContainText("The following results are per the hub's copy of the HDR UK Innovation Gateway, read on 7 December 2026 (3 active datasets)");
  // Named in the title, keywords or disease area first; then mentioned only in the description. Drafts are not listed.
  await expect(page.getByTestId("hdr-count")).toHaveText("2");
  await expect(page.getByTestId("hdr-named-count")).toHaveText("1");
  const rows = page.getByTestId("hdr-row");
  await expect(rows.first()).toContainText("Beispielstadt Thoracic Oncology Registry (fictional)");
  await expect(rows.first().getByTestId("hdr-match")).toHaveText("Names it");
  await expect(rows.first().getByTestId("hdr-std-cell")).toHaveText("OMOP; LOCAL");
  await expect(rows.first().getByTestId("hdr-ror")).toContainText("University Hospital Beispielstadt (fictional)");
  await expect(rows.first().getByRole("link", { name: "Beispielstadt Thoracic Oncology Registry (fictional)" })).toHaveAttribute("href", "https://healthdatagateway.org/en/dataset/900001");
  await expect(rows.nth(1).getByTestId("hdr-match")).toHaveText("In description");
  await expect(rows.nth(1)).toContainText("country not stated");
  await expect(page.getByTestId("hdr-no-country")).toBeAttached();
  await expect(page.getByTestId("hdr-table")).not.toContainText("Draft");
  await expect(page.getByTestId("hdr-attribution")).toContainText("HDR UK Innovation Gateway (healthdatagateway.org), Health Data Research UK");
  await expect(page.locator("main")).not.toContainText(/Mustermann|fictional\.person|@example/);
  // Filters: OMOP only; description matches left out; a country (region-only datasets are kept).
  await page.goto("/sites?mode=rwd&cat=hdruk&go=1&condition=lung+cancer&std=omop");
  await expect(page.getByTestId("hdr-count")).toHaveText("1");
  await page.goto("/sites?mode=rwd&cat=hdruk&go=1&condition=lung+cancer&desc=0");
  await expect(page.getByTestId("hdr-count")).toHaveText("1");
  await page.goto("/sites?mode=rwd&cat=hdruk&go=1&condition=lung+cancer&countries=United+Kingdom");
  await expect(page.getByTestId("hdr-count")).toHaveText("1");
  // A custodian's datasets.
  await page.goto("/sites?mode=rwd&cat=hdruk&go=1");
  await page.getByTestId("hdr-row").filter({ hasText: "Example Diabetes Audit" }).getByRole("link", { name: "Example Data Hub (fictional)" }).click();
  await expect(page.getByTestId("hdr-holder-note")).toBeVisible();
  await expect(page.getByTestId("hdr-count")).toHaveText("2");
  // CSV with the source named and no contacts.
  const csv = await (await page.request.get("/sites/export?mode=rwd&cat=hdruk&condition=lung+cancer")).text();
  expect(csv).toContain("Source: HDR UK Innovation Gateway");
  expect(csv).toContain("Beispielstadt Thoracic Oncology Registry (fictional)");
  expect(csv).not.toMatch(/Mustermann|fictional\.person|Diabetes/);
  // One custodian's datasets (the holder filter of the tab).
  await page.goto("/sites?mode=rwd&cat=hdruk&go=1&condition=lung+cancer&holder=h%3Abeispielstadt-university-hospital-fictional");
  await expect(page.getByTestId("hdr-count")).toHaveText("1");
});

test("EHDEN data partners: the list by country, and a badge where a row's ROR organisation is on it", async ({ page }) => {
  await signIn(page);
  await page.goto("/sites?mode=rwd");
  await page.getByTestId("rwd-catalogues").getByRole("link", { name: /EHDEN data partners/ }).click();
  await page.waitForURL(/cat=ehden/);
  await expect(page.getByTestId("ehden-data-note")).toContainText("The following results are per the hub's copy of EHDEN's data partner list, read on 10 December 2026 (3 partners)");
  await expect(page.getByTestId("ehden-data-note")).toContainText("does not say whose mapping is finished");
  await expect(page.getByTestId("ehden-count")).toHaveText("3");
  const rows = page.getByTestId("ehden-row");
  await expect(rows.first()).toContainText("AZ Example (fictional)");
  const uni = rows.filter({ hasText: "Beispielstadt University Hospital (fictional)" });
  await expect(uni.getByTestId("ehden-ror")).toContainText("University Hospital Beispielstadt (fictional)");
  await expect(uni).toContainText("Beispielland");
  await expect(page.getByTestId("ehden-table")).not.toContainText("Data Partner Catalogue");
  await expect(page.getByTestId("ehden-attribution")).toContainText("EHDEN Foundation, list of EHDEN data partners");
  // Filters: country and name.
  await page.goto("/sites?mode=rwd&cat=ehden&countries=Germany");
  await expect(page.getByTestId("ehden-count")).toHaveText("2");
  await page.goto("/sites?mode=rwd&cat=ehden&q=musterstadt");
  await expect(page.getByTestId("ehden-count")).toHaveText("1");
  const csv = await (await page.request.get("/sites/export?mode=rwd&cat=ehden")).text();
  expect(csv).toContain("Source: EHDEN Foundation");
  expect(csv).toContain("Beispielstadt University Hospital (fictional),Germany,Beispielland,https://uk-beispielstadt.example,https://ror.org/0example01");
  // Badges on EMA and HDR UK rows whose ROR organisation is on the list (within real-world data mode only).
  await page.goto("/sites?mode=rwd&go=1&condition=lung+cancer");
  await expect(page.getByTestId("rwd-row").first().getByTestId("si-ehden")).toContainText("EHDEN data partner");
  await page.goto("/sites?mode=rwd&cat=hdruk&go=1&condition=lung+cancer");
  await expect(page.getByTestId("hdr-row").first().getByTestId("si-ehden")).toContainText("EHDEN data partner");
});

test("the French national metadata catalogue: French spellings, holders never a person, contacts never shown", async ({ page }) => {
  await signIn(page);
  await page.goto("/sites?mode=rwd&condition=lung+cancer");
  await page.getByTestId("rwd-catalogues").getByRole("link", { name: /French national catalogue/ }).click();
  await page.waitForURL(/cat=hdhfr/);
  await expect(page.getByTestId("hdh-data-note")).toContainText("read on 12 December 2026 (3 datasets)");
  await page.getByRole("button", { name: "Find datasets" }).click();
  await expect(page.getByTestId("hdh-french")).toContainText('"cancer poumon", "cancer bronchique"');
  await expect(page.getByTestId("hdh-count")).toHaveText("2");
  await expect(page.getByTestId("hdh-named-count")).toHaveText("1");
  const rows = page.getByTestId("hdh-row");
  // A French-only title is found through the French spelling; a warehouse mentions it only in its description.
  await expect(rows.first()).toContainText("Cohorte des cancers du poumon");
  await expect(rows.first().getByTestId("hdh-match")).toHaveText("Names it");
  await expect(rows.first().getByTestId("hdh-pds")).toBeVisible();
  await expect(rows.first()).toContainText("Hôpital Universitaire Exemple (fictif)");
  await expect(rows.first().getByTestId("hdh-ror")).toContainText("University Hospital Beispielstadt (fictional)");
  await expect(rows.first().getByTestId("hdh-pop-cell")).toContainText("3,200 individuals");
  await expect(rows.first().getByRole("link", { name: /Cohorte des cancers du poumon/ })).toHaveAttribute("href", "https://catalogue-metadonnees.health-data-hub.fr/datasets/fx-1");
  await expect(rows.nth(1).getByTestId("hdh-match")).toHaveText("In description");
  // The holder is the publisher, never the person named as creator.
  await expect(rows.nth(1)).toContainText("Groupe Hospitalier Exemple (fictif)");
  await expect(page.locator("main")).not.toContainText(/Jean Exemple|jean\.exemple|example\.org/);
  await expect(page.getByTestId("hdh-attribution")).toContainText("Health Data Hub, Catalogue national de métadonnées");
  await expect(page.getByTestId("hdh-attribution")).toContainText("https://catalogue-metadonnees.health-data-hub.fr/");
  // Stroke through "AVC"; a person with a title is not shown as the holder.
  await page.goto("/sites?mode=rwd&cat=hdhfr&go=1&condition=stroke");
  await expect(page.getByTestId("hdh-count")).toHaveText("1");
  await expect(page.getByTestId("hdh-table")).toContainText("CHU Exemple (fictif)");
  await expect(page.getByTestId("hdh-table")).not.toContainText("Pr Exemple");
  await page.goto("/sites?mode=rwd&cat=hdhfr&go=1&condition=lung+cancer&desc=0");
  await expect(page.getByTestId("hdh-count")).toHaveText("1");
  const csv = await (await page.request.get("/sites/export?mode=rwd&cat=hdhfr&condition=lung+cancer")).text();
  expect(csv).toContain("Source: Health Data Hub, Catalogue national de métadonnées");
  expect(csv).toContain("also in French: cancer poumon");
  expect(csv).not.toMatch(/Jean Exemple|example\.org|Pr Exemple/);
});

test("BBMRI-ERIC Directory: collections by diagnosis code, commercial collaboration, people never shown", async ({ page }) => {
  await signIn(page);
  await page.goto("/sites?mode=rwd&condition=lung+cancer");
  await page.getByTestId("rwd-catalogues").getByRole("link", { name: /BBMRI-ERIC Directory/ }).click();
  await page.waitForURL(/cat=bbmri/);
  await expect(page.getByTestId("bbmri-data-note")).toContainText("read on 13 December 2026 (3 active collections in 1 biobanks)");
  await page.getByRole("button", { name: "Find collections" }).click();
  await expect(page.getByTestId("bbmri-icd")).toContainText("ICD-10 category C34");
  // The withdrawn collection is left out; the collection with the condition in its name comes first.
  await expect(page.getByTestId("bbmri-count")).toHaveText("2");
  const rows = page.getByTestId("bbmri-row");
  await expect(rows.first()).toContainText("Lung Tumour Collection (fictional)");
  await expect(rows.first().getByTestId("bbmri-match")).toHaveText("Names it");
  await expect(rows.first().getByTestId("bbmri-icd-cell")).toHaveText("C34.1");
  await expect(rows.first().getByTestId("bbmri-commercial-cell")).toContainText("yes");
  await expect(rows.first().getByTestId("bbmri-size-cell")).toContainText("2,400 samples");
  await expect(rows.first().getByTestId("bbmri-ror")).toContainText("University Hospital Beispielstadt (fictional)");
  await expect(rows.nth(1).getByTestId("bbmri-match")).toHaveText("Lists it (1 of 2 diagnoses)");
  await expect(rows.nth(1).getByTestId("bbmri-commercial-cell")).toContainText("no");
  // ICD-10 labels and people are never shown.
  await expect(page.locator("main")).not.toContainText(/Malignant neoplasm|Mustermann|example\.org/);
  await expect(page.getByTestId("bbmri-attribution")).toContainText("BBMRI-ERIC Directory (directory.bbmri-eric.eu)");
  // Only collections open to commercial collaboration.
  await page.goto("/sites?mode=rwd&cat=bbmri&go=1&condition=lung+cancer&commercial=1");
  await expect(page.getByTestId("bbmri-count")).toHaveText("1");
  const csv = await (await page.request.get("/sites/export?mode=rwd&cat=bbmri&condition=lung+cancer")).text();
  expect(csv).toContain("Source: BBMRI-ERIC Directory");
  expect(csv).toContain("Lung Tumour Collection (fictional)");
  expect(csv).not.toMatch(/Malignant neoplasm|Mustermann|example\.org|Withdrawn/);
  // One biobank's collections naming the condition (the biobank filter of the tab).
  await page.goto("/sites?mode=rwd&cat=bbmri&go=1&condition=lung+cancer&biobank=bbmri-eric%3AID%3ADE_BSX");
  await expect(page.getByTestId("bbmri-biobank-note")).toBeVisible();
  await expect(page.getByTestId("bbmri-count")).toHaveText("2");
});

test("European Reference Networks: member hospitals by network, one hospital, badges on ERDRI rows", async ({ page }) => {
  await signIn(page);
  await page.goto("/sites?mode=rwd");
  await page.getByTestId("rwd-catalogues").getByRole("link", { name: /European Reference Networks/ }).click();
  await page.waitForURL(/cat=ern/);
  await expect(page.getByTestId("ern-data-note")).toContainText("read on 14 December 2026 (3 hospitals in 3 networks)");
  // The ended membership is left out; the hospital in two networks comes first.
  await expect(page.getByTestId("ern-count")).toHaveText("3");
  const rows = page.getByTestId("ern-row");
  await expect(rows.first()).toContainText("Universitätsklinikum Beispielstadt (fictional)");
  await expect(rows.first()).toContainText("Beispielstadt, Germany");
  await expect(rows.first().getByTestId("ern-networks-cell")).toContainText("EURACAN Adult Cancers · Full member · coordinates the network");
  await expect(rows.first().getByTestId("ern-ror")).toContainText("University Hospital Beispielstadt (fictional)");
  await expect(page.locator("main")).not.toContainText(/Mustermann|example\.org|Ended Member/);
  await expect(page.getByTestId("ern-attribution")).toContainText("European Commission, European Reference Networks search tool");
  // Filters: network, full members only, country.
  await page.goto("/sites?mode=rwd&cat=ern&networks=PaedCAN");
  await expect(page.getByTestId("ern-count")).toHaveText("1");
  await page.goto("/sites?mode=rwd&cat=ern&networks=PaedCAN&full=1");
  await expect(page.getByTestId("ern-count")).toHaveText("0");
  await page.goto("/sites?mode=rwd&cat=ern&networks=ERN-LUNG&countries=Germany");
  await expect(page.getByTestId("ern-count")).toHaveText("2");
  await expect(page.getByTestId("ern-row").filter({ hasText: "Beispielstadt" }).getByTestId("ern-networks-cell")).toContainText("Also in 1 other network");
  const csv = await (await page.request.get("/sites/export?mode=rwd&cat=ern&networks=EURACAN")).text();
  expect(csv).toContain("Source: European Commission, European Reference Networks search tool");
  expect(csv).toContain("Universitätsklinikum Beispielstadt (fictional),Germany,Beispielstadt,https://www.uk-beispielstadt.example/,EURACAN (Adult Cancers),EURACAN: Full member,EURACAN,,https://ror.org/0example01");
  expect(csv).not.toMatch(/Mustermann|example\.org/);
  // One hospital (the hospital filter of the tab).
  await page.goto("/sites?mode=rwd&cat=ern&go=1&hospital=n%3A901");
  await expect(page.getByTestId("ern-hospital-note")).toBeVisible();
  await expect(page.getByTestId("ern-count")).toHaveText("1");
});

test("ERDRI: rare disease registries by Orphanet disease, holders and people never shown", async ({ page }) => {
  await signIn(page);
  await page.goto("/sites?mode=rwd&condition=cystic+fibrosis");
  await page.getByTestId("rwd-catalogues").getByRole("link", { name: /ERDRI/ }).click();
  await page.waitForURL(/cat=erdri/);
  await expect(page.getByTestId("erdri-data-note")).toContainText("read on 14 December 2026 (3 registries)");
  await page.getByRole("button", { name: "Find registries" }).click();
  // The withdrawn registry is left out; the dedicated registry comes before the broad one.
  await expect(page.getByTestId("erdri-count")).toHaveText("2");
  const rows = page.getByTestId("erdri-row");
  await expect(rows.first()).toContainText("Beispielstadt Cystic Fibrosis Registry (fictional)");
  await expect(rows.first().getByTestId("erdri-match")).toHaveText("Rare disease listed (1 of 1 Orphanet disease)");
  await expect(rows.first()).toContainText("Cystic fibrosis (ORPHA:586)");
  await expect(rows.first().getByTestId("erdri-cases-cell")).toContainText("1,200");
  await expect(rows.first().getByTestId("erdri-ern-cell")).toContainText("ERN-LUNG");
  await expect(rows.first().getByTestId("erdri-ror")).toContainText("University Hospital Beispielstadt (fictional)");
  await expect(rows.first().getByTestId("si-ern")).toContainText("ERN member");
  await expect(rows.nth(1).getByTestId("erdri-match")).toHaveText("Broad registry: lists it (1 of 60 Orphanet diseases)");
  await expect(page.locator("main")).not.toContainText(/Mustermann|example\.org|\+49|Beispielweg|Withdrawn/);
  await expect(page.getByTestId("erdri-attribution")).toContainText("ERDRI.dor, European Directory of Registries on rare diseases");
  // Broad registries left out; by Orphacode; ERN members only.
  await page.goto("/sites?mode=rwd&cat=erdri&go=1&condition=cystic+fibrosis&broad=0");
  await expect(page.getByTestId("erdri-count")).toHaveText("1");
  await page.goto("/sites?mode=rwd&cat=erdri&go=1&condition=ORPHA:3394");
  await expect(page.getByTestId("erdri-count")).toHaveText("1");
  await page.goto("/sites?mode=rwd&cat=erdri&go=1&ern=1");
  await expect(page.getByTestId("erdri-count")).toHaveText("2");
  const csv = await (await page.request.get("/sites/export?mode=rwd&cat=erdri&condition=cystic+fibrosis")).text();
  expect(csv).toContain("Source: ERDRI.dor");
  expect(csv).toContain("ORPHA:586 Cystic fibrosis");
  expect(csv).not.toMatch(/Mustermann|example\.org|\+49|Beispielweg/);
});

test("Health-RI catalogue: Dutch spellings, organisations only, people named as publishers never shown", async ({ page }) => {
  await signIn(page);
  await page.goto("/sites?mode=rwd&condition=lung+cancer");
  await page.getByTestId("rwd-catalogues").getByRole("link", { name: /Health-RI catalogue/ }).click();
  await page.waitForURL(/cat=hri/);
  await expect(page.getByTestId("hri-data-note")).toContainText("read on 15 December 2026 (4 datasets)");
  await page.getByRole("button", { name: "Find datasets" }).click();
  await expect(page.getByTestId("hri-dutch")).toContainText('"longkanker"');
  // Named in the title, named by the Dutch spelling, then the description-only match.
  await expect(page.getByTestId("hri-count")).toHaveText("3");
  await expect(page.getByTestId("hri-named-count")).toHaveText("2");
  const rows = page.getByTestId("hri-row");
  await expect(rows.first()).toContainText("Beispielstadt lung cancer cohort (fictional)");
  await expect(rows.first().getByTestId("hri-ror")).toContainText("University Hospital Beispielstadt (fictional)");
  await expect(rows.first().getByTestId("hri-pop-cell")).toHaveText("4,200");
  await expect(rows.nth(1)).toContainText("Voorbeeldcohort longkanker (fictief)");
  await expect(rows.nth(1)).toContainText("Example Cardiovascular Alliance (ECA)");
  await expect(rows.nth(2).getByTestId("hri-match")).toHaveText("In description");
  await expect(rows.nth(2).getByTestId("hri-no-holder")).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/Jan Voorbeeld|Anna de Vries|example\.org|personen/);
  await expect(page.getByTestId("hri-attribution")).toContainText("Health-RI, national health data catalogue of the Netherlands");
  await expect(rows.first().getByRole("link", { name: /Beispielstadt lung cancer cohort/ })).toHaveAttribute("href", "https://catalogus.healthdata.nl/datasets/22222222-aaaa-4bbb-8ccc-000000000001");
  // Filters: description matches left out; access rights.
  await page.goto("/sites?mode=rwd&cat=hri&go=1&condition=lung+cancer&desc=0");
  await expect(page.getByTestId("hri-count")).toHaveText("2");
  await page.goto("/sites?mode=rwd&cat=hri&go=1&access=Public");
  await expect(page.getByTestId("hri-count")).toHaveText("1");
  await expect(page.locator("main")).not.toContainText("Anna de Vries");
  const csv = await (await page.request.get("/sites/export?mode=rwd&cat=hri&condition=lung+cancer")).text();
  expect(csv).toContain("Source: Health-RI, national health data catalogue of the Netherlands");
  expect(csv).toContain("also in Dutch: longkanker");
  expect(csv).toContain("Not named (a person is listed)");
  expect(csv).not.toMatch(/Jan Voorbeeld|Anna de Vries|example\.org|personen/);
  // One holder's datasets (the holder filter of the tab).
  await page.goto("/sites?mode=rwd&cat=hri&go=1&condition=lung+cancer&holder=n%3Auniversitaetsklinikum-beispielstadt-fictional");
  await expect(page.getByTestId("hri-holder-note")).toBeVisible();
  await expect(page.getByTestId("hri-count")).toHaveText("1");
});

test("Claims and administrative data: EMA claims-type sources and the curated list by country, quoted with their pages", async ({ page }) => {
  await signIn(page);
  await page.goto("/sites?mode=rwd&cat=claims&condition=lung+cancer&countries=Germany");
  await expect(page.getByTestId("claims-count")).toHaveText("2");
  await expect(page.getByTestId("claims-data-note")).toContainText("lung cancer is not checked here");
  const rows = page.getByTestId("claims-row");
  // A curated entry that names its catalogue record is one row with both.
  await expect(rows.first()).toContainText("Musterland Hospital EHR Database (fictional)");
  await expect(rows.first().getByTestId("claims-ema")).toHaveText("EMA catalogue (outdated)");
  await expect(rows.first().getByTestId("claims-curated")).toHaveText("Curated list · Health insurance funds");
  const de = rows.filter({ hasText: "Beispiel-Abrechnungsdatenzentrum" });
  await expect(de.getByTestId("claims-ema")).toHaveCount(0);
  await expect(de.getByTestId("claims-access")).toHaveText("Access Researchers submit an application to the example office. (our translation)");
  await de.getByTestId("claims-statements").locator("summary").click();
  await expect(de.getByTestId("claims-statements")).toContainText("Die Daten umfassen die Abrechnungsdaten aller Versicherten im Beispielland.");
  await expect(de.getByTestId("claims-statements")).toContainText("Our translation: The data comprise the claims data of everyone insured in the example country.");
  await page.goto("/sites?mode=rwd&cat=claims&countries=France");
  await expect(page.getByTestId("claims-count")).toHaveText("1");
  await page.goto("/sites?mode=rwd&cat=claims&countries=Germany&src=ema");
  await expect(page.getByTestId("claims-count")).toHaveText("1");
  // The EMA tab's type filter keeps the catalogue's type name whole, comma included.
  await page.goto("/sites?mode=rwd&go=1&rtypes=Administrative+healthcare+records+%28e.g.%2C+claims%29");
  await expect(page.getByTestId("rwd-count")).toHaveText("1");
  const csv = await (await page.request.get("/sites/export?mode=rwd&cat=claims&countries=Germany")).text();
  expect(csv).toContain("Search: countries Germany, the curated list and the EMA catalogue, EMA catalogue export uploaded on");
  expect(csv).toContain("[our translation: Researchers submit an application to the example office.] (https://claims-de.example/antrag)");
  // The overview lists them on their own card, never as evidence for the condition.
  await page.goto("/sites?mode=rwd&cat=all&go=1&condition=lung+cancer&countries=Germany&view=sources");
  const card = page.locator("[data-testid=ov-card][data-source=claims]");
  await expect(card.getByTestId("ov-card-count")).toHaveText("2");
  await expect(card.getByTestId("ov-refs")).toContainText("Musterland Hospital EHR Database (fictional)");
  await expect(card).toContainText("Not counted as evidence for the institutions.");
  // The summary does not repeat what the card says.
  await expect(page.getByTestId("ov-points")).not.toContainText("claims");
  await card.getByTestId("ov-card-link").click();
  await page.waitForURL(/cat=claims&go=1&condition=lung\+cancer&countries=Germany/);
  await expect(page.getByTestId("claims-count")).toHaveText("2");
});

test("All sources overview: one search, each source's own count and link, institutions combined through ROR", async ({ page }) => {
  await signIn(page);
  await page.goto("/sites?mode=rwd&cat=all");
  await expect(page.getByTestId("ov-intro")).toContainText("Sources searched");
  await page.getByTestId("ov-condition").fill("lung cancer");
  // Every country starts ticked: clear them, then tick the four.
  await page.getByTestId("si-presets").getByRole("button", { name: "Clear" }).click();
  for (const c of ["Germany", "France", "United Kingdom", "Netherlands"]) await page.getByTestId("ov-countries").getByLabel(c, { exact: true }).check();
  await page.getByRole("button", { name: "Search all sources" }).click();
  await page.waitForURL(/cat=all.*go=1/);
  await expect(page.getByTestId("ov-headline")).toHaveText(
    "5 data sources and datasets, 2 real-world studies, 2 sample collections and 0 rare disease registries name or list it.",
  );
  // All names of the disease are looked for, whichever was typed.
  await expect(page.getByTestId("names-looked")).toContainText("Looked for: lung cancer, lung carcinoma.");
  // Each card's count equals its tab with the same search, which its link opens. The cards are the second view.
  await page.getByTestId("si-views").getByRole("link", { name: "By source" }).click();
  await page.waitForURL(/view=sources/);
  const card = (id: string) => page.locator(`[data-testid=ov-card][data-source=${id}]`);
  await expect(card("bbmri").getByTestId("ov-card-count")).toHaveText("2");
  await expect(card("ern").getByTestId("ov-card-count")).toHaveText("3");
  await expect(card("hri").getByTestId("ov-kinds")).toContainText("1 · In description only");
  await card("bbmri").getByTestId("ov-card-link").click();
  await page.waitForURL(/cat=bbmri&go=1&condition=lung\+cancer&countries=Germany&countries=France/);
  await expect(page.getByTestId("bbmri-count")).toHaveText("2");
  await page.goBack();
  // A national catalogue whose country is not chosen is not searched, and says so.
  await page.goto("/sites?mode=rwd&cat=all&go=1&condition=lung+cancer&countries=Germany&view=sources");
  await expect(page.locator("[data-testid=ov-card][data-source=hri]")).toHaveCount(0);
  await expect(page.getByTestId("ov-off")).toContainText("Not searched, because their country is not chosen:");
  await expect(page.getByTestId("ov-off")).toContainText("Health-RI catalogue (Netherlands)");
  // The card says it; the summary does not say it again.
  await expect(page.getByTestId("ov-summary")).not.toContainText("Not searched");
  // Institutions: the fictional university hospital's records from several sources in one row, with its badges.
  await page.goto("/sites?mode=rwd&cat=all&go=1&condition=lung+cancer&countries=Germany&countries=France&countries=United+Kingdom&countries=Netherlands");
  const top = page.getByTestId("ov-row").first();
  await expect(top).toContainText("University Hospital Beispielstadt (fictional)");
  await expect(top.getByTestId("ov-source-count")).toHaveText("6");
  await expect(top.getByTestId("si-ern")).toBeVisible();
  await expect(top.getByTestId("si-ehden")).toBeVisible();
  // Data it holds and studies it conducted stand side by side, never added up; each number opens its records.
  await expect(top.getByTestId("ov-count-held")).toHaveText("6");
  await expect(top.getByTestId("ov-count-conducted")).toHaveText("1");
  await top.locator("[data-testid=ov-ev][data-source=bbmri]").getByRole("button").first().click();
  await expect(top.locator("[data-testid=ov-ev][data-source=bbmri] li")).toHaveCount(2);
  await expect(top.locator("[data-testid=ov-ev][data-source=bbmri]")).toContainText("Lung Tumour Collection (fictional)");
  await page.keyboard.press("Escape");
  // It is on the map, at the city of its ROR organisation, with its card beside it; the filter is one for map and table.
  await expect(page.getByTestId("sm-card")).toContainText("University Hospital Beispielstadt (fictional)");
  await expect(page.getByTestId("sm-card")).toContainText("Beispielstadt, Germany");
  // Its box opens each source's own list of it.
  await top.getByTestId("ov-inst-info-i").click();
  await top.locator("[data-testid=ov-open][data-source=bbmri]").getByRole("link").click();
  await page.waitForURL(/cat=bbmri.*biobank=bbmri-eric%3AID%3ADE_BSX/);
  await expect(page.getByTestId("bbmri-count")).toHaveText("2");
  await page.goBack();
  // A zero has no bar.
  await expect(page.getByTestId("ov-row").filter({ hasText: "Example Cardiovascular Alliance (ECA)" }).locator(".bt-right .bt-bar")).toHaveCount(0);
  // A CRO that only conducted a study is marked, and can be left out.
  await expect(page.getByTestId("ov-row").filter({ hasText: "Example CRO (fictional)" }).getByTestId("ov-studies-only")).toHaveCount(1);
  await page.goto("/sites?mode=rwd&cat=all&go=1&condition=lung+cancer&countries=Germany&countries=France&countries=United+Kingdom&countries=Netherlands&holders=1");
  await expect(page.getByTestId("ov-row").filter({ hasText: "Example CRO (fictional)" })).toHaveCount(0);
  // People never appear; the CSV has the institution table and every source line.
  await expect(page.locator("main")).not.toContainText(/Jan Voorbeeld|Anna de Vries|Mustermann|example\.org/);
  const csv = await (await page.request.get("/sites/export?mode=rwd&cat=all&condition=lung+cancer&countries=Germany&countries=France&countries=United+Kingdom&countries=Netherlands")).text();
  expect(csv).toContain("Search: condition: lung cancer (looked for: lung cancer, lung carcinoma); countries: Germany, France, United Kingdom, Netherlands; strong matches counted");
  expect(csv).toContain("Source: Health-RI, national health data catalogue of the Netherlands");
  expect(csv).toMatch(/University Hospital Beispielstadt \(fictional\),https:\/\/ror\.org\/0example01,Beispielstadt,/);
  expect(csv).not.toMatch(/Jan Voorbeeld|Anna de Vries|Mustermann|example\.org/);
  // Isolated from the registry search: no link to it.
  await expect(page.getByTestId("ov-registries")).toHaveCount(0);
});

test("searching is quicker to read: the search folds into one line, quick picks tick boxes, grouped tabs, filters on the overview table", async ({ page }) => {
  await signIn(page);
  // Before a search the form is open; quick picks tick the boxes without searching.
  await page.goto("/sites?mode=rwd&cat=all");
  const box = page.getByTestId("si-searchbox");
  await expect(box).toHaveAttribute("open", "");
  await page.getByTestId("ov-condition").fill("lung cancer");
  // The same form as in "Studies and sites": the countries stand open, and say how many are ticked.
  const countries = page.getByTestId("ov-countries").locator("legend");
  await expect(countries).toHaveText("Countries (all 42)");
  await page.getByTestId("si-presets").getByRole("button", { name: "DACH" }).click();
  await expect(page.getByTestId("ov-countries").getByLabel("Germany", { exact: true })).toBeChecked();
  await expect(page.getByTestId("ov-countries").getByLabel("Switzerland", { exact: true })).toBeChecked();
  await expect(page.getByTestId("ov-countries").getByLabel("France", { exact: true })).not.toBeChecked();
  await expect(page).toHaveURL(/cat=all$/);
  await page.getByTestId("si-presets").getByRole("button", { name: "Clear" }).click();
  await expect(page.getByTestId("ov-countries").getByLabel("Germany", { exact: true })).not.toBeChecked();
  // Every source can be searched on its own, from the same page.
  await expect(page.getByTestId("rwd-catalogues").getByRole("group", { name: "Biobanks and registries" })).toContainText("BBMRI-ERIC Directory");
  // After a search it folds into one line; "Edit search" opens it again.
  await page.goto("/sites?mode=rwd&cat=all&go=1&condition=lung+cancer&countries=Germany&countries=France&countries=United+Kingdom&countries=Netherlands");
  await expect(box).not.toHaveAttribute("open", "");
  await expect(box.locator("summary").first()).toContainText("Lung cancer 4 countries");
  await box.locator("summary").first().click();
  await expect(page.getByTestId("ov-condition")).toBeVisible();
  // It lies over the results: a click elsewhere puts it away.
  await page.mouse.click(1400, 700);
  await expect(page.getByTestId("ov-condition")).toBeHidden();
  // The sources are views in their groups, and keep the search.
  await page.getByTestId("si-views").getByRole("link", { name: "Biobanks and registries" }).click();
  await page.waitForURL(/cat=bbmri/);
  await expect(page.getByTestId("bbmri-count")).toHaveText("2");
  await expect(page.getByTestId("rwd-catalogues")).toContainText("ERDRI");
  await page.getByTestId("si-views").getByRole("link", { name: "Networks and partners" }).click();
  await page.waitForURL(/cat=ern/);
  // A list without a condition carries the search back, also when it was opened from its card.
  await page.getByTestId("si-views").getByRole("link", { name: "By source" }).click();
  await page.locator("[data-testid=ov-card][data-source=ern]").getByTestId("ov-card-link").click();
  await page.waitForURL(/cat=ern&go=1&condition=lung\+cancer/);
  await page.getByTestId("si-views").getByRole("link", { name: "Institutions" }).click();
  await page.waitForURL(/condition=lung\+cancer.*cat=all&go=1/);
  await expect(page.getByTestId("ov-row")).toHaveCount(3);
  // Opened on its own it is no search yet: the other tabs open their form instead of searching everything.
  await page.goto("/sites?mode=rwd&cat=ern");
  await page.getByTestId("si-views").getByRole("link", { name: "Institutions" }).click();
  await expect(page.getByRole("heading", { name: "Who holds real-world data on this disease?" })).toBeVisible();
  // What only one source knows does not stop the others: an Orphanet code goes on as the disease's name, a place that is no country stays behind.
  await page.goto("/sites?mode=rwd&view=studies&go=1&condition=lung+cancer&countries=European+Union&countries=Germany");
  await page.getByTestId("si-views").getByRole("link", { name: "Institutions" }).click();
  await page.waitForURL(/cat=all/);
  await expect(page.getByTestId("si-error")).toHaveCount(0);
  await expect(page.getByTestId("si-searchbox").locator("summary").first()).toContainText("Lung cancer Germany");
  // The overview table's own filters, and the CSV follows them.
  await page.goto("/sites?mode=rwd&cat=all&go=1&condition=lung+cancer&countries=Germany&countries=France&countries=United+Kingdom&countries=Netherlands&src=emaStudies");
  await expect(page.getByTestId("ov-shown")).toHaveText("2 of 3 institutions");
  await page.goto("/sites?mode=rwd&cat=all&go=1&condition=lung+cancer&countries=Germany&countries=France&countries=United+Kingdom&countries=Netherlands&find=alliance");
  await expect(page.getByTestId("ov-row")).toHaveCount(1);
  await expect(page.getByTestId("ov-row")).toContainText("Example Cardiovascular Alliance (ECA)");
  const csv = await (await page.request.get("/sites/export?mode=rwd&cat=all&condition=lung+cancer&countries=Germany&countries=France&countries=United+Kingdom&countries=Netherlands&find=alliance")).text();
  expect(csv).toContain("Example Cardiovascular Alliance (ECA)");
  expect(csv).not.toContain("Example CRO");
});

test("real-world data institutions go on shortlists from the overview, with their records per source and a check for changes", async ({ page }) => {
  await signIn(page);
  const overview = "/sites?mode=rwd&cat=all&go=1&condition=lung+cancer&countries=Germany&countries=France&countries=United+Kingdom&countries=Netherlands";
  await page.goto(overview);
  const form = page.getByTestId("ov-shortlist-form");
  await form.getByRole("checkbox", { name: "Pick University Hospital Beispielstadt (fictional)" }).check();
  await form.getByRole("checkbox", { name: "Pick Example Cardiovascular Alliance (ECA)" }).check();
  await form.getByLabel("Shortlist", { exact: true }).selectOption("new");
  await form.getByLabel("Name of a new shortlist").fill("E2E RWD lung cancer");
  await form.getByRole("button", { name: "Add to shortlist" }).click();
  await page.waitForURL(/\/sites\/shortlists\/[^/?]+\?added=2/);
  await expect(page.getByTestId("sl-added")).toContainText("2 institutions added.");
  const rows = page.getByTestId("sl-rwd-entry");
  await expect(rows).toHaveCount(2);
  const uni = rows.filter({ hasText: "University Hospital Beispielstadt (fictional)" });
  await expect(uni.getByTestId("sl-rwd-records")).toHaveText("7");
  for (const line of ["EMA data sources: 1", "EMA studies: 1", "HDR UK: 1", "French catalogue: 1", "Health-RI: 1", "BBMRI-ERIC: 2"]) await expect(uni).toContainText(line);
  await expect(uni).toContainText("ERN-LUNG, EURACAN");
  await expect(uni).toContainText("EHDEN data partner");
  await expect(page.getByTestId("sl-entries")).toHaveCount(0);
  await expect(page.getByTestId("sl-rwd-search")).toHaveAttribute("href", /mode=rwd&cat=all&go=1&condition=lung\+cancer/);
  // Status and notes work as for registry institutions.
  await uni.getByLabel("Status of University Hospital Beispielstadt (fictional)").selectOption("contacted");
  await uni.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("sl-rwd-entry").filter({ hasText: "University Hospital Beispielstadt" }).getByLabel(/^Status of/)).toHaveValue("contacted");
  // Nothing changed since adding.
  await page.getByTestId("sl-check").click();
  await expect(page.getByTestId("sl-no-changes")).toBeVisible();
  // The CSV has a section for real-world data institutions.
  const href = await page.getByTestId("sl-csv").getAttribute("href");
  const csv = await (await page.request.get(href!)).text();
  expect(csv).toContain("# Real-world data institutions (from the All sources overview)");
  expect(csv).toMatch(/University Hospital Beispielstadt \(fictional\),Beispielstadt,Germany,https:\/\/ror\.org\/0example01,Contacted,,7,/);
  // Back on the overview, both rows say they are on the shortlist; adding again adds nothing.
  await page.goto(overview);
  await expect(page.getByTestId("ov-row").filter({ hasText: "Example Cardiovascular Alliance" }).getByTestId("ov-on-shortlist")).toContainText("E2E RWD lung cancer");
  const again = page.getByTestId("ov-shortlist-form");
  await again.getByRole("checkbox", { name: "Pick Example Cardiovascular Alliance (ECA)" }).check();
  await again.getByLabel("Shortlist", { exact: true }).selectOption({ label: "E2E RWD lung cancer" });
  await again.getByRole("button", { name: "Add to shortlist" }).click();
  await expect(page.getByTestId("sl-added")).toContainText("already on the shortlist");
  // The bar stands there only while something is ticked; sent with nothing all the same, it says so and keeps the search.
  await page.goto(overview);
  const bar = page.getByTestId("ov-shortlist-form").getByRole("button", { name: "Add to shortlist" });
  await expect(page.getByTestId("ov-shortlist-form")).toBeVisible();
  await expect(bar).toBeHidden();
  // Sent by script, faster than anyone clicks: a form sent before the page's own script runs is refused by the server.
  await page.waitForLoadState("networkidle");
  await page.getByTestId("ov-shortlist-form").evaluate((f: HTMLFormElement) => f.requestSubmit());
  await expect(page.getByTestId("ov-shortlist-form")).toContainText("Tick at least one institution.");
  await expect(page.getByTestId("ov-headline")).toBeVisible();
});

test("Admin uploads: one page for every file; admins only; the EMA exports are read, wrong files refused", async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole("link", { name: "Admin", exact: true })).toHaveCount(0);
  await page.goto("/admin/uploads");
  await expect(page.getByTestId("au-band")).toHaveCount(0);
  await page.goto("/sites?mode=rwd");
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  await page.context().clearCookies();
  await signIn(page, "admin");
  await page.getByRole("link", { name: "Admin", exact: true }).click();
  await page.waitForURL(/\/admin\/uploads$/);
  await expect(page.getByTestId("admin-tabs")).toBeVisible();
  for (const id of ["partners-direct", "partners-network", "partners-members", "ema-sources", "ema-studies"]) await expect(page.getByTestId(`au-${id}`)).toBeVisible();
  await expect(page.getByTestId("au-ema-sources")).toContainText("contact name and email columns are never read");

  await adminUpload(page, "ema-sources", { name: "rwd-catalogues-data-source-human-export-public.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: fictionalEmaExport() });
  await expect(page.getByTestId("au-result-ema-sources")).toContainText("Loaded 2 human data sources");
  await expect(page.getByTestId("au-status-ema-sources")).toContainText("✓ 2 data sources");
  // Something else is refused with a reason, in its own card.
  await adminUpload(page, "ema-sources", { name: "other.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("not a workbook") });
  await expect(page.getByTestId("au-result-ema-sources")).toContainText("could not be read");
  await adminUpload(page, "ema-sources", { name: "export.csv", mimeType: "text/csv", buffer: Buffer.from("a,b") });
  await expect(page.getByTestId("au-result-ema-sources")).toContainText("This box takes .xlsx files");
  const csv = fictionalStudyCsv([{ Title: "Uploaded study (fictional)", "Study ID": "990001", "EU PAS number": "EUPAS990001", "Study status": "Planned" }]);
  await adminUpload(page, "ema-studies", { name: "export-data.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.getByTestId("au-result-ema-studies")).toContainText("Loaded 1 studies");

  // The other pages point here instead of uploading.
  await page.goto("/sites?mode=rwd");
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  await page.goto("/partners");
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  await expect(page.getByTestId("dp-upload-link")).toHaveAttribute("href", /\/admin\/uploads/);
  await page.goto("/admin/users");
  await expect(page.getByTestId("admin-tabs").getByRole("link", { name: "Uploads" })).toBeVisible();
});

test("HMA-EMA catalogue studies: who ran real-world studies on which data, never the contacts", async ({ page }) => {
  await signIn(page);
  await page.goto("/sites?mode=rwd&condition=lung+cancer");
  await page.getByTestId("rwd-catalogues").getByRole("link", { name: /HMA-EMA studies/ }).click();
  await page.waitForURL(/view=studies/);
  await expect(page.getByTestId("study-data-note")).toContainText("The following results are per the last uploaded HMA-EMA catalogue study export, which was uploaded on 1 December 2026 (3 studies)");
  await page.getByRole("button", { name: "Find studies" }).click();
  await expect(page.getByTestId("study-count")).toHaveText("2");
  const rows = page.getByTestId("study-row");
  // The latest start first.
  await expect(rows.first()).toContainText("Treatment patterns in lung cancer, Beispielstadt (fictional)");
  await expect(rows.first().getByRole("link", { name: /Treatment patterns/ })).toHaveAttribute("href", "https://catalogues.ema.europa.eu/study/910001");
  await expect(rows.first().getByTestId("study-inst-cell")).toContainText("Beispielstadt University Hospital (fictional)");
  await expect(rows.first()).toContainText("6 (not named)");
  await expect(rows.first()).toContainText("Example Pharma (fictional)");
  await expect(page.getByTestId("study-datasources")).toContainText("Beispielstadt Lung Cancer Cohort (fictional) (2 studies)");
  // A data source named on a study opens that data source (not a list of studies); one not in the data-source export is not linked.
  await expect(page.getByTestId("study-table").getByRole("link", { name: "Musterland EHR (fictional)" })).toHaveCount(0);
  await rows.first().getByTestId("study-ds-link").filter({ hasText: "Beispielstadt Lung Cancer Cohort (fictional)" }).click();
  await page.waitForURL(/mode=rwd.*source=1000009001/);
  await expect(page.getByTestId("rwd-source-note")).toContainText("Showing one data source");
  await expect(page.getByTestId("rwd-count")).toHaveText("1");
  await expect(page.getByTestId("rwd-row").first()).toContainText("Beispielstadt Lung Cancer Cohort (fictional)");
  await page.goBack();
  // Contacts and people named in free text never appear.
  await expect(page.locator("main")).not.toContainText(/Mustermann|Jane|Doe|example\.org/);
  await expect(page.getByTestId("study-attribution")).toContainText("HMA-EMA Catalogue of real-world data studies");
  // Filters: status, OMOP; an institution's studies.
  await page.goto("/sites?mode=rwd&view=studies&go=1&condition=lung+cancer&sstatus=finalised");
  await expect(page.getByTestId("study-count")).toHaveText("1");
  await page.goto("/sites?mode=rwd&view=studies&go=1&condition=lung+cancer&scdm=omop");
  await expect(page.getByTestId("study-count")).toHaveText("1");
  await page.goto("/sites?mode=rwd&view=studies&go=1");
  await page.getByTestId("study-leaders").getByRole("link", { name: "Beispielstadt University Hospital (fictional)" }).click();
  await expect(page.getByTestId("study-filter-note")).toContainText("Studies with Beispielstadt University Hospital (fictional)");
  await expect(page.getByTestId("study-count")).toHaveText("2");
  const csv = await (await page.request.get("/sites/export?mode=rwd&view=studies&condition=lung+cancer")).text();
  expect(csv).toContain("Source: HMA-EMA Catalogue of real-world data studies");
  expect(csv).toContain("EUPAS910001");
  expect(csv).not.toMatch(/Mustermann|Jane|Doe|example\.org/);
  // Data-source rows say how often a source was used in studies, and link to them.
  await page.goto("/sites?mode=rwd&go=1&condition=lung+cancer");
  const ds = page.getByTestId("rwd-row").filter({ hasText: "Beispielstadt Lung Cancer Cohort (fictional)" });
  await expect(ds.getByTestId("rwd-study-use")).toContainText("2 studies in the catalogue");
  await ds.getByTestId("si-row-i").click();
  await ds.getByTestId("rwd-study-use").getByRole("link").click();
  await page.waitForURL(/view=studies.*ds=/);
  await expect(page.getByTestId("study-count")).toHaveText("2");
});

test("the two modes are isolated: the registry search shows no real-world data, and switching modes carries nothing over", async ({ page }) => {
  await signIn(page);
  await page.goto("/sites?condition=lung+cancer&countries=Germany&countries=France&countries=United+Kingdom&countries=Netherlands&status=any&view=table");
  const uni = page.getByTestId("si-row").filter({ hasText: "Beispielstadt" });
  await expect(uni).toBeVisible();
  // No real-world data chips or network badges on registry rows (the fixture's institution holds records in every source).
  for (const id of ["si-rwd", "si-rwd-all", "si-ern", "si-ehden"]) await expect(page.getByTestId(id)).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText(/Real-world data on lung cancer|EMA data source|biobank collection|Networks \(any condition\)/);
  // The mode tabs open each mode's own empty search.
  const modes = page.getByTestId("si-modes");
  await expect(modes.getByRole("link", { name: "Real-world data sources" })).toHaveAttribute("href", "/sites?mode=rwd&cat=all");
  await expect(modes.getByRole("link", { name: "Studies and sites" })).toHaveAttribute("href", "/sites");
  await page.goto("/sites?mode=rwd&cat=all&go=1&condition=lung+cancer&countries=Germany");
  await expect(page.getByTestId("ov-registries")).toHaveCount(0);
  await expect(page.getByTestId("si-modes").getByRole("link", { name: "Studies and sites" })).toHaveAttribute("href", "/sites");
  await expect(page.getByTestId("si-modes").getByRole("link", { name: "Disease epidemiology" })).toHaveAttribute("href", "/sites?mode=epi");
  await expect(page.getByTestId("si-modes").getByRole("link", { name: "Published studies" })).toHaveAttribute("href", "/sites?mode=studies");
});

test("disease epidemiology: each source on its own card, chosen countries plus totals, failures and rare diseases, CSV", async ({ page }) => {
  await signIn(page);
  await page.goto("/sites");
  await page.getByTestId("si-modes").getByRole("link", { name: "Disease epidemiology" }).click();
  await page.waitForURL(/mode=epi$/);
  await expect(page.getByTestId("si-band")).toContainText("official prevalence and incidence statistics");
  // Isolated: nothing links to the other modes' searches but the mode tabs.
  await expect(page.locator(".si-main a[href*='mode=rwd'], .si-main a[href^='/sites?condition']")).toHaveCount(0);

  const form = page.getByTestId("epi-form");
  await form.getByLabel(/^Condition/).fill("type 2 diabetes");
  await page.getByTestId("epi-countries-menu").click();
  await page.getByTestId("epi-countries").getByLabel("France").check();
  await page.getByTestId("epi-countries").getByRole("button", { name: "Done" }).click();
  await form.getByRole("button", { name: "Show statistics" }).click();
  await page.waitForURL(/condition=type\+2\+diabetes/);

  await expect(page.getByTestId("si-searchbox").locator("summary").first()).toContainText("Type 2 diabetes");
  await expect(page.getByTestId("epi-covers")).toContainText("No source separates type 1 and type 2");
  // Eurostat: the chosen countries, then the EU total; each cell the latest year, flags in words.
  const eu = page.getByTestId("epi-table-eurostat");
  await expect(eu.getByTestId("epi-row")).toHaveCount(3);
  await expect(eu.getByTestId("epi-row").nth(2)).toContainText("European Union (27 countries)");
  const de = eu.getByTestId("epi-row").filter({ hasText: "Germany" });
  await expect(de).toContainText("2019 · low reliability");
  await expect(de).toContainText("7.7%");
  // Prevalence only: no death figures, no OECD.
  await expect(eu).not.toContainText("Deaths");
  await expect(page.getByTestId("epi-sources").locator("input")).toHaveCount(3);
  // WHO: countries and the world.
  await expect(page.getByTestId("epi-table-who")).toContainText("Prevalence of diabetes, age-standardized (aged 18+)");
  await expect(page.getByTestId("epi-table-who").getByTestId("epi-row").last()).toContainText("World");
  await expect(page.getByTestId("epi-table-who")).toContainText("6.1 [4–8.2]");
  // Not a rare disease name in Orphanet: said, with no figures.
  await expect(page.getByTestId("epi-none-orpha")).toContainText("Not a rare disease name in Orphanet");
  await expect(page.getByTestId("epi-attribution")).toContainText("Eurostat");
  await expect(page.getByTestId("epi-attribution")).toContainText("World Health Organization");
  await expect(page.getByTestId("si-limits")).toContainText("Never add figures up or compare them across sources");

  // CSV: every figure with the source lines.
  const csv = await (await page.request.get(await page.getByTestId("epi-csv").getAttribute("href") as string)).text();
  expect(csv).toContain("Source: Eurostat");
  expect(csv).toContain('"People aged 15+ reporting the condition (%, self-reported)",Germany,No,2014,7.1,%');
  expect(csv).toContain("never on slides");

  // A source that fails says so; the others stay. A condition a source has no code for says so.
  await page.goto("/sites?mode=epi&condition=asthma&countries=Germany");
  await expect(page.getByTestId("epi-failed-eurostat")).toContainText("could not be read");
  await expect(page.getByTestId("epi-failed-link-eurostat").first()).toHaveAttribute("href", /ec\.europa\.eu/);
  await expect(page.getByTestId("epi-none-who")).toContainText("no prevalence or incidence indicator");

  // A rare disease by its exact Orphanet name: classes, a mean only inside its class, references; other countries left out.
  await page.goto("/sites?mode=epi&condition=Example+rare+syndrome+(fictional)&countries=Germany&countries=France");
  const orpha = page.getByTestId("epi-table-orpha");
  await expect(orpha.getByTestId("epi-orpha-row")).toHaveCount(3);
  const deRow = orpha.getByTestId("epi-orpha-row").filter({ hasText: "Germany" });
  await expect(deRow).toContainText("4.4");
  await expect(deRow.getByRole("link", { name: "PMID 11111111" })).toHaveAttribute("href", "https://pubmed.ncbi.nlm.nih.gov/11111111/");
  // 99 per 100 000 lies outside "1-5 / 10 000": the mean is not shown.
  await expect(orpha.getByTestId("epi-orpha-row").filter({ hasText: "France" })).toContainText("—");
  await expect(page.getByTestId("epi-none-eurostat")).toBeVisible();
  // A name that is not exact: Orphanet's closest term is offered as a link, never used.
  await page.goto("/sites?mode=epi&condition=example+rare&countries=Germany");
  await expect(page.getByTestId("epi-unmapped")).toContainText("No national statistic");
  await expect(page.getByTestId("epi-closest")).toHaveAttribute("href", /condition=Example\+rare\+syndrome/);
  await expect(page.getByTestId("epi-table-orpha")).toHaveCount(0);

  // A condition without a national statistic (the common cancers) says so once, without empty cards; studies are searched in their own mode.
  await page.goto("/sites?mode=epi&condition=lung+cancer&countries=Germany");
  await expect(page.getByTestId("epi-unmapped")).toContainText("No national statistic for \"lung cancer\" here");
  await expect(page.getByTestId("epi-unmapped")).toContainText("Published studies in the menu");
  await expect(page.locator('[data-testid^="epi-card-"]')).toHaveCount(0);

  // Nothing ticked is refused in words; unknown values are refused by the server.
  await page.goto("/sites?mode=epi&condition=asthma&countries=Atlantis");
  await expect(page.getByTestId("si-error")).toContainText("Unknown country");
  expect((await page.request.get("/sites/export?mode=epi")).status()).toBe(400);
});

test("published studies: their own mode; sentences quoted from abstracts and full articles, folded lists, CSV, failures", async ({ page }) => {
  await signIn(page);
  await page.goto("/sites");
  await page.getByTestId("si-modes").getByRole("link", { name: "Published studies" }).click();
  await page.waitForURL(/mode=studies$/);
  await expect(page.getByTestId("si-band")).toContainText("PubMed Central");
  const form = page.getByTestId("pm-form");
  await form.getByLabel(/^Condition/).fill("lung cancer");
  await form.getByRole("button", { name: "Find studies" }).click();
  await page.waitForURL(/condition=lung\+cancer/);
  // Isolated: nothing links to the other modes' searches.
  await expect(page.locator(".si-main a[href*='mode=epi'], .si-main a[href*='mode=rwd']")).toHaveCount(0);
  const pm = page.getByTestId("pm-summary");
  const mainRows = pm.getByTestId("pm-main").getByTestId("pm-study");
  await expect(mainRows).toHaveCount(3);
  // The study of a chosen country first, its sentence word for word, the study linked.
  await expect(mainRows.first()).toContainText("Germany");
  await expect(mainRows.first()).toContainText("In 2020 the incidence was 61.2 per 100 000 (95% CI 60.1–62.3).");
  await expect(mainRows.first().getByRole("link")).toHaveAttribute("href", "https://pubmed.ncbi.nlm.nih.gov/99000002/");
  // No figure in the abstract: the full article's Results give it, with its licence and link.
  await expect(mainRows.nth(1)).toContainText("Lung cancer incidence in Germany was 58.4 per 100 000 in 2021 (Table 2).");
  await expect(mainRows.nth(1)).toContainText("From the full article (CC BY)");
  await expect(mainRows.nth(1).getByRole("link", { name: "Free full article" })).toHaveAttribute("href", "https://pmc.ncbi.nlm.nih.gov/articles/PMC88000004/");
  await expect(mainRows.nth(2)).toContainText("Global");
  await expect(mainRows.nth(2)).toContainText("systematic review or meta-analysis");
  // An article without a licence for commercial reuse is linked, never quoted.
  await pm.getByTestId("pm-toopen").locator("summary").click();
  await expect(pm.getByTestId("pm-toopen").getByRole("link")).toHaveAttribute("href", "https://pmc.ncbi.nlm.nih.gov/articles/PMC88000005/");
  await expect(pm).not.toContainText("99% elsewhere");
  // What is found among its patients is kept apart, folded.
  await pm.getByTestId("pm-among-fold").locator("summary").click();
  await expect(pm.getByTestId("pm-among")).toContainText("ABC1 was 14.5%");
  await expect(pm.getByTestId("pm-link")).toHaveAttribute("href", /^https:\/\/pubmed\.ncbi\.nlm\.nih\.gov\/\?term=/);
  // Author names and emails are never read.
  expect(await page.content()).not.toMatch(/Neverwritten|never@example/);
  const pmCsv = await (await page.request.get((await page.getByTestId("pm-csv").getAttribute("href")) as string)).text();
  expect(pmCsv).toContain("61.2 per 100 000");
  expect(pmCsv).toContain("Source: PubMed");
  expect(pmCsv).toContain("Full article (CC BY)");
  expect(pmCsv).not.toMatch(/Neverwritten|never@example|hidden table/);
  expect(pmCsv).toContain("never on slides");
  // No study, and PubMed failing: both said in words, the second with a link to the search itself.
  await page.goto("/sites?mode=studies&condition=type+2+diabetes&countries=Germany");
  await expect(page.getByTestId("pm-none")).toContainText("no study on this");
  await page.goto("/sites?mode=studies&condition=hypertension&countries=Germany");
  await expect(page.getByTestId("pm-failed")).toContainText("could not be read");
  await expect(page.getByTestId("pm-failed").getByRole("link")).toHaveAttribute("href", /^https:\/\/pubmed\./);
  await page.goto("/sites?mode=studies&condition=asthma&countries=Atlantis");
  await expect(page.getByTestId("si-error")).toContainText("Unknown country");
  expect((await page.request.get("/sites/export?mode=studies")).status()).toBe(400);
});

test("Site Intelligence marks our direct data partners and network members, filters to them, gives them their own colour on the map and in the CSV", async ({ page }) => {
  await signIn(page, "admin");
  // Fictional lists: one direct partner and one network member, spelled as the registries do not quite spell them.
  const upload = async (id: string, body: string) => {
    await adminUpload(page, `partners-${id}`, { name: `${id}.csv`, mimeType: "text/csv", buffer: Buffer.from(body) });
  };
  await upload("direct", "partner_name,country\nHôpital Exemple,FRANCE\n");
  await upload("members", "Network,Member,Town,Country,Kind,Source page,Read on\nE2E SI Network,Klinik Muster,Musterburg,Germany,Hospital,https://example.org/members,2026-12-01\n");

  await page.goto(TABLE);
  const rows = page.getByTestId("si-row");
  await expect(rows).toHaveCount(4);
  await expect(rows.filter({ hasText: "Exemple" }).getByTestId("fz-pmark-direct")).toHaveText("BC direct data partner");
  await expect(rows.filter({ hasText: "Muster" }).getByTestId("fz-pmark-member")).toHaveText("Member of E2E SI Network");
  await expect(rows.filter({ hasText: "Beispielstadt" }).locator(".fz-pmark")).toHaveCount(0);
  await expect(page.getByTestId("si-partner-kpi")).toContainText("2 on our partner lists");
  await expect(page.getByTestId("si-partner-note")).toContainText("matched by name and country");
  await expect(page.getByTestId("si-only-partners").locator("..")).toContainText("Only our partners (2)");

  await expect(page.getByTestId("bt-papers-confirmed").first()).toBeVisible();
  await page.getByTestId("si-only-partners").check();
  await page.getByTestId("si-refine-apply").click();
  await page.waitForURL(/partners=1/);
  await expect(rows).toHaveCount(2);
  await expect(page.locator("#si-sites-h")).toContainText("2 of 4");
  // The map follows the filter: only the partners, each in the partners' own colour (the filter's and the marks').
  await expect(page.getByTestId("si-map-point").first()).toBeVisible();
  expect(await page.getByTestId("si-map-partner").count()).toBe(await page.getByTestId("si-map-point").count());
  await expect(page.getByTestId("si-map-pulse")).toHaveCount(await page.getByTestId("si-map-partner").count());
  const own = await page.getByTestId("si-map-partner").first().evaluate((e) => getComputedStyle(e).fill);
  expect(own).toBe(await page.locator(".sx-partner-key").first().evaluate((e) => getComputedStyle(e).backgroundColor));
  expect(own).toBe(await rows.locator(".fz-pmark-direct").first().evaluate((e) => getComputedStyle(e).backgroundColor));

  const csv = (await (await page.request.get(`${SEARCH.replace("/sites", "/sites/export")}&partners=1`)).text()).trim().split("\n");
  const head = csv.findIndex((l) => l.startsWith("Institution,"));
  expect(csv[head]).toContain("BC partner lists (internal)");
  expect(csv.join("\n")).toContain("Only institutions with a mark are listed.");
  expect(csv.join("\n")).toContain("BC direct data partner: Hôpital Exemple");
  expect(csv).toHaveLength(head + 1 + 2);

  await page.getByTestId("si-refine-clear").click();
  await expect(rows).toHaveCount(4);
});

test("the institutions map: one filter with the regions, a card, and no colour choice, legend or country totals", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 }); // on a low window neighbouring towns share a bubble
  await signIn(page);
  await page.goto(SEARCH);
  const map = page.getByTestId("si-map");
  const points = map.getByTestId("si-map-point");
  await expect(points).toHaveCount(3);
  await expect(map.locator(".pm-loading")).toHaveCount(0); // the map has loaded, so the page is interactive

  // Nothing under the map but the count and its "i" (the user's decision, December 2026).
  await expect(map.locator("select, .sm-legend, [data-testid^='sm-show-']")).toHaveCount(0);
  await expect(map).not.toContainText(/Colour by|Country totals/);
  await expect(map.getByTestId("sm-info")).toContainText("The larger the dot, the more registered studies");

  // No size choice (dots are sized by studies); a dot shows its institution at the side, and its row is the chosen one.
  await expect(map.getByTestId("sm-size")).toHaveCount(0);
  const card = page.getByTestId("sm-card");
  await points.last().click({ force: true });
  const name = (await points.last().getAttribute("data-name"))!;
  await expect(card.getByRole("heading", { level: 2 })).toHaveText(name);
  await expect(page.locator('[data-testid="si-row"][data-on]')).toHaveCount(1);
  await expect(page.locator('[data-testid="si-row"][data-on]')).toContainText(name);
  await expect(map.getByTestId("sm-chosen")).toHaveCount(1);
  await expect(card).toContainText("Real-world papers");
  // The card's studies count opens its studies.
  await card.getByTestId("sm-card-all").click();
  await expect(page.locator("[data-testid=si-studypop]:popover-open li").first()).toBeVisible();
  await page.keyboard.press("Escape");

  // The regions stand in the one filter above the map and change map, table and CSV together; no region without institutions.
  const filters = page.getByTestId("si-refine");
  const rows = page.getByTestId("si-row");
  await expect(page.locator('[data-testid="si-atlas"] form[method="get"]')).toHaveCount(1);
  await expect(filters.getByTestId("sm-preset-americas")).toBeDisabled();
  await filters.getByTestId("sm-preset-europe").click();
  await expect(map.getByTestId("sm-count")).toContainText("in Europe");
  await page.waitForURL(/region=europe/);
  await expect(filters.getByTestId("sm-preset-europe")).toHaveAttribute("aria-pressed", "true");
  await expect(rows).toHaveCount(4);
  await expect(page.getByTestId("si-csv")).toHaveAttribute("href", /region=europe/);
  // A country within the region narrows it; the region button takes the country away again, and keeps what else is filled in.
  await page.getByTestId("si-country").selectOption("France");
  await page.getByTestId("si-refine-apply").click();
  await page.waitForURL(/country=France/);
  await expect(rows).toHaveCount(1);
  await expect(points).toHaveCount(1);
  await expect(filters.getByTestId("sm-preset-europe")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("si-design").selectOption("observational");
  await filters.getByTestId("sm-preset-world").click();
  await page.waitForURL((u) => !u.searchParams.has("country") && !u.searchParams.has("region") && u.searchParams.get("design") === "observational");
  await expect(filters.getByTestId("sm-preset-world")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("si-country")).toHaveValue("");
  // Another order sends the same form: what is filled in but not yet applied is not lost.
  await page.getByTestId("si-find").fill("beispielstadt");
  await page.getByTestId("si-sort").selectOption("recruiting");
  await page.waitForURL((u) => u.searchParams.get("find") === "beispielstadt" && u.searchParams.get("sort") === "recruiting" && u.searchParams.get("design") === "observational");
  await page.getByTestId("si-refine-clear").click();
  await expect(rows).toHaveCount(4);
  await expect(page.getByTestId("si-sort")).toHaveValue("recruiting");
  // Two clicks one after the other: the last one counts.
  await filters.getByTestId("sm-preset-europe").click();
  await filters.getByTestId("sm-preset-world").click();
  await page.waitForTimeout(1500);
  expect(new URL(page.url()).searchParams.has("region")).toBe(false);
  await expect(filters.getByTestId("sm-preset-world")).toHaveAttribute("aria-pressed", "true");
  await expect(map.getByTestId("sm-count")).toHaveText(/^3 institutions? on the map/);
  // Four regions only, and no separate "frame the results" button: the map opens framed on the results.
  await expect(page.locator('[data-testid^="sm-preset-"]')).toHaveCount(4);
  await expect(page.getByTestId("sm-preset-results")).toHaveCount(0);
  await expect(map.getByRole("button", { name: "Frame the results" })).toHaveCount(0);
});

test("map, chosen institution and table belong together; details, papers and shortlist", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 }); // on a low window neighbouring towns share a bubble
  await signIn(page);
  await page.goto(SEARCH);
  const rows = page.getByTestId("si-row");
  const card = page.getByTestId("sm-card");
  await expect(rows).toHaveCount(4);
  await expect(page.locator(".pm-loading")).toHaveCount(0);
  // The first of the table is chosen, with all its numbers, facts, latest studies and papers.
  await expect(card.getByRole("heading", { level: 2 })).toHaveText("Universitaetsklinikum Beispielstadt");
  await expect(card.getByTestId("sm-card-all")).toHaveText("3");
  await expect(card.getByTestId("sm-card-interventional")).toHaveText("1");
  await expect(card).not.toContainText("Latest start");
  await card.getByTestId("sm-card-interventional").click();
  await expect(page.locator("[data-testid=si-studypop]:popover-open li")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(card.getByTestId("sx-facts")).toHaveText("university hospital, 1,234 beds (2022)");
  await expect(card.getByTestId("sx-papers-confirmed")).toHaveText("3");
  await expect(card.getByTestId("sx-topics")).toContainText("EGFR (2)");
  await expect(card).toContainText("Lead sponsors");
  await expect(card).toContainText("Also registered as");
  await expect(card).toContainText("part of Beispielstadt University (fictional)");
  await expect(card).toContainText("not that patients were recruited here");
  await card.getByTestId("sx-papers-confirmed").click();
  await expect(page.locator("[data-testid=si-studypop]:popover-open li")).toHaveCount(3);
  await page.keyboard.press("Escape");
  // Another row, shown on the map: its details, and the ring; one without papers says so.
  await showOnMap(page, "Klinikum Neustadt");
  await expect(card.getByRole("heading", { level: 2 })).toHaveText("Klinikum Neustadt");
  await expect(card.getByTestId("sx-papers")).toContainText("no paper whose author address names it was found");
  // Words to find narrow the table and the map together, accents and other spellings included; the page stays where it was scrolled.
  await page.getByTestId("si-find").fill("hôpital");
  const was = await page.evaluate(() => scrollY);
  await page.getByTestId("si-find").press("Enter");
  await expect(rows).toHaveCount(1);
  await expect(page.getByTestId("si-map-point")).toHaveCount(1);
  // Not back to the top: where it was, or as far down as the shorter page goes.
  const at = await page.evaluate(() => ({ y: scrollY, end: document.documentElement.scrollHeight - innerHeight }));
  expect(at.y).toBeGreaterThan(50);
  expect(at.y).toBeGreaterThanOrEqual(Math.min(was, at.end) - 2);
  await expect(page.locator("#si-sites-h")).toContainText("1 of 4");
  const some = await (await page.request.get((await page.getByTestId("si-csv").getAttribute("href"))!)).text();
  expect(some).toContain("(1 of 4 institutions)");
  await page.getByTestId("si-refine-clear").click();
  await expect(rows).toHaveCount(4);
  await expect(page.getByTestId("si-map-point")).toHaveCount(3);
  await page.getByTestId("si-country").selectOption("France");
  await page.getByTestId("si-refine-apply").click();
  await page.waitForURL(/country=France/);
  await expect(rows).toHaveCount(1);
  await expect(page.getByTestId("si-csv")).toContainText("1 institution shown");
  // Closing the details leaves the map; a refused shortlist says why.
  await card.getByRole("button", { name: "Add to shortlist" }).click();
  await page.waitForURL(/shortlist/);
  if (page.url().includes("shortlistError")) await expect(page.getByText("Give the new shortlist a name.")).toHaveCount(1);
  await page.goto(SEARCH);
  await card.getByRole("button", { name: "Close" }).click();
  await expect(card).toHaveCount(0);
  // Nothing spills over at any width.
  for (const width of [1024, 1120, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const url of [SEARCH, TABLE, "/sites"]) {
      await page.goto(url);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${url} at ${width}`).toBeLessThanOrEqual(0);
    }
  }
});

test("instructions are behind an \"i\": it opens a box and closes again, and a field's label still leads to the field", async ({ page }) => {
  await signIn(page);
  await page.goto("/sites?mode=epi");
  const box = page.locator("dialog[open]");
  await page.getByTestId("epi-form").getByText("Condition", { exact: true }).click();
  await expect(page.getByTestId("epi-condition")).toBeFocused();
  await expect(box).toHaveCount(0);
  const hint = page.getByTestId("epi-form").locator("label .si-i").first();
  await hint.click();
  await expect(box).toContainText("Orphanet");
  await page.keyboard.press("Escape");
  await expect(box).toHaveCount(0);
  await hint.press("Enter");
  await box.getByRole("button", { name: "Close" }).click();
  await expect(box).toHaveCount(0);
  // Results: how they were built, the limits and the sources are in one box; a click beside it closes it.
  await page.goto(SEARCH);
  await expect(page.getByText("How these results were built")).toBeHidden();
  await page.getByTestId("si-about-i").click();
  await expect(box.getByText("How these results were built")).toBeVisible();
  await expect(box.getByTestId("si-attribution")).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(box).toHaveCount(0);
});

test("moving between the views: one movement both ways, the chosen institution remembered, Read again now", async ({ page }) => {
  await signIn(page);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    const w = window as unknown as { moves: string[][] };
    w.moves = [];
    const real = document.startViewTransition?.bind(document);
    if (real) document.startViewTransition = ((a: { types?: string[] }) => (w.moves.push([...(a?.types ?? [])]), real(a as never))) as never;
  });
  await page.goto(SEARCH);
  const tabs = page.getByTestId("si-views");
  const go = async (name: string, shows: string) => {
    await tabs.getByRole("link", { name, exact: true }).click();
    await expect(page.getByTestId(shows).first()).toBeVisible();
    await expect(tabs.locator('[aria-current="page"]')).toHaveText(name);
    await expect(page.locator("[data-switching]")).toHaveCount(0);
  };
  await expect(page.getByTestId("sx-papers-confirmed")).toBeVisible();
  await showOnMap(page, "Hopital Exemple");
  // The head and the tabs stay in their place in every view.
  const place = async () => (await tabs.boundingBox())!;
  await page.evaluate(() => scrollTo(0, 0));
  const before = await place();
  await go("Studies", "si-study-row");
  await expect.poll(async () => Math.abs((await place()).x - before.x) + Math.abs((await place()).y - before.y)).toBeLessThan(12);
  await go("Publications", "pub-paper-row");
  await go("Sponsors", "si-sponsor-row");
  const moves = await page.evaluate(() => (window as unknown as { moves: string[][] }).moves);
  expect(moves).toContainEqual(["sx-forward"]);
  // Back through them. (In production the browser keeps every view and asks for nothing; the development server used here does not.)
  await go("Publications", "pub-paper-row");
  await go("Hospitals", "si-row");
  expect(await page.evaluate(() => (window as unknown as { moves: string[][] }).moves)).toContainEqual(["sx-back"]);
  // The map opens as it was left.
  await expect(page.getByTestId("sm-card").getByRole("heading", { level: 2 })).toHaveText("Hopital Exemple");
  await expect(page.locator(".pm-loading")).toHaveCount(0);
  // The browser's own Back works too.
  await page.goBack();
  await expect(page.getByTestId("pub-paper-row").first()).toBeVisible();
  await go("Hospitals", "si-row");
  // "Read again now" does ask the registries again, with a whole new page.
  await expect(page.getByTestId("si-refresh")).toHaveAttribute("href", /&refresh=1$/);
  await page.getByTestId("si-refresh").click();
  await page.waitForURL(/refresh=1/);
  await expect(page.getByTestId("si-row").first()).toBeVisible();
  await expect(tabs.getByRole("link", { name: "Studies", exact: true })).not.toHaveAttribute("href", /refresh/);
  expect(errors).toEqual([]);
});

/** Opens a row of the hospitals table and shows it on the map above. */
async function showOnMap(page: Page, name: string) {
  const row = page.getByTestId("si-row").filter({ hasText: name });
  await expect(page.locator(".pm-loading")).toHaveCount(0);
  await row.getByTestId("si-inst-info-i").click();
  await row.getByTestId("sx-show-on-map").click();
  await expect(page.getByTestId("sm-card").getByRole("heading", { level: 2 })).toContainText(name);
  await expect(row).toHaveAttribute("data-on", "");
}

test("map and table are one page, map on top; ticks stay through filters, a row shows on the map", async ({ page }) => {
  await signIn(page);
  await page.goto(SEARCH);
  const tabs = page.getByTestId("si-views");
  await expect(tabs.getByRole("link")).toHaveText(["Hospitals", "Studies", "Publications", "KOLs", "Sponsors"]);
  // The map on top, the table under it, and no hospital listed twice.
  await expect(page.locator(".pm-loading")).toHaveCount(0);
  const top = async (id: string) => (await page.getByTestId(id).boundingBox())!.y;
  expect(await top("si-table")).toBeGreaterThan(await top("si-map"));
  await expect(page.getByTestId("si-row")).toHaveCount(4);
  // Two ticks; one filtered away stays ticked and is counted, also after the filter is cleared.
  const ticked = page.getByTestId("si-ticked");
  await page.getByTestId("si-row").filter({ hasText: "Beispielstadt" }).getByRole("checkbox").check();
  await page.getByTestId("si-row").filter({ hasText: "Exemple" }).getByRole("checkbox").check();
  await expect(ticked).toHaveText("2 ticked");
  await page.getByTestId("si-find").fill("exemple");
  await page.getByTestId("si-refine-apply").click();
  await page.waitForURL(/find=exemple/);
  await expect(page.getByTestId("si-row")).toHaveCount(1);
  await expect(ticked).toHaveText("2 ticked");
  await expect(page.getByTestId("si-ticked-elsewhere")).toContainText("1 of them not on this page");
  await page.getByTestId("si-refine-clear").click();
  await expect(page.getByTestId("si-row")).toHaveCount(4);
  await expect(ticked).toHaveText("2 ticked");
  await expect(page.getByTestId("si-row").filter({ hasText: "Beispielstadt" }).getByRole("checkbox")).toBeChecked();
  // A row's institution, shown on the map.
  await showOnMap(page, "Klinik Muster");
  await expect(page.getByTestId("si-map")).toBeInViewport();
  // Every institution is a dot of its own at every zoom, none covering another; a click opens its details.
  await page.getByTestId("sm-preset-world").click();
  await page.waitForTimeout(900); // the map glides there
  const dots = page.getByTestId("si-map-point");
  await expect(dots).toHaveCount(3);
  await expect(page.getByTestId("si-map-bubble")).toHaveCount(0);
  const at = await dots.locator("circle:last-child").evaluateAll((l) => l.map((c) => ["cx", "cy", "r"].map((a) => Number(c.getAttribute(a)))));
  for (let i = 0; i < at.length; i++) for (let j = 0; j < i; j++) expect(Math.hypot(at[i][0] - at[j][0], at[i][1] - at[j][1])).toBeGreaterThanOrEqual(at[i][2] + at[j][2]);
  const name = (await dots.last().getAttribute("data-name"))!;
  await dots.last().click();
  await expect(page.getByTestId("sm-card").getByRole("heading", { level: 2 })).toHaveText(name);
  // Both ticked institutions reach the shortlist, also the one a filter hides; then the ticks are let go.
  await page.goto(`${TABLE}&find=exemple`);
  await expect(ticked).toHaveText("2 ticked");
  await page.getByTestId("si-shortlist-form").getByRole("button", { name: "Add to shortlist" }).waitFor();
  await page.getByTestId("si-shortlist-form").getByLabel("Shortlist", { exact: true }).selectOption("new");
  await page.getByTestId("si-shortlist-form").getByRole("button", { name: "Add to shortlist" }).click();
  await expect(page.getByText("Give the new shortlist a name.").first()).toBeVisible();
  await expect(ticked).toHaveText("2 ticked");
  await page.getByTestId("si-shortlist-form").getByLabel("Name of a new shortlist").fill(`E2E ticks ${Date.now()}`);
  await page.getByTestId("si-shortlist-form").getByRole("button", { name: "Add to shortlist" }).click();
  await page.waitForURL(/\/sites\/shortlists\/[a-z0-9]+\?added=2/);
  await page.goto(TABLE);
  await expect(ticked).toHaveText("0 ticked");
});

test("the table ordered by papers co-written; its CSV has the same numbers", async ({ page }) => {
  await signIn(page);
  await page.goto(`${TABLE}&sort=cowrote`);
  const rows = page.getByTestId("si-row");
  await expect(rows.first()).toContainText("Beispielstadt");
  await expect(rows.nth(1)).toContainText("Exemple");
  const csv = await (await page.request.get(`${SEARCH.replace("/sites", "/sites/export")}&sort=cowrote`)).text();
  expect(csv).toContain("Papers co-written,of them interventional,of them observational,of them design not stated");
  expect(csv).toMatch(/\nUniversitaetsklinikum Beispielstadt,.*,2024-09[^,]*,3,0,3,0,12,/);
});

test("KOLs: who writes the papers, leads studies and co-writes guidelines, each number opening its sources", async ({ page }) => {
  await signIn(page);
  await page.goto("/sites?condition=lung+cancer&countries=Germany");
  await page.getByRole("link", { name: "KOLs", exact: true }).click();
  await expect(page).toHaveURL(/view=experts/);
  const rows = page.getByTestId("kol-row");
  // Two papers at least, at a workplace the person's own address names (every person here is fictional)
  await expect(rows).toHaveCount(2);
  const first = rows.first();
  await expect(first).toContainText("Greta Beispiel");
  await expect(first).toContainText("University Hospital Beispielstadt");
  await expect(first).toContainText("also a trial site");
  await expect(first.getByRole("link", { name: "ORCID" })).toHaveAttribute("href", "https://orcid.org/0000-0000-0000-9001");
  await first.getByTestId("kol-lead").click();
  const list = page.locator(".fz-studypop:popover-open");
  await expect(list.locator('a[href*="pubmed.ncbi.nlm.nih.gov/9700000"]')).toHaveCount(2);
  await list.getByRole("button", { name: "Close" }).click();
  await first.getByTestId("kol-leads").click();
  await expect(list.getByRole("link", { name: "NCT90000001" })).toHaveAttribute("href", "https://clinicaltrials.gov/study/NCT90000001");
  await list.getByRole("button", { name: "Close" }).click();
  await expect(first.getByTestId("kol-guidelines")).toHaveText("1");
  await expect(page.getByTestId("kol")).not.toContainText(/Einmal|Neverwritten/);
  await page.getByTestId("kol-about-i").click();
  await expect(page.getByTestId("kol-about")).toContainText("No email addresses or telephone numbers");
  await page.keyboard.press("Escape");
  // Found by hospital
  await page.getByTestId("kol-who").fill("beispielheim");
  await page.getByTestId("kol-filter").getByRole("button", { name: "Apply" }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Otto Muster");
  const file = await (await page.request.get((await page.getByTestId("si-csv").getAttribute("href"))!)).text();
  expect(file).toContain("internal use only");
  expect(file).toContain("\nOtto Muster,");
  expect(file).not.toContain("Greta");
  // Beside the map, for the hospital shown there
  await page.goto("/sites?condition=lung+cancer&countries=Germany");
  expect(await page.content()).not.toContain("Greta Beispiel");
  await page.getByTestId("sx-kols").getByRole("link").click();
  await expect(page).toHaveURL(/view=experts&eror=0/);
  await expect(page.getByTestId("kol-at")).toContainText(/People who work at|Nobody with two papers/);
  await page.getByTestId("kol-at").getByRole("link", { name: "Show everybody" }).click();
  await expect(rows).toHaveCount(2);
  // A condition whose authors cannot be read says so
  await page.goto("/sites?condition=melanoma&countries=Germany&view=experts");
  await expect(page.getByTestId("kol-failed").or(page.getByTestId("kol-none")).or(rows.first())).toBeVisible();
});

test("Publications: papers that name the condition, the hospitals behind them, kept apart from trial sites", async ({ page }) => {
  await signIn(page);
  await page.goto(SEARCH.replace("&countries=France", ""));
  await page.getByTestId("si-views").getByRole("link", { name: "Publications" }).click();
  await page.waitForURL(/view=publications/);
  // Every design is read, each paper with its study type; types can overlap.
  await expect(page.getByTestId("pub-total")).toHaveText("5");
  // The other two databases add what PubMed does not have; one patient's story, a paper PubMed has and a preprint since published are left out.
  await expect(page.getByTestId("pub-databases")).toHaveText("PubMed 3 · PubMed Central 1 more · Europe PMC 1 more");
  await expect(page.getByTestId("pub-types").getByRole("link")).toHaveText(["All studies", "Randomised trials (1)", "Phase 1 (1)", "Phase 2 (1)", "Phase 3 (0)", "Phase 4 (0)", "Other interventional (0)", "Observational (3)", "Real-world (1)", "Design not stated (0)", "With a registered study (1)"]);
  await expect(page.getByTestId("pub-orgs-total")).toHaveText("3");
  await expect(page.getByTestId("pub-also")).toHaveText("1");
  await page.getByTestId("pub-orgs").locator(".chart-head .si-i").first().click();
  await expect(page.locator("dialog[open]")).toContainText("does not show that patients were recruited there");
  await page.keyboard.press("Escape");

  const rows = page.getByTestId("pub-org-row");
  await expect(rows).toHaveCount(3);
  const uni = rows.filter({ has: page.getByRole("link", { name: "University Hospital Beispielstadt", exact: true }) });
  await expect(uni).toContainText("Also a trial site");
  // Three papers whose address names it, and one OpenAlex links to it without that.
  await expect(uni.getByTestId("pub-count")).toHaveText("3");
  await expect(uni.getByTestId("pub-count-open")).toHaveText("1");
  await uni.getByTestId("pub-count").click();
  const pop = page.locator('[data-testid="si-studypop"]:popover-open');
  await expect(pop.getByRole("listitem")).toHaveCount(3);
  await expect(pop.getByRole("link", { name: "PubMed Central PMC90000001" })).toHaveAttribute("href", "https://pmc.ncbi.nlm.nih.gov/articles/PMC90000001/");
  await expect(pop.getByRole("link", { name: "Free full article" })).toHaveAttribute("href", "https://pmc.ncbi.nlm.nih.gov/articles/PMC90000009/");
  await expect(pop).toContainText("Conference abstract");
  await expect(pop.getByRole("link", { name: "PubMed 97000001" })).toHaveAttribute("href", "https://pubmed.ncbi.nlm.nih.gov/97000001/");
  await expect(pop).toContainText("Fict J Med, 2025");
  await page.keyboard.press("Escape");
  await uni.getByTestId("pub-count-observational").click();
  await expect(pop.getByRole("listitem")).toHaveCount(3);
  await page.keyboard.press("Escape");
  await uni.getByTestId("pub-site-studies").click();
  await expect(pop.getByRole("link", { name: "NCT90000001" })).toBeVisible();
  await page.keyboard.press("Escape");
  const child = rows.filter({ hasText: "Kinderklinik Beispielheim" });
  await expect(child).toContainText("part of University Hospital Beispielstadt");
  // Its studies are its parent's: said so, never "No match found" beside a count.
  await expect(child).toContainText("Part of a trial site");
  await expect(child).toContainText("Universitaetsklinikum Beispielstadt: 3 studies");
  await expect(child).not.toContainText("No match found");
  // A hospital whose name is not in the author's address is never counted.
  await expect(page.getByTestId("pub-open")).toContainText("1 more per OpenAlex, not confirmed");
  await expect(page.getByTestId("pub-open")).toContainText("Lungenklinik Musterburg");

  // One type chosen: only its papers and their hospitals.
  const papers = page.getByTestId("pub-paper-row");
  await page.getByTestId("pub-types").getByRole("link", { name: "Real-world" }).click();
  await page.waitForURL(/ptype=realworld/);
  await expect(rows).toHaveCount(2);
  await uni.getByTestId("pub-count-realworld").click();
  await expect(pop.getByRole("listitem")).toHaveCount(1);
  await expect(pop.getByRole("link", { name: "PubMed 97000001" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByTestId("pub-types").getByRole("link", { name: "Randomised trials" }).click();
  await page.waitForURL(/ptype=randomised/);
  await expect(papers).toHaveCount(1);
  await expect(papers).toContainText("Randomised trials, Phase 2");
  await expect(papers).toContainText("None recorded");
  await page.getByTestId("pub-types").getByRole("link", { name: "All studies" }).click();
  await expect(rows).toHaveCount(3);
  await expect(papers).toHaveCount(5);
  const preprint = papers.filter({ hasText: "A fictional phase 1 trial of lung cancer care" });
  await expect(preprint).toContainText("Preprint, not peer reviewed");
  await expect(preprint.getByRole("link").first()).toHaveAttribute("href", "https://europepmc.org/article/PPR/PPR90000001");
  await expect(page.getByTestId("pub-papers")).not.toContainText("since published");
  await expect(papers.first()).toContainText("in this search");
  await expect(papers.first().getByRole("link", { name: "NCT90000001" })).toHaveAttribute("href", "https://clinicaltrials.gov/study/NCT90000001");
  await expect(page.getByTestId("pub-indexed")).toContainText('1 more papers PubMed files under "Lung Neoplasms", not counted above');
  // Participants as the paper says them, groups side by side, with its own words behind the "i".
  const said = (title: string) => papers.filter({ hasText: title }).getByTestId("pub-people");
  await expect(said("first results")).toContainText("1,240");
  await expect(said("in two hospitals")).toContainText("120 and 45");
  // Claude's reading (the fixture's) goes before the fixed rules; an answer whose words are not in the paper is not shown.
  await expect(said("randomised phase 2 trial")).toContainText("212");
  await said("randomised phase 2 trial").getByRole("button").click();
  await expect(page.getByRole("dialog")).toContainText("We followed 212 W&Gs");
  await page.keyboard.press("Escape");
  await expect(page.locator("body")).not.toContainText("999 invented patients");
  await said("first results").getByRole("button").click();
  await expect(page.getByRole("dialog")).toContainText("We included 1,240 patients from two hospitals.");
  await page.keyboard.press("Escape");
  // Never people, emails or abstracts.
  const html = await page.content();
  for (const never of ["Neverwritten", "never@example.org", "Neverabstract", "Neverbody", "Hôpital Exemple, Lyon, France"]) expect(html).not.toContain(never);

  const csv = await (await page.request.get("/sites/export?condition=lung+cancer&countries=Germany&view=publications")).text();
  expect(csv).toContain("does not show that patients were recruited there");
  expect(csv).toMatch(/University Hospital Beispielstadt,.*,3,0,3,0,1,3,/);
  expect(csv).toContain("PMC90000001,PubMed Central,Observational,Conference abstract,");
  expect(csv).toContain("PPR90000001,Europe PMC,Phase 1,");
  expect(csv).not.toContain("Neverwritten");

  // The names searched are ticked; the choice is in the address.
  await page.getByTestId("pub-names").locator("summary").click();
  await page.getByTestId("pub-names").getByLabel("Cancer of Lung").check();
  await page.getByTestId("pub-names").getByRole("button", { name: "Search with these names" }).click();
  await page.waitForURL(/names=Cancer/);
  await expect(page.getByTestId("pub-names").locator("summary")).toContainText("Cancer of Lung");
});

test("Publications: a partial read gives no totals, a failure says so, nothing found gives ways to widen", async ({ page }) => {
  await signIn(page);
  await page.goto("/sites?condition=melanoma&countries=Germany&view=publications&since=2020");
  await expect(page.getByTestId("pub-total")).toHaveText("1 of 9,000");
  await expect(page.getByTestId("pub-partial")).toContainText("not ranked or totalled");
  // One database failing costs only its own papers, and the page says so.
  await expect(page.getByTestId("pub-note-epmc")).toContainText("Europe PMC could not be read: Europe PMC answered 503.");
  await expect(page.getByTestId("si-searched")).toContainText("Publication databases searched: PubMed and PubMed Central.");
  // What could not be read stays in view.
  await expect(page.getByText("Could not be searched: Europe PMC.")).toBeVisible();
  await expect(page.getByTestId("pub-orgs-total")).toHaveCount(0);
  await expect(page.getByTestId("pub-filters")).toContainText("apply to the registries, not to papers");
  await page.goto("/sites?condition=breast+cancer&countries=Germany&view=publications");
  await expect(page.getByTestId("pub-orgs-failed")).toContainText("OpenAlex answered 503.");
  await expect(page.getByTestId("pub-paper-row")).toHaveCount(1);
  await page.goto("/sites?condition=asthma&countries=Germany&view=publications");
  await expect(page.getByTestId("pub-none")).toContainText("No study papers match this search.");
});

test("Studies view: papers of each trial by what ties them to it", async ({ page }) => {
  await signIn(page);
  await page.goto(`${SEARCH}&view=studies`);
  // No filter by papers: those are in the Publications view; an old link with it shows every study.
  await expect(page.getByText("With a paper")).toHaveCount(0);
  await expect(page.getByTestId("si-study-table").locator("thead")).toContainText("Papers listed on study's own page on ClinicalTrials.gov");
  const row = page.getByTestId("si-study-row").filter({ hasText: "NCT90000001" });
  // Participants: the registry's number with what it is; a placeholder is no number.
  const people = (id: string) => page.getByTestId("si-study-row").filter({ hasText: id }).getByTestId("si-people");
  await expect(people("NCT90000001")).toContainText("500");
  await expect(people("NCT90000001")).toContainText("planned");
  await expect(people("NCT90000003")).toContainText("312");
  await expect(people("NCT90000003")).toContainText("actual");
  await expect(people("2025-500002-22-00")).toContainText("105"); // 43 in the EU and EEA, 62 elsewhere
  await expect(row.getByTestId("si-paper-count")).toHaveText("2");
  await row.getByTestId("si-paper-count").click();
  const pop = page.locator('[data-testid="si-studypop"]:popover-open');
  await expect(pop).toContainText("names this study's number");
  await expect(pop).toContainText("entered by the sponsor as a results paper");
  await expect(pop).not.toContainText("background reading");
  await page.keyboard.press("Escape");
  await row.getByTestId("si-paper-background").click();
  await expect(pop).toContainText("Fictional background reading");
  await page.keyboard.press("Escape");
  await page.goto(`${SEARCH}&view=studies&papers=1`);
  await expect(page.getByTestId("si-study-row")).toHaveCount(4);
  await expect(page.getByTestId("si-csv")).toContainText("4 studies");
  const csv = await (await page.request.get(`${SEARCH.replace("/sites?", "/sites/export?")}&view=studies`)).text();
  expect(csv).toContain("Papers that name this study");
  expect(csv).toMatch(/NCT90000003.*,312,actual \(ClinicalTrials\.gov\),/);
  expect(csv).not.toContain("99999999");
  expect(csv).toContain("97000005");
});

test("A running search shows its steps live: registries, papers and the data sources", async ({ page }) => {
  await signIn(page);
  await page.goto("/sites");
  await page.locator('input[name="condition"]').first().fill("fibromyalgia");
  // The panel is there at the click, in the page that is open: before the server has answered anything, and without a page load.
  let held = true;
  await page.route("**/sites/progress?*", async (r) => {
    if (held) await new Promise((ok) => setTimeout(ok, 700));
    await r.continue();
  });
  await page.evaluate(() => void ((window as { samePage?: boolean }).samePage = true));
  // The offline data answers this condition slowly (`slowFor`).
  await page.getByTestId("si-submit").click({ noWaitAfter: true });
  await expect(page.getByTestId("searching")).toContainText("starting the search", { timeout: 500 });
  await expect(page.getByTestId("search-progress-count")).toHaveText(/^0 of 11 steps/);
  held = false;
  const steps = page.getByTestId("search-progress");
  await expect(steps).toContainText("Searching for fibromyalgia");
  const step = (id: string) => steps.locator(`[data-step=${id}]`);
  await expect(step("isrctn")).toHaveAttribute("data-state", "running");
  await expect(step("ctgov")).toHaveAttribute("data-state", "done");
  await expect(step("ctgov")).toContainText(/\d+ studies/);
  await expect(step("ror")).toHaveAttribute("data-state", "waiting");
  await expect(page.getByTestId("search-progress-count")).toHaveText(/^[3-5] of 11 steps · \d+ s$/);
  const bar = Number(await steps.getByRole("progressbar").getAttribute("aria-valuenow"));
  expect(bar).toBeGreaterThan(20);
  expect(bar).toBeLessThan(80);
  // Then the results take its place.
  await expect(page.getByTestId("si-studies")).toBeVisible();
  await expect(steps).toHaveCount(0);
  expect(await page.evaluate(() => (window as { samePage?: boolean }).samePage)).toBe(true);
  await expect(page).toHaveURL(/condition=fibromyalgia/);

  // The same search again: the form folds and its button is ready.
  await page.getByTestId("si-searchbox").locator(".si-searchbox-edit").first().click();
  await page.getByTestId("si-submit").click();
  await expect(page.getByTestId("searching")).toHaveCount(0);
  await expect(page.getByTestId("si-searchbox")).not.toHaveAttribute("open", "");
  await expect(page.getByTestId("si-submit")).toHaveAttribute("aria-busy", "false");
  // A page opened by its address shows the steps on its waiting screen.
  await page.goto("/sites?condition=fibromyalgia&countries=France", { waitUntil: "commit" });
  await expect(page.getByTestId("si-loading").locator("[data-step=isrctn]")).toHaveAttribute("data-state", "running");

  await page.goto("/sites?mode=rwd&cat=all");
  await page.getByTestId("ov-condition").fill("fibromyalgia");
  await page.getByRole("button", { name: "Search all sources" }).click({ noWaitAfter: true });
  await expect(step("hdruk")).toHaveAttribute("data-state", "running");
  // One source after the other: those before it are done, those after it wait.
  await expect(step("emaStudies")).toContainText(/\d+ name it/);
  await expect(step("bbmri")).toHaveAttribute("data-state", "waiting");
  await expect(page.getByTestId("ov-headline")).toBeVisible();

  // The papers are waited for in their own view.
  await page.goto("/sites?condition=fibromyalgia&countries=Germany&view=publications", { waitUntil: "commit" });
  await expect(page.getByTestId("pub-loading").locator("[data-step=mesh]")).toHaveAttribute("data-state", "done");
  await expect(page.getByTestId("pub-loading")).toHaveCount(0);
  // Only for signed-in presenters.
  expect((await page.request.get("/sites/progress?condition=fibromyalgia", { headers: { cookie: "" } })).status()).toBe(401);
});

test("Site Intelligence: the disease overview opens both searches", async ({ page }) => {
  await signIn(page);
  for (const [address, results] of [
    ["/sites?condition=lung+cancer&countries=Germany&countries=Spain", "si-summary"],
    ["/sites?mode=rwd&cat=all&go=1&condition=lung+cancer&countries=Germany", "ov-summary"],
  ]) {
    await page.goto(address);
    const dx = page.getByTestId("dx");
    await expect(dx).toHaveAttribute("data-ready", "true");
    // First on the page: over the numbers of the search.
    const numbers = results === "si-summary" ? page.getByTestId("si-sites") : page.getByTestId("ov-total");
    await expect(numbers).toBeVisible();
    expect((await dx.boundingBox())!.y).toBeLessThan((await numbers.boundingBox())!.y);
    await expect(page.getByTestId("dx-plain")).toContainText("cells in the lung grow without control");
    await expect(page.getByTestId("dx-clinical")).toContainText("40 of 100 000 adults");
    // Left out: an invented passage, a wrong number, a medicine the paper does not name, "approved" from a paper, what the second reading doubts.
    for (const t of ["invented sentence", "41 of 100 000", "Notinpaper", "is approved for spread disease", "Doubtful"]) await expect(dx).not.toContainText(t);
    await expect(page.getByTestId("dx-plain").locator("sup a").first()).toHaveAttribute("href", "https://pubmed.ncbi.nlm.nih.gov/99000101/");
    await expect(page.getByTestId("dx-plain").locator("sup a").first()).toHaveAttribute("title", /grow without control.*J Fict Med, 2025/);
    await expect(page.getByTestId("dx-med-count")).toHaveText("1 in the EU (EMA), 2 in the US (FDA)");
    // Folded at first; it stays open while the view changes.
    if ((await dx.getAttribute("data-open")) === "false") await page.getByTestId("dx-toggle").click();
    await expect(page.getByTestId("dx-treatment")).toContainText("Spread disease is first treated with examplinib or testumab");
    const table = page.getByTestId("dx-table");
    await expect(table.getByRole("row")).toHaveCount(3);
    await expect(table).toContainText("examplinib");
    await expect(table).toContainText("“indicated for the treatment of adults with advanced lung cancer whose tumour is EXM-1 positive”");
    await expect(table).toContainText("and 1 other product");
    await expect(table).not.toContainText("misquotine");
    await expect(page.getByTestId("dx-related")).toContainText("(2)");
    await expect(dx).not.toContainText("notthisol");
    // Beside the approved medicines: what is used, what is being developed, each fact with its source.
    await expect(page.getByTestId("dx-specific")).toContainText("no medicine was approved for tumours without EXM-1");
    await page.getByTestId("dx-tile-practice").click();
    const practice = page.getByTestId("dx-practice");
    await expect(practice.getByRole("row")).toHaveCount(3);
    await expect(practice.getByRole("row", { name: /Fictiplatin/ })).toContainText("Not on EMA's or FDA's list for it");
    await expect(practice.getByRole("row", { name: /Breathing exercises/ })).toContainText("Not a medicine");
    await page.getByTestId("dx-tile-pipeline").click();
    const pipeline = page.getByTestId("dx-pipeline");
    await expect(pipeline.getByRole("row")).toHaveCount(3);
    await expect(pipeline.getByRole("row", { name: /Candidatib/ })).toContainText("phase 3, recruiting, end December 2029");
    await expect(pipeline.getByRole("row", { name: /Candidatib/ })).toContainText("Approved for something else in the US: “CANDIDOX is a fictional pathway blocker");
    await expect(pipeline.getByRole("row", { name: /Haltumab/ })).toContainText("Stopped (phase 2)");
    await expect(pipeline.getByRole("link", { name: "example-pharma.example" }).first()).toHaveAttribute("title", /received orphan designation for lung cancer in March 2025/);
    // Left out: an invented passage, a wrong number, a site that is never read, a setting its source does not show.
    for (const t of ["Invented therapy", "9 of 10", "Notused", "Wrong setting", "NCT00000000"]) await expect(dx).not.toContainText(t);
    await page.getByTestId("dx-about-i").click();
    await expect(page.getByTestId("dx-about")).toContainText("not medical advice");
    await expect(page.getByTestId("dx-sources").getByRole("listitem")).toHaveCount(2);
    await page.keyboard.press("Escape");
  }
  await page.getByTestId("dx-toggle").click();
  // A disease without an overview says so and nothing else; a search without a disease has no panel.
  await page.goto("/sites?mode=rwd&cat=all&go=1&condition=fibromyalgia&countries=Germany");
  await expect(page.getByTestId("dx-text-state")).toContainText("no overview is written");
  await page.goto("/sites?mode=rwd&cat=all&go=1&countries=Germany");
  await expect(page.getByTestId("ov-summary")).toBeVisible();
  await expect(page.getByTestId("dx")).toHaveCount(0);
  expect((await page.request.get("/sites/overview?condition=" + encodeURIComponent('"a" AND b'))).status()).toBe(400);
});

test("Site Intelligence: the disease overview needs an account", async ({ request }) => {
  expect((await request.get("/sites/overview?condition=lung+cancer")).status()).toBe(401);
});
