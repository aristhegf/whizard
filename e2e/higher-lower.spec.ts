import { expect, test, type Browser, type Page } from "@playwright/test";
import { chooseSetting, closeSheet, openSettings } from "./lobby";

test.describe.configure({ timeout: 150_000 });

async function newPlayer(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  return context.newPage();
}

async function joinAs(page: Page, nickname: string) {
  await page.getByLabel("Choose a nickname").fill(nickname);
  await page.getByRole("button", { name: "Join", exact: true }).click();
}

async function openHigherLower(page: Page, nickname: string) {
  await page.goto("/games");
  await page.getByRole("button", { name: "Play Higher or Lower" }).first().click();
  await joinAs(page, nickname);
}

const higher = (page: Page) => page.getByRole("button", { name: /^Higher/ });

/** Waits for a round's picks to open and taps Higher. */
async function pickHigher(page: Page) {
  await expect(higher(page)).toBeEnabled({ timeout: 15_000 });
  // The hidden card shows a question mark, never its value.
  await expect(page.locator(".hl-card-b .hl-value.hidden")).toHaveText("?");
  await higher(page).click();
}

test("solo is one life: pick until a wrong pick ends the streak", async ({ page }) => {
  await openHigherLower(page, "Ada");
  await openSettings(page);
  await chooseSetting(page, "Category", "countries");
  await chooseSetting(page, "Time to pick", "5");
  await closeSheet(page);
  await expect(page.locator(".summary")).toContainText("Countries, Classic, one life, 5s to pick");
  await page.getByRole("button", { name: /play solo/i }).press("Enter");

  await expect(page.getByText("Get ready")).toBeVisible();
  // Always Higher: sooner or later it's wrong, and that's the end of the run.
  for (let round = 0; round < 50; round++) {
    const results = page.getByRole("heading", { name: "Higher or Lower Results" });
    if (await results.isVisible()) break;
    await expect(higher(page).or(results)).toBeVisible({ timeout: 15_000 });
    if (await results.isVisible()) break;
    await pickHigher(page);
    // The value is revealed, with its source, then the next round (or the end) follows.
    await expect(page.locator(".hl-source")).toBeVisible({ timeout: 8_000 });
    await expect(page.locator(".hl-source")).toHaveCount(0, { timeout: 10_000 });
  }
  await expect(page.getByRole("heading", { name: "Higher or Lower Results" })).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.locator(".hl-solo-score")).toContainText(/streak/i);
});

test("two friends pick on the same clock and see who went which way", async ({ browser }) => {
  const host = await newPlayer(browser);
  await openHigherLower(host, "Ada");
  await openSettings(host);
  await chooseSetting(host, "Rounds", "10");
  await chooseSetting(host, "Time to pick", "5");
  await closeSheet(host);

  const guest = await newPlayer(browser);
  await guest.goto(host.url());
  await joinAs(guest, "Tolu");
  await host.getByRole("button", { name: /start game/i }).press("Enter");

  for (let round = 1; round <= 10; round++) {
    for (const page of [host, guest]) {
      await expect(page.locator(".play-count")).toContainText(`Round ${round} of 10`, {
        timeout: 15_000,
      });
    }
    await pickHigher(host);
    // The guest goes the other way, by keyboard.
    await expect(guest.getByRole("button", { name: /^Lower/ })).toBeEnabled();
    await guest.keyboard.press("ArrowDown");
    for (const page of [host, guest]) {
      await expect(page.locator(".hl-pickers li")).toHaveCount(2, { timeout: 8_000 });
      await expect(page.locator(".hl-pick.right")).toHaveCount(1);
    }
  }

  for (const page of [host, guest]) {
    await expect(page.getByRole("heading", { name: "Higher or Lower Results" })).toBeVisible({
      timeout: 15_000,
    });
    const rankings = page.getByRole("complementary", { name: "Final Rankings" });
    await expect(rankings.getByRole("listitem")).toHaveCount(2);
  }
});
