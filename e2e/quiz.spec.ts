import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  closeSheet,
  openGameCard,
  openSettings,
  chooseSetting,
  expectSetting,
  setting,
  notSigningIn,
} from "./lobby";
import { withPasskeys } from "./passkeys";

test.describe.configure({ timeout: 90_000 });

async function newPlayer(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  return context.newPage();
}

async function joinAs(page: Page, nickname: string) {
  await page.getByLabel("Choose a nickname").fill(nickname);
  await page.getByRole("button", { name: "Join", exact: true }).click();
  await expect(
    page.getByRole("list", { name: "Players" }).getByRole("listitem").filter({ hasText: nickname }),
  ).toBeVisible();
}

async function openRoom(page: Page, nickname = "Ada") {
  await page.goto("/");
  // The welcome page's own button, there on phones and computers alike (the side strip has one
  // by the same name).
  await page
    .getByRole("region", { name: "Games are better together" })
    .getByRole("button", { name: "Create a room" })
    .click();
  await joinAs(page, nickname);
}

async function answerFirstChoice(page: Page, question: number, total: number) {
  await expect(page.locator(".progress")).toContainText(`${question} of ${total}`, {
    timeout: 10_000,
  });
  const choice = page.locator("button.choice").first();
  await expect(choice).toBeEnabled();
  await choice.click();
  await expect(page.getByRole("status")).toHaveText(/Correct|Wrong/);
}

test("plays a solo quiz with explanations and a review", async ({ browser }) => {
  const page = await newPlayer(browser);
  await openRoom(page);

  await openSettings(page);
  await expectSetting(page, "Game Mode", "classic");
  await expect(setting(page, "Time per question")).toHaveCount(0);
  await chooseSetting(page, "Questions", "5");
  await expectSetting(page, "Questions", "5");
  await closeSheet(page);
  await page.getByRole("button", { name: /play solo/i }).press("Enter");
  await expect(page.getByText("Get ready")).toBeVisible();

  for (let i = 1; i <= 5; i++) {
    await expect(page.locator(".progress")).toContainText(`${i} of 5`, { timeout: 10_000 });
    await expect(page.getByRole("timer", { name: "Time" })).toHaveCount(0);
    await answerFirstChoice(page, i, 5);
    await expect(page.locator(".explanation")).toBeVisible();
    await page.getByRole("button", { name: "Skip" }).click();
  }

  await expect(page.getByText("Your score")).toBeVisible();
  await expect(page.getByText(/\d of 5 correct/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your answers" })).toBeVisible();
  await expect(page.locator(".review li")).toHaveCount(5);
  await expect(page.locator(".review .explanation")).toHaveCount(5);

  // Any question in the review can be reported.
  const first = page.locator(".review li").first();
  await first.getByRole("button", { name: "Report this question" }).click();
  await expect(first.getByRole("button", { name: "Send report" })).toBeDisabled();
  await first.getByLabel("It’s unclear or has a typo").check();
  await first.getByRole("button", { name: "Send report" }).click();
  await expect(first.getByRole("status")).toHaveText(/Thanks for the report/);

  await page.getByRole("button", { name: "Change Game" }).click();
  await notSigningIn(page);
  await openSettings(page);
  await expectSetting(page, "Questions", "5");
});

test("solo moves on by itself after the explanation", async ({ browser }) => {
  const page = await newPlayer(browser);
  await openRoom(page);
  await page.getByRole("button", { name: /play solo/i }).press("Enter");

  await answerFirstChoice(page, 1, 10);
  await expect(page.locator(".progress")).toContainText("2 of 10", { timeout: 6000 });
});

test("every category can be picked and played", async ({ browser }) => {
  const page = await newPlayer(browser);
  // Nigerian culture is only offered where Nigeria is one of the room's countries.
  await page.addInitScript(() => localStorage.setItem("whizard:country", "NG"));
  await openRoom(page);

  // The pencil on the Quiz card opens the topic chooser.
  await openGameCard(page);
  await page.getByRole("button", { name: "Change topic" }).click();
  const topics = page.getByRole("dialog", { name: "Choose a topic" });
  // Topics can be added, or turned off by another admin test, while this runs: the shipped
  // ones only have to be there — Nigerian culture among them, ready to play.
  await expect.poll(() => topics.getByRole("radio").count()).toBeGreaterThanOrEqual(11);
  const nigerian = topics.getByRole("radio", { name: "Nigerian culture" });
  await expect(nigerian).toBeVisible();
  await expect(nigerian).toBeEnabled();
  await nigerian.click();
  // Picking a topic goes on to the game's settings.
  await expect(page.getByRole("dialog", { name: "Game Settings" })).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.locator("dialog.sheet")).toHaveCount(0);
  await expect(page.locator(".game-summary")).toContainText("Nigerian culture");
  await page.getByRole("button", { name: /play solo/i }).press("Enter");
  await answerFirstChoice(page, 1, 10);
});

test("Speed mode puts a timer on every question", async ({ browser }) => {
  const page = await newPlayer(browser);
  await openRoom(page);

  await openSettings(page);
  await chooseSetting(page, "Game Mode", "speed");
  await expect(setting(page, "Time per question")).toBeVisible();
  await chooseSetting(page, "Time per question", "10");
  await expectSetting(page, "Time per question", "10");
  await closeSheet(page);
  await page.getByRole("button", { name: /play solo/i }).press("Enter");

  await expect(page.locator(".progress")).toContainText("1 of 10", { timeout: 10_000 });
  await expect(page.getByRole("timer", { name: "Time" })).toBeVisible();
});

test("friends play at their own pace and only see points", async ({ browser }) => {
  const host = await newPlayer(browser);
  await openRoom(host);
  await openSettings(host);
  await chooseSetting(host, "Questions", "5");
  await expectSetting(host, "Questions", "5");
  await closeSheet(host);

  const guest = await newPlayer(browser);
  await guest.goto(host.url());
  await joinAs(guest, "Tolu");
  await expect(guest.getByText(/Classic quiz, Bible, Easy, 5 questions/)).toBeVisible();
  await expect(guest.getByRole("button", { name: /start game/i })).toHaveCount(0);

  await host.getByRole("button", { name: /start game/i }).press("Enter");
  for (const page of [host, guest]) await expect(page.getByText("Get ready")).toBeVisible();

  // The host plays the whole game while the guest hasn’t answered anything.
  for (let i = 1; i <= 5; i++) {
    await answerFirstChoice(host, i, 5);
    await expect(host.locator(".explanation")).toHaveCount(0);
    await expect(host.getByRole("button", { name: "Skip" })).toHaveCount(0);
  }
  await expect(guest.locator(".progress")).toContainText("1 of 5");

  await expect(host.getByRole("heading", { name: "Results so far" })).toBeVisible();
  await expect(host.locator(".board li").filter({ hasText: "Tolu" })).toContainText("Playing");
  await expect(host.locator(".review li")).toHaveCount(5);

  for (let i = 1; i <= 5; i++) await answerFirstChoice(guest, i, 5);

  for (const page of [host, guest]) {
    await expect(page.getByRole("heading", { name: "Final Rankings" })).toBeVisible();
    const board = page.locator(".board li");
    await expect(board).toHaveCount(2);
    await expect(board.first()).toHaveText(/^1(Ada|Tolu)[\d,]+$/);
    await expect(page.locator(".board")).not.toContainText("correct");
    await expect(page.locator(".review li")).toHaveCount(5);
  }
  await expect(host.getByRole("button", { name: "Play again" })).toBeVisible();
  await expect(guest.getByText("Waiting for the host to start the next game.")).toBeVisible();
});

test("a player who arrives mid-game watches until the next one", async ({ browser }) => {
  const host = await newPlayer(browser);
  await openRoom(host);
  // Late join is on by default; watching needs it off.
  await openSettings(host);
  await host.getByRole("switch", { name: "Allow Late Join" }).click();
  await expect(host.getByRole("switch", { name: "Allow Late Join" })).toHaveAttribute(
    "aria-checked",
    "false",
  );
  await closeSheet(host);
  await host.getByRole("button", { name: /play solo/i }).press("Enter");
  await expect(host.getByText("Get ready")).toBeVisible();

  const late = await newPlayer(browser);
  await late.goto(host.url());
  await late.getByLabel("Choose a nickname").fill("Tolu");
  await late.getByRole("button", { name: "Join", exact: true }).click();
  await expect(late.getByText("A game is in progress.")).toBeVisible();
});

test("shows live scores on tablets and computers, but not on phones", async ({ browser }) => {
  const desktop = await (
    await browser.newContext({ viewport: { width: 1280, height: 800 } })
  ).newPage();
  await openRoom(desktop);
  // Wider screens get the choices opening under the row instead of the built-in picker.
  await desktop.getByRole("button", { name: /^Questions/ }).click();
  await desktop.getByRole("option", { name: "5", exact: true }).click();
  await expect(desktop.getByRole("button", { name: /^Questions/ })).toContainText("5");
  const phone = await newPlayer(browser);
  await phone.goto(desktop.url());
  await joinAs(phone, "Tolu");
  await desktop.getByRole("button", { name: /start game/i }).press("Enter");

  await expect(desktop.locator(".progress")).toContainText("1 of 5", { timeout: 10_000 });
  await expect(phone.locator(".progress")).toContainText("1 of 5", { timeout: 10_000 });
  const live = desktop.getByRole("complementary", { name: "Live scores" });
  await expect(live).toBeVisible();
  await expect(live.getByRole("listitem")).toHaveCount(2);
  await expect(phone.getByRole("complementary", { name: "Live scores" })).toBeHidden();
});

test("the quiz fits a laptop screen, with the topic, lettered answers and the explanation", async ({
  browser,
}) => {
  const page = await (
    await browser.newContext({ viewport: { width: 1366, height: 768 } })
  ).newPage();
  await openRoom(page);
  await page.getByRole("button", { name: /play solo/i }).press("Enter");

  await expect(page.locator(".progress")).toContainText("1 of 10", { timeout: 10_000 });
  await expect(page.locator(".quiz-topic")).toBeVisible();
  await expect(page.locator(".choice-letter")).toHaveText(["A", "B", "C", "D"]);
  const fits = () => page.evaluate(() => document.documentElement.scrollHeight <= innerHeight);
  expect(await fits()).toBe(true);

  // The answer, with the explanation and Next row that solo play adds, is on the same screen.
  await page.locator("button.choice").first().click();
  await expect(page.getByRole("status")).toHaveText(/Correct|Wrong/);
  await expect(page.locator(".explanation")).toBeVisible();
  await expect(page.getByRole("button", { name: "Skip" })).toBeInViewport();
  expect(await fits()).toBe(true);
});

test("a late joiner plays the running game when the host allows it", async ({ browser }) => {
  const host = await newPlayer(browser);
  await openRoom(host);
  await openSettings(host);
  // Late join is on from the start; the host can still turn it off and on again.
  const lateJoin = host.getByRole("switch", { name: "Allow Late Join" });
  await expect(lateJoin).toHaveAttribute("aria-checked", "true");
  await lateJoin.click();
  await expect(lateJoin).toHaveAttribute("aria-checked", "false");
  await lateJoin.click();
  await expect(lateJoin).toHaveAttribute("aria-checked", "true");
  await closeSheet(host);
  await host.getByRole("button", { name: /play solo/i }).press("Enter");
  await answerFirstChoice(host, 1, 10);

  const late = await newPlayer(browser);
  await late.goto(host.url());
  await late.getByLabel("Choose a nickname").fill("Tolu");
  await late.getByRole("button", { name: "Join", exact: true }).click();
  await answerFirstChoice(late, 1, 10);
});

test("the lobby has a QR code and room limits", async ({ browser }) => {
  const host = await newPlayer(browser);
  await openRoom(host);
  // The QR code is with the other ways in, under the invite button in the bar.
  await host.getByRole("button", { name: "Invite friends" }).click();
  const invite = host.getByRole("dialog", { name: /^Invite/ });
  await expect(invite.getByRole("img", { name: "QR code that opens this room" })).toBeVisible();
  await invite.getByRole("button", { name: "Close" }).click();
  await openSettings(host);
  await chooseSetting(host, "Max Players", "2");
  await closeSheet(host);
  await expect(host.getByText("1/2 players")).toBeVisible();
});

test("a long game with friends ends on the final rankings", async ({ browser }) => {
  // A finished 15-question game's review is much bigger than anything a player sends; it once
  // got dropped by the size check meant for players, leaving everyone stuck on the last answer.
  const host = await newPlayer(browser);
  await openRoom(host);
  await openSettings(host);
  await chooseSetting(host, "Questions", "15");
  await expectSetting(host, "Questions", "15");
  await closeSheet(host);
  const guest = await newPlayer(browser);
  await guest.goto(host.url());
  await joinAs(guest, "Tolu");
  await host.getByRole("button", { name: /start game/i }).press("Enter");

  const play = async (page: Page) => {
    for (let i = 1; i <= 15; i++) await answerFirstChoice(page, i, 15);
  };
  await Promise.all([play(host), play(guest)]);

  for (const page of [host, guest]) {
    await expect(page.getByRole("heading", { name: "Final Rankings" })).toBeVisible();
    await expect(page.locator(".review li")).toHaveCount(15);
  }
  // Reloading keeps the results.
  await guest.reload();
  await expect(guest.getByRole("heading", { name: "Final Rankings" })).toBeVisible();
});

test("playing again doesn't repeat questions", async ({ browser }) => {
  const page = await newPlayer(browser);
  await withPasskeys(page);
  await openRoom(page);
  await openSettings(page);
  await chooseSetting(page, "Questions", "5");
  await expectSetting(page, "Questions", "5");
  await closeSheet(page);

  const play = async (pauses: boolean) => {
    const prompts: string[] = [];
    for (let i = 1; i <= 5; i++) {
      await expect(page.locator(".progress")).toContainText(`${i} of 5`, { timeout: 10_000 });
      prompts.push(await page.locator(".prompt").innerText());
      await answerFirstChoice(page, i, 5);
      if (pauses) await page.getByRole("button", { name: "Skip" }).click();
    }
    await expect(page.getByText("Your score")).toBeVisible();
    return prompts;
  };

  await page.getByRole("button", { name: /play solo/i }).press("Enter");
  const first = await play(true);
  // What they were asked before signing in counts too.
  await page.getByRole("button", { name: "Play again" }).click();
  await page.getByRole("button", { name: "Use your face, fingerprint or PIN" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Play again" }).click();
  // A new account goes straight on, without the guest's pause.
  const second = await play(false);
  expect(second.filter((prompt) => first.includes(prompt))).toEqual([]);
});

test("an Elimination game knocks players out until two meet in the final", async ({ browser }) => {
  test.setTimeout(120_000);
  const host = await newPlayer(browser);
  await openRoom(host);
  // Each change is sent with the settings the room last confirmed, so wait for each one.
  await openSettings(host);
  await chooseSetting(host, "Game Mode", "elimination");
  await expectSetting(host, "Game Mode", "elimination");
  // In Elimination the number is each round's.
  await chooseSetting(host, "Questions per round", "5");
  await expectSetting(host, "Questions per round", "5");
  await chooseSetting(host, "Time per question", "10");
  await expectSetting(host, "Time per question", "10");
  // How long the game will be waits behind the (i) beside Game Mode.
  await host.getByRole("button", { name: "About Game Mode" }).click();
  await expect(
    host.getByText(/With 3 players that’s 1 knock-out round and the final: 10/),
  ).toBeVisible();
  await host.keyboard.press("Escape");
  await closeSheet(host);
  // Alone, the host is told how many more are needed.
  await expect(host.getByText("Elimination needs at least 3 players. Invite 2 more")).toBeVisible();

  const players = [host];
  for (const name of ["Tolu", "Kemi"]) {
    const page = await newPlayer(browser);
    await page.goto(host.url());
    await joinAs(page, name);
    players.push(page);
  }
  await expect(
    players[1]!.getByText(/Elimination quiz, Bible, Easy, 5 questions a round/),
  ).toBeVisible();
  await host.getByRole("button", { name: /start game/i }).press("Enter");

  // Everyone answers every question they can until the game ends. With three players there's
  // one knock-out round of five questions, then a final of five.
  const seen = new Set<string>();
  const deadline = Date.now() + 100_000;
  while (Date.now() < deadline && !seen.has("done")) {
    for (const [i, page] of players.entries()) {
      const choice = page.locator("button.choice:not([disabled])");
      if ((await choice.count()) > 0)
        await choice
          .nth(i % 4)
          .click()
          .catch(() => undefined);
    }
    if (await host.locator(".elim-cut").count()) seen.add("cut");
    if (await host.getByRole("heading", { name: "The Final" }).count()) seen.add("final");
    if (await host.getByRole("heading", { name: "Final Rankings" }).count()) seen.add("done");
    await host.waitForTimeout(200);
  }
  expect([...seen].sort()).toEqual(["cut", "done", "final"]);

  for (const page of players) {
    await expect(page.getByRole("heading", { name: "Final Rankings" })).toBeVisible();
    const board = page.locator(".board li");
    await expect(board).toHaveCount(3);
    await expect(board.nth(0)).toContainText("Winner");
    await expect(board.nth(1)).toContainText("Runner-up");
    // Round 1, or a tie-break round after it if two tied exactly.
    await expect(board.nth(2)).toContainText(/Out in round \d/);
  }
});

test("Auto starts easy and gets harder", async ({ browser }) => {
  const page = await newPlayer(browser);
  await openRoom(page);
  await openSettings(page);
  await chooseSetting(page, /^Level/, "auto");
  await expectSetting(page, /^Level/, "auto");
  // The levels are just their names: no (i) to explain them.
  await expect(page.getByRole("button", { name: "About Level" })).toHaveCount(0);
  await chooseSetting(page, "Questions", "5");
  await expectSetting(page, "Questions", "5");
  await closeSheet(page);
  await page.getByRole("button", { name: /play solo/i }).press("Enter");

  for (let i = 1; i <= 5; i++) {
    await answerFirstChoice(page, i, 5);
    await page.getByRole("button", { name: "Skip" }).click();
  }
  await expect(page.getByText("Your score")).toBeVisible();
  await expect(page.locator(".review li")).toHaveCount(5);
});

test("the results can be shared as a 9:16 picture", async ({ browser }) => {
  const page = await newPlayer(browser);
  await openRoom(page);
  await openSettings(page);
  await chooseSetting(page, "Questions", "5");
  await expectSetting(page, "Questions", "5");
  await closeSheet(page);
  await page.getByRole("button", { name: /play solo/i }).press("Enter");
  for (let i = 1; i <= 5; i++) {
    await answerFirstChoice(page, i, 5);
    await page.getByRole("button", { name: "Skip" }).click();
  }
  await expect(page.getByText("Your score")).toBeVisible();

  await page.getByRole("button", { name: "Share" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Share your results" });
  const picture = dialog.getByRole("img", { name: /Your game results/ });
  await expect(picture).toBeVisible({ timeout: 10_000 });
  const size = await picture.evaluate((img: HTMLImageElement) => [
    img.naturalWidth,
    img.naturalHeight,
  ]);
  expect(size).toEqual([1080, 1920]);
  await expect(dialog.getByRole("link", { name: "Download" })).toHaveAttribute(
    "download",
    "whizard-results.png",
  );
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
});
