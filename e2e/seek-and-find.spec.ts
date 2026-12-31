import path from "node:path";
import { expect, test } from "@playwright/test";
import { chooseSetting, closeSheet, openSettings } from "./lobby";

test.describe.configure({ timeout: 90_000 });

const shotsDir = process.env.SEEK_SHOTS_DIR;
async function maybeShot(page: import("@playwright/test").Page, name: string) {
  if (!shotsDir) return;
  await page.screenshot({ path: path.join(shotsDir, name) });
}

test("Seek & Find appears under Puzzles and launches a fullscreen 3D hunt with Pro/trial gating", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    isMobile: false,
    hasTouch: false,
  });
  const page = await context.newPage();

  // 1. Games page discovery & zero horizontal overflow at desktop
  await page.goto("/games?kind=puzzle");
  const playBtn = page.getByRole("button", { name: "Play Seek & Find" });
  await expect(playBtn).toBeVisible();
  const desktopOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(desktopOverflow).toBe(false);
  await maybeShot(page, "01-puzzles-desktop-1440x900.png");

  // 2. Open Seek & Find room from the Puzzles grid
  await playBtn.click();
  await page.getByLabel("Choose a nickname").fill("Explorer");
  await page.getByRole("button", { name: "Join", exact: true }).click();
  await expect(page.getByRole("list", { name: "Players" })).toBeVisible();

  // 3. Lobby shows Pro + 3 free trials banner and configurable 3D Room/Mode/Level settings
  await openSettings(page);
  await expect(page.locator(".seek-pro-banner")).toContainText(/3 of 3 left/i);
  await chooseSetting(page, "3D Room", "workshop");
  await chooseSetting(page, "Level", "easy");
  await maybeShot(page, "02-lobby-desktop-1440x900.png");
  await closeSheet(page);

  // 4. Start hunt -> fullscreen 3D POV canvas, HUD, Trial 1/3 pill, and 5-item Easy checklist strip
  await page.getByRole("button", { name: /play solo/i }).press("Enter");
  await expect(page.locator(".seek-viewport")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(".seek-canvas")).toBeVisible();
  await expect(page.locator(".seek-pill-trial")).toContainText(/Trial 1\/3/i);
  await expect(page.locator(".seek-checklist .seek-chip")).toHaveCount(5);

  // Wait for 3-2-1 countdown to finish so the live playable 3D HUD is active
  await expect(page.locator(".seek-pill-hint")).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(500);
  await maybeShot(page, "03-play-3d-desktop-1440x900.png");

  // Verify Magic Pulse button triggers cooldown
  await page.locator(".seek-pill-hint").click();
  await expect(page.locator(".seek-pill-hint")).toBeDisabled();

  // Verify live standings drawer toggles cleanly
  await page.locator(".seek-pill-rank").click();
  await expect(page.locator(".seek-drawer")).toBeVisible();
  await page.getByRole("button", { name: "Close standings" }).click();
  await expect(page.locator(".seek-drawer")).toBeHidden();

  await context.close();
});

test("Seek & Find mobile viewports (390x844 and 375x667) show thumbstick and checklist with zero overflow", async ({
  browser,
}) => {
  for (const vp of [
    { width: 390, height: 844 },
    { width: 375, height: 667 },
  ]) {
    const context = await browser.newContext({ viewport: vp, hasTouch: true });
    const page = await context.newPage();

    await page.goto("/games?kind=puzzle");
    const playBtn = page.getByRole("button", { name: "Play Seek & Find" });
    await expect(playBtn).toBeVisible();
    const gamesOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(gamesOverflow).toBe(false);

    await playBtn.click();
    await page.getByLabel("Choose a nickname").fill("PhonePlayer");
    await page.getByRole("button", { name: "Join", exact: true }).click();
    await expect(page.getByRole("list", { name: "Players" })).toBeVisible();

    await page.getByRole("button", { name: /play solo/i }).press("Enter");
    await expect(page.locator(".seek-viewport")).toBeVisible({ timeout: 15_000 });
    await expect(page.locator(".seek-joystick")).toBeVisible({ timeout: 10_000 });
    await expect(page.locator(".seek-checklist-bar")).toBeVisible();
    await page.waitForTimeout(500);
    await maybeShot(page, `04-play-3d-mobile-${vp.width}x${vp.height}.png`);

    const roomOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(roomOverflow).toBe(false);

    // Confirm joystick sits cleanly above the bottom checklist bar (zero overlap)
    const joyBox = (await page.locator(".seek-joystick").boundingBox())!;
    const barBox = (await page.locator(".seek-checklist-bar").boundingBox())!;
    expect(joyBox.y + joyBox.height).toBeLessThanOrEqual(barBox.y + 4);

    await context.close();
  }
});
