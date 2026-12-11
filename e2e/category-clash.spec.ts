import { readdirSync, readFileSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { chooseSetting, closeSheet, openSettings } from "./lobby";

test.describe.configure({ timeout: 150_000 });

/** The category lists, to find real answers for whatever round comes up. */
const DIR = new URL("../packages/content/src/categories/", import.meta.url);
const LISTS = readdirSync(DIR).map(
  (f) => JSON.parse(readFileSync(new URL(f, DIR), "utf8")) as { prompt: string; answers: string[] },
);

/** Listed answers for the round on screen. */
async function answersFor(page: Page): Promise<string[]> {
  const ask = (await page.locator(".clash-ask").first().getAttribute("aria-label"))!;
  const [prompt, letter] = ask.split(" beginning with ");
  const list = LISTS.find((l) => l.prompt === prompt)!;
  return list.answers
    .map((a) => a.replace(/^\*/, "").split("|")[0]!)
    .filter((a) => /^[A-Za-z]/.test(a) && a[0]!.toUpperCase() === letter);
}

async function newPlayer(browser: Browser): Promise<Page> {
  return (await browser.newContext()).newPage();
}

async function joinAs(page: Page, nickname: string) {
  await page.getByLabel("Choose a nickname").fill(nickname);
  await page.getByRole("button", { name: "Join", exact: true }).click();
}

async function openClash(page: Page, nickname: string) {
  await page.goto("/games");
  await page.getByRole("button", { name: "Play Category Clash" }).first().click();
  await joinAs(page, nickname);
}

async function add(page: Page, text: string) {
  const field = page.getByLabel(/^An answer beginning with/);
  await field.fill(text);
  await field.press("Enter");
}

test("solo: listed answers score, unlisted ones don't, Done moves on", async ({ page }) => {
  await openClash(page, "Ada");
  await openSettings(page);
  await chooseSetting(page, "Rounds", "5");
  await closeSheet(page);
  await expect(page.locator(".summary")).toContainText("Mixed, 5 rounds, 45s each");
  await page.getByRole("button", { name: /play solo/i }).press("Enter");

  for (let round = 1; round <= 5; round++) {
    await expect(page.getByLabel(/^An answer beginning with/)).toBeVisible({ timeout: 20_000 });
    const [real] = await answersFor(page);
    const letter = real![0]!.toUpperCase();
    if (round === 1) {
      // The wrong letter is caught on the screen.
      await add(page, letter === "Z" ? "Apple" : "Zzz");
      await expect(page.locator(".clash-note")).toContainText(`Start with ${letter}`);
    }
    await add(page, real!);
    await add(page, `${letter}xqzv`);
    await expect(
      page.getByRole("list", { name: "Your answers" }).getByRole("listitem"),
    ).toHaveCount(2);
    await page.getByRole("button", { name: /^Done/ }).click();
    const card = page.locator(".clash-card.me");
    await expect(card).toBeVisible({ timeout: 8_000 });
    await expect(card.locator(".clash-answer.valid")).toHaveCount(1);
    await expect(card.locator(".clash-answer.rejected")).toHaveCount(1);
  }
  await expect(page.getByRole("heading", { name: "Category Clash Results" })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByRole("list", { name: "Your rounds" }).getByRole("listitem")).toHaveCount(
    5,
  );
});

test("friends: answers hidden until the reveal, repeats score nothing, the others vote", async ({
  browser,
}) => {
  const host = await newPlayer(browser);
  await openClash(host, "Ada");
  const guest = await newPlayer(browser);
  await guest.goto(host.url());
  await joinAs(guest, "Bayo");
  await expect(host.getByText("Bayo", { exact: true })).toBeVisible({ timeout: 10_000 });
  await host.getByRole("button", { name: /start game/i }).press("Enter");

  await expect(host.getByLabel(/^An answer beginning with/)).toBeVisible({ timeout: 20_000 });
  const [shared, own] = await answersFor(host);
  const letter = shared![0]!.toUpperCase();
  await add(host, shared!);
  await add(host, `${letter}xqzv`);
  await add(guest, shared!);
  if (own) await add(guest, own);
  // Bayo sees that Ada has two answers, never what they are.
  await expect(guest.locator(".clash-counts")).toContainText("2");
  await expect(guest.locator("body")).not.toContainText(`${letter}xqzv`);

  await host.getByRole("button", { name: /^Done/ }).click();
  await guest.getByRole("button", { name: /^Done/ }).click();

  // Ada's made-up answer isn't on the list, so Bayo votes on it; Ada can't.
  await expect(guest.locator(".clash-votes")).toContainText(`${letter}xqzv`, { timeout: 8_000 });
  await expect(host.locator(".clash-votes .pill")).toHaveText("Yours");
  await guest.getByRole("button", { name: "Doesn’t" }).click();

  const card = host.locator(".clash-card.me");
  await expect(card).toBeVisible({ timeout: 8_000 });
  await expect(host.getByText("Repeated answers don’t score")).toBeVisible();
  await expect(card.locator(".clash-answer.repeat")).toHaveCount(1);
  await expect(card.locator(".clash-answer.rejected")).toHaveCount(1);
});
