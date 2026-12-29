import { expect, test } from "@playwright/test";
import { fixtures, signIn, signInAs } from "./helpers";

test("wrong password is rejected with a generic message", async ({ page }) => {
  await signInAs(page, "e2e-presenter", "definitely-not-the-password");
  await expect(page.getByTestId("login-error")).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
  // The username stays, only the password is typed again; it can be shown.
  await expect(page.getByLabel("Username")).toHaveValue("e2e-presenter");
  const password = page.getByLabel("Password");
  await expect(password).toHaveValue("");
  await expect(password).toBeFocused();
  await password.fill("abc");
  await expect(password).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: /^Show/ }).click();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: /^Hide/ }).click();
  await expect(password).toHaveAttribute("type", "password");
});

test("non-admins cannot open user management", async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole("link", { name: "Admin", exact: true })).toHaveCount(0);
  await page.goto("/admin/users");
  await expect(page.getByRole("heading", { name: "Welcome to the Demo Hub" })).toBeVisible();
});

test("admin adds a user, who must change the temporary password", async ({ page, browser }) => {
  await signIn(page, "admin");
  await page.getByRole("link", { name: "Admin", exact: true }).click();
  await page.getByTestId("admin-tabs").getByRole("link", { name: "Users" }).click();
  await page.waitForURL(/\/admin\/users/);
  const username = `e2e-new-${Date.now().toString(36)}`;
  await page.getByLabel("Username").fill(username);
  await page.getByRole("button", { name: "Add user" }).click();
  const temp = (await page.getByTestId("temp-password").locator(".link-box").innerText()).trim();
  expect(temp.length).toBeGreaterThanOrEqual(12);

  const ctx = await browser.newContext();
  const user = await ctx.newPage();
  await signInAs(user, username, temp);
  await expect(user).toHaveURL(/\/password/);
  await user.goto("/accounts");
  await expect(user).toHaveURL(/\/password/);

  const newPassword = "a-new-password-for-e2e";
  await user.getByLabel("Current password").fill(temp);
  await user.getByLabel(/^New password/).fill(newPassword);
  await user.getByLabel("Repeat new password").fill(newPassword);
  await user.getByRole("button", { name: "Save password" }).click();
  await expect(user.getByRole("heading", { name: "Welcome to the Demo Hub" })).toBeVisible();
  await ctx.close();

  // Disabled users can no longer sign in.
  const row = page.getByTestId("user-row").filter({ hasText: username });
  await row.getByRole("button", { name: "Disable" }).click();
  await expect(row).toContainText("Disabled");
  const ctx2 = await browser.newContext();
  const again = await ctx2.newPage();
  await signInAs(again, username, newPassword);
  await expect(again.getByTestId("login-error")).toBeVisible();
  await ctx2.close();
});

test("signing in works before the page's scripts are ready", async ({ browser }) => {
  // Without scripts the browser sends the form itself, as it does on a slow connection when one is quicker than the page.
  const c = await browser.newContext({ javaScriptEnabled: false });
  const p = await c.newPage();
  await p.goto("/login");
  await p.getByLabel("Username").fill("e2e-presenter");
  await p.getByLabel("Password", { exact: true }).fill(fixtures().presenterPassword);
  await p.getByRole("button", { name: "Sign in" }).click();
  await p.waitForURL((u) => !u.pathname.startsWith("/login"));
  await expect(p.getByRole("button", { name: "Sign out" })).toBeVisible();
  await c.close();
});
