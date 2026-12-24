import { expect, test, type Page } from "@playwright/test";
import { chooseSetting, closeSheet, openSettings } from "./lobby";

test.describe.configure({ timeout: 150_000 });

async function openEmojiDecoder(page: Page, nickname: string) {
  await page.goto("/games");
  await page.getByRole("button", { name: "Play Emoji Decoder" }).first().click();
  await page.getByLabel("Choose a nickname").fill(nickname);
  await page.getByRole("button", { name: "Join", exact: true }).click();
}

async function setUp(page: Page, level: string) {
  await openSettings(page);
  await chooseSetting(page, "Category", "movies");
  await chooseSetting(page, "Level", level);
  await chooseSetting(page, "Rounds", "5");
  await closeSheet(page);
}

test("easy: pick from four, and the answer is revealed with how to read it", async ({ page }) => {
  await openEmojiDecoder(page, "Ada");
  await setUp(page, "easy");
  await expect(page.locator(".summary")).toContainText("Movies, Speed, Easy, 5 rounds");
  await page.getByRole("button", { name: /play solo/i }).press("Enter");

  const answers = page.getByRole("group", { name: "Answers" }).getByRole("button");
  await expect(answers).toHaveCount(4, { timeout: 15_000 });
  await expect(page.getByRole("img", { name: /^Emojis: / })).toBeVisible();

  // Pick until it's solved or out of tries: either way the round ends with the answer.
  for (let i = 0; i < 4; i++) {
    const open = answers.and(page.locator(":enabled"));
    if ((await open.count()) === 0 || (await page.locator(".emoji-answer").count()) > 0) break;
    await open.first().click();
    await page.waitForTimeout(400);
  }
  await expect(page.locator(".emoji-answer")).toBeVisible({ timeout: 8_000 });
  await expect(page.locator(".emoji-how")).not.toBeEmpty();
});

test("medium: type the answer with the letter count shown, through to the results", async ({
  page,
}) => {
  await openEmojiDecoder(page, "Ada");
  await setUp(page, "medium");
  await page.getByRole("button", { name: /play solo/i }).press("Enter");

  for (let round = 1; round <= 5; round++) {
    const field = page.getByLabel("Your answer");
    await expect(field).toBeVisible({ timeout: 20_000 });
    await expect(page.locator(".emoji-letters")).toBeVisible();
    for (const [i, guess] of ["xyzzy", "qwerty", "plugh"].entries()) {
      await field.fill(guess);
      await field.press("Enter");
      if (i < 2) await expect(page.locator(".emoji-tries s")).toHaveCount(i + 1);
    }
    // The answer shows for a moment, then the next round comes by itself.
    await expect(page.locator(".emoji-tries s")).toHaveCount(0, { timeout: 8_000 });
  }

  const review = page.locator(".rounds-review li");
  await expect(review).toHaveCount(5, { timeout: 15_000 });
  await expect(review.filter({ hasText: "Out of tries" })).toHaveCount(5);
});

test("sayings are filled in against their dashes, even on Easy", async ({ page }) => {
  await openEmojiDecoder(page, "Ada");
  await openSettings(page);
  await chooseSetting(page, "Category", "sayings");
  await chooseSetting(page, "Level", "easy");
  await chooseSetting(page, "Rounds", "5");
  await closeSheet(page);
  await page.getByRole("button", { name: /play solo/i }).press("Enter");

  await expect(page.getByRole("img", { name: /^Emojis: / })).toBeVisible({ timeout: 15_000 });
  // The phrase's shape, word by word, and a field to type in; no answers to pick from.
  await expect(page.locator(".emoji-letters")).toBeVisible();
  await expect(page.getByRole("group", { name: "Answers" })).toHaveCount(0);
});
