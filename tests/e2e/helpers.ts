import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page } from "@playwright/test";

export interface Fixtures {
  /** A saved search of 45 days ago, and studies from before studies started with a saved search. */
  oldSearch: string;
  /** One of a single source, from before searches went through every page. */
  oldSource: string;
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

export async function signIn(page: Page, as: "presenter" | "admin" | "searcher" = "presenter") {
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

/**
 * Opens a page of a search as a person reaches it: the pages before it are searched first, for the same disease and countries
 * (lung cancer where the address names none).
 */
export async function openPage(page: Page, url: string) {
  const u = new URL(url, "http://x");
  if (!u.searchParams.get("condition")) u.searchParams.set("condition", "lung cancer");
  const scope = new URLSearchParams([...u.searchParams].filter(([k]) => k === "condition" || k === "countries"));
  const at = ["sites", "rwd", "epi", "studies", "results"].indexOf(u.searchParams.get("mode") ?? "sites");
  for (const before of ["", "mode=rwd&cat=all&go=1&", "mode=epi&", "mode=studies&"].slice(0, at)) await page.request.get(`/sites?${before}${scope}`);
  await page.goto(`/sites?${u.searchParams}`);
}

/** Goes through every page of a search, the first with the settings of the address, and opens its results. */
export async function openResults(page: Page, first: string) {
  await page.request.get(first);
  const scope = new URLSearchParams([...new URL(first, "http://x").searchParams].filter(([k]) => k === "condition" || k === "countries"));
  for (const p of ["mode=rwd&cat=all&go=1&", "mode=epi&", "mode=studies&"]) await page.request.get(`/sites?${p}${scope}`);
  await page.goto(`/sites?mode=results&${scope}`);
  await expect(page.getByTestId("sp-found")).toBeVisible({ timeout: 60_000 });
}
