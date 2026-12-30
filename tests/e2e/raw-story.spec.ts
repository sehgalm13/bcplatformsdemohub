import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { exportCsv, exportLines } from "../../apps/hub/test/detailed-export-write";
import { asZip, rawFiles, SECRETS } from "../../apps/hub/test/raw-files-write";
import { adminUpload, signIn } from "./helpers";

/** BC Unify on raw files: invented Synthea files (never the team's own) chosen as a folder, then the seven steps. */
test.describe.configure({ mode: "serial" });

const omop = { name: "patients.csv", mimeType: "text/csv", buffer: Buffer.from(exportCsv()) };
const folder = (name: string, files = rawFiles()) => {
  const dir = path.join(test.info().outputDir, name);
  mkdirSync(dir, { recursive: true });
  for (const [k, v] of Object.entries(files)) writeFileSync(path.join(dir, `${k}.csv`), v);
  return dir;
};
const choose = async (page: Page, what: string | { name: string; mimeType: string; buffer: Buffer }) => {
  await page.goto("/admin/uploads");
  await page.getByTestId(typeof what === "string" ? "au-folder-raw-patients" : "au-zip-raw-patients").setInputFiles(what);
};
const card = (page: Page) => page.getByTestId("au-raw-patients");

test("the raw folder is read in the browser, checked against the patients, and nothing personal is sent", async ({ page }) => {
  await signIn(page, "admin");
  await adminUpload(page, "detailed-patients", omop);
  const sent: Buffer[] = [];
  await page.route("**/admin/uploads**", async (r) => {
    const b = r.request().postDataBuffer();
    if (b) sent.push(b);
    await r.continue();
  });
  await page.goto("/admin/uploads");
  const before = await page.getByTestId("au-status-raw-patients").innerText();
  const { devices: _gone, ...without } = rawFiles();
  await choose(page, folder("missing", without));
  await expect(page.getByTestId("au-raw-error-raw-patients")).toContainText("Missing: devices.csv");
  // Somebody else's files: the women's histories belong to other people.
  const other = exportLines().map((l) => (l[0] === "records" ? [l[0], l[1], l[2], l[3], l[4].replace(/(^|;)(\d{4})(\d{4})/g, (_m, a, y, d) => `${a}${Number(y) - 1}${d}`)] : l)) as ReturnType<typeof exportLines>;
  await choose(page, folder("other", rawFiles(other)));
  await expect(page.getByTestId("au-result-raw-patients")).toContainText("do not belong to the uploaded OMOP patients");
  await expect(page.getByTestId("au-status-raw-patients")).toHaveText(before);
  await choose(page, folder("csv"));
  await expect(page.getByTestId("au-result-raw-patients")).toContainText("raw records of 3 patients. Every patient was found in OMOP, and every OMOP record has its raw record");
  const all = Buffer.concat(sent).toString("latin1");
  for (const s of SECRETS) expect(all).not.toContain(s);
  await choose(page, { name: "csv.zip", mimeType: "application/zip", buffer: asZip(rawFiles()) });
  await expect(page.getByTestId("au-result-raw-patients")).toContainText("raw records of 3 patients");
});

test("the walkthrough opens on the real files and goes through the seven steps", async ({ page }) => {
  await signIn(page);
  await page.goto("/unify");
  await expect(page.getByTestId("unify-indication")).toHaveValue("patient:type-2-diabetes");
  await expect(page.getByTestId("unify-framing")).toContainText("not with BC Unify");
  await page.getByTestId("us-file-allergies").click();
  await expect(page.getByTestId("us-raw")).toContainText("1191,Unknown,Aspirin");
  await page.getByTestId("us-file-supplies").click();
  await expect(page.getByTestId("us-raw")).toContainText("Example strips");
  await page.locator(".uf-stage h2").click();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("us-words")).toContainText("metformin hydrochloride");
  await page.getByTestId("unify-next").click();
  await expect(page.getByTestId("us-visit")).toContainText("for type 2 diabetes, example");
  await page.getByTestId("unify-next").click();
  await expect(page.getByTestId("us-lane-aside")).toContainText("kept aside for a person");
  const total = await page.getByTestId("us-crossed").innerText();
  await page.getByTestId("us-play").click();
  await expect(page.getByTestId("us-crossed")).not.toHaveText(total);
  await expect(page.getByTestId("us-play")).toHaveText("▶", { timeout: 20_000 });
  await expect(page.getByTestId("us-crossed")).toHaveText(total);
  await page.getByTestId("us-map-who").getByRole("button", { name: "All 3 patients" }).click();
  await page.getByTestId("us-find").fill("aspirin");
  await expect(page.getByTestId("us-codes").getByRole("row")).toHaveCount(2);
  await page.getByTestId("unify-next").click();
  await expect(page.getByTestId("us-unexplained")).toContainText("0unexplained");
  await expect(page.getByTestId("us-findings")).toContainText("Dates of death");
});

test("a decision changes the answers, a record can be followed, and the scripted version is a click away", async ({ page }) => {
  await signIn(page);
  await page.goto("/unify?patient=type-2-diabetes&stage=review");
  await page.getByTestId("us-approve-vaccinations").click();
  await page.getByTestId("us-decision-allergies").getByRole("button", { name: "Keep aside" }).click();
  await page.getByTestId("us-find-record").fill("influenza");
  await page.getByTestId("us-trails").locator("summary").first().click();
  await expect(page.getByTestId("us-trails")).toContainText("would be loaded with its original code 140");
  await page.getByTestId("unify-notes-toggle").click();
  await expect(page.getByTestId("unify-notes")).toContainText("You decide");
  await page.getByTestId("unify-next").click();
  await expect(page.getByTestId("us-q-flu").getByRole("cell").last()).toHaveText("1");
  await expect(page.getByTestId("us-q-aspirin")).toContainText("kept aside");
  await expect(page.getByTestId("us-q-urgent")).toContainText("waiting for your decision");
  await page.getByTestId("unify-version").getByRole("button", { name: /Hospital systems/ }).click();
  await expect(page.getByTestId("unify-ready")).toBeVisible();
  const csv = await page.request.get("/unify/export?patient=type-2-diabetes");
  expect(csv.status()).toBe(200);
  expect(await csv.text()).toContain("Kept aside: no match");
  await page.goto("/embed/unify?patient=type-2-diabetes&stage=ready");
  await expect(page.locator("table.us-answers")).toContainText("flu vaccination");
});

test("the data itself is checked: an issue with its raw line, a person's answer, and what it changes", async ({ page }) => {
  await signIn(page);
  await page.goto("/unify?patient=type-2-diabetes&stage=validate");
  await page.getByTestId("us-part").getByRole("button", { name: /Data quality: 1 issues?/ }).click();
  await expect(page.getByTestId("us-quality-about")).toContainText("These checks run in this hub");
  await expect(page.getByTestId("us-clean")).toContainText("hbA1c far too low", { ignoreCase: true });
  const issue = page.getByTestId("us-issue-breast-cancer-child");
  await expect(issue).toContainText("1 diagnosis of 1 person");
  await issue.locator("summary").click();
  await expect(issue).toContainText("at the age of 7");
  await expect(issue.locator(".us-line")).toContainText("conditions.csv 2017-01-01");
  await issue.getByRole("link").first().click();
  await expect(page.getByTestId("unify-indication")).toHaveValue("patient:breast-cancer");
  await expect(page.getByTestId("us-issue-breast-cancer-child")).toContainText("This patient too");
  await page.getByTestId("unify-next").click();
  await page.getByTestId("us-keep-breast-cancer-child").click();
  await page.getByTestId("unify-next").click();
  await expect(page.getByTestId("us-q-breast-youngest")).toContainText("kept as it is");
  await page.locator(".uf-pipe").getByRole("button", { name: /Review and trace/ }).click();
  await page.getByTestId("us-quality-breast-cancer-child").getByRole("button", { name: "Undo" }).click();
  await page.getByTestId("us-suggested").click();
  await expect(page.getByTestId("us-quality-breast-cancer-child")).toContainText("Set aside.");
  await page.getByTestId("unify-next").click();
  await expect(page.getByTestId("us-q-breast-youngest").getByRole("cell").last()).toContainText("0 people");
  const csv = await page.request.get("/unify/export?patient=breast-cancer");
  expect(await csv.text()).toContain("Breast cancer diagnosed in a child");
  await page.goto("/embed/unify?patient=type-2-diabetes&stage=validate&part=quality");
  await expect(page.getByTestId("us-quality")).toContainText("Breast cancer diagnosed in a child");
});

test("with new OMOP patients the raw files are asked for again and not shown", async ({ page }) => {
  await signIn(page, "admin");
  await adminUpload(page, "detailed-patients", omop);
  await expect(page.getByTestId("au-outdated-raw-patients")).toContainText("choose the raw folder of the new patients");
  await expect(card(page)).toHaveClass(/au-todo/);
  await page.goto("/unify");
  await expect(page.getByTestId("unify-indication")).toHaveValue("t2d");
  await page.goto("/unify?patient=type-2-diabetes");
  await expect(page.getByTestId("unify-sources")).toBeVisible();
  await expect(page.getByTestId("unify-version")).toHaveCount(0);
  expect((await page.request.get("/unify/export?patient=type-2-diabetes")).status()).toBe(404);
});
