import { expect, test } from "@playwright/test";
import { exportCsv, exportLines } from "../../apps/hub/test/detailed-export-write";
import { adminUpload, signIn } from "./helpers";

/** Detailed patients: an invented upload (never the team's own patients), the page, and the same patient in the other demos. */
test.describe.configure({ mode: "serial" });

const upload = (csv: string) => ({ name: "patients.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });

test("before an upload the page says so, and the demos offer today's patients only", async ({ page }) => {
  await signIn(page);
  await page.goto("/data");
  await page.getByTestId("data-tabs").getByRole("link", { name: "Detailed patients" }).click();
  await expect(page.getByTestId("dp-none")).toContainText("No patients uploaded yet");
  await page.goto("/unify?patient=type-2-diabetes");
  await expect(page.getByTestId("unify-indication").locator("optgroup")).toHaveCount(0);
  await expect(page.getByTestId("unify-indication")).toHaveValue("t2d");
});

test("an admin uploads patients; a file with a person's name is refused and changes nothing", async ({ page }) => {
  await signIn(page, "admin");
  await adminUpload(page, "detailed-patients", upload(exportCsv()));
  await expect(page.getByTestId("au-result-detailed-patients")).toContainText("Loaded 3 synthetic patients with 52 records");
  const bad = exportLines().map((l) => (l[2] === "observation" && l[0] === "records" ? [l[0], l[1], l[2], 1, "20261201,,43054909,,,,,Abc604 Defg12"] : l)) as ReturnType<typeof exportLines>;
  await adminUpload(page, "detailed-patients", upload(exportCsv(bad)));
  await expect(page.getByTestId("au-result-detailed-patients")).toContainText("looks like a person's name");
  await expect(page.getByTestId("au-status-detailed-patients")).toContainText("3 patients");
});

test("the page: diseases with their numbers, the timeline, a test over time, every record", async ({ page }) => {
  await signIn(page);
  await page.goto("/data/patients");
  await expect(page.getByTestId("dp-head")).toContainText("Woman, 66");
  const list = page.getByTestId("dp-diseases");
  await expect(list.getByRole("link", { name: "Type 2 diabetes 2" })).toHaveAttribute("aria-current", "true");
  await expect(list).toContainText("Lupus 0");
  await expect(page.getByTestId("dp-timeline")).toContainText("Metformin hydrochloride 500 mg");
  await expect(page.getByTestId("dp-value").locator("circle")).toHaveCount(12);
  await page.getByTestId("dp-kind-allergies").click();
  await expect(page.getByTestId("dp-record").getByRole("row")).toHaveCount(2);
  await expect(page.getByTestId("dp-record")).toContainText("rash (severe)");
  await page.getByTestId("dp-pick").selectOption("type-2-diabetes-2");
  await expect(page.getByTestId("dp-head")).toContainText("Man, 80, died");
  await list.getByRole("link", { name: "Breast cancer 1" }).click();
  await expect(page.getByTestId("dp-young")).toContainText("Not plausible");
});

test("the same patient in BC Unify, the patient summary and a category, and on a slide", async ({ page }) => {
  await signIn(page);
  await page.goto("/data/patients?patient=type-2-diabetes");
  await page.getByTestId("dp-to-unify").click();
  await expect(page.getByTestId("unify-indication")).toHaveValue("patient:type-2-diabetes");
  await expect(page.getByTestId("unify-glance")).toContainText("50 raw records");
  await page.getByRole("button", { name: /Review and trace/ }).click();
  await page.getByRole("button", { name: /Approve all/ }).click();
  await page.getByRole("button", { name: /Research-ready/ }).click();
  await expect(page.getByTestId("unify-waiting")).toHaveCount(0);
  await expect(page.getByTestId("unify-omop")).toContainText("concept 201826");
  await page.getByTestId("dp-about-i").click();
  await expect(page.getByTestId("dp-about")).toContainText("not with BC Unify");
  await page.keyboard.press("Escape");
  await page.goto("/ehds/primary-use/patient-summary?patient=type-2-diabetes&stage=assemble");
  await expect(page.getByTestId("ps-section-allergies")).toContainText("Example nut");
  await expect(page.getByTestId("ps-section-vaccinations")).toContainText("2 doses");
  await expect(page.getByTestId("ps-section-patient-provided")).toContainText("Not held");
  await page.goto("/ehds/primary-use/categories/discharge-reports?patient=type-2-diabetes");
  await expect(page.getByTestId("category-example")).toContainText("Admitted 01.03.2026, discharged 04.03.2026");
  await page.getByTestId("pu-indication").selectOption("nsclc");
  await expect(page).toHaveURL(/indication=nsclc/);
  await expect(page.getByTestId("pu-indication-patient")).toHaveCount(0);
  // The patient chosen goes along: the other categories, and the summary through the menu.
  await page.locator(".pu-cat-tabs").getByRole("link", { name: "Imaging" }).click();
  await expect(page).toHaveURL(/categories\/imaging\?indication=nsclc/);
  await page.getByTestId("pu-nav").getByRole("link", { name: "Patient summary" }).click();
  await expect(page.getByTestId("ps-indication")).toHaveValue("nsclc");

  // Opened without a choice, the summary and the other five categories show the same detailed patient.
  await page.goto("/ehds/primary-use/patient-summary?stage=code");
  await expect(page.getByTestId("ps-indication")).toHaveValue("patient:type-2-diabetes");
  await expect(page.getByTestId("ps-glance")).toBeVisible();
  // The presenter's words fit: international codes, not a synthetic vocabulary.
  await page.getByTestId("ps-notes-toggle").click();
  await expect(page.getByTestId("ps-notes")).toContainText("SNOMED CT, LOINC, RxNorm and CVX");
  await expect(page.getByTestId("ps-notes")).not.toContainText("synthetic vocabulary");
  await page.getByTestId("ps-notes-toggle").click();
  await page.goto("/ehds/primary-use");
  await page.getByTestId("demo-categories").click();
  for (const cat of ["Prescriptions", "Dispensations", "Imaging", "Test results", "Discharge"]) {
    await page.locator(".pu-cat-tabs").getByRole("link", { name: new RegExp(cat, "i") }).click();
    await expect(page.locator(".pu-cat-tabs [aria-current=page]")).toHaveText(new RegExp(cat, "i"));
    await expect(page.getByTestId("pu-indication")).toHaveValue("patient:type-2-diabetes");
  }
  // A slide without a patient keeps the lung cancer patient of the extract.
  await page.goto("/embed/patient-summary?stage=sources");
  await expect(page.getByTestId("embed-patient-summary")).not.toContainText("SYN-D");
  await page.goto("/embed/unify?patient=type-2-diabetes&stage=map");
  await expect(page.getByTestId("unify-map")).toContainText("Type 2 diabetes, example");
});
