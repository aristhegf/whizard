import { expect, test, type Browser, type Page } from "@playwright/test";
import { chooseSetting, closeSheet, openSettings } from "./lobby";
import { createRoomFromMenu } from "./menu";
import { signUp, signUpPro, uniqueUsername, withPasskeys } from "./passkeys";

test.describe.configure({ timeout: 120_000 });

async function newPlayer(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await withPasskeys(page);
  return page;
}

async function joinAs(page: Page, nickname: string) {
  await page.getByLabel("Choose a nickname").fill(nickname);
  await page.getByRole("button", { name: "Join", exact: true }).click();
}

const start = (host: Page) => host.getByRole("button", { name: /slide to play/i }).press("Enter");

/** Answers every question of a five-question quiz, for everyone in it. */
async function playQuiz(...pages: Page[]) {
  for (let i = 1; i <= 5; i++) {
    for (const page of pages) {
      await expect(page.locator(".progress")).toContainText(`${i} of 5`, { timeout: 10_000 });
      await page.locator("button.choice").first().click();
    }
  }
}

async function shortQuiz(host: Page) {
  await openSettings(host);
  await chooseSetting(host, "Questions", "5");
  await closeSheet(host);
}

test("after one game, a player on their own signs in to play again", async ({ browser }) => {
  const page = await newPlayer(browser);
  await page.goto("/");
  await createRoomFromMenu(page);
  const name = `Ada ${Math.random().toString(36).slice(2, 7)}`;
  await joinAs(page, name);
  await shortQuiz(page);
  const room = page.url();
  await start(page);
  await playQuiz(page);

  const again = page.getByRole("button", { name: "Play Again" });
  const prompt = page.getByRole("dialog", { name: "Sign in to keep playing" });
  await expect(again).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText("Sign in to play the next game")).toBeVisible();
  // It isn't asked over the results, only on going for another game.
  await expect(prompt).toHaveCount(0);
  await again.click();
  await expect(prompt).toBeVisible();
  await prompt.getByRole("button", { name: "I’m new, make my account" }).click();
  await expect(prompt).toHaveCount(0);
  await expect(page.getByText("Sign in to play the next game")).toHaveCount(0);
  expect(page.url()).toBe(room);
  await again.click();
  await expect(page.locator(".progress")).toContainText("1 of 5", { timeout: 10_000 });
});

test("a new room doesn't give another free game", async ({ browser }) => {
  const page = await newPlayer(browser);
  await page.goto("/");
  await createRoomFromMenu(page);
  await joinAs(page, "Ada");
  await shortQuiz(page);
  await start(page);
  await playQuiz(page);
  await expect(page.getByRole("button", { name: "Play Again" })).toBeVisible({ timeout: 10_000 });

  const { code } = (await (await page.request.post("/api/rooms", { data: {} })).json()) as {
    code: string;
  };
  await page.goto(`/r/${code}`);
  const prompt = page.getByRole("dialog", { name: "Sign in to keep playing" });
  await expect(prompt).toBeVisible();
  // Having an account leads to signing in only, never to another new one.
  await prompt.getByRole("button", { name: "I have an account" }).click();
  await expect(prompt.getByRole("button", { name: "Sign in with your passkey" })).toBeVisible();
  await expect(prompt.getByRole("button", { name: /make my account/ })).toHaveCount(0);

  // Someone who has had an account on this device is offered that first.
  await page.evaluate(() =>
    localStorage.setItem(
      "whizard:last-sign-in",
      JSON.stringify({ username: "ada_l", how: "passkey" }),
    ),
  );
  await page.reload();
  const back = page.getByRole("dialog", { name: "Welcome back" });
  await expect(back.getByText("@ada_l")).toBeVisible();
  await expect(back.getByRole("button", { name: "Sign in with your passkey" })).toBeVisible();
  await back.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("button", { name: /slide to play/i })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sign in to play" })).toBeVisible();
});

test("the host starts without someone signing in, who then joins the game", async ({ browser }) => {
  const host = await newPlayer(browser);
  await host.goto("/");
  await createRoomFromMenu(host);
  await joinAs(host, "Ada");
  await shortQuiz(host);
  const guest = await newPlayer(browser);
  await guest.goto(host.url());
  await joinAs(guest, "Tolu");
  await expect(guest.getByText("Waiting for the host")).toBeVisible();
  await start(host);
  await playQuiz(host, guest);

  const again = host.getByRole("button", { name: "Play Again" });
  await again.click({ timeout: 10_000 });
  await host.getByRole("button", { name: "I’m new, make my account" }).click();
  await expect(host.getByRole("dialog")).toHaveCount(0);
  await again.click();
  await expect(host.locator(".progress")).toContainText("1 of 5", { timeout: 10_000 });

  // Tolu is in the room, not the game.
  const prompt = guest.getByRole("dialog", { name: "Sign in to keep playing" });
  await expect(prompt).toBeVisible();
  await expect(guest.getByText("The next game has started.")).toBeVisible();
  await prompt.getByRole("button", { name: "I’m new, make my account" }).click();
  await expect(guest.locator(".progress")).toContainText("1 of 5", { timeout: 10_000 });
  await playQuiz(host, guest);
  await expect(again).toBeVisible({ timeout: 10_000 });
  await expect(host.getByText("Tolu").first()).toBeVisible();
});

test("nobody in a Pro host's room is asked to sign in", async ({ browser }) => {
  const host = await newPlayer(browser);
  await signUpPro(host, uniqueUsername());
  const { code } = (await (await host.request.post("/api/rooms", { data: {} })).json()) as {
    code: string;
  };
  await host.goto(`/r/${code}`);
  await shortQuiz(host);
  const guest = await newPlayer(browser);
  await guest.goto(host.url());
  await joinAs(guest, "Tolu");
  await expect(guest.getByText("Waiting for the host")).toBeVisible();
  await start(host);
  await playQuiz(host, guest);
  await host.getByRole("button", { name: "Play Again" }).click({ timeout: 10_000 });
  await expect(guest.locator(".progress")).toContainText("1 of 5", { timeout: 10_000 });
});

test("someone who signed in in another tab isn't asked again", async ({ browser }) => {
  const page = await newPlayer(browser);
  await page.goto("/");
  await createRoomFromMenu(page);
  await joinAs(page, "Ada");
  await shortQuiz(page);
  // The room's tab is still a guest's as far as it knows.
  const other = await page.context().newPage();
  await withPasskeys(other);
  await signUp(other, uniqueUsername());
  await other.close();
  await start(page);
  await playQuiz(page);

  const again = page.getByRole("button", { name: "Play Again" });
  await expect(again).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText("Sign in to play the next game")).toHaveCount(0);
  await again.click();
  await expect(page.locator(".progress")).toContainText("1 of 5", { timeout: 10_000 });
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
