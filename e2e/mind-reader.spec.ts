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

/** Opens Mind Reader from the games page and joins its new room. */
async function openMindReader(page: Page, nickname: string) {
  await page.goto("/games");
  await page.getByRole("button", { name: "Play Mind Reader" }).first().click();
  await joinAs(page, nickname);
}

/** Five, ten or fifteen secrets, four seconds a clue. */
async function quickSettings(page: Page) {
  await openSettings(page);
  await chooseSetting(page, "Topic", "africa");
  await chooseSetting(page, "Rounds", "5");
  await chooseSetting(page, "Time per clue", "4");
  await closeSheet(page);
  await expect(page.locator(".summary")).toContainText(
    "Nigeria & Africa, Auto, 5 rounds, a clue every 4s",
  );
}

const clues = (page: Page) => page.getByRole("list", { name: "Clues" }).getByRole("listitem");

/** Three wrong guesses: each one shows struck through, and the third ends your round. */
async function guessWrong(page: Page) {
  const field = page.getByLabel("Your guess");
  const words = ["xyzzy", "qwerty", "plugh"];
  for (const [i, word] of words.entries()) {
    await field.fill(word);
    await field.press("Enter");
    if (i < words.length - 1) {
      await expect(page.getByLabel("Wrong guesses").getByRole("listitem")).toHaveCount(i + 1);
    }
  }
}

test("solo: clues come one by one, wrong guesses are capped, and the answer is revealed", async ({
  page,
}) => {
  await openMindReader(page, "Ada");
  await quickSettings(page);
  await page.getByRole("button", { name: /play solo/i }).press("Enter");

  // The first clue, then the second on the server's clock.
  await expect(clues(page)).toHaveCount(1, { timeout: 15_000 });
  await expect(clues(page)).toHaveCount(2, { timeout: 8_000 });

  const field = page.getByLabel("Your guess");
  await field.fill("xyzzy");
  await field.press("Enter");
  await expect(page.getByLabel("Wrong guesses").getByText("xyzzy")).toBeVisible();
  await expect(page.getByText("2 wrong guesses left")).toBeVisible();
  // Trying the same thing again costs nothing.
  await field.fill("  XYZZY ");
  await field.press("Enter");
  await expect(page.getByText("2 wrong guesses left")).toBeVisible();

  await field.fill("qwerty");
  await field.press("Enter");
  await field.fill("plugh");
  await field.press("Enter");

  // Out of guesses alone, the round ends at once with the answer and its fact.
  await expect(page.getByText("I was thinking of…")).toBeVisible({ timeout: 8_000 });
  await expect(page.locator(".mind-answer")).not.toBeEmpty();
  await expect(page.locator(".mind-fact")).not.toBeEmpty();
  await expect(page.locator(".play-verdict")).toContainText("Not this time");

  for (let round = 2; round <= 5; round++) {
    await expect(page.locator(".play-count")).toContainText(`Secret ${round} of 5`, {
      timeout: 20_000,
    });
    await expect(clues(page).first()).toBeVisible({ timeout: 10_000 });
    await guessWrong(page);
    await expect(page.getByText("I was thinking of…")).toBeVisible({ timeout: 8_000 });
  }

  await expect(page.getByRole("heading", { name: "Mind Reader Results" })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator(".solo-score")).toContainText("0 of 5 guessed");
  await expect(page.getByRole("list", { name: "The secrets" }).getByRole("listitem")).toHaveCount(
    5,
  );
});

test("two friends get the same clues at the same time, and the same answer", async ({
  browser,
}) => {
  const host = await newPlayer(browser);
  await openMindReader(host, "Ada");
  await quickSettings(host);
  const guest = await newPlayer(browser);
  await guest.goto(host.url());
  await joinAs(guest, "Bayo");
  await expect(host.getByText("Bayo", { exact: true })).toBeVisible();
  await host.getByRole("button", { name: /start game/i }).press("Enter");

  await expect(clues(host)).toHaveCount(1, { timeout: 15_000 });
  await expect(clues(guest)).toHaveCount(1, { timeout: 2_000 });
  expect(await clues(guest).first().innerText()).toBe(await clues(host).first().innerText());

  // One player out of guesses doesn't end the round while the other still plays.
  await guessWrong(host);
  await expect(host.locator(".play-verdict")).toContainText("Out of guesses");
  await expect(guest.getByLabel("Your guess")).toBeVisible();
  await guessWrong(guest);

  await expect(host.locator(".mind-answer")).toBeVisible({ timeout: 8_000 });
  await expect(guest.locator(".mind-answer")).toBeVisible({ timeout: 8_000 });
  expect(await guest.locator(".mind-answer").innerText()).toBe(
    await host.locator(".mind-answer").innerText(),
  );
  await expect(host.getByLabel("How everyone did").getByRole("listitem")).toHaveCount(2);
});
