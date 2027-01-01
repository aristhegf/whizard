import { execFileSync } from "node:child_process";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { signUp, uniqueUsername, withPasskeys } from "./passkeys";

test.describe.configure({ timeout: 120_000 });

async function signedUp(browser: Browser): Promise<{ page: Page; username: string }> {
  const page = await (await browser.newContext()).newPage();
  await withPasskeys(page);
  const username = uniqueUsername();
  await signUp(page, username);
  return { page, username };
}

test("a game master runs the games without deleting, and a full admin sees what they did", async ({
  browser,
}) => {
  const admin = await signedUp(browser);
  execFileSync("node", ["scripts/set-admin.mjs", admin.username, "grant"], {
    cwd: "apps/server",
    env: { ...process.env, STATS_LOCAL: "1" },
    stdio: "ignore",
  });
  const staff = await signedUp(browser);

  await admin.page.goto("/admin/admins");
  await admin.page.getByLabel("Add someone who has an account").fill(staff.username);
  await admin.page.getByRole("button", { name: "Add", exact: true }).click();
  const activity = admin.page.locator(".staff-activity", { hasText: `@${staff.username}` });
  await expect(activity.getByText("No photos added yet.")).toBeVisible();

  // These pages and no more, whatever address they type.
  const page = staff.page;
  await page.goto("/admin/users");
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Menu" }).click();
  await expect(page.getByRole("navigation", { name: "Admin" }).getByRole("link")).toHaveText([
    "Dashboard",
    "Analytics",
    "Rooms",
    "Goals",
    "Games",
    "Topics",
    "Question bank",
    "Question stats",
    "Whose Eyes?",
    /^Reports/,
    "Team activity",
  ]);
  expect((await page.request.get("/api/admin/users")).status()).toBe(403);

  // Each page opens for them, without an error or a way to delete.
  for (const path of ["rooms", "goals", "games", "topics", "content", "questions", "reports"]) {
    await page.goto(`/admin/${path}`);
    await expect(page.locator(".admin-main section, .goals").first()).toBeVisible();
    await expect(page.locator(".admin-grid.loading")).toHaveCount(0);
    await expect(page.locator(".admin-main").getByRole("alert")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: /^(Delete|Close room|Edit goals|Remove)/ }),
    ).toHaveCount(0);
  }
  await page.goto("/admin/admins");
  await expect(page.getByRole("heading", { name: "Team activity" })).toBeVisible();
  await expect(page.getByLabel("Add someone who has an account")).toHaveCount(0);
  await page.goto("/admin/whose-eyes");

  // They can add a photo, but not take one out.
  await page.getByRole("button", { name: "Football ·" }).click();
  await page.getByRole("button", { name: "Add photos of Mohamed Salah" }).click();
  await page
    .locator('input[type="file"]')
    .setInputFiles("apps/web/public/art/whose-eyes/504e343b858419c1.webp");
  await expect(page.locator(".eyes-crop-frame")).not.toHaveAttribute("data-eyes", "looking", {
    timeout: 30_000,
  });
  await page.getByRole("button", { name: "Add photo", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Photo added");
  await expect(page.getByRole("list", { name: "Mohamed Salah’s photos" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Remove/ })).toHaveCount(0);

  // They can make a category too, but not delete it.
  const category = `Test ${staff.username.slice(-6)}`;
  await page.getByRole("button", { name: "New person" }).click();
  await page.getByRole("button", { name: "New category" }).click();
  await page.getByLabel("New category’s name").fill(category);
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("button", { name: `${category} · 0` })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByText("No one here yet.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete category" })).toHaveCount(0);
  await admin.page.goto("/admin/whose-eyes");
  await admin.page.getByRole("button", { name: `${category} · 0` }).click();
  await admin.page.getByRole("button", { name: "Delete category" }).click();
  await expect(admin.page.getByRole("button", { name: `${category} · 0` })).toHaveCount(0);

  await page.reload();
  await page.getByRole("button", { name: "Football ·" }).click();
  const salah = page.getByRole("group", { name: "Difficulty of Mohamed Salah" });
  // Pressing the level they're on clears it, so start from another in case an earlier run set it.
  for (const level of ["Easy", "Insane"]) {
    const button = salah.getByRole("button", { name: level });
    if ((await button.getAttribute("aria-pressed")) === "true") continue;
    await Promise.all([
      page.waitForResponse((r) => r.url().includes("/difficulty") && r.ok()),
      button.click(),
    ]);
    await expect(button).toHaveAttribute("aria-pressed", "true");
  }
  await page.reload();
  await page.getByRole("button", { name: "Football ·" }).click();
  await expect(salah.getByRole("button", { name: "Insane" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "New category" }).click();
  await page.getByLabel("New category’s name").fill(category);
  await page.getByRole("button", { name: "Create" }).click();
  await page.getByRole("button", { name: `Rename ${category}` }).click();
  await page.getByLabel("Category’s name", { exact: true }).fill(`${category} B`);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("button", { name: `${category} B · 0` })).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete category" })).toHaveCount(0);
  await admin.page.goto("/admin/whose-eyes");
  await admin.page.getByRole("button", { name: `${category} B · 0` }).click();
  await admin.page.getByRole("button", { name: "Delete category" }).click();
  await expect(admin.page.getByRole("button", { name: `${category} B · 0` })).toHaveCount(0);

  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("link", { name: "Analytics", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Visitors over time" })).toBeVisible();

  await admin.page.goto("/admin/admins");
  await expect(
    activity
      .locator(".staff-counts", { hasText: "Photos" })
      .locator(".admin-kpi", { hasText: "Today" })
      .locator("dd"),
  ).toHaveText("1");
  await expect(activity.locator(".games-chart")).toHaveCount(0);
  await activity.getByRole("button", { name: "Chart", exact: true }).click();
  await expect(activity.locator(".games-chart")).toBeVisible();
  await expect(activity.locator(".staff-grids")).toHaveCount(0);
  await activity.getByRole("button", { name: "Grid", exact: true }).click();
  await expect(activity.locator(".staff-grids")).toBeVisible();
  await expect(
    activity.getByRole("list", { name: /^Latest photos/ }).getByText("Mohamed Salah"),
  ).toBeVisible();
  await expect(activity.getByText("Added a photo of Mohamed Salah")).toBeHidden();
  await activity.getByText("What they did").click();
  await expect(activity.getByText("Added a photo of Mohamed Salah")).toBeVisible();
  await expect(activity.getByText("Set Mohamed Salah to insane")).toBeVisible();
  await expect(activity.getByText(`Created the category ${category}`).first()).toBeVisible();

  // A full admin only after a second press; and then back out altogether.
  const row = admin.page.locator(".admin-member", { hasText: `@${staff.username}` });
  await row.getByLabel(`Type of admin for @${staff.username}`).selectOption("Full admin");
  expect((await page.request.get("/api/admin/users")).status()).toBe(403);
  await row.getByRole("button", { name: "Make full admin" }).click();
  await expect(activity.getByText("· full admin")).toBeVisible();
  expect((await page.request.get("/api/admin/users")).status()).toBe(200);
  await row.getByRole("button", { name: `Remove @${staff.username}` }).click();
  await row.getByRole("button", { name: "Yes, remove" }).click();
  await expect(activity.getByText("no longer an admin")).toBeVisible();
  await page.goto("/admin");
  await expect(page.getByText("This page is for Whizard admins.")).toBeVisible();
});

test("someone invited by link signs up, activates their access and lands in the admin pages", async ({
  browser,
}) => {
  const admin = await signedUp(browser);
  execFileSync("node", ["scripts/set-admin.mjs", admin.username, "grant"], {
    cwd: "apps/server",
    env: { ...process.env, STATS_LOCAL: "1" },
    stdio: "ignore",
  });
  const email = `${admin.username}@example.com`;
  await admin.page.goto("/admin/admins");
  await admin.page.getByLabel("Their email address").fill(email);
  await admin.page.getByRole("button", { name: "Invite", exact: true }).click();
  // No email key here, so the page hands the link over instead.
  await expect(admin.page.getByRole("status")).toContainText("Send this link to");
  await expect(admin.page.getByText(email, { exact: true })).toBeVisible();
  const link = await admin.page.getByLabel("Invite link").inputValue();

  const page = await (await browser.newContext()).newPage();
  await withPasskeys(page);
  await page.goto(link);
  await page.getByRole("link", { name: "Sign in or create an account" }).click();
  const username = uniqueUsername();
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Display name").fill("Bola");
  await page.getByLabel(/13 or older/).check();
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByRole("button", { name: "Activate my access" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();

  await admin.page.reload();
  const activity = admin.page.locator(".staff-activity", { hasText: `@${username}` });
  await activity.getByText("What they did").click();
  await expect(activity.getByText("Joined the team")).toBeVisible();
  await expect(admin.page.getByText(email, { exact: true })).toHaveCount(0);

  // The link is spent.
  await page.goto(link);
  await expect(page.getByRole("alert")).toContainText("This invite has been used");
});
