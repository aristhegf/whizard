import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { chooseSetting, closeSheet, openSettings } from "./lobby";
import { signUp, uniqueUsername, withPasskeys } from "./passkeys";

test.describe.configure({ timeout: 150_000 });

/** The starter set, so a test can look up who a pair of eyes belongs to, as a player can't. */
const PEOPLE = JSON.parse(
  readFileSync(new URL("../packages/content/src/whoseEyes/people.json", import.meta.url), "utf8"),
) as { name: string; answers: string[]; eyes: string; photo: string }[];

async function newPlayer(browser: Browser): Promise<Page> {
  return (await browser.newContext()).newPage();
}

async function joinAs(page: Page, nickname: string) {
  await page.getByLabel("Choose a nickname").fill(nickname);
  await page.getByRole("button", { name: "Join", exact: true }).click();
}

async function openWhoseEyes(page: Page, nickname: string) {
  await page.goto("/games");
  await page.getByRole("button", { name: "Play Whose Eyes?" }).first().click();
  await joinAs(page, nickname);
}

const eyes = (page: Page) => page.locator("img.eyes-strip");

/** Who the eyes on screen belong to, from the starter set. */
async function whoIsShown(page: Page) {
  await expect(eyes(page)).toBeVisible({ timeout: 12_000 });
  const src = (await eyes(page).getAttribute("src"))!;
  const person = PEOPLE.find((p) => src.endsWith(`/${p.eyes}`));
  expect(person, `no starter person has the eyes ${src}`).toBeTruthy();
  return person!;
}

async function guess(page: Page, text: string) {
  await page.getByLabel("Who is it?").fill(text);
  await page.getByLabel("Who is it?").press("Enter");
}

test("solo Classic: wrong names are struck off, the right one scores, and the reveal names them", async ({
  page,
}) => {
  await openWhoseEyes(page, "Ada");
  await openSettings(page);
  await chooseSetting(page, "Topic", "nollywood");
  await chooseSetting(page, "Rounds", "5");
  await chooseSetting(page, "Time limit", "20");
  await closeSheet(page);
  await expect(page.locator(".summary")).toContainText("Classic, Nollywood, 5 rounds, 20s each");
  await page.getByRole("button", { name: /play solo/i }).press("Enter");

  await expect(page.getByText("Whose eyes?")).toBeVisible();
  const first = await whoIsShown(page);
  // Before the reveal, nothing on the page gives the name or the whole photo away.
  await expect(page.locator("body")).not.toContainText(first.name);
  await expect(page.locator(`img[src$="${first.photo}"]`)).toHaveCount(0);

  await guess(page, "Not Anyone Famous");
  await expect(page.getByLabel("Your wrong names")).toContainText("Not Anyone Famous");
  await expect(page.getByLabel("2 of 3 tries left")).toBeVisible();

  // Typed in lower case without spaces, it still counts.
  await guess(page, first.answers.at(-1)!.toLowerCase().replace(/\s+/g, ""));
  // Alone, the round ends as soon as you have it: the whole photo, the name and its credit.
  const card = page.locator(".eyes-photo-card");
  await expect(card).toBeVisible({ timeout: 8_000 });
  await expect(card.locator(".eyes-name")).toHaveText(first.name);
  await expect(card.locator(`img[src$="${first.photo}"]`)).toBeVisible();
  await expect(card.locator(".eyes-credit")).toContainText("Photo:");
  await expect(page.locator(".play-verdict.good")).toBeVisible();

  // The rest of the rounds, then the results.
  for (let round = 2; round <= 5; round++) {
    await expect(page.getByText(`Round ${round} of 5`)).toBeVisible({ timeout: 12_000 });
    const person = await whoIsShown(page);
    await guess(page, person.name);
    await expect(page.locator(".eyes-name")).toHaveText(person.name, { timeout: 8_000 });
  }
  await expect(page.getByRole("heading", { name: "Whose Eyes? Results" })).toBeVisible({
    timeout: 12_000,
  });
  await expect(page.locator(".board .pts").first()).not.toHaveText("0");
});

test("Speed with two: the first right name takes the round and ends it", async ({ browser }) => {
  const ada = await newPlayer(browser);
  await openWhoseEyes(ada, "Ada");
  await openSettings(ada);
  await chooseSetting(ada, "Topic", "nigerian-music");
  await chooseSetting(ada, "Game Mode", "speed");
  await chooseSetting(ada, "Rounds", "5");
  await closeSheet(ada);
  await expect(ada.locator(".summary")).toContainText("Speed, Nigerian Music, 5 rounds");

  const tolu = await newPlayer(browser);
  await tolu.goto(ada.url());
  await joinAs(tolu, "Tolu");
  await ada.getByRole("button", { name: /start game/i }).press("Enter");

  // Both see the same eyes.
  const person = await whoIsShown(ada);
  expect((await whoIsShown(tolu)).name).toBe(person.name);

  await guess(ada, "Somebody Else Entirely");
  await guess(tolu, person.name);

  // Tolu was first: the round ends for both at once.
  await expect(tolu.locator(".eyes-name")).toHaveText(person.name, { timeout: 8_000 });
  await expect(ada.locator(".eyes-name")).toHaveText(person.name, { timeout: 8_000 });
  await expect(tolu.locator(".play-verdict.good")).toContainText("First!");
  await expect(ada.locator(".play-verdict")).toContainText("Tolu got it first");
  await expect(ada.getByLabel("Who got it")).toContainText("Tolu");
});

test("an admin adds a famous person from a photo, and takes them out again", async ({
  browser,
}) => {
  const page = await (await browser.newContext()).newPage();
  await withPasskeys(page);
  const username = uniqueUsername();
  await signUp(page, username);
  execFileSync("node", ["scripts/set-admin.mjs", username, "grant"], {
    cwd: "apps/server",
    env: { ...process.env, STATS_LOCAL: "1" },
    stdio: "ignore",
  });

  await page.goto("/admin/whose-eyes");
  await expect(page.getByRole("heading", { name: "Add A Famous Person" })).toBeVisible();
  // Starter people are listed but can't be removed here.
  await expect(page.locator(".eyes-admin-row .status-pill").first()).toHaveText("Starter");

  // Football, so the games above, on other topics, never draw this test's person.
  await page.getByRole("combobox", { name: "Topic" }).selectOption("football");
  await page.locator('input[type="file"]').setInputFiles("e2e/fixtures/photo.jpg");
  await expect(page.locator(".eyes-crop-frame img")).toBeVisible();
  // Drag the box a little: the previews follow.
  const frame = page.locator(".eyes-crop-frame");
  const box = (await frame.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.38);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 20, box.y + box.height * 0.42, { steps: 4 });
  await page.mouse.up();

  const name = `Test Star ${username.slice(-6)}`;
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Other names that count").fill("Testy, The Star");
  await page.getByLabel("Photo by").fill("E2E Photographer");
  await page.getByLabel("Licence", { exact: true }).fill("Own photo");
  await page.getByRole("button", { name: "Add person" }).click();
  await expect(page.getByRole("status")).toContainText(`${name} added`);

  await page.getByRole("button", { name: /^Football/ }).click();
  const row = page.locator(".eyes-admin-row", { hasText: name });
  await expect(row).toContainText("Testy, The Star");
  // The strip the server serves is the cropped picture, under a key that isn't the person's.
  const src = (await row.locator("img").getAttribute("src"))!;
  expect(src).toMatch(/^\/api\/whose-eyes\/pictures\/[0-9a-f]{32}$/);
  const picture = await page.request.get(src);
  expect(picture.ok()).toBe(true);
  expect(picture.headers()["content-type"]).toMatch(/^image\/(webp|jpeg)$/);

  await row.getByRole("button", { name: `Remove ${name}` }).click();
  await row.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(page.locator(".eyes-admin-row", { hasText: name })).toHaveCount(0);
  expect((await page.request.get(src)).status()).toBe(404);
});
