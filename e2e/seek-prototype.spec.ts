import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const SHOTS_DIR = process.env.SEEK_PROTO_SHOTS_DIR ?? "";

function saveShot(name: string): string | null {
  if (!SHOTS_DIR) return null;
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  return path.join(SHOTS_DIR, name);
}

test.describe("Seek & Find Phase 1 — Layered 2.5D Wizard's Workshop Prototype", () => {
  test.setTimeout(90_000);

  test("desktop 1440x900: overview, hotspots, interactive containers, pan/zoom, and full 11-relic completion", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
      isMobile: false,
      hasTouch: false,
    });
    const page = await context.newPage();
    await page.goto("/prototype/seek");

    await expect(page.getByRole("region", { name: /Scene: Wizard’s Workshop/i })).toBeVisible();
    await expect(page.getByLabel("Relics found")).toContainText("0/11");

    // Wait for backdrop & sprites to decode
    await page.waitForFunction(() =>
      [...document.images].every((img) => img.complete && img.naturalWidth > 0),
    );

    const shot1 = saveShot("desktop-01-overview.png");
    if (shot1) await page.screenshot({ path: shot1 });

    // Verify no page scrollbars / overflow
    const overflow = await page.evaluate(() => ({
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
      scrollH: document.documentElement.scrollHeight,
      clientH: document.documentElement.clientHeight,
    }));
    expect(overflow.scrollW).toBeLessThanOrEqual(overflow.clientW);
    expect(overflow.scrollH).toBeLessThanOrEqual(overflow.clientH);

    // 1. Discover Starry Wizard Hat on the overview flagstones
    await page.getByRole("button", { name: "Starry Wizard Hat" }).click();
    await expect(page.getByLabel("Relics found")).toContainText("1/11");
    await page.waitForTimeout(580);

    // 2. Zoom into Arcane Bookshelf hotspot
    await page.getByRole("button", { name: "Inspect Arcane Bookshelf" }).click();
    await expect(page.getByRole("region", { name: /Scene: Arcane Bookshelf/i })).toBeVisible();
    await page.waitForFunction(() =>
      [...document.images].every((img) => img.complete && img.naturalWidth > 0),
    );
    await page.waitForTimeout(300);

    const shot2 = saveShot("desktop-02-bookshelf-closed.png");
    if (shot2) await page.screenshot({ path: shot2 });

    // Covered Scrying Orb must be disabled while secret cubby door is closed
    await expect(page.getByRole("button", { name: "Scrying Orb" })).toBeDisabled();

    // Open the carved secret cubby door
    await page.getByRole("button", { name: "Unlock Secret Cubby" }).click();
    await page.waitForTimeout(500);

    const shot3 = saveShot("desktop-03-bookshelf-open.png");
    if (shot3) await page.screenshot({ path: shot3 });

    // Collect Scrying Orb, Crimson Grimoire, and Wise Owl Idol
    await page.getByRole("button", { name: "Scrying Orb" }).click();
    await page.getByRole("button", { name: "Crimson Grimoire" }).click();
    await page.getByRole("button", { name: "Wise Owl Idol" }).click();
    await expect(page.getByLabel("Relics found")).toContainText("4/11");

    // Return via Escape key
    await page.keyboard.press("Escape");
    await expect(page.getByRole("region", { name: /Scene: Wizard’s Workshop/i })).toBeVisible();
    await page.waitForTimeout(350);

    // 3. Inspect Alchemy Workbench: test wheel zoom + drag pan (>8px slop) + carved drawer
    await page.getByRole("button", { name: "Inspect Alchemy Workbench" }).click();
    await expect(page.getByRole("region", { name: /Scene: Alchemy Workbench/i })).toBeVisible();
    await page.waitForFunction(() =>
      [...document.images].every((img) => img.complete && img.naturalWidth > 0),
    );
    await page.waitForTimeout(280);

    const shot4 = saveShot("desktop-04-workbench-closed.png");
    if (shot4) await page.screenshot({ path: shot4 });

    await page.getByRole("button", { name: "Open Carved Drawer" }).click();
    await page.waitForTimeout(480);

    const shot5 = saveShot("desktop-05-workbench-open.png");
    if (shot5) await page.screenshot({ path: shot5 });

    // Test wheel zoom in + drag pan does not trigger decoy miss
    await page.mouse.move(720, 450);
    await page.mouse.wheel(0, -420);
    await page.mouse.down();
    await page.mouse.move(620, 410, { steps: 6 });
    await page.mouse.up();
    await page.getByRole("button", { name: "Reset zoom" }).click();
    await page.waitForTimeout(260);

    await page.getByRole("button", { name: "Phoenix Quill" }).click();
    await page.getByRole("button", { name: "Pocket Watch" }).click();
    await expect(page.getByLabel("Relics found")).toContainText("6/11");

    // Return via Back button
    await page.getByRole("button", { name: /Back to Wizard's Workshop overview/i }).click();
    await expect(page.getByRole("region", { name: /Scene: Wizard’s Workshop/i })).toBeVisible();
    await page.waitForTimeout(340);

    // 4. Inspect Runed Treasure Chest
    await page.getByRole("button", { name: "Inspect Runed Chest" }).click();
    await expect(page.getByRole("region", { name: /Scene: Runed Treasure Chest/i })).toBeVisible();
    await page.waitForFunction(() =>
      [...document.images].every((img) => img.complete && img.naturalWidth > 0),
    );
    await page.waitForTimeout(280);

    const shot6 = saveShot("desktop-06-chest-closed.png");
    if (shot6) await page.screenshot({ path: shot6 });

    await page.getByRole("button", { name: "Lift Runed Chest Lid" }).click();
    await page.waitForTimeout(500);

    const shot7 = saveShot("desktop-07-chest-open.png");
    if (shot7) await page.screenshot({ path: shot7 });

    await page.getByRole("button", { name: "Crescent Wand" }).click();
    await page.getByRole("button", { name: "Enchanted Crown" }).click();
    await expect(page.getByLabel("Relics found")).toContainText("8/11");

    await page.getByRole("button", { name: /Back to Wizard's Workshop overview/i }).click();
    await page.waitForTimeout(320);

    // 5. Inspect Potion Cabinet
    await page.getByRole("button", { name: "Inspect Potion Cabinet" }).click();
    await expect(page.getByRole("region", { name: /Scene: Potion Cabinet/i })).toBeVisible();
    await page.waitForFunction(() =>
      [...document.images].every((img) => img.complete && img.naturalWidth > 0),
    );
    await page.waitForTimeout(280);

    await page.getByRole("button", { name: "Open Cupboard Door" }).click();
    await page.waitForTimeout(480);

    const shot8 = saveShot("desktop-08-potion-open.png");
    if (shot8) await page.screenshot({ path: shot8 });

    await page.getByRole("button", { name: "Ritual Handbell" }).click();
    await page.getByRole("button", { name: "Silver Chalice" }).click();
    await expect(page.getByLabel("Relics found")).toContainText("10/11");

    await page.getByRole("button", { name: /Back to Wizard's Workshop overview/i }).click();
    await page.waitForTimeout(320);

    // 6. Inspect Enchanted Hearth & find final 11th relic inside secret stone hatch
    await page.getByRole("button", { name: "Inspect Enchanted Hearth" }).click();
    await expect(page.getByRole("region", { name: /Scene: Enchanted Hearth/i })).toBeVisible();
    await page.waitForFunction(() =>
      [...document.images].every((img) => img.complete && img.naturalWidth > 0),
    );
    await page.waitForTimeout(280);
    await page.getByRole("button", { name: "Open Stone Hatch" }).click();
    await page.waitForTimeout(480);
    await page.getByRole("button", { name: "Ruby Signet Ring" }).click();
    await expect(page.getByRole("heading", { name: /Every Relic Discovered/i })).toBeVisible();

    const shotDone = saveShot("desktop-11-complete.png");
    if (shotDone) await page.screenshot({ path: shotDone });

    await context.close();
  });

  test("desktop 1440x900: Enchanted Hearth secret hatch and mobile 390x844 + 375x667 viewports", async ({
    browser,
  }) => {
    // Desktop fireplace check
    const dCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
      isMobile: false,
      hasTouch: false,
    });
    const dPage = await dCtx.newPage();
    await dPage.goto("/prototype/seek");
    await dPage.getByRole("button", { name: "Inspect Enchanted Hearth" }).click();
    await expect(dPage.getByRole("region", { name: /Scene: Enchanted Hearth/i })).toBeVisible();
    await dPage.waitForFunction(() =>
      [...document.images].every((img) => img.complete && img.naturalWidth > 0),
    );
    await dPage.waitForTimeout(280);
    const shotFClosed = saveShot("desktop-09-fireplace-closed.png");
    if (shotFClosed) await dPage.screenshot({ path: shotFClosed });

    await dPage.getByRole("button", { name: "Open Stone Hatch" }).click();
    await dPage.waitForTimeout(480);
    const shotFOpen = saveShot("desktop-10-fireplace-open.png");
    if (shotFOpen) await dPage.screenshot({ path: shotFOpen });
    await dCtx.close();

    // Mobile 390x844 & 375x667 checks
    for (const vp of [
      { width: 390, height: 844, tag: "mobile-390x844" },
      { width: 375, height: 667, tag: "mobile-375x667" },
    ]) {
      const mCtx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      });
      const mPage = await mCtx.newPage();
      await mPage.goto("/prototype/seek");
      await expect(mPage.getByRole("region", { name: /Scene: Wizard’s Workshop/i })).toBeVisible();
      await mPage.waitForFunction(() =>
        [...document.images].every((img) => img.complete && img.naturalWidth > 0),
      );
      await mPage.waitForTimeout(280);

      const overflow = await mPage.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth,
      }));
      expect(overflow.scrollW).toBeLessThanOrEqual(overflow.clientW);

      const sOverview = saveShot(`${vp.tag}-overview.png`);
      if (sOverview) await mPage.screenshot({ path: sOverview });

      // Pan horizontally across the panoramic fullscreen workshop to center Arcane Bookshelf
      await mPage.mouse.move(80, Math.round(vp.height * 0.5));
      await mPage.mouse.down();
      await mPage.mouse.move(300, Math.round(vp.height * 0.5), { steps: 8 });
      await mPage.mouse.up();
      await mPage.waitForTimeout(260);

      await mPage.getByRole("button", { name: "Inspect Arcane Bookshelf" }).click();
      await expect(mPage.getByRole("region", { name: /Scene: Arcane Bookshelf/i })).toBeVisible();
      await mPage.waitForFunction(() =>
        [...document.images].every((img) => img.complete && img.naturalWidth > 0),
      );
      await mPage.waitForTimeout(280);

      await mPage.getByRole("button", { name: "Unlock Secret Cubby" }).click();
      await mPage.waitForTimeout(480);

      const sCloseup = saveShot(`${vp.tag}-bookshelf-open.png`);
      if (sCloseup) await mPage.screenshot({ path: sCloseup });
      await mCtx.close();
    }
  });
});
