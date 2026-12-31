import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const SHOTS_DIR = process.env.FESTIVE_SHOTS_DIR ?? "";

function shotPath(name: string): string | null {
  if (!SHOTS_DIR) return null;
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  return path.join(SHOTS_DIR, name);
}

async function waitVisibleImages(page: import("@playwright/test").Page): Promise<void> {
  await page.waitForFunction(() =>
    [...document.images].every((img) => {
      const rect = img.getBoundingClientRect();
      if (
        rect.width === 0 ||
        rect.height === 0 ||
        rect.top >= window.innerHeight ||
        rect.bottom <= 0 ||
        rect.left >= window.innerWidth ||
        rect.right <= 0
      ) {
        return true;
      }
      return img.complete && img.naturalWidth > 0;
    }),
  );
}

test.describe("Festive & Seasonal Holiday Experience", () => {
  test.setTimeout(90_000);

  test("desktop 1440x900: Google-Doodle festive brand, Holiday Game Night spotlight, Holiday Trivia room & quiet gameplay", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
      isMobile: false,
      hasTouch: false,
    });
    const page = await context.newPage();
    // The season follows the calendar, and the room's address carries no preview of one, so the
    // site is set to Always Christmas & Holiday: this passes on any day of the year.
    await page.route("**/api/site", async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        json: { ...(await response.json()), seasonMode: "holiday" },
      });
    });

    // 1. Welcome page in Holiday mode
    await page.goto("/?season=holiday");
    await expect(
      page.getByRole("button", { name: /Festive Season · Play Holiday & Christmas Trivia/i }),
    ).toBeVisible();
    const brandImg = page.locator(".brand .logo-mark");
    await expect(brandImg).toHaveAttribute("src", "/art/logo-mark-holiday.webp");
    await expect(page.locator(".festive-top-trim")).toBeVisible();
    await expect(page.locator(".festive-ambient")).toBeVisible();
    await expect(page.locator(".festive-ambient .festive-drop")).toHaveCount(40);
    await expect(page.locator(".ring-backdrop")).toHaveCount(0);

    await waitVisibleImages(page);
    const sWelcome = shotPath("festive-desktop-01-welcome.png");
    if (sWelcome) await page.screenshot({ path: sWelcome });

    // 2. Games page: Holiday Game Night spotlight + Holiday & Christmas leading Quiz row
    await page.goto("/games?season=holiday");
    const spotlight = page.getByRole("complementary", { name: "Holiday Game Night" });
    await expect(spotlight).toBeVisible();
    await expect(page.getByRole("button", { name: "Play Holiday & Christmas quiz" })).toBeVisible();
    await expect(page.locator(".ring-backdrop")).toHaveCount(0);

    const overflowDesktop = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    expect(overflowDesktop).toBe(true);

    await waitVisibleImages(page);
    const sGames = shotPath("festive-desktop-02-games.png");
    if (sGames) await page.screenshot({ path: sGames });

    // 3. New Year sparkle transition preview & Off override preview
    await page.goto("/games?season=new_year");
    await expect(page.getByRole("complementary", { name: "New Year Game Night" })).toBeVisible();
    await expect(page.locator(".brand .logo-mark")).toHaveAttribute(
      "src",
      "/art/logo-mark-newyear.webp",
    );
    await expect(page.locator(".ring-backdrop")).toHaveCount(0);
    await waitVisibleImages(page);
    const sNewYear = shotPath("festive-desktop-03-newyear.png");
    if (sNewYear) await page.screenshot({ path: sNewYear });

    await page.goto("/games?season=off");
    await expect(page.locator(".festive-spotlight")).toHaveCount(0);
    await expect(page.locator(".festive-top-trim")).toHaveCount(0);
    await expect(page.locator(".festive-ambient")).toHaveCount(0);
    await expect(page.locator(".brand .logo-mark")).toHaveAttribute("src", "/art/logo-mark.webp");

    // 4. Launch Holiday & Christmas Trivia directly from the Holiday Game Night spotlight
    await page.goto("/games?season=holiday");
    await page.getByRole("button", { name: "Play Holiday Trivia" }).click();
    await expect(page).toHaveURL(/\/r\/[A-Z0-9]+$/);

    await page.getByLabel("Choose a nickname").fill("Noel");
    await page.getByRole("button", { name: "Join" }).click();

    // Lobby shows Holiday & Christmas topic + ambient snow
    await expect(page.getByText("Holiday & Christmas").first()).toBeVisible();
    await expect(page.locator(".festive-ambient")).toBeVisible();

    const sLobby = shotPath("festive-desktop-04-lobby.png");
    if (sLobby) await page.screenshot({ path: sLobby });

    // Start solo round: verify festive ambient particles unmount completely during active gameplay,
    // while seasonal reactions (🎄 🎁 ✨) work live!
    await page.getByRole("button", { name: /play solo/i }).press("Enter");
    await expect(page.locator(".festive-ambient")).toHaveCount(0);

    await page.getByRole("button", { name: "Open reactions" }).click();
    await expect(page.getByRole("button", { name: "React with 🎄" })).toBeVisible();
    await page.getByRole("button", { name: "React with 🎄" }).click();
    await expect(page.locator(".react-burst", { hasText: "🎄" })).toBeVisible();

    const sPlay = shotPath("festive-desktop-05-quiz-reactions.png");
    if (sPlay) await page.screenshot({ path: sPlay });

    await context.close();
  });

  test("mobile 390x844 and 375x667: zero overflow and crisp festive Games & Welcome layout", async ({
    browser,
  }) => {
    for (const vp of [
      { width: 390, height: 844, tag: "390x844" },
      { width: 375, height: 667, tag: "375x667" },
    ]) {
      const ctx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      });
      const page = await ctx.newPage();

      await page.goto("/games?season=holiday");
      await expect(page.getByRole("complementary", { name: "Holiday Game Night" })).toBeVisible();
      await waitVisibleImages(page);

      const noOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      );
      expect(noOverflow).toBe(true);

      const s = shotPath(`festive-mobile-${vp.tag}-games.png`);
      if (s) await page.screenshot({ path: s });

      await ctx.close();
    }
  });
});
