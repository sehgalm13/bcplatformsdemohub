import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { fixtures, signIn } from "./helpers";

// The dev server runs offline: fictional registry records (CTGOV_FIXTURE) and a fictional answer of Claude (PROTOCOL_AI_FIXTURE).
const SEARCH = "/sites?condition=lung+cancer&countries=Germany&countries=France&status=any";

/** On the sign-in page that is open. */
async function signInHere(page: Page, username: "e2e-admin") {
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(fixtures().adminPassword);
  await page.getByRole("button", { name: "Sign in" }).click();
}

async function save(page: Page, customer: string, comment: string) {
  await page.getByTestId("ss-save").click();
  await page.getByTestId("ss-customer").fill(customer);
  await page.getByTestId("ss-comment").fill(comment);
  await page.getByTestId("ss-submit").click();
  await page.waitForURL(/\/sites\/saved\/[a-z0-9]+\?v=1/);
  await expect(page.getByTestId("ss-settings")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("ss-working")).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByTestId("ss-background-working")).toHaveCount(0, { timeout: 60_000 });
}

test("a search is saved with its results and a checked summary, changed into a new version, and shared by link and email", async ({ page, browser, context }) => {
  test.setTimeout(150_000);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await signIn(page);
  await page.goto(SEARCH);
  await save(page, "E2E Fictional Pharma", "Which E2E hospitals have done this?");

  // What was searched, in words; the results as the page showed them.
  await expect(page.getByTestId("ss-for")).toContainText("E2E Fictional Pharma");
  await expect(page.getByTestId("ss-settings")).toContainText("Germany, France");
  await expect(page.getByTestId("ss-settings")).toContainText("Any status");
  await expect(page.getByTestId("ss-figures")).toContainText("Institutions");
  await expect(page.getByTestId("ss-table-hospitals").locator("tbody tr")).toHaveCount(4);
  // Papers that could not be counted are a dash, explained behind the column's "i".
  await expect(page.getByTestId("ss-table-hospitals")).not.toContainText("not counted");
  // The dashboard: a figure at the top, a bar and a chip narrow the map, the charts and the list together.
  const count = page.getByTestId("db-count");
  await expect(page.getByTestId("db-map")).toContainText("on the map");
  await expect(count).toContainText("All 4");
  await page.getByTestId("db-Country").getByRole("button", { name: /France/ }).click();
  await expect(count).not.toContainText("All 4");
  await expect(page.getByTestId("ss-table-hospitals").locator("tbody")).not.toContainText("Germany");
  await page.getByTestId("db-clear").click();
  await expect(count).toContainText("All 4");
  await page.getByTestId("ss-figures").getByRole("button", { name: /Institutions recruiting now/ }).click();
  await expect(page.getByTestId("db-panel").getByRole("button", { name: /Recruiting now/ }).first()).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("db-clear").click();
  // One hospital opens with its studies; one of them leads to the study, and back to its hospitals.
  await page.getByTestId("ss-table-hospitals").locator("tbody tr").first().getByRole("link").first().click();
  const detail = page.getByTestId("db-detail");
  const hospital = (await page.getByTestId("ss-table-hospitals").locator("tbody tr").first().locator("th .mn").innerText()).trim();
  await expect(detail.locator("h3")).toContainText(hospital);
  await expect(detail).toContainText(/Registered studies \d/);
  await detail.locator(".db-related .mn").first().click();
  await expect(page.getByRole("tab", { name: /Registered studies/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("db-detail").locator(".db-related")).toContainText(hospital);
  await page.getByTestId("db-detail-close").click();
  await expect(page.getByTestId("db-detail")).toHaveCount(0);
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByTestId("db-save").click()]);
  expect(file.suggestedFilename()).toBe("Lung cancer - Registered studies.csv");
  await page.getByRole("tab", { name: "Institutions", exact: true }).click();
  await page.getByTestId("ss-column-i").first().click();
  await expect(page.getByTestId("si-tip")).toContainText("It does not mean zero");
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: /Registered studies/ }).click();
  await expect(page.getByTestId("ss-table-studies").locator("tbody tr")).toHaveCount(4);
  await page.getByRole("tab", { name: /Study papers/ }).click();
  await expect(page.getByTestId("ss-table-papers").locator("tbody tr")).toHaveCount(5);
  // With a project background there is no summary beside it: nothing is said twice.
  await expect(page.getByTestId("ss-summary")).toHaveCount(0);
  await expect(page.getByTestId("ss-comments")).toContainText("Which E2E hospitals have done this?");
  // The project background: the disease, what the customer wants in the comment's words, what the searches show; nothing invented.
  const bg = page.getByTestId("ss-background");
  await expect(page.getByTestId("sv-headline")).toHaveText("E2E Fictional Pharma asks about Lung cancer: this fictional search shows 4 institutions.");
  // What the disease is stands in the overview just above.
  await expect(page.getByTestId("pb-disease")).toHaveCount(0);
  await expect(page.getByTestId("pb-needs")).toBeVisible();
  // The comment's own words are at hand on the point; one point alone has nothing to open.
  await expect(page.getByTestId("pb-needs").getByTitle("From the comments: “Which E2E hospitals have done this?”")).toBeVisible();
  await expect(page.getByTestId("nd-row")).toHaveCount(1);
  await expect(page.getByTestId("nd-row").getByRole("button")).toHaveCount(0);
  await expect(page.getByTestId("pb-needs")).toContainText("Answered");
  await expect(page.getByTestId("pb-needs")).toContainText("do not show how many patients");
  await expect(page.getByTestId("pb-clarify")).toContainText("Which patients does E2E Fictional Pharma mean?");
  for (const t of ["987654", "Invented Hospital", "invented wish", "Doubtful"]) await expect(bg).not.toContainText(t);
  // It rests on the other searches too: real-world data sources beside the trials.
  await page.getByTestId("pb-about-i").click();
  await expect(page.getByTestId("pb-about")).toContainText("All real-world data sources");
  await page.keyboard.press("Escape");
  expect((await bg.boundingBox())!.y).toBeLessThan((await page.getByTestId("ss-results").boundingBox())!.y);
  await page.getByTestId("db-search-1").click();
  await expect(page.getByTestId("db-panel")).toBeVisible();
  // The disease overview as it was that day: shown first, folded, and never asked for again.
  await expect(page.getByTestId("dx-plain")).toContainText("cells in the lung grow without control");
  await expect(page.getByTestId("dx-med-count")).toContainText("1 in the EU (EMA), 2 in the US (FDA)");

  // Changed and run again: a further version; the first stays.
  await page.getByTestId("ss-change").click();
  await page.waitForURL(/\/sites\?condition=lung/);
  await page.goto("/sites?condition=lung+cancer&countries=Germany&status=any");
  await expect(page.getByTestId("ss-save")).toHaveText("Save as new version");
  await page.getByTestId("ss-save").click();
  await expect(page.getByTestId("ss-save-box")).toContainText("Added to Lung cancer for E2E Fictional Pharma");
  await page.getByTestId("ss-comment").fill("E2E: Germany only.");
  await page.getByTestId("ss-submit").click();
  await page.waitForURL(/v=2/, { timeout: 60_000 });
  await page.waitForURL(/\?v=2/);
  await expect(page.getByTestId("ss-working")).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByTestId("ss-background-working")).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByTestId("ss-changes")).toContainText("Countries: Germany, France Germany", { timeout: 30_000 });
  await expect(page.getByTestId("ss-versions").getByRole("link")).toHaveCount(2);
  await page.getByTestId("ss-versions").getByRole("link", { name: /Version 1/ }).click();
  await expect(page.getByTestId("ss-settings")).toContainText("Germany, France");
  await page.getByTestId("ss-versions").getByRole("link", { name: /Version 2/ }).click();
  await page.waitForURL(/\?v=2/);

  // Save as PDF: a document made for A4 with every list in full, nothing sticking out of a cell or the page.
  await page.evaluate(() => (window.print = () => void document.body.setAttribute("data-printed", "1")));
  await page.getByTestId("sv-print").click();
  await expect(page.locator("body[data-printed]")).toHaveCount(1);
  await page.emulateMedia({ media: "print" });
  const paper = page.getByTestId("paper");
  await expect(paper).toBeVisible();
  await expect(page.getByTestId("ss-results")).toBeHidden();
  for (const x of ["For E2E Fictional Pharma", "Disease overview", "Clinical summary", "Approved for it", "In development", "Project background", "Institutions", "Registered studies", "Study papers", "Lead sponsors", "Also searched", "E2E: Germany only.", "written by Claude (AI)", "Confidential. This document"]) await expect(paper).toContainText(x);
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 688, height: 1000 }); // A4 without its margins
  const out = await paper.evaluate((root) => {
    const at = root.getBoundingClientRect();
    return [...root.querySelectorAll("*")].flatMap((e) => {
      const r = e.getBoundingClientRect();
      const cell = e.closest("td, th, li, .pp-chart")?.getBoundingClientRect() ?? at;
      return r.width && (r.right > cell.right + 1 || r.right > at.right + 1 || r.left < at.left - 1) ? [`${e.tagName} ${(e.textContent ?? "").slice(0, 60)}`] : [];
    });
  });
  expect(out).toEqual([]);
  await page.setViewportSize(size);
  await page.emulateMedia({ media: null });
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await expect(paper).toHaveCount(0);

  // Share and email: one click makes the link and copies the formatted email.
  await page.getByTestId("ss-share").click();
  await expect(page.getByTestId("ss-warning")).toContainText("Anyone with the link sees everything");
  await page.getByTestId("ss-name").fill("Alex");
  await page.getByTestId("ss-email").fill("alex@example.com");
  await page.getByTestId("ss-user").selectOption("e2e-admin");
  const sent = page.waitForRequest((r) => r.method() === "POST" && r.url().includes("/sites/saved/"));
  await page.getByTestId("ss-share-send").click();
  expect((await sent).postData() ?? "", "the recipient's address never reaches the hub").not.toContain("alex@example.com");
  await expect(page.getByTestId("ss-copied")).toBeVisible();
  const url = (await page.getByTestId("ss-link").textContent())!.trim();
  expect(url).toMatch(/\/s\/[A-Za-z0-9_-]{43}$/);
  const mail = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    return { html: await (await item.getType("text/html")).text(), text: await (await item.getType("text/plain")).text() };
  });
  for (const m of [mail.html, mail.text]) {
    expect(m).toContain("Dear Alex,");
    expect(m).toContain("I have shared the search with you on Demo Hub.");
    expect(m).toContain(url);
    expect(m).toContain("E2E: Germany only.");
    expect(m).toMatch(/project background/i);
    expect(m).toContain("What E2E Fictional Pharma wants");
    expect(m).not.toContain("is the first of");
    expect(m).not.toContain("Greta Beispiel");
    // What the disease is stands in the overview, as on the page, and not in the background again.
    expect(m).toContain("cells in the lung grow without control");
    expect(m).not.toContain("is a fictional disease of the lung");
    expect(m).toMatch(/approved for it[\s\S]*examplinib[\s\S]*testumab[\s\S]*in development[\s\S]*Candidatib/i);
    expect(m).toContain("Confidential.");
  }
  // The page as an email: logo and map travel inside it, nothing is loaded from a server, and it is short enough for Gmail.
  const pictures = [...mail.html.matchAll(/<img[^>]*src="([^"]{0,22})/g)].map((x) => x[1]);
  expect(pictures).toEqual(Array(3).fill("data:image/png;base64,"));
  expect(mail.html).toMatch(/alt="Lung cancer\. For E2E Fictional Pharma/);
  expect(mail.html).toContain("Where they are");
  expect(mail.html.replace(/data:image\/png;base64,[A-Za-z0-9+/=]+/g, "").length).toBeLessThan(100_000);
  await expect(page.frameLocator('[data-testid="ss-preview"]').getByRole("heading", { name: "Project background" })).toBeVisible();
  const [draft] = await Promise.all([page.waitForEvent("download"), page.getByTestId("ss-eml").click()]);
  const eml = readFileSync((await draft.path())!, "utf8");
  for (const x of ["X-Unsent: 1", "Content-ID: <bc-platforms-logo>", "Content-ID: <bc-search-title>", "Content-ID: <bc-search-map>", "To: alex@example.com"]) expect(eml).toContain(x);
  await page.getByTestId("ss-share-box").getByLabel("Close").click();
  // For Outlook the draft comes in one click, without pasting.
  await page.getByTestId("ss-share").click();
  const [ready] = await Promise.all([page.waitForEvent("download"), page.getByTestId("ss-share-outlook").click()]);
  expect(ready.suggestedFilename()).toBe("Shared search Lung cancer for E2E Fictional Pharma.eml");
  await expect(page.getByTestId("ss-drafted")).toBeVisible();
  await page.getByTestId("ss-share-box").getByLabel("Close").click();
  // A comment written after sharing stays in the hub.
  await page.getByTestId("ss-new-comment").fill("E2E: only for us.");
  await page.getByRole("button", { name: "Add comment" }).click();
  await expect(page.getByTestId("ss-comments")).toContainText("E2E: only for us.");

  // The background is written again with it; the link keeps the one of its day.
  await page.getByRole("button", { name: "Update it with the new comments" }).click();
  await expect(page.getByTestId("ss-background-due")).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByTestId("ss-background-working")).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByTestId("pb-needs").getByTitle(/only for us/)).toHaveCount(1);

  // Without an account: everything as saved, and nothing to do but look.
  const guest = await browser.newContext();
  const g = await guest.newPage();
  const asked: string[] = [];
  g.on("request", (r) => void (r.url().includes("/sites/") && asked.push(r.url())));
  const answer = await g.goto(url);
  expect(answer!.headers()["cache-control"]).toContain("no-store");
  expect(answer!.headers()["x-robots-tag"]).toContain("noindex");
  await expect(g.getByRole("heading", { level: 1 })).toHaveText("Lung cancer");
  await expect(g.getByTestId("ss-shared-page")).toContainText("E2E Fictional Pharma");
  await expect(g.getByTestId("ss-comments")).toContainText("E2E: Germany only.");
  await expect(g.getByTestId("ss-comments")).not.toContainText("only for us");
    // KOLs are for internal use: no name on a shared link
    expect(await g.content()).not.toContain("Greta Beispiel");
  await expect(g.getByTestId("pb-needs").getByTitle(/E2E: Germany only\./)).toHaveCount(1);
  await expect(g.getByTestId("sv-headline")).toContainText("this fictional search shows");
  await expect(g.getByTestId("ss-table-hospitals")).toBeVisible();
  await g.getByTestId("dx-tile-pipeline").click();
  await expect(g.getByTestId("dx-pipeline")).toContainText("Candidatib");
  await g.getByTestId("dx-toggle").click();
  await g.getByTestId("dx-tile-approved").click();
  await expect(g.getByTestId("dx-treatment")).toContainText("examplinib or testumab");
  await expect(g.getByTestId("dx-table").getByRole("row")).toHaveCount(3);
  expect(asked, "a page behind a link asks the hub for nothing").toEqual([]);
  await expect(g.locator("form, [data-testid=ss-change], [data-testid=ss-share]")).toHaveCount(0);
  await g.goto(page.url());
  await expect(g).toHaveURL(/\/login/);

  // With an account: signing in from the link leads to the search in the hub, where it can be changed.
  await g.goto(url);
  await g.getByTestId("ss-signin").click();
  await signInHere(g, "e2e-admin");
  await g.waitForURL(/\/sites\/saved\/[a-z0-9]+\?v=2/);
  await expect(g.getByTestId("ss-change")).toBeVisible();
  await guest.close();

  // Switched off, it opens nothing.
  await page.reload();
  // The first link is the older of the two: the one Alex opened.
  await expect(page.getByTestId("ss-link-row")).toHaveCount(2);
  const row = page.getByTestId("ss-link-row").last();
  await expect(row).toContainText("Alex");
  await expect(row).toContainText("times");
  page.once("dialog", (d) => d.accept());
  await row.getByTestId("ss-off").click();
  await expect(row).toContainText("Switched off");
  const late = await browser.newContext();
  const l = await late.newPage();
  await l.goto(url);
  await expect(l.getByTestId("link-unavailable")).toBeVisible();
  await late.close();

  page.once("dialog", (d) => d.accept());
  await page.getByTestId("ss-delete").click();
  await page.waitForURL(/deleted=1/);
});

test("a real-world data search is saved too, and only its people see it", async ({ page, browser }) => {
  await signIn(page);
  await page.goto("/sites?mode=rwd&cat=all&go=1&condition=lung+cancer");
  await save(page, "E2E Data Customer", "");
  await expect(page.getByTestId("ss-settings")).toContainText("All real-world data sources");
  await expect(page.getByTestId("ss-table-institutions")).toBeVisible();
  await expect(page.getByTestId("sv-headline")).toContainText("fictional search");
  const at = page.url();
  await page.goto("/sites/saved");
  await expect(page.getByTestId("ss-row").filter({ hasText: "E2E Data Customer" })).toHaveCount(1);

  // One source's own list.
  await page.goto("/sites?mode=rwd&cat=bbmri&go=1&condition=lung+cancer");
  await save(page, "E2E Biobank Customer", "");
  await expect(page.getByTestId("ss-settings")).toContainText("BBMRI-ERIC Directory (biobanks)");
  await expect(page.getByTestId("ss-table-collections").locator("tbody tr").first()).toBeVisible();

  const other = await browser.newContext();
  const o = await other.newPage();
  await o.goto("/login");
  await signInHere(o, "e2e-admin");
  await o.waitForURL((u) => !u.pathname.startsWith("/login"));
  await o.goto(at);
  await expect(o.getByTestId("ss-none")).toBeVisible();
  await other.close();
});

test("a feasibility study links to a saved search: colleagues can open it, and only the hub shows the study", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await signIn(page);
  await page.goto(SEARCH);
  await save(page, "E2E Fictional Pharma", "Before the protocol");
  const saved = page.url().split("?")[0];
  const colleague = await (await browser.newContext()).newPage();
  await colleague.goto("/login");
  await signInHere(colleague, "e2e-admin");
  await expect(colleague.getByRole("heading", { name: "Welcome to the Demo Hub" })).toBeVisible();
  await colleague.goto(saved);
  await expect(colleague.getByTestId("ss-none")).toBeVisible();

  await page.goto("/feasibility");
  if (!(await page.getByTestId("fz-create").isVisible())) await page.getByTestId("fz-start-link").click();
  const title = `E2E linked study ${Date.now()}`;
  await page.getByLabel("Customer").fill("E2E Fictional Pharma");
  await page.getByLabel("Study title").fill(title);
  await page.getByLabel("Lead").fill("E2E lead");
  await page.getByTestId("fz-create").click();
  await expect(page).toHaveURL(/tab=protocol/);
  await page.goto(`${page.url().split("?")[0]}?tab=overview`);
  const study = page.url();
  await page.getByTestId("fs-saved-open").click();
  await page.getByLabel("Saved search", { exact: true }).selectOption(saved.split("/").pop()!);
  await page.getByRole("button", { name: "Link it" }).click();
  await expect(page.getByTestId("fs-saved-link")).toHaveAttribute("href", `/sites/saved/${saved.split("/").pop()}`);

  // The study can be opened by everyone in the hub, and so can the search it links to
  await colleague.goto(study);
  await colleague.getByTestId("fs-saved-link").click();
  await expect(colleague.getByTestId("ss-settings")).toBeVisible();
  await colleague.getByTestId("ps-open").click();
  await expect(colleague.getByTestId("ps-list")).toContainText(title);
  await page.goto(saved);
  await expect(page.getByTestId("ps-open")).toHaveText("Feasibility study");
  await page.getByTestId("ps-open").click();
  await expect(page.getByTestId("ps-submit")).toBeHidden();
  await page.getByTestId("ps-another").click();
  await expect(page.getByTestId("ps-submit")).toBeVisible();
  // Taken off again
  await page.goto(study);
  await page.getByRole("button", { name: "Take the link off" }).click();
  await expect(page.getByTestId("fs-saved-link")).toHaveCount(0);
  await colleague.context().close();
});

test("a study is planned from a saved search: the same settings, the protocol's own countries offered, nothing of it on the private link", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await signIn(page);
  await page.goto("/sites?condition=lung+cancer&countries=Germany&countries=France&since=2016");
  await save(page, "E2E Fictional Pharma", "Before the protocol");
  const saved = page.url().split("?")[0];
  await page.getByTestId("ps-open").click();
  await expect(page.getByTestId("ps-customer")).toHaveValue("E2E Fictional Pharma");
  await expect(page.getByTestId("ps-title")).toHaveValue("Lung cancer");
  const title = `E2E planned study ${Date.now()}`;
  await page.getByTestId("ps-title").fill(title);
  await page.getByTestId("ps-customer").fill("e2e fictional pharma");
  await page.getByTestId("ps-submit").click();
  await expect(page).toHaveURL(/\/feasibility\/[^/?]+\?tab=protocol/);
  await expect(page.getByTestId("fz-msg")).toContainText("The study is planned.");
  const study = page.url().split("?")[0];
  // The customer's account whatever its case, and not searched yet.
  await expect(page.getByTestId("fz-study-band")).toContainText("E2E Fictional Pharma");
  await expect(page.getByTestId("fz-step-search")).toHaveAttribute("data-done", "0");

  // The protocol (fictional) names other countries than the saved search.
  const fx = JSON.parse(readFileSync(new URL("./fixtures/protocol-ai.json", import.meta.url), "utf8")) as { protocol: string };
  await page.getByTestId("fz-protocol-text").fill(fx.protocol);
  await page.getByTestId("fz-save-protocol").click();
  await expect(page.getByTestId("fz-msg")).toContainText("Saved.");
  await page.getByTestId("fz-read").click();
  await expect(page.getByTestId("fz-msg")).toContainText("items proposed");
  await page.getByTestId("fz-step-search").click();
  await expect(page.locator("[name=condition]")).toHaveValue("lung cancer");
  await expect(page.locator("[name=since]")).toHaveValue("2016");
  await expect(page.getByTestId("fk-filled")).toContainText("Filled in from the saved search");
  await expect(page.getByTestId("fk-differs")).toContainText("The saved search differs from the protocol: it leaves out");
  // The same results as the saved search, now ranked by the protocol.
  await page.getByRole("button", { name: "Find sites" }).click();
  await expect(page.getByTestId("fk-own")).toContainText("The study's own search");
  await expect(page.getByTestId("si-sort")).toHaveValue("match");
  await expect(page).toHaveURL(/since=2016/);
  await expect(page.getByTestId("fk-differs")).toContainText("This search differs from the protocol");
  await page.getByTestId("fk-differs").getByRole("link").click();
  await expect(page.getByTestId("fk-differs")).toHaveCount(0);
  await expect(page.getByTestId("fk-other")).toContainText("Not the study's own search.");

  // The hub leads from one to the other; the private link says nothing of the study.
  await page.goto(`${study}?tab=overview`);
  await expect(page.getByTestId("fs-saved-link")).toHaveAttribute("href", `/sites/saved/${saved.split("/").pop()}`);
  await page.goto(saved);
  await page.getByTestId("ps-open").click();
  await page.getByTestId("ps-list").getByRole("link", { name: title }).click();
  await expect(page).toHaveURL(new RegExp(study.split("/").pop()!));
  await page.goto(saved);
  await page.getByTestId("ss-share").click();
  const sent = page.waitForRequest((r) => r.method() === "POST" && r.url().includes("/sites/saved/"));
  await page.getByTestId("ss-share-send").click();
  await sent;
  const link = (await page.getByTestId("ss-link").textContent())!.trim();
  await page.getByTestId("ss-share-box").getByLabel("Close").click();
  await page.getByTestId("ss-share").click();
  const [ready] = await Promise.all([page.waitForEvent("download"), page.getByTestId("ss-share-outlook").click()]);
  const eml = readFileSync((await ready.path())!, "utf8");
  const mail = [...eml.matchAll(/Content-Transfer-Encoding: base64\r?\n(?:[^\r\n]+\r?\n)*\r?\n([\s\S]+?)\r?\n--/g)].map((m) => Buffer.from(m[1], "base64").toString("utf8")).join("\n");
  expect(mail).toContain("E2E Fictional Pharma");
  expect(mail).not.toContain(title);
  const guest = await (await browser.newContext()).newPage();
  await guest.goto(link);
  await expect(guest.getByTestId("ss-settings")).toBeVisible();
  const seen = await guest.content();
  for (const word of [title, "feasibility", "Feasibility", study.split("/").pop()!]) expect(seen).not.toContain(word);
  await guest.context().close();
});
