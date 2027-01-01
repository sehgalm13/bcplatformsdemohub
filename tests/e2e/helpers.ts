import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page } from "@playwright/test";

export interface Fixtures {
  /** A saved search of 45 days ago, and studies from before studies started with a saved search. */
  oldSearch: string;
  oldStudy: string;
  unsearched: string;
  accountId: string;
  valid: string;
  expired: string;
  revoked: string;
  sentinel: string;
  presenterPassword: string;
  adminPassword: string;
}

export function fixtures(): Fixtures {
  return JSON.parse(readFileSync(path.join(import.meta.dirname, ".fixtures/tokens.json"), "utf8"));
}

export async function signInAs(page: Page, username: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

export async function signIn(page: Page, as: "presenter" | "admin" = "presenter") {
  const f = fixtures();
  await signInAs(page, `e2e-${as}`, as === "admin" ? f.adminPassword : f.presenterPassword);
  await expect(page.getByRole("heading", { name: "Welcome to the Demo Hub" })).toBeVisible();
}

/** Uploads a file on Admin uploads (signed in as an admin) and waits for the page to come back. */
export async function adminUpload(page: Page, kind: string, file: { name: string; mimeType: string; buffer: Buffer }) {
  await page.goto("/admin/uploads");
  await page.getByTestId(`au-file-${kind}`).setInputFiles(file);
  await page.getByTestId(`au-submit-${kind}`).click();
  await page.waitForURL(new RegExp(`/admin/uploads\\?kind=${kind}`));
}
