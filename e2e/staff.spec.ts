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

test("staff can add Whose Eyes? photos and read analytics, and an admin sees what they added", async ({
  browser,
}) => {
  const admin = await signedUp(browser);
  execFileSync("node", ["scripts/set-admin.mjs", admin.username, "grant"], {
    cwd: "apps/server",
    env: { ...process.env, STATS_LOCAL: "1" },
    stdio: "ignore",
  });
  const staff = await signedUp(browser);

  await admin.page.goto("/admin/staff");
  await admin.page.getByLabel("Add someone who has an account").fill(staff.username);
  await admin.page.getByRole("button", { name: "Add to staff" }).click();
  const activity = admin.page.locator(".staff-activity", { hasText: `@${staff.username}` });
  await expect(activity.getByText("No photos added yet.")).toBeVisible();

  // Two pages and no more, whatever address they type.
  const page = staff.page;
  await page.goto("/admin/users");
  await expect(page.getByRole("heading", { name: "Add a person" })).toBeVisible();
  await page.getByRole("button", { name: "Menu" }).click();
  await expect(page.getByRole("navigation", { name: "Admin" }).getByRole("link")).toHaveText([
    "Analytics",
    "Whose Eyes?",
    "Tracker",
  ]);
  expect((await page.request.get("/api/admin/users")).status()).toBe(403);

  await page.getByRole("button", { name: "Menu" }).click();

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

  // Moving, renaming and difficulty come with their tick boxes.
  await expect(page.getByRole("group", { name: /^Difficulty of/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Rename/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Move", exact: true })).toHaveCount(0);
  await admin.page.goto("/admin/staff");
  const row = admin.page.locator(".staff-member", { hasText: `@${staff.username}` });
  await row.getByLabel("Rename categories").check();
  await expect(row.getByLabel("Rename categories")).toBeEnabled();
  await row.getByLabel("Set how hard people are").check();
  await expect(row.getByLabel("Set how hard people are")).toBeEnabled();
  await page.reload();
  await page.getByRole("button", { name: "Football ·" }).click();
  const salah = page.getByRole("group", { name: "Difficulty of Mohamed Salah" });
  await Promise.all([
    page.waitForResponse((r) => r.url().includes("/difficulty") && r.ok()),
    salah.getByRole("button", { name: "Insane" }).click(),
  ]);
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
  await row.getByLabel("Remove photos, people and empty categories").check();
  await expect(row.getByLabel("Rename categories")).toBeEnabled();
  await page.reload();
  await page.getByRole("button", { name: `${category} B · 0` }).click();
  await page.getByRole("button", { name: "Delete category" }).click();
  await expect(page.getByRole("button", { name: `${category} B · 0` })).toHaveCount(0);

  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("link", { name: "Analytics", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Visitors over time" })).toBeVisible();

  await admin.page.goto("/admin/staff");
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

  await admin.page.getByRole("button", { name: `Remove @${staff.username} from staff` }).click();
  await expect(activity.getByText("no longer on the staff")).toBeVisible();
  await page.goto("/admin");
  await expect(page.getByText("This page is for Whizard admins.")).toBeVisible();
});

test("someone invited by link signs up, activates their access and lands in the staff pages", async ({
  browser,
}) => {
  const admin = await signedUp(browser);
  execFileSync("node", ["scripts/set-admin.mjs", admin.username, "grant"], {
    cwd: "apps/server",
    env: { ...process.env, STATS_LOCAL: "1" },
    stdio: "ignore",
  });
  const email = `${admin.username}@example.com`;
  await admin.page.goto("/admin/staff");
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
  await expect(page.getByRole("heading", { name: "Add a person" })).toBeVisible();

  await admin.page.reload();
  const activity = admin.page.locator(".staff-activity", { hasText: `@${username}` });
  await activity.getByText("What they did").click();
  await expect(activity.getByText("Joined the staff")).toBeVisible();
  await expect(admin.page.getByText(email, { exact: true })).toHaveCount(0);

  // The link is spent.
  await page.goto(link);
  await expect(page.getByRole("alert")).toContainText("This invite has been used");
});
