import { expect, test, type Page } from "@playwright/test";
import { chooseSetting, closeSheet, openSettings } from "./lobby";

test.describe.configure({ timeout: 150_000 });

async function openSayWhat(page: Page, nickname: string) {
  await page.goto("/games");
  await page.getByRole("button", { name: "Play Say What?" }).first().click();
  await page.getByLabel("Choose a nickname").fill(nickname);
  await page.getByRole("button", { name: "Join", exact: true }).click();
}

async function setUp(page: Page, puzzleType: string, level: string) {
  await openSettings(page);
  await chooseSetting(page, "Puzzle Type", puzzleType);
  await chooseSetting(page, "Level", level);
  await chooseSetting(page, "Rounds", "5");
  await closeSheet(page);
}

test("gibberish easy: pick from four, optional Say it hint, and reveal", async ({ page }) => {
  await openSayWhat(page, "Ada");
  await setUp(page, "gibberish", "easy");
  await expect(page.locator(".summary")).toContainText("Gibberish, Speed, Easy, 5 rounds");
  await page.getByRole("button", { name: /play solo/i }).press("Enter");

  const answers = page.getByRole("group", { name: "Answers" }).getByRole("button");
  await expect(answers).toHaveCount(4, { timeout: 15_000 });
  await expect(page.locator(".gibberish-text")).toBeVisible();

  const sayBtn = page.locator(".saywhat-say-btn");
  if ((await sayBtn.count()) > 0) {
    await sayBtn.click();
    await expect(sayBtn).toContainText("Say it again");
  }

  for (let i = 0; i < 4; i++) {
    const open = answers.and(page.locator(":enabled"));
    if ((await open.count()) === 0 || (await page.locator(".emoji-answer").count()) > 0) break;
    await open.first().click();
    await page.waitForTimeout(400);
  }
  await expect(page.locator(".emoji-answer")).toBeVisible({ timeout: 8_000 });
  await expect(page.locator(".emoji-how")).not.toBeEmpty();
});

test("rebus medium: visual clue card with letter count boxes and no Say it button", async ({
  page,
}) => {
  await openSayWhat(page, "Ada");
  await setUp(page, "rebus", "medium");
  await expect(page.locator(".summary")).toContainText("Rebus, Speed, Medium, 5 rounds");
  await page.getByRole("button", { name: /play solo/i }).press("Enter");

  await expect(page.locator(".saywhat-rebus")).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(".emoji-letters")).toBeVisible();
  await expect(page.locator(".saywhat-say-btn")).toHaveCount(0);

  const field = page.getByLabel("Your answer");
  await field.fill("not the answer");
  await field.press("Enter");
  await expect(page.locator(".emoji-tries s")).toHaveCount(1);
});

test("emoji decoder includes the new Compound words category", async ({ page }) => {
  await page.goto("/games");
  await page.getByRole("button", { name: "Play Emoji Decoder" }).first().click();
  await page.getByLabel("Choose a nickname").fill("Ada");
  await page.getByRole("button", { name: "Join", exact: true }).click();
  await openSettings(page);
  await chooseSetting(page, "Category", "compounds");
  await chooseSetting(page, "Level", "easy");
  await chooseSetting(page, "Rounds", "5");
  await closeSheet(page);
  await expect(page.locator(".summary")).toContainText("Compound words, Speed, Easy, 5 rounds");
  await page.getByRole("button", { name: /play solo/i }).press("Enter");
  await expect(page.getByRole("img", { name: /^Emojis: / })).toBeVisible({ timeout: 15_000 });
});
