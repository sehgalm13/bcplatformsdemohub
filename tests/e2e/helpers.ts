import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page } from "@playwright/test";

export interface Fixtures {
  accountId: string;
  valid: string;
  expired: string;
  revoked: string;
  sentinel: string;
}

export function fixtures(): Fixtures {
  return JSON.parse(readFileSync(path.join(import.meta.dirname, ".fixtures/tokens.json"), "utf8"));
}

export async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Work email").fill("presenter@example.com");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Storylines" })).toBeVisible();
}
